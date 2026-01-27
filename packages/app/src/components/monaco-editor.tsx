/* FORK: Monaco editor component for file editing
 * Replaces upstream's read-only code viewer with an editable Monaco editor
 */
import { createEffect, createSignal, onCleanup, onMount, Show } from "solid-js"
import * as monaco from "monaco-editor"
import editorWorker from "monaco-editor/esm/vs/editor/editor.worker?worker"
import jsonWorker from "monaco-editor/esm/vs/language/json/json.worker?worker"
import cssWorker from "monaco-editor/esm/vs/language/css/css.worker?worker"
import htmlWorker from "monaco-editor/esm/vs/language/html/html.worker?worker"
import tsWorker from "monaco-editor/esm/vs/language/typescript/ts.worker?worker"
import { usePlatform } from "@/context/platform"
import { useTheme } from "@opencode-ai/ui/theme"
import { useLanguage } from "@/context/language"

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

// Helper to get computed CSS variable value
function getCssVar(name: string): string {
  let value = getComputedStyle(document.body).getPropertyValue(name).trim()
  if (!value) {
    value = getComputedStyle(document.documentElement).getPropertyValue(name).trim()
  }
  return value
}

// Convert any color to hex format (Monaco requires hex colors)
function toHexColor(color: string): string {
  if (!color) return ""
  if (color.startsWith("#")) return color
  const temp = document.createElement("div")
  temp.style.color = color
  document.body.appendChild(temp)
  const computed = getComputedStyle(temp).color
  document.body.removeChild(temp)
  const match = computed.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/)
  if (match) {
    const r = parseInt(match[1]).toString(16).padStart(2, "0")
    const g = parseInt(match[2]).toString(16).padStart(2, "0")
    const b = parseInt(match[3]).toString(16).padStart(2, "0")
    return `#${r}${g}${b}`
  }
  return color
}

// Define custom OpenCode theme for Monaco
function defineOpenCodeTheme() {
  const isDark = document.documentElement.dataset.colorScheme === "dark"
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
    ts: "typescript", tsx: "typescript", js: "javascript", jsx: "javascript",
    mjs: "javascript", cjs: "javascript", json: "json", jsonc: "json",
    html: "html", htm: "html", css: "css", scss: "scss", less: "less",
    md: "markdown", mdx: "markdown", py: "python", pyw: "python", pyi: "python",
    rs: "rust", go: "go", mod: "go", java: "java", kt: "kotlin", kts: "kotlin",
    scala: "scala", groovy: "groovy", gradle: "groovy", c: "c", cpp: "cpp",
    cc: "cpp", cxx: "cpp", h: "c", hpp: "cpp", hxx: "cpp", cs: "csharp",
    csx: "csharp", sln: "xml", csproj: "xml", vbproj: "xml", fsproj: "xml",
    props: "xml", targets: "xml", nuspec: "xml", resx: "xml", vb: "vb",
    fs: "fsharp", fsx: "fsharp", fsi: "fsharp", rb: "ruby", erb: "html",
    rake: "ruby", gemspec: "ruby", php: "php", swift: "swift", m: "objective-c",
    mm: "objective-c", sh: "shell", bash: "shell", zsh: "shell", fish: "shell",
    ps1: "powershell", psm1: "powershell", psd1: "powershell", bat: "bat",
    cmd: "bat", yaml: "yaml", yml: "yaml", toml: "ini", ini: "ini", conf: "ini",
    cfg: "ini", env: "ini", properties: "ini", xml: "xml", xsl: "xml",
    xslt: "xml", xsd: "xml", xaml: "xml", svg: "xml", plist: "xml", config: "xml",
    sql: "sql", graphql: "graphql", gql: "graphql", dockerfile: "dockerfile",
    lua: "lua", pl: "perl", pm: "perl", r: "r", clj: "clojure", cljs: "clojure",
    cljc: "clojure", edn: "clojure", ex: "elixir", exs: "elixir", erl: "erlang",
    hrl: "erlang", hs: "haskell", lhs: "haskell", dart: "dart", zig: "zig",
    nim: "nim", txt: "plaintext", log: "plaintext", diff: "diff", patch: "diff",
  }
  return languageMap[ext] || "plaintext"
}

export interface MonacoEditorProps {
  path: string
  content: string
  class?: string
  readOnly?: boolean
  onSave?: (content: string) => void
  onContentChange?: (content: string, isDirty: boolean) => void
}

export function MonacoEditor(props: MonacoEditorProps) {
  const platform = usePlatform()
  const theme = useTheme()
  const language = useLanguage()

  let containerRef: HTMLDivElement | undefined
  const [editor, setEditor] = createSignal<monaco.editor.IStandaloneCodeEditor | undefined>(undefined)
  const [isDirty, setIsDirty] = createSignal(false)
  const [isSaving, setIsSaving] = createSignal(false)
  
  // Track original content for dirty detection
  let originalContent = props.content
  let isSettingContent = false

  const initMonacoTheme = () => {
    defineOpenCodeTheme()
    return "opencode"
  }

  const saveFile = async () => {
    const ed = editor()
    if (!ed || props.readOnly) return

    if (props.onSave) {
      setIsSaving(true)
      try {
        const content = ed.getValue()
        await props.onSave(content)
        originalContent = content
        setIsDirty(false)
        props.onContentChange?.(content, false)
      } finally {
        setIsSaving(false)
      }
    } else if (platform.writeFile) {
      setIsSaving(true)
      try {
        const content = ed.getValue()
        await platform.writeFile(props.path, content)
        originalContent = content
        setIsDirty(false)
        props.onContentChange?.(content, false)
      } catch (err) {
        console.error("Failed to save file:", err)
      } finally {
        setIsSaving(false)
      }
    }
  }

  onMount(() => {
    if (!containerRef) return

    const ed = monaco.editor.create(containerRef, {
      value: props.content,
      language: getLanguageFromPath(props.path),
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
      readOnly: props.readOnly ?? false,
    })

    // Track changes
    ed.onDidChangeModelContent(() => {
      if (isSettingContent) return
      const currentValue = ed.getValue()
      const dirty = currentValue !== originalContent
      setIsDirty(dirty)
      props.onContentChange?.(currentValue, dirty)
    })

    // Save on Ctrl+S / Cmd+S
    ed.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, saveFile)

    setEditor(ed)
  })

  // Update content when props change
  createEffect(() => {
    const ed = editor()
    if (!ed) return

    const newContent = props.content
    if (newContent !== ed.getValue() && !isDirty()) {
      isSettingContent = true
      originalContent = newContent
      ed.setValue(newContent)
      isSettingContent = false
      setIsDirty(false)
    }

    // Update language if path changed
    const model = ed.getModel()
    if (model) {
      const newLang = getLanguageFromPath(props.path)
      if (model.getLanguageId() !== newLang) {
        monaco.editor.setModelLanguage(model, newLang)
      }
    }
  })

  // Update theme when app theme changes
  const updateMonacoTheme = () => {
    const ed = editor()
    if (ed) {
      defineOpenCodeTheme()
      monaco.editor.setTheme("opencode")
    }
  }

  createEffect(() => {
    theme.mode()
    theme.themeId()
    theme.colorScheme()
    const ed = editor()
    if (ed) {
      setTimeout(updateMonacoTheme, 50)
    }
  })

  // Watch for theme preview changes
  onMount(() => {
    const themeStyleEl = document.getElementById("oc-theme")
    if (themeStyleEl) {
      const observer = new MutationObserver(() => {
        setTimeout(updateMonacoTheme, 10)
      })
      observer.observe(themeStyleEl, { childList: true, characterData: true, subtree: true })
      onCleanup(() => observer.disconnect())
    }
  })

  onCleanup(() => {
    editor()?.dispose()
  })

  return (
    <div class={`relative flex flex-col h-full ${props.class ?? ""}`}>
      {/* Status bar */}
      <div class="shrink-0 px-3 py-1 flex items-center gap-2 text-12-regular border-b border-border-base bg-background-base">
        <Show when={isDirty()}>
          <span class="text-text-weak">{language.t("common.unsaved")}</span>
        </Show>
        <Show when={isSaving()}>
          <span class="text-text-weak">{language.t("common.saving")}...</span>
        </Show>
        <Show when={!props.readOnly && isDirty()}>
          <button 
            class="text-text-info hover:underline ml-auto"
            onClick={saveFile}
          >
            {language.t("common.save")} (Ctrl+S)
          </button>
        </Show>
      </div>
      
      {/* Editor container */}
      <div ref={containerRef} class="flex-1 min-h-0" />
    </div>
  )
}
