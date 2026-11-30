import { describe, expect, it } from 'vitest'
import { loadRealData } from '@/data/real-data-fixture'
import type { Weapon } from '@/data/types'
import { mkWeapon } from '@/state/fixtures'
import { BUFFS, type Buff } from './buffRegistry'
import { calculateDamage, defaultToggles, overriddenBuffs, type DamageInput, type SkillTotals } from './damage'

const data = loadRealData()
const horn = data.weapons.find((w) => w.id === 5984) as Weapon // Rinforzato: PBR, true raw 240, affinity 0, white on the base bar
const IDS = Object.keys(defaultToggles())
/** Every buff off except the ids in `on`: items and songs stay off. */
const only = (...on: string[]) => ({ ...Object.fromEntries(IDS.map((id) => [id, false])), ...Object.fromEntries(on.map((id) => [id, true])) })
const input = (skills: SkillTotals, on: string[], weapon = horn): DamageInput => ({ weapon, skills, toggles: only(...on), horn: data.horn })
const run = (skills: SkillTotals, on: string[], weapon = horn) => {
  const r = calculateDamage(input(skills, on, weapon))
  if (!r.ok) throw new Error(r.reason)
  return r
}
const CH = 'skill:challenger'
const PEAK = 'skill:peak-performance'
const FLEET = 'skill:fleet-feet'
const LP = 'skill:latent-power'

describe('registry: the exclusive set (group J)', () => {
  it('the four members, and only they, carry the same set id; their tiers are the owner values', () => {
    const members = BUFFS.filter((b) => b.exclusiveSet)
    expect(members.map((b) => b.id)).toEqual([CH, PEAK, FLEET, LP])
    expect(new Set(members.map((b) => b.exclusiveSet)).size).toBe(1)
    expect(members.map((b) => b.skill?.tree)).toEqual([26, 55, 13, 25])
    const val = (id: string, type: string) => BUFFS.find((b) => b.id === id)?.effects.find((e) => e.type === type)?.value
    expect(val(CH, 'rawFlat')).toEqual({ 10: 10, 15: 25 })
    expect(val(CH, 'affinityAdd')).toEqual({ 10: 10, 15: 20 })
    expect(val(LP, 'affinityAdd')).toEqual({ 10: 30, 15: 50 })
    expect(val(PEAK, 'rawFlat')).toEqual({ 10: 20 })
    expect(val(FLEET, 'rawFlat')).toEqual({ 10: 20 })
  })

  it('Rinforzato is the fixture the owner described: true raw 240, affinity 0', () => {
    expect(horn).toMatchObject({ attack: 1248, affinity: 0 })
    expect(run({}, []).efrTrue).toBeCloseTo(240 * 1.32, 9)
  })
})

describe('one member alone gives the old numbers (Rinforzato, items and songs off)', () => {
  it('Peak alone: (240 + 20) * 1.32 = 343.2', () => {
    expect(run({ 55: 10 }, [PEAK]).efrTrue).toBeCloseTo(343.2, 9)
  })
  it('Challenger 15 points alone: raw 265, crit 1 + 0.25 * 0.20 = 1.05: 265 * 1.32 * 1.05 = 367.29', () => {
    const r = run({ 26: 15 }, [CH])
    expect(r.rawBeforeSong).toBe(265)
    expect(r.efrTrue).toBeCloseTo(367.29, 9)
  })
  it('Latent Power 15 points alone: crit 1 + 0.25 * 0.50 = 1.125: 240 * 1.32 * 1.125 = 356.4', () => {
    expect(run({ 25: 15 }, [LP]).efrTrue).toBeCloseTo(356.4, 9)
  })
})

describe('only one member applies, as a whole', () => {
  it('Peak + Challenger 15 + Latent Power 15: Challenger wins with 367.29; Peak and Latent Power are overridden', () => {
    const skills = { 55: 10, 26: 15, 25: 15 }
    const on = [PEAK, CH, LP]
    expect(overriddenBuffs(input(skills, on))).toEqual([PEAK, LP])
    const r = run(skills, on)
    expect(r.efrTrue).toBeCloseTo(367.29, 9)
    expect(r.rawBeforeSong).toBe(265) // not 285
    expect(r.affinity).toBe(20) // not 70
    // before this change they stacked: raw 240 + 20 + 25 = 285, affinity 20 + 50 = 70, crit 1.175: 285 * 1.32 * 1.175 = 442.035
    expect(285 * 1.32 * 1.175).toBeCloseTo(442.035, 9)
  })

  it('Challenger 10 points (250 * 1.32 * 1.025 = 338.25) with Latent Power 15 (356.4): Latent Power wins and Challenger adds no raw', () => {
    const skills = { 26: 10, 25: 15 }
    expect(run(skills, [CH]).efrTrue).toBeCloseTo(338.25, 9)
    const r = run(skills, [CH, LP])
    expect(overriddenBuffs(input(skills, [CH, LP]))).toEqual([CH])
    expect(r.efrTrue).toBeCloseTo(356.4, 9)
    expect(r.rawAfterBuffs).toBe(240)
    expect(r.rawBeforeSong).toBe(240)
    expect(r.affinity).toBe(50)
  })

  it('Peak with Prudence: 343.2, unchanged; they tie, so registry order keeps Peak and overrides Fleet Feet', () => {
    const skills = { 55: 10, 13: 10 }
    expect(run(skills, [PEAK, FLEET]).efrTrue).toBeCloseTo(343.2, 9)
    expect(overriddenBuffs(input(skills, [PEAK, FLEET]))).toEqual([FLEET])
    expect(run({ 13: 10 }, [FLEET]).efrTrue).toBeCloseTo(343.2, 9)
  })

  it('a member that is off or has no points is not a candidate', () => {
    expect(overriddenBuffs(input({ 55: 10, 26: 15, 25: 15 }, [PEAK, CH]))).toEqual([PEAK]) // Latent Power off: Challenger beats Peak
    expect(overriddenBuffs(input({ 55: 10 }, [PEAK, CH, LP]))).toEqual([]) // only Peak has points
    expect(overriddenBuffs(input({}, [PEAK, CH, LP]))).toEqual([])
  })

  it('a tie between two equal candidates goes to registry order (checked with a fake registry, both orders)', () => {
    const mk = (id: string): Buff => ({
      id,
      label: id,
      source: 'item',
      exclusiveSet: 'overwrite:t',
      toggle: { default: true },
      effects: [{ type: 'rawFlat', group: id, value: 10 }],
    })
    const a = mk('x:a')
    const b = mk('x:b')
    const toggles = { 'x:a': true, 'x:b': true }
    const base = { weapon: horn, skills: {}, toggles }
    expect(overriddenBuffs(base, [a, b])).toEqual(['x:b'])
    expect(overriddenBuffs(base, [b, a])).toEqual(['x:a'])
    // a stronger later member wins
    const strong: Buff = { ...mk('x:c'), effects: [{ type: 'rawFlat', group: 'c', value: 30 }] }
    expect(overriddenBuffs({ ...base, toggles: { ...toggles, 'x:c': true } }, [a, b, strong])).toEqual(['x:a', 'x:b'])
  })

  it('the exclusive rule does not touch defense, and a gunner (no result) overrides nothing', () => {
    const bow = mkWeapon(1, 0, { class: 'Bow', attack: 120 })
    expect(overriddenBuffs(input({ 55: 10, 26: 15, 25: 15 }, [PEAK, CH, LP], bow))).toEqual([])
  })
})
