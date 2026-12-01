import { describe, expect, it } from 'vitest'
import { loadRealData } from '@/data/real-data-fixture'
import type { Weapon } from '@/data/types'
import { ALL_SONG_ROWS, ALL_SONGS_NOTES, mkWeapon } from '@/state/fixtures'
import { BUFFS } from './buffRegistry'
import { calculateDamage, calculateDefense, defaultToggles, type SkillTotals } from './damage'

const data = loadRealData()
const gs = data.weapons.find((w) => w.id === 5014) as Weapon // Great Sword, true raw 240, +30% affinity, white
const IDS = Object.keys(defaultToggles())
/** Every buff off except the ids in `on`, so a test turns on only what it checks. */
const only = (...on: string[]) => ({ ...Object.fromEntries(IDS.map((id) => [id, false])), ...Object.fromEntries(on.map((id) => [id, true])) })

const def = (
  base: number,
  skills: SkillTotals,
  on: string[],
  weaponClass: string | null = 'Great Sword',
  registry = BUFFS,
  hornNotes: string | null = weaponClass === 'Hunting Horn' ? ALL_SONGS_NOTES : null,
) => calculateDefense({ base, weaponClass, hornNotes, horn: ALL_SONG_ROWS, skills, toggles: only(...on) }, registry)
/** The registry without class limits, to test arithmetic that mixes a horn song with kinsect buffs (the real game cannot). */
const ANY_CLASS = BUFFS.map((b) => ({ ...b, classes: undefined }))

const CHARM_TALON = ['item:armorcharm', 'item:armortalon']

describe('defense: base * percent groups + flat groups, times the song', () => {
  it('Defense Up (L) +20 with Armorcharm and Armortalon: 700 + 20 + 30 = 750', () => {
    const r = def(700, { 32: 20 }, ['skill:defense', ...CHARM_TALON])
    expect(r).toMatchObject({ base: 700, percentFactor: 1, flatTotal: 50, preSong: 750, songFactor: 1, total: 750 })
  })

  it('Fortify twice (+30%) with Defense Up (L), charm and talon: 700 * 1.3 + 50 = 960; with Defense Boost (L): 960 * 1.2 = 1152', () => {
    const skills = { 32: 20, 96: 10 }
    const on = ['skill:defense', 'skill:fortify-2', ...CHARM_TALON]
    const r = def(700, skills, on)
    expect(r.percentFactor).toBeCloseTo(1.3, 12)
    expect(r.total).toBeCloseTo(960, 9)
    const horn = def(700, skills, [...on, 'song:defense-l'], 'Hunting Horn')
    expect(horn.songFactor).toBeCloseTo(1.2, 12)
    expect(horn.total).toBeCloseTo(1152, 9)
  })

  it('Fortify twice with kinsect Triple (+8%): 700 * 1.3 * 1.08 = 982.8, + 50 = 1032.8; with Defense Boost (L): 1239.36', () => {
    const skills = { 32: 20, 96: 10 }
    const on = ['skill:defense', 'skill:fortify-2', 'kinsect:red', 'kinsect:white', 'kinsect:orange', ...CHARM_TALON]
    const glaive = def(700, skills, on, 'Insect Glaive')
    expect(glaive.percentFactor).toBeCloseTo(1.3 * 1.08, 12)
    expect(glaive.total).toBeCloseTo(1032.8, 9)
    // A horn song and the kinsect never meet in the real game; the class limits are lifted for this arithmetic.
    expect(def(700, skills, [...on, 'song:defense-l'], 'Insect Glaive', ANY_CLASS, ALL_SONGS_NOTES).total).toBeCloseTo(1239.36, 9)
    expect(def(700, skills, [...on, 'song:defense-l'], 'Insect Glaive').total).toBeCloseTo(1032.8, 9) // a glaive has no horn notes: no song
  })

  it('Defense Down (-10) subtracts the inverse of +10', () => {
    expect(def(700, { 32: 10 }, ['skill:defense']).flatTotal).toBe(10)
    expect(def(700, { 32: -10 }, ['skill:defense'])).toMatchObject({ flatTotal: -10, total: 690 })
    expect(def(700, { 32: -20 }, ['skill:defense']).flatTotal).toBe(-20)
    expect(def(700, { 32: 12 }, ['skill:defense']).flatTotal).toBe(10) // 12 points is the +10 tier
  })

  it('Fortify once and twice both on: only the stronger applies (+30%, not 1.15 * 1.3)', () => {
    const both = def(700, { 96: 10 }, ['skill:fortify-1', 'skill:fortify-2'])
    expect(both.percentFactor).toBeCloseTo(1.3, 12)
    expect(both.total).toBeCloseTo(910, 9)
    expect(def(700, { 96: 10 }, ['skill:fortify-1']).total).toBeCloseTo(805, 9)
  })

  it('kinsect: White + Orange gives +6%; Triple replaces it with +8% (not 1.06 * 1.08)', () => {
    const wo = def(700, {}, ['kinsect:white', 'kinsect:orange'], 'Insect Glaive')
    expect(wo.percentFactor).toBeCloseTo(1.06, 12)
    expect(wo.total).toBeCloseTo(742, 9)
    const triple = def(700, {}, ['kinsect:red', 'kinsect:white', 'kinsect:orange'], 'Insect Glaive')
    expect(triple.percentFactor).toBeCloseTo(1.08, 12)
    expect(triple.total).toBeCloseTo(756, 9)
    expect(def(700, {}, ['kinsect:red', 'kinsect:white'], 'Insect Glaive').percentFactor).toBe(1) // Red + White is attack only
    expect(def(700, {}, ['kinsect:white', 'kinsect:orange'], 'Great Sword').percentFactor).toBe(1) // not a glaive
  })

  it('Adrenaline +1 adds +40 defense; +2 adds +45; the -10 tier (Worrywart) is not modeled', () => {
    expect(def(700, { 46: 10 }, ['skill:adrenaline'])).toMatchObject({ flatTotal: 40, total: 740 })
    expect(def(700, { 46: 15 }, ['skill:adrenaline'])).toMatchObject({ flatTotal: 45, total: 745 })
    expect(def(700, { 46: -10 }, ['skill:adrenaline'])).toMatchObject({ flatTotal: 0, total: 700 })
    expect(def(700, { 46: 5 }, ['skill:adrenaline']).total).toBe(700)
  })

  it('songs: Defense Boost S and L share one group (best wins) and need a horn with those notes', () => {
    expect(def(700, {}, ['song:defense-s'], 'Hunting Horn').total).toBeCloseTo(805, 9)
    expect(def(700, {}, ['song:defense-s', 'song:defense-l'], 'Hunting Horn').total).toBeCloseTo(840, 9) // 20%, not 35%
    expect(def(700, {}, ['song:defense-l'], 'Great Sword').total).toBe(700)
    expect(def(700, {}, ['song:defense-l'], null).total).toBe(700) // no weapon: no song
    expect(def(700, {}, ['song:attack-l', 'song:attack-s'], 'Hunting Horn').total).toBe(700) // attack songs have no defense effect
  })

  it('a switched-off buff gives nothing; the other items keep working', () => {
    expect(def(700, { 32: 20 }, []).total).toBe(700)
    expect(def(700, {}, ['item:armorcharm']).flatTotal).toBe(12)
    expect(def(700, {}, ['item:armortalon']).flatTotal).toBe(18)
  })

  it('fromSkills is true only when a skill gives a defense effect', () => {
    expect(def(0, { 32: 10 }, ['skill:defense']).fromSkills).toBe(true)
    expect(def(0, { 32: 10 }, []).fromSkills).toBe(false)
    expect(def(0, {}, CHARM_TALON).fromSkills).toBe(false)
    expect(def(0, { 31: 20 }, ['skill:attack']).fromSkills).toBe(false) // an attack skill
  })
})

describe('attack side of the shared buffs (Great Sword 5014: true raw 240, +30% affinity, white)', () => {
  const raw = (skills: SkillTotals, on: string[]) => {
    const r = calculateDamage({ weapon: gs, skills, toggles: only(...on) })
    if (!r.ok) throw new Error(r.reason)
    return r
  }

  it('Adrenaline +1 adds no attack; +2 adds +30% raw: 240 * 1.3 = 312, EFR 312 * 1.32 * 1.075 = 442.728', () => {
    expect(raw({ 46: 10 }, ['skill:adrenaline']).rawBeforeSong).toBe(240)
    const r = raw({ 46: 15 }, ['skill:adrenaline'])
    expect(r.rawBeforeSong).toBeCloseTo(312, 9)
    expect(r.efrTrue).toBeCloseTo(442.728, 6)
    expect(raw({ 46: -10 }, ['skill:adrenaline']).rawBeforeSong).toBe(240)
  })

  it('Fortify twice (+20%) and Pro Dirty Fencer twice (+21%) together give +21%, not both', () => {
    expect(raw({ 96: 10 }, ['skill:fortify-2']).rawBeforeSong).toBeCloseTo(288, 9)
    expect(raw({ 139: 10 }, ['skill:dirty-fencer-2']).rawBeforeSong).toBeCloseTo(290.4, 9)
    expect(raw({ 96: 10, 139: 10 }, ['skill:fortify-2', 'skill:dirty-fencer-2']).rawBeforeSong).toBeCloseTo(290.4, 9) // 240 * 1.21
    expect(raw({ 96: 10, 139: 10 }, ['skill:fortify-1', 'skill:dirty-fencer-1']).rawBeforeSong).toBeCloseTo(264, 9) // 240 * 1.10
    expect(raw({ 139: 10 }, ['skill:dirty-fencer-1']).rawBeforeSong).toBeCloseTo(264, 9)
  })

  it('low-health and death-count are different groups and multiply: 240 * 1.3 * 1.2 = 374.4', () => {
    expect(raw({ 46: 15, 96: 10 }, ['skill:adrenaline', 'skill:fortify-2']).rawBeforeSong).toBeCloseTo(374.4, 9)
  })

  it('Fortify and Pro Dirty Fencer have no defense effect of Dirty Fencer: only Fortify changes defense', () => {
    expect(def(700, { 139: 10 }, ['skill:dirty-fencer-2']).total).toBe(700)
    expect(def(700, { 96: 10 }, ['skill:fortify-2']).total).toBeCloseTo(910, 9)
  })

  it('the attack numbers do not depend on the defense-only buffs', () => {
    const base = raw({ 32: 25 }, ['skill:defense', ...CHARM_TALON])
    expect(base.rawBeforeSong).toBe(240)
    expect(base.efrTrue).toBeCloseTo(240 * 1.32 * 1.075, 9)
  })

  it('the attack songs are attack only; Defense Boost is defense only', () => {
    const horn = mkWeapon(1, 0, {
      class: 'Hunting Horn',
      hornNotes: ALL_SONGS_NOTES,
      attack: 1248,
      affinity: 0,
      sharpness: { base: [0, 0, 0, 0, 0, 1, 0], plus: [0, 0, 0, 0, 0, 1, 0] },
    })
    const atk = (on: string[]) => {
      const r = calculateDamage({ weapon: horn, skills: {}, toggles: only(...on), horn: ALL_SONG_ROWS })
      if (!r.ok) throw new Error(r.reason)
      return r.efrTrue
    }
    expect(atk(['song:attack-l'])).toBeCloseTo(240 * 1.2 * 1.32, 9)
    expect(atk(['song:attack-s'])).toBeCloseTo(240 * 1.15 * 1.32, 9)
    expect(atk(['song:defense-l'])).toBeCloseTo(240 * 1.32, 9)
    expect(def(700, {}, ['song:attack-l'], 'Hunting Horn').total).toBe(700)
  })
})

describe('registry: defense entries against the skills data', () => {
  const trees = new Map(data.skills.map((t) => [t.id, t]))

  it('the Defense skill models every tier of tree 32 (and nothing else)', () => {
    const buff = BUFFS.find((b) => b.id === 'skill:defense')
    expect(trees.get(32)?.name).toBe('Defense')
    expect([...(buff?.skill?.tiers ?? [])].sort((a, b) => a - b)).toEqual((trees.get(32)?.tiers ?? []).map((t) => t.points).sort((a, b) => a - b))
  })

  it('Adrenaline models the positive tiers of tree 46 only; Worrywart (-10) is left out on purpose', () => {
    expect(trees.get(46)?.tiers.map((t) => [t.points, t.name])).toEqual([[-10, 'Worrywart'], [10, 'Adrenaline +1'], [15, 'Adrenaline +2']])
    expect(BUFFS.find((b) => b.id === 'skill:adrenaline')?.skill?.tiers).toEqual([10, 15])
  })

  it('Fortify (96) and Pro Dirty Fencer (139) are single-tier skills at 10 points', () => {
    expect(trees.get(96)?.tiers.map((t) => [t.points, t.name])).toEqual([[10, 'Fortify']])
    expect(trees.get(139)?.tiers.map((t) => [t.points, t.name])).toEqual([[10, 'Pro Dirty Fencer']])
  })

  it('the defense items and song entries have the in-game values', () => {
    const effect = (id: string, type: string) => BUFFS.find((b) => b.id === id)?.effects.find((e) => e.type === type)?.value
    expect(effect('item:armorcharm', 'defenseFlat')).toBe(12)
    expect(effect('item:armortalon', 'defenseFlat')).toBe(18)
    expect(effect('song:defense-s', 'songDefense')).toBe(15)
    expect(effect('song:defense-l', 'songDefense')).toBe(20)
    expect(effect('song:attack-defense-s', 'songDefense')).toBe(15)
    expect(effect('song:attack-defense-s', 'songRaw')).toBe(15)
    expect(effect('song:attack-s', 'songDefense')).toBeUndefined()
    expect(effect('song:attack-l', 'songDefense')).toBeUndefined()
    expect(effect('kinsect:white-orange', 'defensePercent')).toBe(6)
    expect(effect('kinsect:triple', 'defensePercent')).toBe(8)
  })
})
