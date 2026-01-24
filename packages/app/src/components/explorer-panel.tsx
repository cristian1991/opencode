import { createEffect, createMemo, createSignal, createResource, For, Show } from "solid-js"
import { useParams } from "@solidjs/router"
import { base64Decode } from "@opencode-ai/util/encode"
import { Icon } from "@opencode-ai/ui/icon"
import { FileIcon } from "@opencode-ai/ui/file-icon"
import { DropdownMenu } from "@opencode-ai/ui/dropdown-menu"
import { usePlatform } from "@/context/platform"
import { useLanguage } from "@/context/language"

export type FileExplorerItem = {
  name: string
  path: string
  isDirectory: boolean
  expanded: boolean
  children: FileExplorerItem[]
}

type ClipboardState = {
  path: string
  operation: "copy" | "cut"
} | null

export function ExplorerPanel(props: { onFileOpen: (path: string) => void; class?: string; projectDir?: string }) {
  const params = useParams()
  const platform = usePlatform()
  const language = useLanguage()
  const [tree, setTree] = createSignal<FileExplorerItem[]>([])
  const [clipboard, setClipboard] = createSignal<ClipboardState>(null)
  const [renamingPath, setRenamingPath] = createSignal<string | null>(null)
  const [renameValue, setRenameValue] = createSignal("")
  const [contextMenuPosition, setContextMenuPosition] = createSignal<{ x: number; y: number } | null>(null)
  const [contextMenuItem, setContextMenuItem] = createSignal<FileExplorerItem | null>(null)
  const [showNewFileInput, setShowNewFileInput] = createSignal<{ parentPath: string; type: "file" | "directory" } | null>(null)
  const [newItemName, setNewItemName] = createSignal("")

  const projectRoot = createMemo(() => {
    const dir = props.projectDir || params.dir
    if (!dir) return null
    return props.projectDir || base64Decode(dir)
  })

  const [treeResource, { refetch }] = createResource(
    () => {
      const dir = projectRoot()
      return dir && platform.readDirectory ? { dir, platform: platform } : null
    },
    async ({ dir, platform }) => {
      if (!platform.readDirectory) {
        return []
      }
      try {
        const entries = await platform.readDirectory(dir)

        const items: FileExplorerItem[] = entries
          .sort((a, b) => {
            if (a.isDirectory && !b.isDirectory) return -1
            if (!a.isDirectory && b.isDirectory) return 1
            return a.name.localeCompare(b.name)
          })
          .map((entry) => ({
            ...entry,
            expanded: false,
            children: [],
          }))

        return items
      } catch (err) {
        console.error("Failed to load directory:", err)
        return []
      }
    },
  )

  createEffect(() => {
    const data = treeResource()
    if (data) {
      setTree(data)
    }
  })

  async function toggleExpand(item: FileExplorerItem) {
    if (!item.isDirectory) return

    if (item.expanded) {
      // Collapse: just update the expanded state
      setTree((prev) => {
        const updateNode = (nodes: FileExplorerItem[]): FileExplorerItem[] => {
          return nodes.map((node) => {
            if (node.path === item.path) {
              return { ...node, expanded: false, children: [] }
            }
            if (node.children.length > 0) {
              return { ...node, children: updateNode(node.children) }
            }
            return node
          })
        }
        return updateNode(prev)
      })
    } else {
      // Expand: load children
      await loadChildren(item.path)
    }
  }

  async function loadChildren(path: string) {
    if (platform.readDirectory) {
      try {
        const entries = await platform.readDirectory(path)
        const children: FileExplorerItem[] = entries
          .sort((a, b) => {
            if (a.isDirectory && !b.isDirectory) return -1
            if (!a.isDirectory && b.isDirectory) return 1
            return a.name.localeCompare(b.name)
          })
          .map((entry) => ({
            ...entry,
            expanded: false,
            children: [],
          }))

        setTree((prev) => {
          const updateNode = (nodes: FileExplorerItem[]): FileExplorerItem[] => {
            return nodes.map((node) => {
              if (node.path === path) {
                return { ...node, expanded: true, children }
              }
              if (node.children.length > 0) {
                return { ...node, children: updateNode(node.children) }
              }
              return node
            })
          }
          return updateNode(prev)
        })
      } catch (err) {
        console.error("Failed to load directory:", err)
      }
    }
  }

  function handleItemClick(item: FileExplorerItem) {
    if (item.isDirectory) {
      toggleExpand(item)
    }
    // Files are opened on double-click, not single click
  }

  function handleItemDoubleClick(item: FileExplorerItem) {
    if (!item.isDirectory) {
      props.onFileOpen(item.path)
    }
  }

  function handleContextMenu(e: MouseEvent, item: FileExplorerItem) {
    e.preventDefault()
    e.stopPropagation()
    setContextMenuItem(item)
    setContextMenuPosition({ x: e.clientX, y: e.clientY })
  }

  function closeContextMenu() {
    setContextMenuPosition(null)
    setContextMenuItem(null)
  }

  function getParentPath(path: string): string {
    const separator = path.includes("\\") ? "\\" : "/"
    const parts = path.split(separator)
    parts.pop()
    return parts.join(separator)
  }

  function getFileName(path: string): string {
    const separator = path.includes("\\") ? "\\" : "/"
    return path.split(separator).pop() || ""
  }

  function joinPath(base: string, name: string): string {
    const separator = base.includes("\\") ? "\\" : "/"
    return `${base}${separator}${name}`
  }

  async function handleRename(item: FileExplorerItem) {
    closeContextMenu()
    setRenamingPath(item.path)
    setRenameValue(item.name)
  }

  async function submitRename(item: FileExplorerItem) {
    const newName = renameValue().trim()
    if (!newName || newName === item.name) {
      setRenamingPath(null)
      return
    }

    if (!platform.renamePath) return

    const parentPath = getParentPath(item.path)
    const newPath = joinPath(parentPath, newName)

    try {
      await platform.renamePath(item.path, newPath)
      // Update the tree
      setTree((prev) => {
        const updateNode = (nodes: FileExplorerItem[]): FileExplorerItem[] => {
          return nodes.map((node) => {
            if (node.path === item.path) {
              return { ...node, name: newName, path: newPath }
            }
            if (node.children.length > 0) {
              return { ...node, children: updateNode(node.children) }
            }
            return node
          })
        }
        return updateNode(prev)
      })
    } catch (err) {
      console.error("Failed to rename:", err)
    }

    setRenamingPath(null)
  }

  async function handleDelete(item: FileExplorerItem) {
    closeContextMenu()
    if (!platform.deletePath) return

    const confirmed = window.confirm(`Are you sure you want to delete "${item.name}"?`)
    if (!confirmed) return

    try {
      await platform.deletePath(item.path)
      // Remove from tree
      setTree((prev) => {
        const removeNode = (nodes: FileExplorerItem[]): FileExplorerItem[] => {
          return nodes
            .filter((node) => node.path !== item.path)
            .map((node) => {
              if (node.children.length > 0) {
                return { ...node, children: removeNode(node.children) }
              }
              return node
            })
        }
        return removeNode(prev)
      })
    } catch (err) {
      console.error("Failed to delete:", err)
    }
  }

  async function handleCopy(item: FileExplorerItem) {
    closeContextMenu()
    setClipboard({ path: item.path, operation: "copy" })
  }

  async function handleCut(item: FileExplorerItem) {
    closeContextMenu()
    setClipboard({ path: item.path, operation: "cut" })
  }

  async function handlePaste(targetDir: string) {
    closeContextMenu()
    const clip = clipboard()
    if (!clip || !platform.copyPath || !platform.renamePath) return

    const fileName = getFileName(clip.path)
    const destPath = joinPath(targetDir, fileName)

    try {
      if (clip.operation === "copy") {
        await platform.copyPath(clip.path, destPath)
      } else {
        await platform.renamePath(clip.path, destPath)
        setClipboard(null)
      }
      // Refresh the target directory
      await loadChildren(targetDir)
    } catch (err) {
      console.error("Failed to paste:", err)
    }
  }

  async function handleNewFile(parentPath: string) {
    closeContextMenu()
    setShowNewFileInput({ parentPath, type: "file" })
    setNewItemName("")
  }

  async function handleNewFolder(parentPath: string) {
    closeContextMenu()
    setShowNewFileInput({ parentPath, type: "directory" })
    setNewItemName("")
  }

  async function submitNewItem() {
    const input = showNewFileInput()
    if (!input) return

    const name = newItemName().trim()
    if (!name) {
      setShowNewFileInput(null)
      return
    }

    const newPath = joinPath(input.parentPath, name)

    try {
      if (input.type === "file" && platform.createFile) {
        await platform.createFile(newPath)
      } else if (input.type === "directory" && platform.createDirectory) {
        await platform.createDirectory(newPath)
      }
      // Refresh parent directory
      await loadChildren(input.parentPath)
    } catch (err) {
      console.error("Failed to create:", err)
    }

    setShowNewFileInput(null)
  }

  function TreeNode(nodeProps: {
    item: FileExplorerItem
    level: number
    onToggle: (item: FileExplorerItem) => void
    onClick: (item: FileExplorerItem) => void
    onDoubleClick: (item: FileExplorerItem) => void
    onContextMenu: (e: MouseEvent, item: FileExplorerItem) => void
  }) {
    const paddingLeft = () => `${nodeProps.level * 12 + 8}px`
    const isRenaming = () => renamingPath() === nodeProps.item.path
    const isCut = () => clipboard()?.path === nodeProps.item.path && clipboard()?.operation === "cut"

    return (
      <div class="w-full">
        <div
          classList={{
            "flex items-center py-0.5 px-2 cursor-pointer hover:bg-surface-weak rounded-sm text-13-regular": true,
            "opacity-50": isCut(),
          }}
          style={{ "padding-left": paddingLeft() }}
          onClick={() => nodeProps.onClick(nodeProps.item)}
          onDblClick={() => nodeProps.onDoubleClick(nodeProps.item)}
          onContextMenu={(e) => nodeProps.onContextMenu(e, nodeProps.item)}
        >
          <Show when={nodeProps.item.isDirectory}>
            <Icon
              name={nodeProps.item.expanded ? "chevron-down" : "chevron-right"}
              size="small"
              class="mr-1 text-text-weak flex-shrink-0"
            />
          </Show>
          <Show when={!nodeProps.item.isDirectory}>
            <div class="w-4 h-4 mr-1 flex-shrink-0" />
          </Show>
          <FileIcon
            node={{
              path: nodeProps.item.path,
              type: nodeProps.item.isDirectory ? "directory" : "file",
            }}
            expanded={nodeProps.item.expanded}
            class="w-4 h-4 mr-2 flex-shrink-0"
          />
          <Show
            when={!isRenaming()}
            fallback={
              <input
                type="text"
                value={renameValue()}
                onInput={(e) => setRenameValue(e.currentTarget.value)}
                onBlur={() => submitRename(nodeProps.item)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault()
                    submitRename(nodeProps.item)
                  } else if (e.key === "Escape") {
                    setRenamingPath(null)
                  }
                }}
                class="flex-1 min-w-0 bg-surface-base border border-border-base rounded px-1 text-13-regular text-text-strong outline-none"
                autofocus
                onClick={(e) => e.stopPropagation()}
                onDblClick={(e) => e.stopPropagation()}
              />
            }
          >
            <span class="text-text-strong truncate flex-1">{nodeProps.item.name}</span>
          </Show>
        </div>
        <Show when={nodeProps.item.expanded && nodeProps.item.children.length > 0}>
          <For each={nodeProps.item.children}>
            {(child) => (
              <TreeNode
                item={child}
                level={nodeProps.level + 1}
                onToggle={nodeProps.onToggle}
                onClick={nodeProps.onClick}
                onDoubleClick={nodeProps.onDoubleClick}
                onContextMenu={nodeProps.onContextMenu}
              />
            )}
          </For>
        </Show>
        {/* New file/folder input */}
        <Show when={showNewFileInput()?.parentPath === nodeProps.item.path && nodeProps.item.expanded}>
          <div
            class="flex items-center py-0.5 px-2"
            style={{ "padding-left": `${(nodeProps.level + 1) * 12 + 8}px` }}
          >
            <div class="w-4 h-4 mr-1 flex-shrink-0" />
            <Icon
              name="folder"
              size="small"
              class="w-4 h-4 mr-2 flex-shrink-0 text-text-weak"
            />
            <input
              type="text"
              value={newItemName()}
              onInput={(e) => setNewItemName(e.currentTarget.value)}
              onBlur={() => submitNewItem()}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault()
                  submitNewItem()
                } else if (e.key === "Escape") {
                  setShowNewFileInput(null)
                }
              }}
              placeholder={showNewFileInput()?.type === "directory" ? "New folder" : "New file"}
              class="flex-1 min-w-0 bg-surface-base border border-border-base rounded px-1 text-13-regular text-text-strong outline-none"
              autofocus
            />
          </div>
        </Show>
      </div>
    )
  }

  // Context menu component
  function ContextMenu() {
    const item = contextMenuItem()
    const pos = contextMenuPosition()
    if (!item || !pos) return null

    const canPaste = () => {
      const clip = clipboard()
      return clip && item.isDirectory
    }

    return (
      <div
        class="fixed z-50"
        style={{ left: `${pos.x}px`, top: `${pos.y}px` }}
        onClick={(e) => e.stopPropagation()}
      >
        <div class="bg-surface-raised-base border border-border-base rounded-md shadow-lg py-1 min-w-[160px]">
          <Show when={!item.isDirectory}>
            <button
              class="w-full px-3 py-1.5 text-left text-13-regular text-text-base hover:bg-surface-weak"
              onClick={() => {
                closeContextMenu()
                props.onFileOpen(item.path)
              }}
            >
              Open
            </button>
          </Show>
          <Show when={item.isDirectory}>
            <button
              class="w-full px-3 py-1.5 text-left text-13-regular text-text-base hover:bg-surface-weak"
              onClick={() => handleNewFile(item.path)}
            >
              New File
            </button>
            <button
              class="w-full px-3 py-1.5 text-left text-13-regular text-text-base hover:bg-surface-weak"
              onClick={() => handleNewFolder(item.path)}
            >
              New Folder
            </button>
            <div class="h-px bg-border-base my-1" />
          </Show>
          <button
            class="w-full px-3 py-1.5 text-left text-13-regular text-text-base hover:bg-surface-weak"
            onClick={() => handleCopy(item)}
          >
            Copy
          </button>
          <button
            class="w-full px-3 py-1.5 text-left text-13-regular text-text-base hover:bg-surface-weak"
            onClick={() => handleCut(item)}
          >
            Cut
          </button>
          <Show when={canPaste()}>
            <button
              class="w-full px-3 py-1.5 text-left text-13-regular text-text-base hover:bg-surface-weak"
              onClick={() => handlePaste(item.path)}
            >
              Paste
            </button>
          </Show>
          <div class="h-px bg-border-base my-1" />
          <button
            class="w-full px-3 py-1.5 text-left text-13-regular text-text-base hover:bg-surface-weak"
            onClick={() => handleRename(item)}
          >
            Rename
          </button>
          <button
            class="w-full px-3 py-1.5 text-left text-13-regular text-text-critical hover:bg-surface-weak"
            onClick={() => handleDelete(item)}
          >
            Delete
          </button>
        </div>
      </div>
    )
  }

  // Close context menu when clicking outside
  function handleDocumentClick(e: MouseEvent) {
    if (contextMenuPosition()) {
      closeContextMenu()
    }
  }

  // Root context menu (for creating files/folders at root level)
  function handleRootContextMenu(e: MouseEvent) {
    const root = projectRoot()
    if (!root) return
    
    e.preventDefault()
    // Create a fake item for the root directory
    setContextMenuItem({
      name: "",
      path: root,
      isDirectory: true,
      expanded: true,
      children: [],
    })
    setContextMenuPosition({ x: e.clientX, y: e.clientY })
  }

  return (
    <div
      class={`flex flex-col h-full min-h-0 ${props.class ?? ""}`}
      onClick={handleDocumentClick}
      onContextMenu={handleRootContextMenu}
    >
      <div class="flex-1 min-h-0 overflow-y-auto overflow-x-hidden">
        <Show
          when={treeResource.loading}
          fallback={
            <Show
              when={tree().length === 0}
              fallback={
                <div class="py-1">
                  <For each={tree()}>
                    {(item) => (
                      <TreeNode
                        item={item}
                        level={0}
                        onToggle={toggleExpand}
                        onClick={handleItemClick}
                        onDoubleClick={handleItemDoubleClick}
                        onContextMenu={handleContextMenu}
                      />
                    )}
                  </For>
                </div>
              }
            >
              <div class="p-4 text-13-regular text-text-weak">No files found</div>
            </Show>
          }
        >
          <div class="p-4 text-13-regular text-text-weak">Loading...</div>
        </Show>
      </div>
      <ContextMenu />
    </div>
  )
}
