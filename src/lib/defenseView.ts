import type { DerivedBuild } from '@/state/derive'
import type { BuildState } from '@/state/build'

import type { DefenseResult } from './damage'
import { formatFactor } from './damageView'
import { formatSigned } from './skillBar'

export { formatSigned }

/**
 * Damage taken = 80 / (80 + defense); reduction = 1 - taken. Formula taken from in-game knowledge and NOT verified (`assumption`).
 * Returns a fraction, or null when 80 + defense <= 0 (the formula breaks down there).
 */
export function damageReduction(defense: number): number | null {
  const denominator = 80 + defense
  return denominator <= 0 ? null : 1 - 80 / denominator
}

/** Fraction of damage that still gets through: 80 / (80 + defense). Same formula and caveat as damageReduction. */
export function damageTaken(defense: number): number | null {
  const reduction = damageReduction(defense)
  return reduction === null ? null : 1 - reduction
}

export const FORMULA_TEXT = 'Damage taken = 80 / (80 + defense); reduction = 1 - taken'

export const formatPercent = (fraction: number, digits = 1): string => `${(fraction * 100).toFixed(digits)}%`

/**
 * Defense with up to one decimal; an exact integer shows without ".0". In-game rounding of a fractional defense is
 * unverified, so the number is shown as calculated.
 */
export function formatDefense(n: number): string {
  const r = Math.round(n * 10) / 10
  return Number.isInteger(r) ? String(r) : r.toFixed(1)
}

/**
 * The parts of the defense total, neutral parts omitted: armor, weapon bonus, then the buffs
 * ("Armor 38 · Weapon +20 · Percent buffs ×1.30 · Flat buffs +50 · Song ×1.20").
 */
export function breakdownParts(v: Pick<DefenseView, 'armor' | 'weaponBonus' | 'percentFactor' | 'flatTotal' | 'songFactor'>): string[] {
  const parts = []
  if (v.armor !== 0) parts.push(`Armor ${formatDefense(v.armor)}`)
  if (v.weaponBonus !== 0) parts.push(`Weapon ${formatSigned(v.weaponBonus)}`)
  if (parts.length === 0) parts.push('Armor 0')
  if (v.percentFactor !== 1) parts.push(`Percent buffs ×${formatFactor(v.percentFactor)}`)
  if (v.flatTotal !== 0) parts.push(`Flat buffs ${formatSigned(v.flatTotal)}`)
  if (v.songFactor !== 1) parts.push(`Song ×${formatFactor(v.songFactor)}`)
  return parts
}

export const RESISTANCE_KEYS = [
  { key: 'fire', label: 'Fire', name: 'Fire' },
  { key: 'water', label: 'Water', name: 'Water' },
  { key: 'thunder', label: 'Thun.', name: 'Thunder' },
  { key: 'ice', label: 'Ice', name: 'Ice' },
  { key: 'dragon', label: 'Dragon', name: 'Dragon' },
] as const

export interface DefenseView {
  /** (armor + weapon bonus) * percent buffs + flat buffs, times the song factor (see calculateDefense). */
  total: number
  armor: number
  weaponBonus: number
  percentFactor: number
  flatTotal: number
  songFactor: number
  /** False when nothing is equipped (no armor, no weapon bonus): the UI shows "-". */
  hasAnything: boolean
  /** Pieces that fell back to normal defense because the data has no max defense (only meaningful at max level). */
  fallbackCount: number
  reduction: number | null
  /** 1 - reduction; shown in parentheses next to it. */
  taken: number | null
  /** Armor plus the element Res skills (tier-based; the values need an in-game check, see skillEffects.ts). */
  resist: { key: (typeof RESISTANCE_KEYS)[number]['key']; label: string; name: string; value: number }[]
}

export function defenseView(derived: DerivedBuild, armorLevel: BuildState['armorLevel'], defense: DefenseResult): DefenseView {
  // Items alone (Armorcharm and Armortalon are on by default) do not make an empty build "have" defense.
  const hasAnything =
    Object.keys(derived.skillInput.pieces).length > 0 ||
    derived.weaponDefenseBonus !== 0 ||
    defense.fromSkills ||
    Object.values(derived.skillResistances).some((v) => v !== 0)
  return {
    total: defense.total,
    armor: derived.armorDefense,
    weaponBonus: derived.weaponDefenseBonus,
    percentFactor: defense.percentFactor,
    flatTotal: defense.flatTotal,
    songFactor: defense.songFactor,
    hasAnything,
    fallbackCount: armorLevel === 'max' ? derived.maxDefenseFallbackCount : 0,
    reduction: hasAnything ? damageReduction(defense.total) : null,
    taken: hasAnything ? damageTaken(defense.total) : null,
    resist: RESISTANCE_KEYS.map((r) => ({ ...r, value: derived.totalResistances[r.key] })),
  }
}
