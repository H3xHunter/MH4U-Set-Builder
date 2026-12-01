import type { SkillRow } from './skills'

export interface Resistances {
  fire: number
  water: number
  thunder: number
  ice: number
  dragon: number
}
export type Element = keyof Resistances

/**
 * Skill effects on element resistance, `in-game` values, confirmed from the game.
 * Keyed by skill tree id (the converter keeps the source ids); the real-data test checks ids, names and thresholds.
 * The Defense skill lives in the buff registry (buffRegistry.ts) with the other defense buffs.
 * Everything else (Def Lock, Status Res, Blight Res and so on) is deliberately NOT modeled.
 */
export const RESISTANCE_TREES: Readonly<Record<Element, { id: number; name: string }>> = {
  fire: { id: 85, name: 'Fire Res' },
  water: { id: 86, name: 'Water Res' },
  thunder: { id: 87, name: 'ThunderRes' },
  ice: { id: 88, name: 'Ice Res' },
  dragon: { id: 89, name: 'Dragon Res' },
}

/**
 * Element Res skills: the active TIER gives the resistance, not the skill points (threshold -> resistance).
 * Points past a skill's top tier add nothing: a skill has a ceiling, so extra points are wasted.
 */
export const RESISTANCE_BY_THRESHOLD: Readonly<Record<number, number>> = {
  10: 15,
  15: 20,
  [-10]: -20,
}

export interface EffectIssue {
  treeId: number
  /** The active tier's threshold that has no entry in the table. */
  threshold: number
}

export interface SkillEffects {
  resistances: Resistances
  issues: EffectIssue[]
}

const ELEMENTS = Object.keys(RESISTANCE_TREES) as Element[]

/** Uses each skill's total tier (armor + charm + decorations + Torso Up), the one the skill bars show. Never throws. */
export function skillEffects(rows: readonly SkillRow[]): SkillEffects {
  const out: SkillEffects = { resistances: { fire: 0, water: 0, thunder: 0, ice: 0, dragon: 0 }, issues: [] }
  for (const row of rows) {
    const tier = row.totalTier
    if (!tier) continue
    const element = ELEMENTS.find((e) => RESISTANCE_TREES[e].id === row.treeId)
    if (!element) continue
    const value = RESISTANCE_BY_THRESHOLD[tier.points]
    if (value === undefined) out.issues.push({ treeId: row.treeId, threshold: tier.points })
    else out.resistances[element] += value
  }
  return out
}
