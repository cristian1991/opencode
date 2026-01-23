import { createEffect, createMemo, createSignal, createResource, For, Show } from "solid-js"
import { useParams } from "@solidjs/router"
import { base64Decode } from "@opencode-ai/util/encode"
import { Icon } from "@opencode-ai/ui/icon"
import { FileIcon } from "@opencode-ai/ui/file-icon"
import { usePlatform } from "@/context/platform"

export type FileExplorerItem = {
  name: string
  path: string
  isDirectory: boolean
  expanded: boolean
  children: FileExplorerItem[]
}

export function ExplorerPanel(props: { onFileOpen: (path: string) => void; class?: string; projectDir?: string }) {
  const params = useParams()
  const platform = usePlatform()
  const [tree, setTree] = createSignal<FileExplorerItem[]>([])

  const projectRoot = createMemo(() => {
    const dir = props.projectDir || params.dir
    if (!dir) return null
    return props.projectDir || base64Decode(dir)
  })

  const [treeResource] = createResource(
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
      if (platform.readDirectory) {
        try {
          const entries = await platform.readDirectory(item.path)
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
                if (node.path === item.path) {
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
  }

  function handleItemClick(item: FileExplorerItem) {
    if (item.isDirectory) {
      toggleExpand(item)
    } else {
      props.onFileOpen(item.path)
    }
  }

  function TreeNode(props: {
    item: FileExplorerItem
    level: number
    onToggle: (item: FileExplorerItem) => void
    onClick: (item: FileExplorerItem) => void
  }) {
    const paddingLeft = () => `${props.level * 12 + 8}px`

    return (
      <div class="w-full">
        <div
          class="flex items-center py-0.5 px-2 cursor-pointer hover:bg-surface-weak rounded-sm text-13-regular"
          style={{ "padding-left": paddingLeft() }}
          onClick={() => {
            if (props.item.isDirectory) {
              props.onToggle(props.item)
            } else {
              props.onClick(props.item)
            }
          }}
        >
          <Show when={props.item.isDirectory}>
            <Icon
              name={props.item.expanded ? "chevron-down" : "chevron-right"}
              size="small"
              class="mr-1 text-text-weak flex-shrink-0"
            />
          </Show>
          <Show when={!props.item.isDirectory}>
            <div class="w-4 h-4 mr-1 flex-shrink-0" />
          </Show>
          <FileIcon
            node={{
              path: props.item.path,
              type: props.item.isDirectory ? "directory" : "file",
            }}
            expanded={props.item.expanded}
            class="w-4 h-4 mr-2 flex-shrink-0"
          />
          <span class="text-text-strong truncate flex-1">{props.item.name}</span>
        </div>
        <Show when={props.item.expanded && props.item.children.length > 0}>
          <For each={props.item.children}>
            {(child) => (
              <TreeNode item={child} level={props.level + 1} onToggle={props.onToggle} onClick={props.onClick} />
            )}
          </For>
        </Show>
      </div>
    )
  }

  return (
    <div class={`flex flex-col h-full min-h-0 ${props.class ?? ""}`}>
      <div class="flex-1 min-h-0 overflow-y-auto overflow-x-hidden">
        <Show
          when={treeResource.loading}
          fallback={
            <Show
              when={tree().length === 0}
              fallback={
                <div class="py-1">
                  <For each={tree()}>
                    {(item) => <TreeNode item={item} level={0} onToggle={toggleExpand} onClick={handleItemClick} />}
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
    </div>
  )
}
