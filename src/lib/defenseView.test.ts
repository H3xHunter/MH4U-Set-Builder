import { describe, expect, it } from 'vitest'
import { loadRealData } from '@/data/real-data-fixture'
import { applyAction, emptyBuild, type Action, type BuildContext } from '@/state/build'
import { deriveDefense } from '@/state/damage'
import { deriveBuild, type DerivedBuild } from '@/state/derive'
import { mkArmor, mkData, mkWeapon } from '@/state/fixtures'
import { defaultToggles } from './damage'
import { breakdownParts, damageReduction, damageTaken, defenseView as defenseViewOf, formatDefense, formatPercent, formatSigned } from './defenseView'

/** The old numbers: Armorcharm and Armortalon (on by default, +30) switched off. */
const NO_ITEMS = { ...defaultToggles(), 'item:armorcharm': false, 'item:armortalon': false }
const defenseView = (d: DerivedBuild, level: 'normal' | 'max') => defenseViewOf(d, level, deriveDefense(d, NO_ITEMS))

describe('damageReduction', () => {
  it.each([
    [0, '0.0%'],
    [80, '50.0%'],
    [38, '32.2%'],
    [294, '78.6%'],
    [348, '81.3%'],
  ])('defense %i -> %s', (defense, text) => {
    expect(formatPercent(damageReduction(defense)!)).toBe(text)
  })

  it('is null when 80 + defense <= 0', () => {
    expect(damageReduction(-80)).toBeNull()
    expect(damageReduction(-100)).toBeNull()
    expect(damageReduction(-79)).not.toBeNull()
  })
})

describe('damageTaken', () => {
  it('is the complement of the reduction', () => {
    expect(formatPercent(damageTaken(0)!)).toBe('100.0%')
    expect(formatPercent(damageTaken(80)!)).toBe('50.0%')
    expect(formatPercent(damageTaken(348)!)).toBe('18.7%')
    expect(damageTaken(-80)).toBeNull()
  })
})

describe('formatSigned', () => {
  it('uses the real minus sign and a plus for positives', () => {
    expect(formatSigned(2)).toBe('+2')
    expect(formatSigned(-3)).toBe('−3')
    expect(formatSigned(0)).toBe('0')
  })
})

describe('defenseView on the verified real-data build (defense 38 / 348, weapon bonus 20)', () => {
  const ctx: BuildContext = { data: loadRealData(), charms: [] }
  const actions: Action[] = [
    { type: 'setArmor', slot: 'chest', armorId: 2021 },
    { type: 'setArmor', slot: 'legs', armorId: 1953 },
    { type: 'setArmor', slot: 'waist', armorId: 1993 },
    { type: 'setWeapon', weapon: { kind: 'data', weaponId: 5007 } },
  ]
  const normal = actions.reduce((s, a) => applyAction(s, a, ctx), emptyBuild())
  const max = applyAction(normal, { type: 'setArmorLevel', level: 'max' }, ctx)

  it('normal level', () => {
    const v = defenseView(deriveBuild(normal, ctx), 'normal')
    expect(v).toMatchObject({ total: 58, armor: 38, weaponBonus: 20, flatTotal: 0, percentFactor: 1, songFactor: 1, hasAnything: true, fallbackCount: 0 })
    expect(formatPercent(v.reduction!)).toBe('42.0%')
    expect(formatPercent(v.taken!)).toBe('58.0%')
    expect(v.resist.map((r) => [r.key, r.value])).toEqual([['fire', 0], ['water', -4], ['thunder', -3], ['ice', 2], ['dragon', -1]])
    expect(v.resist.map((r) => r.label)).toEqual(['Fire', 'Water', 'Thun.', 'Ice', 'Dragon'])
  })

  it('max level changes the total and the reduction', () => {
    const v = defenseView(deriveBuild(max, ctx), 'max')
    expect(v).toMatchObject({ total: 368, armor: 348, weaponBonus: 20, flatTotal: 0 })
    expect(formatPercent(v.reduction!)).toBe('82.1%')
    expect(formatPercent(v.taken!)).toBe('17.9%')
  })
})

describe('defenseView edge cases', () => {
  const data = mkData({
    armor: [
      mkArmor(1, 'head', 0, { defense: 10, maxDefense: 50 }),
      mkArmor(2, 'chest', 0, { defense: 20, maxDefense: null }),
      mkArmor(3, 'arms', 0, { defense: 0, maxDefense: 0 }),
    ],
    weapons: [mkWeapon(100, 0, { defenseBonus: 7 }), mkWeapon(101, 0)],
  })
  const ctx: BuildContext = { data, charms: [] }
  const build = (...a: Action[]) => a.reduce((s, x) => applyAction(s, x, ctx), emptyBuild())

  it('empty build: nothing to show', () => {
    const v = defenseView(deriveBuild(emptyBuild(), ctx), 'normal')
    expect(v).toMatchObject({ hasAnything: false, reduction: null, taken: null, total: 0 })
  })

  it('a weapon bonus alone counts as something; a weapon without bonus does not', () => {
    expect(defenseView(deriveBuild(build({ type: 'setWeapon', weapon: { kind: 'data', weaponId: 100 } }), ctx), 'normal').hasAnything).toBe(true)
    expect(defenseView(deriveBuild(build({ type: 'setWeapon', weapon: { kind: 'data', weaponId: 101 } }), ctx), 'normal').hasAnything).toBe(false)
  })

  it('a worn piece with 0 defense still counts as equipped', () => {
    const v = defenseView(deriveBuild(build({ type: 'setArmor', slot: 'arms', armorId: 3 }), ctx), 'normal')
    expect(v.hasAnything).toBe(true)
    expect(formatPercent(v.reduction!)).toBe('0.0%')
  })

  it('fallback count only applies at max level', () => {
    const s = build({ type: 'setArmor', slot: 'chest', armorId: 2 }, { type: 'setArmor', slot: 'head', armorId: 1 })
    const max = applyAction(s, { type: 'setArmorLevel', level: 'max' }, ctx)
    expect(defenseView(deriveBuild(s, ctx), 'normal').fallbackCount).toBe(0)
    const v = defenseView(deriveBuild(max, ctx), 'max')
    expect(v.fallbackCount).toBe(1)
    expect(v.armor).toBe(70)
  })
})

describe('breakdownParts', () => {
  const v = (armor: number, weaponBonus: number, percentFactor = 1, flatTotal = 0, songFactor = 1) => ({ armor, weaponBonus, percentFactor, flatTotal, songFactor })

  it('omits neutral parts and signs the weapon and flat parts', () => {
    expect(breakdownParts(v(38, 20))).toEqual(['Armor 38', 'Weapon +20'])
    expect(breakdownParts(v(0, 20))).toEqual(['Weapon +20'])
    expect(breakdownParts(v(0, 0))).toEqual(['Armor 0'])
  })

  it('lists the percent factor, the flat sum and the song factor when they are not neutral', () => {
    expect(breakdownParts(v(700, 0, 1.3, 50, 1.2))).toEqual(['Armor 700', 'Percent buffs ×1.30', 'Flat buffs +50', 'Song ×1.20'])
    expect(breakdownParts(v(38, 0, 1, -10))).toEqual(['Armor 38', 'Flat buffs \u221210'])
  })
})

describe('formatDefense', () => {
  it('an exact integer has no ".0"; otherwise one decimal; float noise is rounded away', () => {
    expect(formatDefense(750)).toBe('750')
    expect(formatDefense(1152.0000000000002)).toBe('1152')
    expect(formatDefense(1032.8)).toBe('1032.8')
    expect(formatDefense(1239.36)).toBe('1239.4')
    expect(formatDefense(0)).toBe('0')
    expect(formatDefense(-12.5)).toBe('-12.5')
  })
})

describe('defenseView with the default buffs', () => {
  const ctx: BuildContext = { data: mkData({ armor: [mkArmor(1, 'head', 0, { defense: 10 })] }), charms: [] }
  const withDefaults = (d: DerivedBuild) => defenseViewOf(d, 'normal', deriveDefense(d, defaultToggles()))

  it('Armorcharm and Armortalon (+30) count once something is equipped, but alone they do not make an empty build show a number', () => {
    const empty = withDefaults(deriveBuild(emptyBuild(), ctx))
    expect(empty).toMatchObject({ hasAnything: false, total: 30, reduction: null })
    const worn = withDefaults(deriveBuild(applyAction(emptyBuild(), { type: 'setArmor', slot: 'head', armorId: 1 }, ctx), ctx))
    expect(worn).toMatchObject({ hasAnything: true, total: 40, armor: 10, flatTotal: 30 })
    expect(formatPercent(worn.reduction!)).toBe('33.3%') // 1 - 80 / 120
  })
})

describe('defenseView with skill effects', () => {
  const trees = [
    { id: 32, name: 'Defense', tiers: [{ points: 10, name: 'Defense Up (S)', description: null }] },
    { id: 85, name: 'Fire Res', tiers: [{ points: 10, name: 'Fire Res +15', description: null }] },
  ]
  const data = mkData({ skills: trees, armor: [mkArmor(1, 'head', 0, { defense: 10, maxDefense: 50, skills: { '32': 10, '85': 10 }, res: { fire: 2, water: 0, thunder: 0, ice: 0, dragon: 0 } })] })
  const ctx: BuildContext = { data, charms: [] }
  const s = applyAction(emptyBuild(), { type: 'setArmor', slot: 'head', armorId: 1 }, ctx)

  it('total, breakdown inputs, reduction and resistances include the skills', () => {
    const v = defenseView(deriveBuild(s, ctx), 'normal')
    expect(v).toMatchObject({ total: 20, armor: 10, flatTotal: 10 })
    expect(formatPercent(v.reduction!)).toBe('20.0%')
    expect(v.resist.find((r) => r.key === 'fire')!.value).toBe(17)
  })

  it('a Defense skill alone (no armor, no weapon) still counts as something', () => {
    const charmCtx: BuildContext = { data, charms: [{ id: 'c', name: 'c', slots: 0, skills: { '32': 10 } }] }
    const withCharm = applyAction(emptyBuild(), { type: 'setCharm', charmId: 'c' }, charmCtx)
    const v = defenseView(deriveBuild(withCharm, charmCtx), 'normal')
    expect(v).toMatchObject({ hasAnything: true, total: 10, armor: 0 })
  })
})
