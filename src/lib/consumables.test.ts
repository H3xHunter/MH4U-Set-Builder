import { describe, expect, it } from 'vitest'
import { loadRealData } from '@/data/real-data-fixture'
import type { Weapon } from '@/data/types'
import { ALL_SONG_ROWS, ALL_SONGS_NOTES } from '@/state/fixtures'
import { addItem, consumablesOf, INITIAL_CONTROLS, parseAddedItems, removeItem, resolveToggles } from '@/state/damageControls'
import { BUFFS, type Buff } from './buffRegistry'
import { calculateDamage, calculateDefense, defaultToggles, DEFAULT_TOGGLES, listToggles, type SkillTotals } from './damage'

const data = loadRealData()
const horn = data.weapons.find((w) => w.id === 5984) as Weapon // Rinforzato: true raw 240, affinity 0, white on the base bar
const IDS = Object.keys(defaultToggles())
/** Every buff off except the ids in `on`. */
const only = (...on: string[]) => ({ ...Object.fromEntries(IDS.map((id) => [id, false])), ...Object.fromEntries(on.map((id) => [id, true])) })
const efr = (on: string[], registry = BUFFS, skills: SkillTotals = {}) => {
  const r = calculateDamage({ weapon: horn, skills, toggles: only(...on), horn: data.horn }, registry)
  if (!r.ok) throw new Error(r.reason)
  return r
}
const def = (base: number, on: string[], skills: SkillTotals = {}, registry = BUFFS, weaponClass = 'Great Sword') =>
  calculateDefense(
    { base, weaponClass, hornNotes: weaponClass === 'Hunting Horn' ? ALL_SONGS_NOTES : null, horn: ALL_SONG_ROWS, skills, toggles: only(...on) },
    registry,
  )
const I = (id: string) => `item:${id}`

describe('attack consumables (Rinforzato, true raw 240, white 1.32, songs and charms off)', () => {
  it('Might Pill alone: (240 + 25) * 1.32 = 349.8', () => {
    expect(efr([I('might-pill')]).efrTrue).toBeCloseTo(349.8, 9)
  })
  it('Might Seed + Might Pill: the best of group D, 349.8', () => {
    expect(efr([I('might-seed'), I('might-pill')]).efrTrue).toBeCloseTo(349.8, 9)
    expect(efr([I('might-seed')]).efrTrue).toBeCloseTo(250 * 1.32, 9)
  })
  it('Kitchen Atk L (+7) with Might Pill: (240 + 7 + 25) * 1.32 = 359.04 (groups C and D add)', () => {
    expect(efr([I('kitchen-attack-l'), I('might-pill')]).efrTrue).toBeCloseTo(359.04, 9)
  })
  it('Demondrug + Mega Demondrug + Kitchen Atk S: the best of group C is +7: 247 * 1.32 = 326.04', () => {
    const r = efr([I('demondrug'), I('mega-demondrug'), I('kitchen-attack-s')])
    expect(r.rawBeforeSong).toBe(247)
    expect(r.efrTrue).toBeCloseTo(326.04, 9)
  })
  it('the consumables do not touch Powercharm and Powertalon: all on gives 240 + 7 + 25 + 6 + 9 = 287', () => {
    expect(efr([I('mega-demondrug'), I('might-pill'), 'item:powercharm', 'item:powertalon']).rawBeforeSong).toBe(287)
  })
})

describe('defense consumables (base 700 unless said)', () => {
  it('Adamant Seed +20 = 720; Adamant Pill +30% = 910; both on = 910 (not stacked)', () => {
    expect(def(700, [I('adamant-seed')]).total).toBe(720)
    expect(def(700, [I('adamant-pill')]).total).toBeCloseTo(910, 9)
    const both = def(700, [I('adamant-seed'), I('adamant-pill')])
    expect(both.total).toBeCloseTo(910, 9)
    expect(both.flatTotal).toBe(0) // the seed lost
  })

  it('mixed group: base 60: Seed 80 versus Pill 78, Seed wins; base 70: Seed 90 versus Pill 91, Pill wins', () => {
    const both = [I('adamant-seed'), I('adamant-pill')]
    expect(def(60, [I('adamant-seed')]).total).toBe(80)
    expect(def(60, [I('adamant-pill')]).total).toBeCloseTo(78, 9)
    expect(def(60, both).total).toBe(80)
    expect(def(70, [I('adamant-seed')]).total).toBe(90)
    expect(def(70, [I('adamant-pill')]).total).toBeCloseTo(91, 9)
    expect(def(70, both).total).toBeCloseTo(91, 9)
  })

  it('Adamant Pill + Defense Up (L) +20 + Armorskin +15: 700 * 1.3 + 20 + 15 = 945; with Defense Boost (L) x1.2 = 1134', () => {
    const on = [I('adamant-pill'), 'skill:defense', I('armorskin')]
    const r = def(700, on, { 32: 20 })
    expect(r).toMatchObject({ flatTotal: 35 })
    expect(r.total).toBeCloseTo(945, 9)
    expect(def(700, [...on, 'song:defense-l'], { 32: 20 }, BUFFS, 'Hunting Horn').total).toBeCloseTo(1134, 9)
  })

  it('Mega Armorskin + meal Defense Up (XL) share one group: only +25', () => {
    expect(def(700, [I('mega-armorskin'), I('meal-defense-xl')]).flatTotal).toBe(25)
    expect(def(700, [I('armorskin'), I('meal-defense-s')]).flatTotal).toBe(15)
    expect(def(700, [I('meal-defense-m')]).flatTotal).toBe(15)
  })

  it('they are separate from the Defense skill, Iron Wall and the charm and talon: they add', () => {
    expect(def(700, [I('mega-armorskin'), 'skill:defense', 'item:armorcharm', 'item:armortalon'], { 32: 25 }).total).toBe(700 + 25 + 25 + 12 + 18)
  })
})

describe('the mixed-group rule is general, not about Adamant', () => {
  const fake = (id: string, type: 'defensePercent' | 'defenseFlat' | 'rawPercent' | 'rawFlat', value: number, group = 'g'): Buff => ({
    id,
    label: id,
    source: 'item',
    toggle: { default: true },
    effects: [{ type, group, value }],
  })
  const on = (...ids: string[]) => Object.fromEntries(ids.map((id) => [id, true]))
  const defOf = (base: number, buffs: Buff[]) => calculateDefense({ base, weaponClass: 'Great Sword', skills: {}, toggles: on(...buffs.map((b) => b.id)) }, buffs)

  it('a tie goes to registry order (a +25 flat versus +25% on base 100, both orders)', () => {
    const flat = fake('x:flat', 'defenseFlat', 25)
    const pct = fake('x:pct', 'defensePercent', 25)
    expect(defOf(100, [flat, pct])).toMatchObject({ flatTotal: 25, percentFactor: 1, total: 125 })
    expect(defOf(100, [pct, flat])).toMatchObject({ flatTotal: 0, percentFactor: 1.25, total: 125 })
  })

  it('raw works the same way: +10% versus +30 flat on 240 (264 against 270): the flat wins', () => {
    const pct = fake('x:pct', 'rawPercent', 10, 'r')
    const flat = fake('x:flat', 'rawFlat', 30, 'r')
    const raw = (...ids: string[]) => {
      const toggles = { 'x:pct': ids.includes('x:pct'), 'x:flat': ids.includes('x:flat') }
      const r = calculateDamage({ weapon: horn, skills: {}, toggles, horn: data.horn }, [pct, flat])
      if (!r.ok) throw new Error(r.reason)
      return r.rawBeforeSong
    }
    expect(raw('x:pct', 'x:flat')).toBe(270)
    expect(raw('x:pct')).toBeCloseTo(264, 9)
  })

  it('groups of one type keep the old best-wins rule, and different groups still add or multiply', () => {
    const a = fake('x:a', 'defenseFlat', 10, 'one')
    const b = fake('x:b', 'defenseFlat', 30, 'one')
    const c = fake('x:c', 'defensePercent', 10, 'two')
    expect(defOf(100, [a, b, c])).toMatchObject({ flatTotal: 30 })
    expect(defOf(100, [a, b, c]).total).toBeCloseTo(100 * 1.1 + 30, 9)
  })
})

describe('registry entries and the controls helpers', () => {
  it('the in-game values, groups and defaults', () => {
    const v = (id: string) => BUFFS.find((b) => b.id === I(id))?.effects.map((e) => [e.type, e.group, e.value])
    expect(v('kitchen-attack-s')).toEqual([['rawFlat', 'raw-flat:consumable-c', 3]])
    expect(v('kitchen-attack-m')).toEqual([['rawFlat', 'raw-flat:consumable-c', 5]])
    expect(v('kitchen-attack-l')).toEqual([['rawFlat', 'raw-flat:consumable-c', 7]])
    expect(v('demondrug')).toEqual([['rawFlat', 'raw-flat:consumable-c', 5]])
    expect(v('mega-demondrug')).toEqual([['rawFlat', 'raw-flat:consumable-c', 7]])
    expect(v('might-seed')).toEqual([['rawFlat', 'raw-flat:consumable-d', 10]])
    expect(v('might-pill')).toEqual([['rawFlat', 'raw-flat:consumable-d', 25]])
    expect(v('armorskin')).toEqual([['defenseFlat', 'defense-flat:skin-food', 15]])
    expect(v('mega-armorskin')).toEqual([['defenseFlat', 'defense-flat:skin-food', 25]])
    expect(['s', 'm', 'l', 'xl'].map((k) => v(`meal-defense-${k}`)?.[0][2])).toEqual([10, 15, 20, 25])
    expect(v('adamant-seed')).toEqual([['defenseFlat', 'adamant', 20]])
    expect(v('adamant-pill')).toEqual([['defensePercent', 'adamant', 30]])
    expect(consumablesOf()).toHaveLength(15)
    for (const b of consumablesOf()) {
      expect(b.source).toBe('item')
      expect(DEFAULT_TOGGLES[b.id], b.id).toBe(false)
    }
  })

  it('the DB names are used for the real items (Armorskin 19 is in items.json; the rest are not shipped there)', () => {
    expect(data.items.find((i) => i.id === 19)?.name).toBe('Armorskin')
    expect(BUFFS.find((b) => b.id === I('armorskin'))?.label).toBe('Armorskin')
  })

  it('consumables are not among the always-present chips', () => {
    const ids = listToggles(horn, {}, BUFFS, [], data.horn).flatMap((g) => g.buffs.map((b) => b.id))
    expect(ids.some((id) => id.includes('might') || id.includes('adamant') || id.includes('armorskin'))).toBe(false)
    expect(ids).toEqual(expect.arrayContaining(['item:powercharm', 'item:armortalon']))
  })

  it('adding sets the toggle on; removing clears the chip and its toggle', () => {
    const c = addItem(INITIAL_CONTROLS, I('might-pill'))
    expect(c.added).toEqual([I('might-pill')])
    expect(resolveToggles(c)[I('might-pill')]).toBe(true)
    expect(efr(Object.keys(resolveToggles(c)).filter((k) => resolveToggles(c)[k])).rawBeforeSong).toBe(240 + 25 + 15) // items on by default (+15)
    const r = removeItem(c, I('might-pill'))
    expect(r.added).toEqual([])
    expect(r.overrides).toEqual({})
    expect(resolveToggles(r)[I('might-pill')]).toBe(false)
  })

  it('a turned-off added item stays in the list; duplicates, unknown ids and non-consumables are ignored', () => {
    const c = addItem(INITIAL_CONTROLS, I('armorskin'))
    expect(addItem(c, I('armorskin'))).toBe(c)
    expect(addItem(c, 'nope')).toBe(c)
    expect(addItem(c, 'item:powercharm')).toBe(c)
    expect(addItem(c, 'skill:attack')).toBe(c)
    expect(removeItem(c, I('might-pill'))).toBe(c)
    expect(removeItem(c, 'nope')).toBe(c)
  })

  it('the list is capped at the number of consumables', () => {
    const all = consumablesOf().map((b) => b.id)
    const full = all.reduce((c, id) => addItem(c, id), INITIAL_CONTROLS)
    expect(full.added).toEqual(all)
    const extra: Buff = { id: 'item:extra', label: 'x', source: 'item', consumable: 'x', toggle: { default: false }, effects: [] }
    expect(addItem(full, 'item:extra', [...BUFFS, extra]).added).toHaveLength(all.length + 1) // a registry with one more allows one more
    expect(addItem(full, all[0])).toBe(full)
  })

  it('parseAddedItems keeps known ids once, caps the list, never throws', () => {
    const ids = consumablesOf().map((b) => b.id)
    expect(parseAddedItems([I('might-pill'), I('might-pill'), 'nope', 5, null, I('armorskin')])).toEqual([I('might-pill'), I('armorskin')])
    expect(parseAddedItems('x')).toEqual([])
    expect(parseAddedItems(null)).toEqual([])
    expect(parseAddedItems({ length: 3 })).toEqual([])
    expect(parseAddedItems([...ids, ...ids, ...ids])).toEqual(ids)
    expect(parseAddedItems(new Proxy([], { get() { throw new Error('hostile') } }))).toEqual([])
  })
})
