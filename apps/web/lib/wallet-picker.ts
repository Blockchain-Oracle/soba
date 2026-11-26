/**
 * The wallet picker (Reown AppKit) draws itself in its own element on the
 * page body, outside any panel. To a panel, every click in the picker is a
 * click outside it, which closes the panel halfway through connecting. These
 * handlers, spread on a Radix Sheet, Dialog or Drawer content, ignore exactly
 * those clicks and focus moves; a real click outside still closes the panel.
 */

const PICKER = 'w3m-modal, appkit-modal'

/** True when an outside event came from the wallet picker. */
export function fromWalletPicker(event: { target: EventTarget | null }): boolean {
  const el = event.target as Element | null
  return typeof el?.closest === 'function' && el.closest(PICKER) !== null
}

const keep = (event: { target: EventTarget | null; preventDefault: () => void }) => {
  if (fromWalletPicker(event)) event.preventDefault()
}

/** Whether the picker is open: set by the wallet provider, so panels never load AppKit themselves. */
let pickerOpen: () => boolean = () => false
export function setWalletPickerOpenCheck(check: () => boolean): void {
  pickerOpen = check
}

export const keepOpenForWalletPicker = {
  onPointerDownOutside: keep,
  onInteractOutside: keep,
  onFocusOutside: keep,
  // Escape closes the picker only, not the panel under it.
  onEscapeKeyDown: (event: { preventDefault: () => void }) => {
    if (pickerOpen()) event.preventDefault()
  },
}
