/* FORK: Confirmation dialog for reverting/discarding changes
 * - Used when reverting AI changes in diff mode
 * - Used when discarding local edits to reload from disk
 * - Has "Don't show again" checkbox that updates confirmRevert setting
 */
import { Component, createSignal } from "solid-js"
import { useDialog } from "@opencode-ai/ui/context/dialog"
import { Dialog } from "@opencode-ai/ui/dialog"
import { Button } from "@opencode-ai/ui/button"
import { useLanguage } from "@/context/language"
import { useSettings } from "@/context/settings"

export interface DialogConfirmRevertProps {
  variant: "revert" | "reload"
  onConfirm: () => void
  onCancel: () => void
}

export const DialogConfirmRevert: Component<DialogConfirmRevertProps> = (props) => {
  const dialog = useDialog()
  const language = useLanguage()
  const settings = useSettings()
  const [dontShowAgain, setDontShowAgain] = createSignal(false)

  const title = () => props.variant === "revert" 
    ? language.t("editor.revert.confirm.title")
    : language.t("editor.reload.confirm.title")
    
  const message = () => props.variant === "revert"
    ? language.t("editor.revert.confirm.message")
    : language.t("editor.reload.confirm.message")
    
  const buttonLabel = () => props.variant === "revert"
    ? language.t("editor.revert.confirm.button")
    : language.t("editor.reload.confirm.button")

  const handleConfirm = () => {
    if (dontShowAgain()) {
      settings.editor.setConfirmRevert(false)
    }
    dialog.close()
    props.onConfirm()
  }

  const handleCancel = () => {
    dialog.close()
    props.onCancel()
  }

  return (
    <Dialog title={title()}>
      <div class="flex flex-col gap-4 p-4">
        <p class="text-14-regular text-text-base">{message()}</p>
        <label class="flex items-center gap-2 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={dontShowAgain()}
            onChange={(e) => setDontShowAgain(e.currentTarget.checked)}
            class="w-4 h-4 rounded border-border-base bg-surface-base accent-text-info cursor-pointer"
          />
          <span class="text-13-regular text-text-weak">
            {language.t("editor.discard.confirm.dontShowAgain")}
          </span>
        </label>
        <div class="flex justify-end gap-2">
          <Button variant="ghost" onClick={handleCancel}>
            {language.t("common.cancel")}
          </Button>
          <Button variant="primary" onClick={handleConfirm}>
            {buttonLabel()}
          </Button>
        </div>
      </div>
    </Dialog>
  )
}
