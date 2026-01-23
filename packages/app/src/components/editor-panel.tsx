import { createEffect, createSignal, onCleanup, onMount, Show, type Accessor } from "solid-js"
import * as monaco from "monaco-editor"
import editorWorker from "monaco-editor/esm/vs/editor/editor.worker?worker"
import jsonWorker from "monaco-editor/esm/vs/language/json/json.worker?worker"
import cssWorker from "monaco-editor/esm/vs/language/css/css.worker?worker"
import htmlWorker from "monaco-editor/esm/vs/language/html/html.worker?worker"
import tsWorker from "monaco-editor/esm/vs/language/typescript/ts.worker?worker"
import { usePlatform } from "@/context/platform"
import { useSettings } from "@/context/settings"
import { useTheme } from "@opencode-ai/ui/theme"
import { getFilename } from "@opencode-ai/util/path"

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
  // If already hex, return as-is
  if (color.startsWith("#")) return color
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
    ts: "typescript",
    tsx: "typescript",
    js: "javascript",
    jsx: "javascript",
    json: "json",
    html: "html",
    htm: "html",
    css: "css",
    scss: "scss",
    less: "less",
    md: "markdown",
    py: "python",
    rs: "rust",
    go: "go",
    java: "java",
    c: "c",
    cpp: "cpp",
    h: "c",
    hpp: "cpp",
    cs: "csharp",
    rb: "ruby",
    php: "php",
    swift: "swift",
    kt: "kotlin",
    scala: "scala",
    sh: "shell",
    bash: "shell",
    zsh: "shell",
    yaml: "yaml",
    yml: "yaml",
    toml: "ini",
    xml: "xml",
    sql: "sql",
    graphql: "graphql",
  }
  return languageMap[ext] || "plaintext"
}

export function EditorPanel(props: { filePath: Accessor<string | undefined>; class?: string }) {
  const platform = usePlatform()
  const settings = useSettings()
  const theme = useTheme()
  let containerRef: HTMLDivElement | undefined
  const [editor, setEditor] = createSignal<monaco.editor.IStandaloneCodeEditor | undefined>(undefined)
  let pollInterval: ReturnType<typeof setInterval> | undefined
  let lastKnownContent: string = ""
  const [loading, setLoading] = createSignal(false)
  const [error, setError] = createSignal<string | null>(null)
  const [isDirty, setIsDirty] = createSignal(false)
  const [currentPath, setCurrentPath] = createSignal<string | null>(null)
  const [externalChange, setExternalChange] = createSignal(false)

  // Initialize Monaco theme based on app color scheme
  const initMonacoTheme = () => {
    defineOpenCodeTheme()
    return "opencode"
  }

  const loadFileContent = async (filePath: string, isReload: boolean = false) => {
    const ed = editor()
    if (!platform.readFile || !ed) return

    if (!isReload) {
      setLoading(true)
      setError(null)
      setIsDirty(false)
    }
    setCurrentPath(filePath)

    try {
      const fileContent = await platform.readFile(filePath)

      // Only update if content actually changed
      if (fileContent !== lastKnownContent) {
        lastKnownContent = fileContent

        // If this is a reload and file is dirty, show warning
        if (isReload && isDirty()) {
          setExternalChange(true)
          return
        }

        // Save cursor position
        const position = ed.getPosition()
        const scrollTop = ed.getScrollTop()

        ed.setValue(fileContent)
        setIsDirty(false)
        setExternalChange(false)

        // Restore cursor position
        if (position) ed.setPosition(position)
        ed.setScrollTop(scrollTop)

        // Set language based on file extension
        if (!isReload) {
          const language = getLanguageFromPath(filePath)
          const model = ed.getModel()
          if (model) {
            monaco.editor.setModelLanguage(model, language)
          }
        }
      }
    } catch (err) {
      if (!isReload) {
        setError(err instanceof Error ? err.message : "Failed to load file")
        ed.setValue("")
      }
    } finally {
      if (!isReload) {
        setLoading(false)
      }
    }
  }

  // Poll for file changes
  const startPolling = (filePath: string) => {
    stopPolling()
    const interval = settings.editor.pollInterval()
    if (interval <= 0) return // Polling disabled
    pollInterval = setInterval(async () => {
      if (!isDirty()) {
        await loadFileContent(filePath, true)
      }
    }, interval)
  }

  const stopPolling = () => {
    if (pollInterval) {
      clearInterval(pollInterval)
      pollInterval = undefined
    }
  }

  const reloadFromDisk = async () => {
    const path = currentPath()
    if (path) {
      setIsDirty(false)
      setExternalChange(false)
      await loadFileContent(path, false)
    }
  }

  onMount(() => {
    if (!containerRef) return

    const ed = monaco.editor.create(containerRef, {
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

    // Track changes
    ed.onDidChangeModelContent(() => {
      setIsDirty(true)
      // Update lastKnownContent to current editor content so we don't trigger false external changes
      lastKnownContent = ed.getValue()
    })

    // Save on Ctrl+S / Cmd+S
    ed.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, async () => {
      if (!platform.writeFile) return
      const path = currentPath()
      if (!path) return

      try {
        const content = ed.getValue()
        await platform.writeFile(path, content)
        lastKnownContent = content
        setIsDirty(false)
        setExternalChange(false)
      } catch (err) {
        console.error("Failed to save file:", err)
      }
    })

    // Set the editor signal - this triggers reactive effects
    setEditor(ed)
  })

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
    stopPolling()
    editor()?.dispose()
  })

  // Load file content when filePath changes
  createEffect(async () => {
    const filePath = props.filePath()
    const ed = editor()
    if (!filePath || !platform.readFile || !ed) {
      if (ed) ed.setValue("")
      setCurrentPath(null)
      lastKnownContent = ""
      stopPolling()
      return
    }

    await loadFileContent(filePath)
    startPolling(filePath)
  })

  return (
    <div class={`flex flex-col h-full bg-surface-base ${props.class ?? ""}`}>
      <Show when={props.filePath()}>
        <div class="px-4 py-2 border-b border-border-base flex items-center gap-2">
          <span class="text-13-semibold text-text-strong">{getFilename(props.filePath()!)}</span>
          <Show when={isDirty()}>
            <span class="text-11-regular text-text-weak">• Modified</span>
          </Show>
          <Show when={loading()}>
            <span class="text-11-regular text-text-weak">Loading...</span>
          </Show>
          <Show when={error()}>
            <span class="text-11-regular text-text-critical">{error()}</span>
          </Show>
          <div class="flex-1" />
          <Show when={externalChange()}>
            <span class="text-11-regular text-text-warning">File changed on disk</span>
            <button class="text-11-medium text-text-info hover:underline" onClick={reloadFromDisk}>
              Reload
            </button>
          </Show>
        </div>
      </Show>
      <div ref={containerRef} class="flex-1 min-h-0" />
      <Show when={!props.filePath()}>
        <div class="absolute inset-0 flex items-center justify-center text-text-weak text-13-regular">
          Select a file to edit
        </div>
      </Show>
    </div>
  )
}
