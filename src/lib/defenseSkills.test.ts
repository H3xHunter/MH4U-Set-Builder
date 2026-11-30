import { describe, expect, it } from 'vitest'
import { loadRealData } from '@/data/real-data-fixture'
import type { Weapon } from '@/data/types'
import { mkWeapon } from '@/state/fixtures'
import { BUFFS, buffAreas, type Buff } from './buffRegistry'
import { calculateDamage, calculateDefense, defaultToggles, listToggles, type SkillTotals } from './damage'

const data = loadRealData()
const real = (id: number) => data.weapons.find((w) => w.id === id) as Weapon
const IDS = Object.keys(defaultToggles())
/** Every buff off except the ids in `on`. */
const only = (...on: string[]) => ({ ...Object.fromEntries(IDS.map((id) => [id, false])), ...Object.fromEntries(on.map((id) => [id, true])) })
const def = (skills: SkillTotals, on: string[], base = 700) => calculateDefense({ base, weaponClass: 'Great Sword', skills, toggles: only(...on) })
const buff = (id: string) => BUFFS.find((b) => b.id === id) as Buff

describe('skill trees are the ones the owner named (checked by name)', () => {
  it('Fury 5 Wrath Awoken, Resilience 9 Iron Wall, Def Lock 62 Iron Skin, Defense 32', () => {
    const tier = (tree: number) => data.skills.find((t) => t.id === tree)?.tiers.map((t) => t.name)
    expect(data.skills.find((t) => t.id === 5)?.name).toBe('Fury')
    expect(tier(5)).toEqual(['Wrath Awoken'])
    expect(tier(9)).toEqual(['Iron Wall'])
    expect(tier(62)).toEqual(['Iron Skin'])
    expect(data.skills.find((t) => t.id === 32)?.name).toBe('Defense')
    for (const [id, tree] of [['skill:wrath-awoken', 5], ['skill:iron-wall', 9], ['skill:iron-skin', 62]] as const) expect(buff(id).skill?.tree).toBe(tree)
  })
})

describe('Wrath Awoken defense: +45 in the low-health group, best wins with Adrenaline (defense base 700)', () => {
  it('Wrath alone: 700 + 45 = 745', () => {
    expect(def({ 5: 10 }, ['skill:wrath-awoken'])).toMatchObject({ flatTotal: 45, total: 745 })
  })

  it('Wrath with Adrenaline +2 (the registry gives +45 at 15 points): best wins, 745 not 790', () => {
    const adr = buff('skill:adrenaline').effects.find((e) => e.type === 'defenseFlat')
    expect(adr?.value).toEqual({ 10: 40, 15: 45 })
    expect(def({ 5: 10, 46: 15 }, ['skill:wrath-awoken', 'skill:adrenaline']).total).toBe(745)
    expect(def({ 46: 15 }, ['skill:adrenaline']).total).toBe(745)
  })

  it('Wrath with Adrenaline +1 (+40): 745, the stronger one', () => {
    expect(def({ 5: 10, 46: 10 }, ['skill:wrath-awoken', 'skill:adrenaline']).total).toBe(745)
    expect(def({ 46: 10 }, ['skill:adrenaline']).total).toBe(740)
  })

  it('Wrath is one shared buff in both sections; its toggle off removes both the raw and the defense bonus', () => {
    expect(buffAreas(buff('skill:wrath-awoken'))).toEqual(['attack', 'defense'])
    const w = mkWeapon(1, 0, { attack: 1152, affinity: 0, sharpness: { base: [0, 0, 0, 0, 0, 1, 0], plus: [0, 0, 0, 0, 0, 1, 0] } })
    const dmg = (on: string[]) => {
      const r = calculateDamage({ weapon: w, skills: { 5: 10 }, toggles: only(...on) })
      if (!r.ok) throw new Error(r.reason)
      return r.rawBeforeSong
    }
    expect(dmg(['skill:wrath-awoken'])).toBeCloseTo(240 * 1.3, 9) // 312
    expect(def({ 5: 10 }, ['skill:wrath-awoken']).total).toBe(745)
    expect(dmg([])).toBe(240)
    expect(def({ 5: 10 }, []).total).toBe(700)
    const listed = listToggles(w, { 5: 10 }).flatMap((g) => g.buffs).find((b) => b.id === 'skill:wrath-awoken')
    expect(listed).toMatchObject({ areas: ['attack', 'defense'], default: false, condition: 'health below 40%' })
  })
})

describe('Iron Wall and Iron Skin (defense base 700)', () => {
  it('Iron Wall alone: +20 = 720; with Defense Up (L) +20 in the same group: still 720; Defense Up (XL) +25 wins: 725', () => {
    expect(def({ 9: 10 }, ['skill:iron-wall']).total).toBe(720)
    expect(def({ 9: 10, 32: 20 }, ['skill:iron-wall', 'skill:defense']).total).toBe(720)
    expect(def({ 9: 10, 32: 25 }, ['skill:iron-wall', 'skill:defense']).total).toBe(725)
  })

  it('Defense Down (S) -10 and (L) -20 apply without immunity: 690 and 680', () => {
    expect(def({ 32: -10 }, ['skill:defense']).total).toBe(690)
    expect(def({ 32: -20 }, ['skill:defense']).total).toBe(680)
  })

  it('Iron Skin ignores the negative tiers: 700 instead of 690 and 680; positive tiers still count', () => {
    expect(def({ 32: -10, 62: 10 }, ['skill:defense', 'skill:iron-skin']).total).toBe(700)
    expect(def({ 32: -20, 62: 10 }, ['skill:defense', 'skill:iron-skin']).total).toBe(700)
    expect(def({ 32: 20, 62: 10 }, ['skill:defense', 'skill:iron-skin']).total).toBe(720)
    expect(def({ 62: 10 }, ['skill:iron-skin']).total).toBe(700) // no number of its own
  })

  it('Iron Wall with Defense Down (S) -10: 720 (without the immunity the group would give +20 - 10 = 710)', () => {
    expect(def({ 9: 10, 32: -10 }, ['skill:iron-wall', 'skill:defense']).total).toBe(720)
    // the immunity flag off (Iron Wall toggled off): only the Defense Down applies
    expect(def({ 9: 10, 32: -10 }, ['skill:defense']).total).toBe(690)
  })

  it('a negative defensePercent entry (none exists in the registry) is also ignored by the flag', () => {
    const fake: Buff = { id: 'x:down', label: 'Down', source: 'item', toggle: { default: true }, effects: [{ type: 'defensePercent', group: 'd', value: -10 }] }
    const r = calculateDefense({ base: 700, weaponClass: 'Great Sword', skills: { 62: 10 }, toggles: { ...only('skill:iron-skin'), 'x:down': true } }, [...BUFFS, fake])
    expect(r.percentFactor).toBe(1)
    const off = calculateDefense({ base: 700, weaponClass: 'Great Sword', skills: {}, toggles: { ...only(), 'x:down': true } }, [...BUFFS, fake])
    expect(off.percentFactor).toBeCloseTo(0.9, 12) // without the flag: x(1 - 10%)
  })

  it('Iron Skin alone does not make an empty build show a number; Iron Wall does (it has a number)', () => {
    expect(def({ 62: 10 }, ['skill:iron-skin'], 0).fromSkills).toBe(false)
    expect(def({ 9: 10 }, ['skill:iron-wall'], 0).fromSkills).toBe(true)
  })

  it('both skills default on and show only in the Defense section', () => {
    expect(defaultToggles()['skill:iron-wall']).toBe(true)
    expect(defaultToggles()['skill:iron-skin']).toBe(true)
    expect(buffAreas(buff('skill:iron-wall'))).toEqual(['defense'])
    expect(buffAreas(buff('skill:iron-skin'))).toEqual(['defense'])
  })
})

describe('Status Attack Boost song: +13%, a final multiplier on status instances only', () => {
  // POC horn with a status element: Dragonwood Godflute 6092, Paralysis 460, affinity 0, true raw 1248 / 5.2 = 240.
  const w = real(6092)
  const run = (skills: SkillTotals, on: string[], weapon = w) => {
    const r = calculateDamage({ weapon, skills, toggles: only(...on), horn: data.horn })
    if (!r.ok) throw new Error(r.reason)
    return r
  }

  it('the horn is a POC horn with Paralysis 460 and affinity 0', () => {
    expect(w).toMatchObject({ name: 'Dragonwood Godflute', hornNotes: 'POC', affinity: 0, element: { type: 'Paralysis', value: 460 } })
  })

  it('effective = 460 * 1 * 1.13 = 519.8; with Status Atk +2: 460 * 1.25 * 1.13 = 649.75; song off: 460', () => {
    expect(run({}, []).instances[0].effectiveShown).toBeCloseTo(460, 9)
    const on = run({}, ['song:status'])
    expect(on.instances[0]).toMatchObject({ kind: 'status', type: 'Paralysis', shownBase: 460, critFactor: 1 })
    expect(on.instances[0].effectiveShown).toBeCloseTo(519.8, 9)
    expect(run({ 48: 15 }, ['skill:status', 'song:status']).instances[0].effectiveShown).toBeCloseTo(649.75, 9)
  })

  it('the multiplier order: status percent, song, then Status Crit (affinity 30, Great Sword-like 1.045): 470 * 1.13 * 1.045', () => {
    const syn = mkWeapon(1, 0, {
      class: 'Hunting Horn',
      hornNotes: 'POC',
      attack: 1248,
      affinity: 30,
      element: { type: 'Poison', value: 470 },
      sharpness: { base: [0, 0, 0, 0, 0, 1, 0], plus: [0, 0, 0, 0, 0, 1, 0] },
    })
    // Hunting Horn Status Crit m = 1.20: factor 1 + 0.3 * 0.2 = 1.06
    expect(run({ 131: 10 }, ['song:status', 'skill:status-crit'], syn).instances[0].effectiveShown).toBeCloseTo(470 * 1.13 * 1.06, 9)
  })

  it('raw, EFR and defense are unchanged by the song', () => {
    const off = run({}, [])
    const on = run({}, ['song:status'])
    expect(on.efrTrue).toBe(off.efrTrue)
    expect(on.rawAfterBuffs).toBe(off.rawAfterBuffs)
    const d = (list: string[]) => calculateDefense({ base: 700, weaponClass: w.class, hornNotes: w.hornNotes, horn: data.horn, skills: {}, toggles: only(...list) }).total
    expect(d(['song:status'])).toBe(700)
  })

  it('an element instance is not changed by it (a POY horn with an element, song toggled on)', () => {
    const e = mkWeapon(1, 0, {
      class: 'Hunting Horn',
      hornNotes: 'POC',
      attack: 1248,
      affinity: 0,
      element: { type: 'Fire', value: 470 },
      sharpness: { base: [0, 0, 0, 0, 0, 1, 0], plus: [0, 0, 0, 0, 0, 1, 0] },
    })
    expect(run({}, ['song:status'], e).instances[0].effectiveShown).toBeCloseTo(470 * 1.125, 9)
  })

  it('the song has the owner value and its own group', () => {
    const eff = buff('song:status').effects[0]
    expect(eff).toMatchObject({ type: 'songStatus', group: 'song:status', value: 13 })
    expect(buff('song:status').hornEffect).toBe('Status Attack Boost')
  })
})
