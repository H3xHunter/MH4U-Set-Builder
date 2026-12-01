import type { HornSong, SkillTree, Weapon } from '@/data/types'
import { BUFF_SOURCES, BUFFS, buffAreas, EFFECT_AREA, EFFECT_TYPES, type Buff, type BuffArea, type BuffSource, type Effect, type EffectType } from './buffRegistry'
import * as T from './damageTables'
import { activeTier } from './skills'
import { hunterTypeOfClass } from './weaponClass'

/*
 * Effective raw (EFR) and effective element/status of a build. Pure; no React, no storage.
 * The numbers live in buffRegistry.ts and damageTables.ts (in-game values); this file only collects the active effects,
 * groups them and combines them by type. The order in words: raw percent, then raw flat, then the song multiplier,
 * sharpness and crit; affinity adds up on its own; each element instance takes its percent, multiplier and flat, then
 * the song and sharpness multipliers; a status instance takes its status percent and the status song; Elemental Crit and Status Crit are the
 * last multiplier of their instance kind. The full formula, the effect
 * types and the assumptions are in docs/damage-model.md.
 * Blademasters only: a gunner gets `ok: false`. Nothing here depends on motion values or monster hitzones.
 */

export type Registry = readonly Buff[]

/** Buff id -> on/off. An id that is missing uses the buff's default. */
export type DamageToggles = Readonly<Record<string, boolean>>

const MAX_TOGGLE_KEYS = 256

/** The default state of every toggleable buff of the registry. */
export const defaultToggles = (registry: Registry = BUFFS): Record<string, boolean> =>
  Object.fromEntries(registry.flatMap((b) => (b.toggle ? [[b.id, b.toggle.default]] : [])))

/** Every buff on, except any registry entry whose `toggle.default` is false. The registry is the source of truth. */
export const DEFAULT_TOGGLES: DamageToggles = defaultToggles()

/**
 * For toggles that may come from storage (untrusted): only a plain object counts; only ids of the registry with a boolean
 * value are kept (over the defaults); everything else is dropped; at most MAX_TOGGLE_KEYS keys are looked at. Never throws.
 */
export function parseToggles(raw: unknown, registry: Registry = BUFFS): Record<string, boolean> {
  const out = defaultToggles(registry)
  try {
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return out
    const proto = Object.getPrototypeOf(raw)
    if (proto !== Object.prototype && proto !== null) return out
    const known = new Set(Object.keys(out))
    for (const k of Object.keys(raw).slice(0, MAX_TOGGLE_KEYS)) {
      const v = (raw as Record<string, unknown>)[k]
      if (known.has(k) && typeof v === 'boolean') out[k] = v
    }
  } catch {
    // A hostile object (a throwing getter or proxy) leaves the defaults.
  }
  return out
}

/** Total skill points per tree id (armor + charm + decorations, Torso Up included). */
export type SkillTotals = Readonly<Record<number, number>>

export interface DamageInput {
  weapon: Weapon
  skills: SkillTotals
  toggles: DamageToggles
  /** Sharpness color 0..6; used only if it has points in the active bar, else the default (top color). */
  sharpnessColor?: number
  /** The horn_melodies rows: a horn plays the songs of the rows whose notes equal its own. Default: none, so no song is available. */
  horn?: readonly HornSong[]
}

export interface InstanceResult {
  /** 'element' (Fire, Water, Thunder, Ice, Dragon) or 'status' (Poison, Paralysis, Sleep, Blastblight). */
  kind: 'element' | 'status'
  /** Which weapon field it came from. */
  slot: 'element' | 'element2' | 'awaken'
  type: string
  shownBase: number
  /** Element: effective element damage (sharpness and songs applied). Status: buildup value (a higher value is faster buildup, not more damage). */
  effectiveShown: number
  /** Elemental Crit (element) or Status Crit (status): 1 when the skill is off, affinity is not positive or the kind does not match. Already in effectiveShown. */
  critFactor: number
}

export interface SharpnessInfo {
  bar: 'base' | 'plus'
  selectable: number[]
  selected: number
}

export type DamageResult =
  | { ok: false; reason: string; trueRaw: number | null }
  | {
      ok: true
      trueRaw: number
      /** True raw after percent and flat groups, before songs, sharpness and crit. */
      rawBeforeSong: number
      /** rawBeforeSong times the song multiplier (the "raw after buffs" the card shows). */
      rawAfterBuffs: number
      /** Percentage points, clamped to [-100, 100]. */
      affinity: number
      critFactor: number
      sharpness: SharpnessInfo
      efrTrue: number
      instances: InstanceResult[]
      /** The weapon has an awaken element that no active buff unlocks. */
      awakenLocked: boolean
      weaknessExploit: boolean
    }

export const classMultiplier = (weaponClass: string): number | null =>
  Object.hasOwn(T.CLASS_MULTIPLIERS, weaponClass) ? T.CLASS_MULTIPLIERS[weaponClass] : null

/** Attack / class multiplier, done in tenths so the division is exact; null for an unknown class. */
export function trueRaw(weapon: Pick<Weapon, 'attack' | 'class'>): number | null {
  const m = classMultiplier(weapon.class)
  return m === null ? null : (weapon.attack * 10) / Math.round(m * 10)
}

/** The tier of a skill buff that the total points reach (highest positive tier; for negative points the closest negative one). */
const tierOf = (b: Buff, skills: SkillTotals): number | null =>
  b.skill ? (activeTier(b.skill.tiers.map((points) => ({ points, name: '' })), skills[b.skill.tree] ?? 0)?.points ?? null) : null

/** What the equipped weapon allows: its class, and the song effect names its horn can play (empty for a non-horn). */
interface Gear {
  weaponClass: string | null
  songs: ReadonlySet<string>
}

/** The effect names (effect1) of the horn rows whose notes equal the weapon's note code; none for a weapon without notes. */
export function hornSongs(weapon: Pick<Weapon, 'hornNotes'> | null, horn: readonly HornSong[] = []): ReadonlySet<string> {
  const notes = weapon?.hornNotes
  return new Set(notes ? horn.filter((r) => r.notes === notes).map((r) => r.effect1) : [])
}

const gearOf = (weapon: Pick<Weapon, 'class' | 'hornNotes'> | null, horn: readonly HornSong[] = []): Gear => ({
  weaponClass: weapon?.class ?? null,
  songs: hornSongs(weapon, horn),
})

/**
 * A buff exists for this build: its class fits (a class-limited buff needs a weapon), a song buff's effect is played by
 * the horn's notes, and a skill buff's skill reaches a tier.
 */
const isAvailable = (b: Buff, gear: Gear, skills: SkillTotals): boolean =>
  (!b.classes || (gear.weaponClass !== null && b.classes.includes(gear.weaponClass))) &&
  (!b.hornEffect || gear.songs.has(b.hornEffect)) &&
  (!b.skill || tierOf(b, skills) !== null)

const toggleState = (b: Buff, toggles: DamageToggles): boolean =>
  Object.hasOwn(toggles, b.id) && typeof toggles[b.id] === 'boolean' ? toggles[b.id] : (b.toggle?.default ?? true)

export interface ToggleEntry {
  id: string
  label: string
  /** The registry's short name, when it has one. */
  short: string | null
  condition: string | null
  default: boolean
  /** The Buffs card sections the buff shows in; the same id is the same state in each. */
  areas: BuffArea[]
}

/**
 * The toggleable buffs to show for this build, by source (skill, item, song, kinsect); empty sources are left out.
 * A skill buff is labeled with the name of the tier the build reaches ("Attack Up (L)") when `trees` is given.
 */
export function listToggles(
  weapon: Weapon | null,
  skills: SkillTotals,
  registry: Registry = BUFFS,
  trees: readonly SkillTree[] = [],
  horn: readonly HornSong[] = [],
): { source: BuffSource; buffs: ToggleEntry[] }[] {
  const tierName = (b: Buff): string | undefined =>
    b.skill ? activeTier(trees.find((t) => t.id === b.skill?.tree)?.tiers ?? [], skills[b.skill.tree] ?? 0)?.name : undefined
  const gear = gearOf(weapon, horn)
  return BUFF_SOURCES.map((source) => ({
    source,
    buffs: registry
      .filter((b) => b.source === source && b.toggle && !b.consumable && isAvailable(b, gear, skills))
      .map((b) => ({
        id: b.id,
        label: tierName(b) ?? b.label,
        short: b.short ?? null,
        condition: b.toggle?.condition ?? null,
        default: b.toggle?.default ?? true,
        areas: buffAreas(b, registry),
      })),
  })).filter((g) => g.buffs.length > 0)
}

/** The buffs in effect (available for this build and switched on) and their ids. */
function buffsOn(gear: Gear, skills: SkillTotals, toggles: DamageToggles, registry: Registry) {
  const on = registry.filter((b) => isAvailable(b, gear, skills) && toggleState(b, toggles))
  return { on, ids: new Set(on.map((b) => b.id)) }
}

/** An effect with a `needs` list counts only while all those buffs are on. */
const needsMet = (e: Effect, ids: ReadonlySet<string>): boolean => !e.needs || e.needs.every((id) => ids.has(id))

/** An active kinsect combination: its name and the raw and defense percent it gives (null: none of that kind). */
export interface KinsectCombo {
  label: string
  raw: number | null
  defense: number | null
}

/**
 * The kinsect combinations in effect: the best raw one and the best defense one (one entry when the same combination
 * gives both, like Triple Up). Empty when no combination is active.
 */
export function activeKinsect(weapon: Weapon | null, skills: SkillTotals, toggles: DamageToggles, registry: Registry = BUFFS): KinsectCombo[] {
  const { on, ids } = buffsOn(gearOf(weapon), skills, toggles, registry)
  const best = { rawPercent: null as { label: string; percent: number } | null, defensePercent: null as { label: string; percent: number } | null }
  for (const b of on.filter((x) => x.source === 'kinsect')) {
    for (const e of b.effects) {
      if ((e.type !== 'rawPercent' && e.type !== 'defensePercent') || typeof e.value !== 'number' || !needsMet(e, ids)) continue
      const cur = best[e.type]
      if (!cur || e.value > cur.percent) best[e.type] = { label: b.label, percent: e.value }
    }
  }
  const combos: KinsectCombo[] = []
  for (const [kind, hit] of [['raw', best.rawPercent], ['defense', best.defensePercent]] as const) {
    if (!hit) continue
    const existing = combos.find((c) => c.label === hit.label)
    if (existing) existing[kind] = hit.percent
    else combos.push({ label: hit.label, raw: kind === 'raw' ? hit.percent : null, defense: kind === 'defense' ? hit.percent : null })
  }
  return combos
}

/** "Triple Up: +25% raw, +8% defense", or "No combination active". */
export const kinsectText = (combos: readonly KinsectCombo[]): string =>
  combos.length === 0
    ? 'No combination active'
    : combos
        .map((c) => `${c.label}: ${[c.raw !== null && `+${c.raw}% raw`, c.defense !== null && `+${c.defense}% defense`].filter(Boolean).join(', ')}`)
        .join('; ')

/** An effect of an active buff, resolved for the buff's tier: v is a signed amount (add types) or a factor (mult types). */
interface Active {
  type: EffectType
  group: string
  element?: string
  source: BuffSource
  /** The id of the buff the effect belongs to. */
  buff: string
  v: number
}

function activeEffects(gear: Gear, skills: SkillTotals, toggles: DamageToggles, registry: Registry): Active[] {
  const { on, ids } = buffsOn(gear, skills, toggles, registry)
  const out: Active[] = []
  for (const b of on) {
    const tier = tierOf(b, skills)
    for (const e of b.effects) {
      if (!needsMet(e, ids)) continue
      const mode = EFFECT_TYPES[e.type]
      if (mode === 'flag') {
        out.push({ type: e.type, group: e.group, source: b.source, buff: b.id, v: 1 })
        continue
      }
      // A negative tier -n is the exact inverse of tier n.
      const classValue = e.byClass && gear.weaponClass !== null && Object.hasOwn(e.byClass, gear.weaponClass) ? e.byClass[gear.weaponClass] : undefined
      const amount = classValue ?? (typeof e.value === 'number' ? e.value : tier === null ? undefined : e.value?.[Math.abs(tier)])
      if (amount === undefined) continue
      const inverse = tier !== null && tier < 0
      const v = mode === 'add' ? (inverse ? -amount : amount) : inverse ? 1 / (1 + amount / 100) : 1 + amount / 100
      out.push({ type: e.type, group: e.group, element: e.element, source: b.source, buff: b.id, v })
    }
  }
  return out
}

/**
 * Combine the effects of one type: inside a group the best positive value wins and the worst negative one applies on top;
 * then add types sum their groups and mult types multiply them. `element` filters effects restricted to one element type.
 */
function combine(active: Active[], type: EffectType, element?: string): number {
  const add = EFFECT_TYPES[type] === 'add'
  const groups = new Map<string, number[]>()
  for (const e of active) {
    if (e.type !== type || (e.element !== undefined && e.element !== element)) continue
    groups.set(e.group, [...(groups.get(e.group) ?? []), e.v])
  }
  let total = add ? 0 : 1
  for (const v of groups.values()) {
    if (add) total += Math.max(0, ...v) + Math.min(0, ...v)
    else total *= Math.max(1, ...v) * Math.min(1, ...v)
  }
  return total
}

/**
 * MIXED groups: when the effects of one group name come from different effect types among `types` (a flat and a percent, like
 * Adamant Seed and Adamant Pill), only one buff can apply. Each candidate buff is evaluated alone with `finalOf` (the final
 * defense or raw) and the larger result wins; a tie goes to the first (registry order). A group of one type is left to
 * `combine` (best wins), and so are effects of other types.
 */
function resolveMixedGroups(active: Active[], types: readonly EffectType[], finalOf: (list: Active[]) => number): Active[] {
  const inScope = (e: Active) => types.includes(e.type)
  const groups = new Map<string, Active[]>()
  for (const e of active.filter(inScope)) groups.set(e.group, [...(groups.get(e.group) ?? []), e])
  let out = active
  for (const [group, members] of groups) {
    if (new Set(members.map((m) => m.type)).size < 2) continue
    const without = (list: Active[], keep: string) => list.filter((e) => !(inScope(e) && e.group === group && e.buff !== keep))
    let best = members[0].buff
    let bestValue = -Infinity
    for (const buff of new Set(members.map((m) => m.buff))) {
      const value = finalOf(without(out, buff))
      if (value > bestValue) [best, bestValue] = [buff, value]
    }
    out = without(out, best)
  }
  return out
}

const hasFlag = (active: Active[], type: EffectType) => active.some((e) => e.type === type)

/** Weapon base affinity in percentage points; a double-affinity weapon uses the average of its two values. */
const baseAffinity = (w: Weapon): number =>
  w.affinityOptions ? (w.affinityOptions[0] + w.affinityOptions[1]) / 2 : (w.affinity ?? 0)

/**
 * The buffs that an exclusive set overwrites. For each set, the members that are available and on (more than one) are each
 * evaluated alone, with the other members of the set removed, and the one with the highest EFR wins; a tie goes to registry
 * order. Returns the ids of the others. (A result that is not ok cannot be compared: nothing is overwritten.)
 */
export function overriddenBuffs(input: DamageInput, registry: Registry = BUFFS): string[] {
  const gear = gearOf(input.weapon, input.horn)
  let rest = registry
  const lost: string[] = []
  for (const set of new Set(registry.flatMap((b) => b.exclusiveSet ?? []))) {
    const members = rest.filter((b) => b.exclusiveSet === set && isAvailable(b, gear, input.skills) && toggleState(b, input.toggles))
    if (members.length < 2) continue
    let best = members[0]
    let bestEfr = -Infinity
    for (const m of members) {
      const r = damageOf(input, rest.filter((b) => b.exclusiveSet !== set || b.id === m.id))
      if (!r.ok) return lost
      if (r.efrTrue > bestEfr) [best, bestEfr] = [m, r.efrTrue]
    }
    const out = members.filter((m) => m !== best).map((m) => m.id)
    lost.push(...out)
    rest = rest.filter((b) => !out.includes(b.id))
  }
  return lost
}

export function calculateDamage(input: DamageInput, registry: Registry = BUFFS): DamageResult {
  const out = overriddenBuffs(input, registry)
  return damageOf(input, out.length === 0 ? registry : registry.filter((b) => !out.includes(b.id)))
}

function damageOf({ weapon, skills, toggles, sharpnessColor, horn }: DamageInput, registry: Registry): DamageResult {
  const r0 = trueRaw(weapon)
  if (r0 === null) return { ok: false, reason: 'Unknown weapon class.', trueRaw: null }
  if (hunterTypeOfClass(weapon.class) !== 'blade') return { ok: false, reason: 'Gunner damage is not modeled yet.', trueRaw: r0 }

  const active = resolveMixedGroups(
    activeEffects(gearOf(weapon, horn), skills, toggles, registry),
    ['rawPercent', 'rawFlat'],
    (list) => r0 * combine(list, 'rawPercent') + combine(list, 'rawFlat'),
  )

  const bar = hasFlag(active, 'sharpnessPlus') ? 'plus' : 'base'
  const points = weapon.sharpness?.[bar]
  const selectable = points ? points.flatMap((p, i) => (p > 0 ? i : [])) : []
  if (selectable.length === 0) return { ok: false, reason: 'No usable sharpness data for this weapon.', trueRaw: r0 }
  const top = selectable[selectable.length - 1]
  const selected = sharpnessColor !== undefined && selectable.includes(sharpnessColor) ? sharpnessColor : top

  // Raw: percent groups multiply, then flat groups add, then the song multiplier.
  const rawBeforeSong = r0 * combine(active, 'rawPercent') + combine(active, 'rawFlat')

  // ASSUMPTION: affinity is clamped to [-100, 100] percentage points.
  const affinity = Math.min(100, Math.max(-100, baseAffinity(weapon) + combine(active, 'affinityAdd')))
  const critFactor = 1 + (T.CRIT_BONUS * affinity) / 100 // negative affinity: 1 - 0.25 * |A|

  // Elemental Crit / Status Crit: 1 + max(A, 0) * (m - 1), the last multiplier of an instance; m is 1 while the skill is off.
  const instanceCrit = (type: 'elementCrit' | 'statusCrit') => 1 + (Math.max(affinity, 0) / 100) * (combine(active, type) - 1)

  const songRaw = combine(active, 'songRaw')
  const efrTrue = rawBeforeSong * songRaw * T.SHARPNESS_RAW[selected] * critFactor

  const awakenActive = hasFlag(active, 'awaken')
  const slots = [
    ['element', weapon.element],
    ['element2', weapon.element2],
    ['awaken', awakenActive ? weapon.awaken : null],
  ] as const
  const instances = slots.flatMap(([slot, e]): InstanceResult[] => {
    if (!e) return []
    if (T.STATUS_TYPES.includes(e.type)) {
      // A status takes statusPercent, the Status Attack Boost song and Status Crit: no sharpness, element skills or other songs.
      const critFactor = instanceCrit('statusCrit')
      const effectiveShown = e.value * combine(active, 'statusPercent') * combine(active, 'songStatus') * critFactor
      return [{ kind: 'status', slot, type: e.type, shownBase: e.value, effectiveShown, critFactor }]
    }
    if (!T.ELEMENT_TYPES.includes(e.type)) return []
    // ASSUMPTION: element damage never goes below 0.
    const pre = Math.max(0, e.value * combine(active, 'elementPercent') * combine(active, 'elementMult', e.type) + combine(active, 'elementFlat', e.type))
    const critFactor = instanceCrit('elementCrit')
    const effectiveShown = pre * combine(active, 'songElement') * T.SHARPNESS_ELEMENT[selected] * critFactor
    return [{ kind: 'element', slot, type: e.type, shownBase: e.value, effectiveShown, critFactor }]
  })

  return {
    ok: true,
    trueRaw: r0,
    rawBeforeSong,
    rawAfterBuffs: rawBeforeSong * songRaw,
    affinity,
    critFactor,
    sharpness: { bar, selectable, selected },
    efrTrue,
    instances,
    awakenLocked: weapon.awaken !== null && !awakenActive,
    weaknessExploit: hasFlag(active, 'weaknessExploit'),
  }
}

export interface DefenseInput {
  /** Armor defense plus the weapon's defense bonus. */
  base: number
  /** The equipped weapon's class, or null: kinsect buffs need a weapon. */
  weaponClass: string | null
  /** The equipped horn's note code (null for any other weapon); with `horn` it decides which songs exist. */
  hornNotes?: string | null
  /** The horn_melodies rows. Default: none, so no song is available. */
  horn?: readonly HornSong[]
  skills: SkillTotals
  toggles: DamageToggles
}

export interface DefenseResult {
  base: number
  /** Product of the defensePercent groups. */
  percentFactor: number
  /** Sum of the defenseFlat groups. */
  flatTotal: number
  /** base * percentFactor + flatTotal. */
  preSong: number
  /** Product of the songDefense groups. */
  songFactor: number
  total: number
  /** Some skill gives a defense effect (so a build with only such a skill still shows a number). */
  fromSkills: boolean
}

/** pre = base * percent groups + flat groups; total = pre * song. Resistances are not touched. */
export function calculateDefense({ base, weaponClass, hornNotes = null, horn, skills, toggles }: DefenseInput, registry: Registry = BUFFS): DefenseResult {
  const all = activeEffects(gearOf(weaponClass === null ? null : { class: weaponClass, hornNotes }, horn), skills, toggles, registry)
  // Immunity to Defense Down (Iron Wall, Iron Skin): negative defense percent and flat values are ignored.
  const immune = hasFlag(all, 'defenseDownImmunity')
  const unhurt = immune ? all.filter((e) => !((e.type === 'defenseFlat' && e.v < 0) || (e.type === 'defensePercent' && e.v < 1))) : all
  const active = resolveMixedGroups(unhurt, ['defensePercent', 'defenseFlat'], (list) => base * combine(list, 'defensePercent') + combine(list, 'defenseFlat'))
  const percentFactor = combine(active, 'defensePercent')
  const flatTotal = combine(active, 'defenseFlat')
  const songFactor = combine(active, 'songDefense')
  const preSong = base * percentFactor + flatTotal
  return {
    base,
    percentFactor,
    flatTotal,
    preSong,
    songFactor,
    total: preSong * songFactor,
    fromSkills: active.some((e) => e.source === 'skill' && EFFECT_AREA[e.type] === 'defense' && EFFECT_TYPES[e.type] !== 'flag'),
  }
}
