import { createSignal, createMemo, type Accessor, type Setter } from "solid-js"
import { createSimpleContext } from "@opencode-ai/ui/context"

export type EditorState = {
  filePath: Accessor<string | undefined>
  setFilePath: Setter<string | undefined>
  isOpen: Accessor<boolean>
  panelVisible: Accessor<boolean>
  close: () => void
  toggle: () => void
  show: () => void
  hide: () => void
  openFile: (path: string) => void
}

export const { use: useEditor, provider: EditorProvider } = createSimpleContext({
  name: "Editor",
  init: () => {
    const [filePath, setFilePath] = createSignal<string | undefined>()
    const [panelVisible, setPanelVisible] = createSignal(true)
    const isOpen = createMemo(() => panelVisible() && !!filePath())
    const close = () => setFilePath(undefined)
    const toggle = () => setPanelVisible((v) => !v)
    const show = () => setPanelVisible(true)
    const hide = () => setPanelVisible(false)
    const openFile = (path: string) => {
      setFilePath(path)
      setPanelVisible(true)
    }
    return { filePath, setFilePath, isOpen, panelVisible, close, toggle, show, hide, openFile }
  },
})
