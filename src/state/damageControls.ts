import type { HornSong, SkillTree } from '@/data/types'
import { BUFFS } from '@/lib/buffRegistry'
import { activeKinsect, defaultToggles, listToggles, overriddenBuffs, type Registry } from '@/lib/damage'
import { deriveDamage, deriveDefense, skillTotals } from './damage'
import type { DerivedBuild } from './derive'

/*
 * Damage controls: toggle overrides over the registry defaults, and the chosen sharpness color.
 * Pure functions on a plain object; the overrides and the added list are saved with the build by persistBuild.ts (by buff id); the sharpness color is not.
 */
export interface DamageControls {
  /** Only the ids whose state differs from the registry default. */
  overrides: Readonly<Record<string, boolean>>
  /** The color chosen for one weapon; it belongs to that weapon only. */
  sharpness: { weaponId: number; color: number } | null
  /** The consumables the player added (ids, no duplicates); an added one shows as a chip with a remove button. */
  added: readonly string[]
}

export const INITIAL_CONTROLS: DamageControls = { overrides: {}, sharpness: null, added: [] }

/** The consumable buffs of a registry (the ones the "Add item" selector offers). */
export const consumablesOf = (registry: Registry = BUFFS) => registry.filter((b) => b.consumable)

/**
 * For an id list that may come from storage (untrusted): only known consumable ids, no duplicates, at most as many as there are
 * consumables; anything else is dropped. Never throws.
 */
export function parseAddedItems(raw: unknown, registry: Registry = BUFFS): string[] {
  const known = new Set(consumablesOf(registry).map((b) => b.id))
  const out: string[] = []
  try {
    if (!Array.isArray(raw)) return out
    for (const id of raw.slice(0, known.size * 2)) {
      if (typeof id === 'string' && known.has(id) && !out.includes(id) && out.length < known.size) out.push(id)
    }
  } catch {
    // A hostile array (a throwing getter or proxy) gives what was read so far.
  }
  return out
}

/** Add a consumable and switch it on. An unknown id, a duplicate, or a full list changes nothing. */
export function addItem(c: DamageControls, id: string, registry: Registry = BUFFS): DamageControls {
  const known = consumablesOf(registry)
  if (!known.some((b) => b.id === id) || c.added.includes(id) || c.added.length >= known.length) return c
  return { ...setToggle(c, id, true, registry), added: [...c.added, id] }
}

/** Remove an added consumable and its toggle. An id that is not added changes nothing. */
export function removeItem(c: DamageControls, id: string, registry: Registry = BUFFS): DamageControls {
  if (!c.added.includes(id)) return c
  return { ...setToggle(c, id, false, registry), added: c.added.filter((x) => x !== id) }
}

/** The full toggle map: registry defaults with the overrides on top. */
export const resolveToggles = (c: DamageControls, registry: Registry = BUFFS): Record<string, boolean> => ({
  ...defaultToggles(registry),
  ...c.overrides,
})

export function setToggle(c: DamageControls, id: string, on: boolean, registry: Registry = BUFFS): DamageControls {
  const defaults = defaultToggles(registry)
  if (!Object.hasOwn(defaults, id)) return c
  const overrides = { ...c.overrides }
  if (on === defaults[id]) delete overrides[id]
  else overrides[id] = on
  return { ...c, overrides }
}

/** "Reset buffs": every toggle back to its default. The chosen sharpness color stays. */
export const resetToggles = (c: DamageControls): DamageControls => ({ ...c, overrides: {} })

export const chooseSharpness = (c: DamageControls, weaponId: number, color: number): DamageControls => ({ ...c, sharpness: { weaponId, color } })
export const clearSharpness = (c: DamageControls): DamageControls => ({ ...c, sharpness: null })

/** The color to pass to the calculation: the chosen one, only while the same weapon is equipped. */
export const sharpnessFor = (c: DamageControls, weaponId: number | null): number | undefined =>
  c.sharpness && c.sharpness.weaponId === weaponId ? c.sharpness.color : undefined

/**
 * Everything the damage and buffs cards show for the current build and controls. `controls` is the controls to keep:
 * the chosen sharpness color is cleared when the equipped weapon is no longer the one it was chosen for (including no
 * weapon), and when the active bar no longer has it (Handicraft switched off, say), so the top color is used for good.
 * Toggle overrides are kept.
 */
export function computeDamage(d: DerivedBuild, trees: readonly SkillTree[], controls: DamageControls, horn: readonly HornSong[] = []) {
  const weapon = d.weapon
  const toggles = resolveToggles(controls)
  const color = sharpnessFor(controls, weapon?.id ?? null)
  const result = deriveDamage(d, toggles, color, horn)
  const totals = skillTotals(d.skills)
  const chosen = controls.sharpness
  const stale =
    chosen !== null && (chosen.weaponId !== (weapon?.id ?? null) || (result?.ok === true && result.sharpness.selected !== chosen.color))
  return {
    weapon,
    result,
    /** Ids of the buffs an exclusive set overwrites (still toggleable, but they apply nothing). */
    overridden: weapon ? overriddenBuffs({ weapon, skills: totals, toggles, sharpnessColor: color, horn }) : [],
    defense: deriveDefense(d, toggles, horn),
    groups: listToggles(weapon, totals, undefined, trees, horn),
    toggles,
    /** The horn.json rows, for the song card of the equipped horn's notes. */
    horn,
    kinsect: activeKinsect(weapon, totals, toggles),
    sharpnessColor: color,
    controls: stale ? clearSharpness(controls) : controls,
  }
}
export type DamageView = ReturnType<typeof computeDamage>
