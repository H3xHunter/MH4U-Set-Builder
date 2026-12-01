import { describe, expect, it } from 'vitest'
import { isBackdropClose, isOwnDialogEvent } from './backdrop'

describe('isBackdropClose', () => {
  const dialog = new EventTarget()
  const panel = new EventTarget()
  it('press and click on the dialog closes', () => expect(isBackdropClose(dialog, dialog, dialog)).toBe(true))
  it('press inside the panel, release on the dialog does not close', () => expect(isBackdropClose(panel, dialog, dialog)).toBe(false))
  it('press on the dialog, release inside the panel does not close', () => expect(isBackdropClose(dialog, panel, dialog)).toBe(false))
  it('a click with no press (keyboard activation, script) does not close', () => expect(isBackdropClose(null, dialog, dialog)).toBe(false))
})

describe('isOwnDialogEvent', () => {
  const dialog = {}
  const child = {}
  it('is true only when the event target is the dialog itself', () => {
    expect(isOwnDialogEvent({ target: dialog, currentTarget: dialog })).toBe(true)
  })
  it('is false for an event that bubbled from a nested dialog or child', () => {
    expect(isOwnDialogEvent({ target: child, currentTarget: dialog })).toBe(false)
  })
})
