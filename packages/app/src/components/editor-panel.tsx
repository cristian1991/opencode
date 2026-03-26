import { createEffect, createMemo, createSignal, For, onCleanup, onMount, Show } from "solid-js"
import { useParams } from "@solidjs/router"
import { base64Decode } from "@opencode-ai/util/encode"
import * as monaco from "monaco-editor"
import editorWorker from "monaco-editor/esm/vs/editor/editor.worker?worker"
import jsonWorker from "monaco-editor/esm/vs/language/json/json.worker?worker"
import cssWorker from "monaco-editor/esm/vs/language/css/css.worker?worker"
import htmlWorker from "monaco-editor/esm/vs/language/html/html.worker?worker"
import tsWorker from "monaco-editor/esm/vs/language/typescript/ts.worker?worker"
import { usePlatform } from "@/context/platform"
import { useTheme } from "@opencode-ai/ui/theme"
import { useEditor, type DiffData } from "@/context/editor"
import { useSettings } from "@/context/settings"
import { useLanguage } from "@/context/language"
import { useDialog } from "@opencode-ai/ui/context/dialog"
import { getFilename } from "@opencode-ai/util/path"
import { Icon } from "@opencode-ai/ui/icon"
import { Button } from "@opencode-ai/ui/button"
import { DialogConfirmRevert } from "@/components/dialog-confirm-revert"

// Strip file:// prefix from tab paths to get raw file paths
function stripFilePrefix(path: string): string {
  if (path.startsWith("file://")) {
    return path.slice(7)
  }
  return path
}

// Check if a path is absolute
function isAbsolutePath(path: string): boolean {
  // Windows: C:\ or C:/
  if (/^[a-zA-Z]:[\\/]/.test(path)) return true
  // Unix: starts with /
  if (path.startsWith("/")) return true
  return false
}

// Join project root with relative path to get absolute path
// If the path is already absolute, return it as-is
function joinPath(root: string, relativePath: string): string {
  // If already absolute, just normalize and return
  if (isAbsolutePath(relativePath)) {
    return relativePath.replace(/\\/g, "/")
  }
  // Normalize separators
  const normalizedRoot = root.replace(/\\/g, "/").replace(/\/$/, "")
  const normalizedRelative = relativePath.replace(/\\/g, "/").replace(/^\//, "")
  return `${normalizedRoot}/${normalizedRelative}`
}

// Set up Monaco workers
self.MonacoEnvironment = {
  getWorker(_, label) {
    if (label === "json") return new jsonWorker()
    if (label === "css" || label === "scss" || label === "less") return new cssWorker()
    if (label === "html" || label === "handlebars" || label === "razor") return new htmlWorker()
    if (label === "typescript" || label === "javascript") return new tsWorker()
    return new editorWorker()
  },
}

// Helper to get computed CSS variable value as a resolved color
function getCssVar(name: string): string {
  // Try reading from document.body first, then documentElement
  let value = getComputedStyle(document.body).getPropertyValue(name).trim()
  if (!value) {
    value = getComputedStyle(document.documentElement).getPropertyValue(name).trim()
  }
  return value
}

// Convert any color to hex format (Monaco requires hex colors)
function toHexColor(color: string): string {
  if (!color) return ""
  // If already hex, normalize 3-char to 6-char (#fff -> #ffffff)
  if (color.startsWith("#")) {
    if (color.length === 4) {
      return `#${color[1]}${color[1]}${color[2]}${color[2]}${color[3]}${color[3]}`
    }
    return color
  }
  // Use a temporary element to convert any CSS color to rgb
  const temp = document.createElement("div")
  temp.style.color = color
  document.body.appendChild(temp)
  const computed = getComputedStyle(temp).color
  document.body.removeChild(temp)
  // Parse rgb(r, g, b) or rgba(r, g, b, a)
  const match = computed.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/)
  if (match) {
    const r = parseInt(match[1]).toString(16).padStart(2, "0")
    const g = parseInt(match[2]).toString(16).padStart(2, "0")
    const b = parseInt(match[3]).toString(16).padStart(2, "0")
    return `#${r}${g}${b}`
  }
  return color
}

// Define custom OpenCode theme for Monaco that uses CSS variables
function defineOpenCodeTheme() {
  const isDark = document.documentElement.dataset.colorScheme === "dark"

  // Get colors from CSS variables and convert to hex
  const bgColorRaw = getCssVar("--surface-raised-stronger-non-alpha")
  const bgColor = toHexColor(bgColorRaw) || (isDark ? "#1e1e1e" : "#ffffff")
  const fgColor = isDark ? "#d4d4d4" : "#000000"
  const lineNumberColor = isDark ? "#858585" : "#237893"
  const selectionBg = isDark ? "#264f78" : "#add6ff"

  monaco.editor.defineTheme("opencode", {
    base: isDark ? "vs-dark" : "vs",
    inherit: true,
    rules: [],
    colors: {
      "editor.background": bgColor,
      "editor.foreground": fgColor,
      "editorLineNumber.foreground": lineNumberColor,
      "editor.selectionBackground": selectionBg,
      "editor.lineHighlightBackground": isDark ? "#ffffff0a" : "#00000007",
      "editorCursor.foreground": fgColor,
    },
  })
}

function getLanguageFromPath(path: string): string {
  const ext = path.split(".").pop()?.toLowerCase() || ""
  const languageMap: Record<string, string> = {
    // TypeScript/JavaScript
    ts: "typescript",
    tsx: "typescript",
    js: "javascript",
    jsx: "javascript",
    mjs: "javascript",
    cjs: "javascript",
    // Web
    json: "json",
    jsonc: "json",
    html: "html",
    htm: "html",
    css: "css",
    scss: "scss",
    less: "less",
    // Markdown/Docs
    md: "markdown",
    mdx: "markdown",
    // Python
    py: "python",
    pyw: "python",
    pyi: "python",
    // Rust
    rs: "rust",
    // Go
    go: "go",
    mod: "go",
    // Java/JVM
    java: "java",
    kt: "kotlin",
    kts: "kotlin",
    scala: "scala",
    groovy: "groovy",
    gradle: "groovy",
    // C/C++
    c: "c",
    cpp: "cpp",
    cc: "cpp",
    cxx: "cpp",
    h: "c",
    hpp: "cpp",
    hxx: "cpp",
    // C#/.NET (XML-based project files)
    cs: "csharp",
    csx: "csharp",
    sln: "xml",
    csproj: "xml",
    vbproj: "xml",
    fsproj: "xml",
    props: "xml",
    targets: "xml",
    nuspec: "xml",
    resx: "xml",
    // VB.NET
    vb: "vb",
    // F#
    fs: "fsharp",
    fsx: "fsharp",
    fsi: "fsharp",
    // Ruby
    rb: "ruby",
    erb: "html",
    rake: "ruby",
    gemspec: "ruby",
    // PHP
    php: "php",
    // Swift/Objective-C
    swift: "swift",
    m: "objective-c",
    mm: "objective-c",
    // Shell
    sh: "shell",
    bash: "shell",
    zsh: "shell",
    fish: "shell",
    ps1: "powershell",
    psm1: "powershell",
    psd1: "powershell",
    bat: "bat",
    cmd: "bat",
    // Config/Data
    yaml: "yaml",
    yml: "yaml",
    toml: "ini",
    ini: "ini",
    conf: "ini",
    cfg: "ini",
    env: "ini",
    properties: "ini",
    // XML variants
    xml: "xml",
    xsl: "xml",
    xslt: "xml",
    xsd: "xml",
    xaml: "xml",
    svg: "xml",
    plist: "xml",
    config: "xml",
    // SQL
    sql: "sql",
    // GraphQL
    graphql: "graphql",
    gql: "graphql",
    // Docker
    dockerfile: "dockerfile",
    // Lua
    lua: "lua",
    // Perl
    pl: "perl",
    pm: "perl",
    // R
    r: "r",
    // Clojure
    clj: "clojure",
    cljs: "clojure",
    cljc: "clojure",
    edn: "clojure",
    // Elixir/Erlang
    ex: "elixir",
    exs: "elixir",
    erl: "erlang",
    hrl: "erlang",
    // Haskell
    hs: "haskell",
    lhs: "haskell",
    // Dart
    dart: "dart",
    // Zig
    zig: "zig",
    // Nim
    nim: "nim",
    // Text/Log
    txt: "plaintext",
    log: "plaintext",
    // Diff/Patch
    diff: "diff",
    patch: "diff",
  }
  return languageMap[ext] || "plaintext"
}

// Cache for file content and view states
type FileCache = {
  originalContent: string // Content as loaded from disk (last known)
  currentContent: string  // Current content in editor (may be modified)
  diskContent?: string    // Latest content read from disk (when external change detected)
  viewState: monaco.editor.ICodeEditorViewState | null
  language: string
}

export function EditorPanel(props: { class?: string }) {
  const platform = usePlatform()
  const theme = useTheme()
  const editorCtx = useEditor()
  const settings = useSettings()
  const language = useLanguage()
  const dialog = useDialog()
  const params = useParams<{ dir?: string }>()

  let regularContainerRef: HTMLDivElement | undefined
  let diffContainerRef: HTMLDivElement | undefined
  const [editor, setEditor] = createSignal<monaco.editor.IStandaloneCodeEditor | undefined>(undefined)
  const [diffEditor, setDiffEditor] = createSignal<monaco.editor.IDiffEditor | undefined>(undefined)
  const [isDiffMode, setIsDiffMode] = createSignal(false)
  
  // Get project root from route params (base64 encoded)
  const projectRoot = createMemo(() => {
    const dir = params.dir
    if (!dir) return undefined
    try {
      return base64Decode(dir)
    } catch {
      return undefined
    }
  })

  // Cache for each open file
  const fileCache = new Map<string, FileCache>()
  
  // File watchers for each open file
  const fileWatchers = new Map<string, () => void>()

  const [loading, setLoading] = createSignal(false)
  const [error, setError] = createSignal<string | null>(null)
  const [externalChange, setExternalChange] = createSignal(false)
  const [showExternalDiff, setShowExternalDiff] = createSignal(false)
  
  // Flag to ignore content changes when programmatically setting value
  let isSettingContent = false
  
  // Flag to ignore file watcher events during save (we know we caused the change)
  let isSaving = false
  
  // Track the previous tab to save state before switching
  let previousTabPath: string | undefined

  // Initialize Monaco theme based on app color scheme
  const initMonacoTheme = () => {
    defineOpenCodeTheme()
    return "opencode"
  }

  const loadFileContent = async (filePath: string, isReload: boolean = false) => {
    const ed = editor()
    const root = projectRoot()
    if (!platform.readFile || !ed || !root) {
      return
    }

    // Strip file:// prefix and build absolute path
    const rawPath = stripFilePrefix(filePath)
    const absolutePath = joinPath(root, rawPath)

    if (!isReload) {
      setLoading(true)
      setError(null)
    }

    try {
      const fileContent = await platform.readFile(absolutePath)
      const cached = fileCache.get(filePath)

      // If this is a reload and file is dirty, check if disk content changed
      if (isReload && cached && fileContent !== cached.originalContent) {
        if (editorCtx.getTab(filePath)?.isDirty) {
          setExternalChange(true)
          return
        }
      }

      const language = getLanguageFromPath(filePath)

      // Update cache
      fileCache.set(filePath, {
        originalContent: fileContent,
        currentContent: fileContent,
        viewState: cached?.viewState ?? null,
        language,
      })

      // If this is the active file, update the editor
      if (editorCtx.activeTab() === filePath) {
        isSettingContent = true
        ed.setValue(fileContent)
        isSettingContent = false
        const model = ed.getModel()
        if (model) {
          monaco.editor.setModelLanguage(model, language)
        }
        if (cached?.viewState) {
          ed.restoreViewState(cached.viewState)
        }
      }

      editorCtx.setTabDirty(filePath, false)
      setExternalChange(false)
    } catch (err) {
      if (!isReload) {
        setError(err instanceof Error ? err.message : "Failed to load file")
        if (editorCtx.activeTab() === filePath) {
          isSettingContent = true
          ed.setValue("")
          isSettingContent = false
        }
      }
    } finally {
      if (!isReload) {
        setLoading(false)
      }
    }
  }

  // Save current view state before switching tabs
  const saveCurrentViewState = (path: string | undefined) => {
    const ed = editor()
    if (ed && path) {
      const cached = fileCache.get(path)
      if (cached) {
        cached.viewState = ed.saveViewState()
        cached.currentContent = ed.getValue()
      }
    }
  }

  // Start watching a file for changes
  const startWatching = async (filePath: string) => {
    // Stop any existing watcher for this file
    stopWatching(filePath)
    
    if (!platform.watchFile) return

    // Strip file:// prefix and build absolute path
    const root = projectRoot()
    if (!root) {
      return
    }
    
    const rawPath = stripFilePrefix(filePath)
    const absolutePath = joinPath(root, rawPath)
    
    try {
      // Note: watchFile may fail if the file doesn't exist yet (e.g., new file from AI)
      // This is not a critical error - we just won't watch for changes
      const unwatch = await platform.watchFile(absolutePath, async (event) => {
        // Only react to modify events
        if (event.type !== "modify") return
        
        // Ignore changes caused by our own save operation
        if (isSaving) return
        
        // Check if this file is still open
        const tab = editorCtx.getTab(filePath)
        if (!tab) return
        
        // Read the new disk content for diff comparison
        try {
          const newDiskContent = await platform.readFile!(absolutePath)
          const cached = fileCache.get(filePath)
          if (cached) {
            cached.diskContent = newDiskContent
          }
        } catch {
          // File might have been deleted
        }
        
        const isActiveTab = editorCtx.activeTab() === filePath
        
        // Active tab - always prompt the user, never auto-reload
        if (isActiveTab) {
          editorCtx.setTabExternalChanges(filePath, true)
          setExternalChange(true)
          return
        }
        
        // Background tab with auto-reload enabled - reload silently
        if (settings.editor.autoReloadBackgroundFiles()) {
          editorCtx.setTabDirty(filePath, false)
          editorCtx.setTabExternalChanges(filePath, false)
          await loadFileContent(filePath, true)
          return
        }
        
        // Background tab with auto-reload disabled - mark for prompt when tab becomes active
        editorCtx.setTabExternalChanges(filePath, true)
      })
      
      fileWatchers.set(filePath, unwatch)
    } catch {
      // File might not exist (new file, deleted, etc.) - this is not critical
      // The watcher will be set up when the file is created/saved
    }
  }
  
  const stopWatching = (filePath: string) => {
    const unwatch = fileWatchers.get(filePath)
    if (unwatch) {
      unwatch()
      fileWatchers.delete(filePath)
    }
  }
  
  const stopAllWatchers = () => {
    for (const unwatch of fileWatchers.values()) {
      unwatch()
    }
    fileWatchers.clear()
  }

  // Show confirmation dialog for destructive actions
  const confirmDiscardChanges = (
    variant: "revert" | "reload",
    action: () => void | Promise<void>
  ) => {
    // If confirmation is disabled, just run the action
    if (!settings.editor.confirmRevert()) {
      action()
      return
    }
    
    // Show confirmation dialog
    dialog.show(() => (
      <DialogConfirmRevert 
        variant={variant}
        onConfirm={() => action()}
        onCancel={() => {}}
      />
    ))
  }

  // Revert to disk version (discard local edits)
  const handleRevertToExternal = () => {
    const path = editorCtx.activeTab()
    if (!path) return
    
    const tab = editorCtx.getTab(path)
    
    // If file has unsaved user edits, confirm before discarding
    if (tab?.isDirty) {
      confirmDiscardChanges("reload", async () => {
        editorCtx.setTabDirty(path, false)
        editorCtx.setTabExternalChanges(path, false)
        setExternalChange(false)
        await loadFileContent(path, false)
      })
      return
    }
    
    // No local changes, just reload
    editorCtx.setTabDirty(path, false)
    editorCtx.setTabExternalChanges(path, false)
    setExternalChange(false)
    loadFileContent(path, false)
  }

  // Keep local version (dismiss warning)
  const handleKeepLocal = () => {
    const path = editorCtx.activeTab()
    if (!path) return
    
    // Just clear the external change flag, keep editor content as-is
    editorCtx.setTabExternalChanges(path, false)
    setExternalChange(false)
    setShowExternalDiff(false)
  }

  // Show diff between current editor content and disk content
  const handleShowExternalDiff = () => {
    const path = editorCtx.activeTab()
    if (!path) return
    
    const cached = fileCache.get(path)
    if (!cached?.diskContent) return
    
    // Set diff data on the tab to show the diff view
    // before = current editor content, after = new disk content
    editorCtx.setTabDiffData(path, {
      before: cached.currentContent,
      after: cached.diskContent,
    })
    
    setShowExternalDiff(true)
    setExternalChange(false)
  }

  // Accept external changes (from diff view)
  const handleAcceptExternalChanges = async () => {
    const path = editorCtx.activeTab()
    if (!path) return
    
    const cached = fileCache.get(path)
    if (!cached?.diskContent) return
    
    // Update cache with disk content
    cached.originalContent = cached.diskContent
    cached.currentContent = cached.diskContent
    cached.diskContent = undefined
    
    // Clear diff mode
    editorCtx.clearDiffData(path)
    editorCtx.setTabDirty(path, false)
    editorCtx.setTabExternalChanges(path, false)
    setShowExternalDiff(false)
    
    // Load into regular editor
    const ed = editor()
    if (ed) {
      isSettingContent = true
      ed.setValue(cached.currentContent)
      isSettingContent = false
    }
  }

  // Reject external changes (keep editor version, from diff view)
  const handleRejectExternalChanges = () => {
    const path = editorCtx.activeTab()
    if (!path) return
    
    const cached = fileCache.get(path)
    if (cached) {
      cached.diskContent = undefined
    }
    
    // Clear diff mode, keep editor content
    editorCtx.clearDiffData(path)
    editorCtx.setTabExternalChanges(path, false)
    setShowExternalDiff(false)
  }

  // Revert AI changes in diff mode - restore original file
  // For modified files: write 'before' content back to disk
  // For new files (before=""): delete the file
  const handleDiffRevert = () => {
    const path = editorCtx.activeTab()
    if (!path) return
    
    const tab = editorCtx.getTab(path)
    if (!tab?.diffData) return
    
    const isNewFile = tab.diffData.before === ""
    
    confirmDiscardChanges("revert", async () => {
      const root = projectRoot()
      if (!root) return
      
      const absolutePath = joinPath(root, stripFilePrefix(path))
      
      if (isNewFile) {
        // New file - delete it
        if (platform.deletePath) {
          try {
            await platform.deletePath(absolutePath)
          } catch {
            // File might already be deleted
          }
        }
        // Close the tab
        editorCtx.closeTab(path)
        fileCache.delete(path)
        stopWatching(path)
        // Refresh file tree
        window.dispatchEvent(new CustomEvent("opencode:refresh-file-tree"))
      } else {
        // Modified file - write original content back
        if (!platform.writeFile) return
        await platform.writeFile(absolutePath, tab.diffData!.before)
        
        // Exit diff mode
        editorCtx.clearDiffData(path)
        
        // Update cache with reverted content
        const cached = fileCache.get(path)
        if (cached) {
          cached.originalContent = tab.diffData!.before
          cached.currentContent = tab.diffData!.before
        }
        
        // Reload the file in regular editor
        await loadFileContent(path, false)
      }
    })
  }

  // Restore deleted file in diff mode
  // For deleted files: before has content, after is empty
  // Restore means creating the file and writing 'before' back to disk
  const handleDiffRestore = async () => {
    const path = editorCtx.activeTab()
    if (!path) return
    
    const tab = editorCtx.getTab(path)
    if (!tab?.diffData) return
    
    const root = projectRoot()
    if (!root || !platform.writeFile) return
    
    const absolutePath = joinPath(root, stripFilePrefix(path))
    
    try {
      // First create the file if it doesn't exist
      if (platform.createFile) {
        try {
          await platform.createFile(absolutePath)
        } catch {
          // File might already exist, that's ok
        }
      }
      
      // Now write the content
      await platform.writeFile(absolutePath, tab.diffData.before)
      
      // Exit diff mode
      editorCtx.clearDiffData(path)
      
      // Update cache
      fileCache.set(path, {
        originalContent: tab.diffData.before,
        currentContent: tab.diffData.before,
        viewState: null,
        language: getLanguageFromPath(path),
      })
      
      // Reload
      await loadFileContent(path, false)
      
      // Refresh file tree
      window.dispatchEvent(new CustomEvent("opencode:refresh-file-tree"))
    } catch (err) {
      console.error("Failed to restore file:", err)
    }
  }

  // Exit diff mode without changing anything
  const handleExitDiffMode = () => {
    const path = editorCtx.activeTab()
    if (!path) return
    
    editorCtx.clearDiffData(path)
  }

  const saveFile = async () => {
    const ed = editor()
    const root = projectRoot()
    if (!platform.writeFile || !ed || !root) return

    const path = editorCtx.activeTab()
    if (!path) return

    // Strip file:// prefix and build absolute path
    const rawPath = stripFilePrefix(path)
    const absolutePath = joinPath(root, rawPath)

    // Set flag to ignore file watcher events caused by our own save
    isSaving = true

    try {
      const content = ed.getValue()
      await platform.writeFile(absolutePath, content)

      // Update cache - saved content becomes the new original
      const cached = fileCache.get(path)
      if (cached) {
        cached.originalContent = content
        cached.currentContent = content
      }

      editorCtx.setTabDirty(path, false)
      editorCtx.setTabExternalChanges(path, false)
      setExternalChange(false)
    } catch (err) {
      console.error("Failed to save file:", err)
    } finally {
      // Reset after a delay to ensure watcher event has passed
      setTimeout(() => {
        isSaving = false
      }, 1000)
    }
  }

  const handleCloseTab = (e: MouseEvent, path: string) => {
    e.stopPropagation()
    // Stop watching and remove from cache
    stopWatching(path)
    fileCache.delete(path)
    editorCtx.closeTab(path)
  }

  onMount(() => {
    // Create regular editor
    if (regularContainerRef) {
      const ed = monaco.editor.create(regularContainerRef, {
        value: "",
        language: "plaintext",
        theme: initMonacoTheme(),
        automaticLayout: true,
        minimap: { enabled: false },
        fontSize: 13,
        lineNumbers: "on",
        scrollBeyondLastLine: false,
        wordWrap: "off",
        tabSize: 2,
        renderWhitespace: "selection",
        folding: true,
        padding: { top: 8, bottom: 8 },
      })

      // Track changes - only mark dirty if user made the change
      ed.onDidChangeModelContent(() => {
        if (isSettingContent) return
        const path = editorCtx.activeTab()
        if (path) {
          const cached = fileCache.get(path)
          if (cached) {
            const currentValue = ed.getValue()
            cached.currentContent = currentValue
            // Compare with original to determine dirty state
            const isDirty = currentValue !== cached.originalContent
            editorCtx.setTabDirty(path, isDirty)
          }
        }
      })

      // Save on Ctrl+S / Cmd+S
      ed.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, saveFile)

      // Set the editor signal - this triggers reactive effects
      setEditor(ed)
    }
    
    // Create diff editor
    if (diffContainerRef) {
      const de = monaco.editor.createDiffEditor(diffContainerRef, {
        theme: initMonacoTheme(),
        automaticLayout: true,
        renderSideBySide: settings.editor.diffViewMode() === "side-by-side",
        originalEditable: false, // Left side (before) is read-only
      })
      
      // Track changes in the modified editor (right side)
      const modifiedEditor = de.getModifiedEditor()
      modifiedEditor.onDidChangeModelContent(() => {
        if (isSettingContent) return
        const path = editorCtx.activeTab()
        if (path) {
          const tab = editorCtx.getTab(path)
          if (tab?.diffData) {
            const currentValue = modifiedEditor.getValue()
            // Mark dirty if modified content differs from the AI's "after" content
            const isDirty = currentValue !== tab.diffData.after
            editorCtx.setTabDirty(path, isDirty)
          }
        }
      })
      
      // Save on Ctrl+S in diff editor
      modifiedEditor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, saveDiffFile)
      
      setDiffEditor(de)
    }
  })
  
  // Save file from diff editor (saves the modified side)
  const saveDiffFile = async () => {
    const de = diffEditor()
    const root = projectRoot()
    if (!platform.writeFile || !de || !root) return

    const path = editorCtx.activeTab()
    if (!path) return

    const rawPath = stripFilePrefix(path)
    const absolutePath = joinPath(root, rawPath)

    isSaving = true

    try {
      const content = de.getModifiedEditor().getValue()
      await platform.writeFile(absolutePath, content)

      // Update the tab's diffData.after to reflect saved content
      const tab = editorCtx.getTab(path)
      if (tab?.diffData) {
        editorCtx.setTabDiffData(path, { ...tab.diffData, after: content })
      }

      editorCtx.setTabDirty(path, false)
      editorCtx.setTabExternalChanges(path, false)
      setExternalChange(false)
    } catch (err) {
      console.error("Failed to save file:", err)
    } finally {
      setTimeout(() => {
        isSaving = false
      }, 1000)
    }
  }

  // Function to update Monaco theme from current CSS variables
  const updateMonacoTheme = () => {
    const ed = editor()
    if (ed) {
      defineOpenCodeTheme()
      monaco.editor.setTheme("opencode")
    }
  }

  // Update theme when app theme changes (for committed theme changes)
  createEffect(() => {
    // Track all theme-related signals to trigger updates
    theme.mode()
    theme.themeId()
    theme.colorScheme()
    const ed = editor()
    if (ed) {
      // Use setTimeout to ensure CSS variables have been updated after theme change
      setTimeout(updateMonacoTheme, 50)
    }
  })

  // Watch for theme preview changes via MutationObserver on the theme style element
  onMount(() => {
    const themeStyleEl = document.getElementById("oc-theme")
    if (themeStyleEl) {
      const observer = new MutationObserver(() => {
        // Small delay to ensure CSS is applied
        setTimeout(updateMonacoTheme, 10)
      })
      observer.observe(themeStyleEl, { childList: true, characterData: true, subtree: true })
      onCleanup(() => observer.disconnect())
    }
  })

  onCleanup(() => {
    stopAllWatchers()
    editor()?.dispose()
    diffEditor()?.dispose()
  })

  // Load file content when active tab changes or project root becomes available
  createEffect(() => {
    const filePath = editorCtx.activeTab()
    const ed = editor()
    const de = diffEditor()
    const root = projectRoot()
    const tab = filePath ? editorCtx.getTab(filePath) : undefined

    if (!filePath || !platform.readFile || !root) {
      if (ed && !filePath) {
        isSettingContent = true
        ed.setValue("")
        isSettingContent = false
      }
      if (!filePath) previousTabPath = undefined
      setIsDiffMode(false)
      return
    }

    // Check if this tab should be in diff mode
    const hasDiffData = !!tab?.diffData
    setIsDiffMode(hasDiffData)

    // Save view state of previous file (only if different from current)
    if (previousTabPath && previousTabPath !== filePath) {
      saveCurrentViewState(previousTabPath)
    }
    previousTabPath = filePath

    // Handle diff mode
    if (hasDiffData && de && tab?.diffData) {
      const lang = getLanguageFromPath(filePath)
      const isNewFile = tab.diffData.before === ""
      const isDeletedFile = tab.diffData.after === ""
      
      // Update diff editor options based on file type and settings
      de.updateOptions({
        renderSideBySide: !isNewFile && !isDeletedFile && settings.editor.diffViewMode() === "side-by-side",
        readOnly: isDeletedFile, // Deleted files are read-only
      })
      
      // Create models for diff view
      isSettingContent = true
      const originalModel = monaco.editor.createModel(tab.diffData.before, lang)
      const modifiedModel = monaco.editor.createModel(tab.diffData.after, lang)
      de.setModel({ original: originalModel, modified: modifiedModel })
      isSettingContent = false
      
      setError(null)
      setLoading(false)
      
      // Show external change prompt if this tab has pending external changes
      if (tab.hasExternalChanges) {
        setExternalChange(true)
      } else {
        setExternalChange(false)
      }
      
      // Start watching for file changes
      if (!fileWatchers.has(filePath)) {
        startWatching(filePath)
      }
      return
    }

    // Handle regular editor mode
    if (!ed) return

    // Check if we have cached content - this is synchronous and fast
    const cached = fileCache.get(filePath)
    if (cached) {
      isSettingContent = true
      ed.setValue(cached.currentContent)
      isSettingContent = false
      const model = ed.getModel()
      if (model) {
        monaco.editor.setModelLanguage(model, cached.language)
      }
      if (cached.viewState) {
        ed.restoreViewState(cached.viewState)
      }
      setError(null)
      setLoading(false)
      
      // Show external change prompt if this tab has pending external changes
      if (tab?.hasExternalChanges) {
        setExternalChange(true)
      } else {
        setExternalChange(false)
      }
    } else {
      // Load from disk asynchronously and start watching
      loadFileContent(filePath).then(() => {
        startWatching(filePath)
      })
    }
    
    // Start watching if we loaded from cache
    if (fileCache.has(filePath) && !fileWatchers.has(filePath)) {
      startWatching(filePath)
    }
  })
  
  // Update diff editor when settings change
  createEffect(() => {
    const de = diffEditor()
    const mode = settings.editor.diffViewMode()
    if (de && isDiffMode()) {
      const tab = editorCtx.getTab(editorCtx.activeTab() || "")
      const isNewFile = tab?.diffData?.before === ""
      const isDeletedFile = tab?.diffData?.after === ""
      // Only apply side-by-side for modified files
      if (!isNewFile && !isDeletedFile) {
        de.updateOptions({ renderSideBySide: mode === "side-by-side" })
      }
    }
  })

  return (
    <div class={`flex flex-col h-full bg-surface-base ${props.class ?? ""}`}>
      {/* Tab bar */}
      <Show when={editorCtx.tabs.length > 0}>
        <div class="flex items-center border-b border-border-base bg-background-stronger overflow-x-auto no-scrollbar">
          <For each={[...editorCtx.tabs]}>
            {(tab) => {
              const isActive = () => editorCtx.activeTab() === tab.path
              const tabPath = tab.path
              return (
                <div
                  classList={{
                    "group flex items-center gap-1.5 px-3 py-1.5 border-r border-border-base text-13-regular cursor-pointer transition-colors select-none": true,
                    "bg-surface-base text-text-strong": isActive(),
                    "bg-transparent text-text-weak hover:bg-surface-base-hover hover:text-text-base": !isActive(),
                  }}
                  onClick={() => editorCtx.setActiveTab(tabPath)}
                  title={tabPath}
                >
                  <span class="truncate max-w-[150px]">{getFilename(tabPath)}</span>
                  {/* Yellow dot for diff mode */}
                  <Show when={tab.diffData && !tab.hasExternalChanges && !tab.isDirty}>
                    <span class="w-2 h-2 rounded-full bg-yellow-500 shrink-0" title={language.t("editor.diff.indicator")} />
                  </Show>
                  <Show when={tab.hasExternalChanges}>
                    <span class="w-2 h-2 rounded-full bg-text-warning shrink-0" title={language.t("editor.externalChange.message")} />
                  </Show>
                  <Show when={tab.isDirty && !tab.hasExternalChanges}>
                    <span class="w-2 h-2 rounded-full bg-text-weak shrink-0" title={language.t("common.unsaved")} />
                  </Show>
                  <div
                    class="shrink-0 w-4 h-4 flex items-center justify-center rounded hover:bg-surface-base-active opacity-0 group-hover:opacity-100 transition-opacity"
                    onClick={(e) => handleCloseTab(e, tabPath)}
                    title="Close"
                  >
                    <Icon name="close" size="small" class="w-3 h-3" />
                  </div>
                </div>
              )
            }}
          </For>
        </div>
      </Show>

      {/* Status bar for active file */}
      <Show when={editorCtx.activeTab()}>
        <div class="px-3 py-1.5 border-b border-border-base flex items-center gap-2 text-12-regular">
          <span class="text-text-weak truncate flex-1" title={editorCtx.activeTab()}>
            {editorCtx.activeTab()}
          </span>
          <Show when={loading()}>
            <span class="text-text-weak">Loading...</span>
          </Show>
          <Show when={error()}>
            <span class="text-text-critical">{error()}</span>
          </Show>
          <Show when={externalChange() && !isDiffMode()}>
            <span class="text-text-warning">{language.t("editor.externalChange.message")}</span>
            <button class="text-text-info hover:underline" onClick={handleShowExternalDiff}>
              {language.t("editor.externalChange.viewChanges")}
            </button>
            <button class="text-text-weak hover:underline" onClick={handleKeepLocal}>
              {language.t("editor.externalChange.keep")}
            </button>
          </Show>
        </div>
      </Show>

      {/* Diff mode toolbar */}
      <Show when={isDiffMode()}>
        {(() => {
          const tab = editorCtx.getTab(editorCtx.activeTab() || "")
          const isNewFile = () => tab?.diffData?.before === ""
          const isDeletedFile = () => tab?.diffData?.after === ""
          const isModifiedFile = () => !isNewFile() && !isDeletedFile()
          const isExternalDiff = () => showExternalDiff()
          
          return (
            <div class="px-3 py-1.5 border-b border-border-base flex items-center gap-2 bg-surface-base">
              <span class="text-12-medium text-text-weak">{language.t("editor.diff.title")}</span>
              <Show when={isExternalDiff()}>
                <span class="text-12-regular text-text-warning">{language.t("editor.externalChange.comparing")}</span>
              </Show>
              <Show when={!isExternalDiff() && isNewFile()}>
                <span class="text-12-regular text-green-500">{language.t("editor.diff.newFile")}</span>
              </Show>
              <Show when={!isExternalDiff() && isDeletedFile()}>
                <span class="text-12-regular text-red-500">{language.t("editor.diff.deletedFile")}</span>
              </Show>
              <div class="flex-1" />
              
              {/* External diff mode: Accept/Reject buttons */}
              <Show when={isExternalDiff()}>
                <Button size="small" variant="primary" onClick={handleAcceptExternalChanges}>
                  {language.t("editor.externalChange.accept")}
                </Button>
                <Button size="small" variant="ghost" onClick={handleRejectExternalChanges}>
                  {language.t("editor.externalChange.reject")}
                </Button>
              </Show>
              
              {/* Review panel diff mode */}
              <Show when={!isExternalDiff()}>
                {/* Restore button for deleted files */}
                <Show when={isDeletedFile()}>
                  <Button size="small" variant="secondary" onClick={handleDiffRestore}>
                    {language.t("editor.diff.restoreButton")}
                  </Button>
                </Show>
                
                {/* Revert button for modified files (not new files) */}
                <Show when={isModifiedFile()}>
                  <Button size="small" variant="ghost" onClick={handleDiffRevert}>
                    {language.t("editor.diff.revertButton")}
                  </Button>
                </Show>
                
                {/* Exit diff mode button */}
                <Button size="small" variant="ghost" onClick={handleExitDiffMode}>
                  {language.t("editor.diff.exitButton")}
                </Button>
              </Show>
            </div>
          )
        })()}
      </Show>

      {/* Regular editor container - hidden in diff mode */}
      <div 
        ref={regularContainerRef} 
        class="flex-1 min-h-0" 
        classList={{ "hidden": isDiffMode() }}
      />
      
      {/* Diff editor container - hidden in regular mode */}
      <div 
        ref={diffContainerRef} 
        class="flex-1 min-h-0" 
        classList={{ "hidden": !isDiffMode() }}
      />

      {/* Empty state */}
      <Show when={!editorCtx.tabs.length}>
        <div class="absolute inset-0 flex items-center justify-center text-text-weak text-13-regular">
          {language.t("editor.empty")}
        </div>
      </Show>
    </div>
  )
}
