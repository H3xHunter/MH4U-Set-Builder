import { useCallback, useMemo, useState } from 'react'
import {
  addItem,
  chooseSharpness,
  computeDamage,
  INITIAL_CONTROLS,
  removeItem,
  resetToggles,
  setToggle,
  type DamageView,
} from './damageControls'
import type { useBuild } from './useBuild'

/** What the damage and buffs cards need: the computed view plus the ways to change the controls. */
export type DamageState = DamageView & {
  setToggle: (id: string, on: boolean) => void
  reset: () => void
  chooseColor: (color: number) => void
  addItem: (id: string) => void
  removeItem: (id: string) => void
}

/** The damage result of the build plus its controls. The toggle overrides and added items start from the saved build (see useAutosave); the sharpness color does not. */
export function useDamageControls(b: ReturnType<typeof useBuild>): DamageState {
  const [controls, setControls] = useState(() => b.restoredControls ?? INITIAL_CONTROLS)
  const view = useMemo(() => computeDamage(b.derived, b.ctx.data.skills, controls, b.ctx.data.horn), [b.derived, b.ctx.data.skills, b.ctx.data.horn, controls])
  if (view.controls !== controls) setControls(view.controls)
  const weaponId = view.weapon?.id
  return {
    ...view,
    setToggle: useCallback((id: string, on: boolean) => setControls((c) => setToggle(c, id, on)), []),
    addItem: useCallback((id: string) => setControls((c) => addItem(c, id)), []),
    removeItem: useCallback((id: string) => setControls((c) => removeItem(c, id)), []),
    reset: useCallback(() => setControls(resetToggles), []),
    chooseColor: useCallback((color: number) => weaponId !== undefined && setControls((c) => chooseSharpness(c, weaponId, color)), [weaponId]),
  }
}
