/**
 * A backdrop click closes a dialog only when the press and the click both landed on the dialog element itself.
 * A drag that starts inside the panel (selecting text) and ends outside produces a click on the dialog too; that must not close it.
 */
export const isBackdropClose = (down: EventTarget | null, click: EventTarget | null, dialog: EventTarget): boolean =>
  down === dialog && click === dialog

/**
 * React runs a native dialog's `close` and `cancel` handlers for events of a dialog nested inside it, because those events
 * bubble through the React tree (not the DOM). A dialog acts on them only when they are its own.
 */
export const isOwnDialogEvent = (e: { target: unknown; currentTarget: unknown }): boolean => e.target === e.currentTarget
