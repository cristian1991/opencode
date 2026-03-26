/* FORK: Custom review panel wrapper for editor layout
 * - Wraps upstream SessionReview component
 * - Adds dismiss/clear/restore actions
 * - onViewFile callback to open files properly
 */
import { Show } from "solid-js"
import { SessionReview, type SessionReviewProps } from "@opencode-ai/ui/session-review"
import { Button } from "@opencode-ai/ui/button"
import { IconButton } from "@opencode-ai/ui/icon-button"
import { Tooltip } from "@opencode-ai/ui/tooltip"
import type { FileDiff, FileContent } from "@opencode-ai/sdk/v2/client"
import { useLanguage } from "@/context/language"
import { useSDK } from "@/context/sdk"
import type { DiffData } from "@/context/editor"

export interface SessionReviewEditorProps {
  diffs: FileDiff[]
  onDismissFile: (file: string) => void
  onClearAll: () => void
  onRestoreAll?: () => void
  onViewFile: (file: string, diffData?: DiffData) => void
  dismissedCount?: number
  class?: string
  classes?: SessionReviewProps["classes"]
}

export function SessionReviewEditor(props: SessionReviewEditorProps) {
  const language = useLanguage()
  const sdk = useSDK()

  const readFile = async (path: string): Promise<FileContent | undefined> => {
    return sdk.client.file
      .read({ path })
      .then((x) => x.data)
      .catch(() => undefined)
  }

  // Wrap onViewFile to extract and pass diff data
  const handleViewFile = (file: string) => {
    const diff = props.diffs.find((d) => d.file === file)
    const diffData = diff ? { before: diff.before, after: diff.after } : undefined
    props.onViewFile(file, diffData)
  }

  return (
    <SessionReview
      diffs={props.diffs}
      onViewFile={handleViewFile}
      readFile={readFile}
      class={props.class}
      classes={props.classes ?? {
        root: "pb-40",
        header: "px-4",
        container: "px-4",
      }}
      actions={
        <div class="flex items-center gap-2">
          <Show when={props.dismissedCount && props.dismissedCount > 0}>
            <Button
              size="small"
              variant="ghost"
              onClick={props.onRestoreAll}
            >
              {language.t("ui.sessionReview.restore")} ({props.dismissedCount})
            </Button>
          </Show>
          <Show when={props.diffs.length > 0}>
            <Tooltip value={language.t("ui.sessionReview.clearAll")} placement="bottom">
              <IconButton
                icon="trash"
                variant="ghost"
                onClick={props.onClearAll}
                aria-label={language.t("ui.sessionReview.clearAll")}
              />
            </Tooltip>
          </Show>
        </div>
      }
    />
  )
}
