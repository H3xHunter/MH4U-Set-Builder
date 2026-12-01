import { describe, expect, it } from 'vitest'
import { loadRealData } from '@/data/real-data-fixture'
import type { Weapon } from '@/data/types'
import { mkWeapon } from '@/state/fixtures'
import { BUFFS } from './buffRegistry'
import { calculateDamage, defaultToggles, DEFAULT_TOGGLES, type SkillTotals } from './damage'
import { critText } from './damageView'
import { BLADEMASTER_CLASSES } from './weaponClass'

const data = loadRealData()
const gs = data.weapons.find((w) => w.id === 5014) as Weapon // Great Sword, true raw 240, +30% affinity, white
const IDS = Object.keys(defaultToggles())
/** Every buff off except the ids in `on`, so a test turns on only what it checks. */
const only = (...on: string[]) => ({ ...Object.fromEntries(IDS.map((id) => [id, false])), ...Object.fromEntries(on.map((id) => [id, true])) })
const WHITE = { base: [0, 0, 0, 0, 0, 1, 0], plus: [0, 0, 0, 0, 0, 1, 0] } as Weapon['sharpness']

const run = (weapon: Weapon, skills: SkillTotals, on: string[]) => {
  const r = calculateDamage({ weapon, skills, toggles: only(...on) })
  if (!r.ok) throw new Error(r.reason)
  return r
}
const efr = (skills: SkillTotals, on: string[]) => run(gs, skills, on).efrTrue

describe('raw skills (Great Sword 5014: true raw 240, +30% affinity, white)', () => {
  it('Peak Performance: 240 + 20 = 260, EFR 260 * 1.32 * 1.075 = 368.94', () => {
    expect(run(gs, { 55: 10 }, ['skill:peak-performance']).rawBeforeSong).toBe(260)
    expect(efr({ 55: 10 }, ['skill:peak-performance'])).toBeCloseTo(368.94, 9)
  })

  it('Peak Performance and Fleet Feet together: still +20 (one group, best wins)', () => {
    const r = run(gs, { 55: 10, 13: 10 }, ['skill:peak-performance', 'skill:fleet-feet'])
    expect(r.rawBeforeSong).toBe(260)
    expect(run(gs, { 13: 10 }, ['skill:fleet-feet']).rawBeforeSong).toBe(260)
  })

  it('Peak + Punishing Draw: 240 + 20 + 5 = 265, EFR 265 * 1.32 * 1.075 = 376.035', () => {
    const skills = { 55: 10, 21: 10 }
    expect(run(gs, skills, ['skill:peak-performance', 'skill:punishing-draw']).rawBeforeSong).toBe(265)
    expect(efr(skills, ['skill:peak-performance', 'skill:punishing-draw'])).toBeCloseTo(376.035, 9)
  })

  it('Punishing Draw and Sheath Control together: +5 only', () => {
    expect(run(gs, { 21: 10, 8: 10 }, ['skill:punishing-draw', 'skill:sheath-control']).rawBeforeSong).toBe(245)
    expect(run(gs, { 8: 10 }, ['skill:sheath-control']).rawBeforeSong).toBe(245)
  })

  it('Wrath Awoken: 240 * 1.3 = 312, EFR 312 * 1.32 * 1.075 = 442.728', () => {
    expect(run(gs, { 5: 10 }, ['skill:wrath-awoken']).rawBeforeSong).toBeCloseTo(312, 9)
    expect(efr({ 5: 10 }, ['skill:wrath-awoken'])).toBeCloseTo(442.728, 9)
  })

  it('Wrath Awoken with Adrenaline +2: the same 312 (one low-health group, best wins)', () => {
    expect(run(gs, { 5: 10, 46: 15 }, ['skill:wrath-awoken', 'skill:adrenaline']).rawBeforeSong).toBeCloseTo(312, 9)
  })

  it('Wrath Awoken with Fortify twice (another group): 240 * 1.3 * 1.2 = 374.4', () => {
    expect(run(gs, { 5: 10, 96: 10 }, ['skill:wrath-awoken', 'skill:fortify-2']).rawBeforeSong).toBeCloseTo(374.4, 9)
  })
})

describe('affinity skills (clamped to [-100, 100])', () => {
  it('Critical Draw: 30 + 100 clamps to 100, crit 1.25, EFR 240 * 1.32 * 1.25 = 396.0', () => {
    const r = run(gs, { 20: 10 }, ['skill:critical-draw'])
    expect(r.affinity).toBe(100)
    expect(r.critFactor).toBeCloseTo(1.25, 12)
    expect(r.efrTrue).toBeCloseTo(396.0, 9)
  })

  it('Latent Power +1 adds 30 and +2 adds 50: 30 + 50 = 80, crit 1.2, EFR 240 * 1.32 * 1.2 = 380.16', () => {
    expect(run(gs, { 25: 10 }, ['skill:latent-power']).affinity).toBe(60)
    const r = run(gs, { 25: 15 }, ['skill:latent-power'])
    expect(r.affinity).toBe(80)
    expect(r.efrTrue).toBeCloseTo(380.16, 9)
  })

  it('Latent Power +2 adds to Critical Eye (+20): 30 + 20 + 50 = 100, EFR 396.0', () => {
    const r = run(gs, { 25: 15, 37: 20 }, ['skill:latent-power', 'skill:expert'])
    expect(r.affinity).toBe(100)
    expect(r.efrTrue).toBeCloseTo(396.0, 9)
  })
})

describe('Elemental Crit and Status Crit: crit factor = 1 + max(A, 0) * (m - 1), the last multiplier', () => {
  const fire = (cls: string, affinity = 30) =>
    mkWeapon(1, 0, { class: cls, attack: 1152, affinity, sharpness: WHITE, element: { type: 'Fire', value: 620 } })
  const poison = (cls: string) => mkWeapon(1, 0, { class: cls, attack: 1152, affinity: 30, sharpness: WHITE, element: { type: 'Poison', value: 470 } })
  const ELE = ['skill:elemental-crit']
  const STA = ['skill:status-crit']
  const efe = (w: Weapon, skills: SkillTotals, on: string[]) => run(w, skills, on).instances[0]

  it('Great Sword Fire 620, A 0.3: 620 * 1.125 * (1 + 0.3 * 0.20) = 739.35', () => {
    const i = efe(fire('Great Sword'), { 130: 10 }, ELE)
    expect(i.effectiveShown).toBeCloseTo(739.35, 9)
    expect(i.critFactor).toBeCloseTo(1.06, 12)
  })

  it('Sword and Shield (m 1.35): 620 * 1.125 * 1.105 = 770.7375; Long Sword (m 1.25): 620 * 1.125 * 1.075 = 749.8125', () => {
    expect(efe(fire('Sword and Shield'), { 130: 10 }, ELE).effectiveShown).toBeCloseTo(770.7375, 9)
    expect(efe(fire('Long Sword'), { 130: 10 }, ELE).effectiveShown).toBeCloseTo(749.8125, 9)
  })

  it('negative affinity: factor 1, EFE 620 * 1.125 = 697.5; zero affinity too', () => {
    const neg = efe(fire('Great Sword', -20), { 130: 10 }, ELE)
    expect(neg.effectiveShown).toBeCloseTo(697.5, 9)
    expect(neg.critFactor).toBe(1)
    expect(efe(fire('Great Sword', 0), { 130: 10 }, ELE).critFactor).toBe(1)
  })

  it('skill off: factor 1 and no change', () => {
    const i = efe(fire('Great Sword'), { 130: 10 }, [])
    expect(i.critFactor).toBe(1)
    expect(i.effectiveShown).toBeCloseTo(697.5, 9)
  })

  it('Status Crit, Poison 470, A 0.3: Great Sword 470 * 1.045 = 491.15; Sword and Shield 470 * 1.06 = 498.2', () => {
    expect(efe(poison('Great Sword'), { 131: 10 }, STA).effectiveShown).toBeCloseTo(491.15, 9)
    expect(efe(poison('Sword and Shield'), { 131: 10 }, STA).effectiveShown).toBeCloseTo(498.2, 9)
  })

  it('Status Crit comes after Status Atk +2 (x1.25): 470 * 1.25 * 1.045 = 613.9375', () => {
    expect(efe(poison('Great Sword'), { 131: 10, 48: 15 }, [...STA, 'skill:status']).effectiveShown).toBeCloseTo(613.9375, 9)
  })

  it('each skill touches only its own kind', () => {
    const p = efe(poison('Great Sword'), { 130: 10 }, ELE)
    expect(p.effectiveShown).toBe(470)
    expect(p.critFactor).toBe(1)
    const f = efe(fire('Great Sword'), { 131: 10 }, STA)
    expect(f.effectiveShown).toBeCloseTo(697.5, 9)
    expect(f.critFactor).toBe(1)
  })

  it('the crit factor uses the final affinity, so Critical Draw lifts it: A = 1, Great Sword Fire 620 * 1.125 * 1.2 = 837', () => {
    expect(efe(fire('Great Sword'), { 130: 10, 20: 10 }, [...ELE, 'skill:critical-draw']).effectiveShown).toBeCloseTo(837, 9)
  })

  it('every blademaster class has the in-game multiplier (m) for both skills', () => {
    const ELE_M: Record<string, number> = { 'Great Sword': 1.2, 'Sword and Shield': 1.35, 'Dual Blades': 1.35 }
    const STA_M: Record<string, number> = { 'Great Sword': 1.15 }
    for (const c of BLADEMASTER_CLASSES) {
      const e = efe(fire(c), { 130: 10 }, ELE)
      expect(e.critFactor, `${c} element`).toBeCloseTo(1 + 0.3 * ((ELE_M[c] ?? 1.25) - 1), 12)
      const s = efe(poison(c), { 131: 10 }, STA)
      expect(s.critFactor, `${c} status`).toBeCloseTo(1 + 0.3 * ((STA_M[c] ?? 1.2) - 1), 12)
    }
  })

  it('critText names the skill and the factor, and is null for factor 1', () => {
    expect(critText({ kind: 'element', critFactor: 1.06 })).toBe('Elemental Crit ×1.06')
    expect(critText({ kind: 'status', critFactor: 1.045 })).toBe('Status Crit ×1.045')
    expect(critText({ kind: 'element', critFactor: 1 })).toBeNull()
  })
})

describe('registry entries of the remaining damage skills', () => {
  const entry = (id: string) => {
    const b = BUFFS.find((x) => x.id === id)
    if (!b) throw new Error(id)
    return b
  }
  const trees = new Map(data.skills.map((t) => [t.id, t]))

  it('tree ids and tiers are the expected ones (in-game values)', () => {
    const want: [string, number, string, number[]][] = [
      ['skill:punishing-draw', 21, 'Punishing Draw', [10]],
      ['skill:sheath-control', 8, 'Sheath Control', [10]],
      ['skill:critical-draw', 20, 'Critical Draw', [10]],
      ['skill:peak-performance', 55, 'Peak Performance', [10]],
      ['skill:fleet-feet', 13, 'Fleet Feet', [10]],
      ['skill:wrath-awoken', 5, 'Wrath Awoken', [10]],
      ['skill:latent-power', 25, 'Latent Power', [10, 15]],
      ['skill:elemental-crit', 130, 'Elemental Crit', [10]],
      ['skill:status-crit', 131, 'Status Crit', [10]],
    ]
    for (const [id, tree, tierName, tiers] of want) {
      const b = entry(id)
      expect(b.skill, id).toEqual({ tree, tiers })
      const t = trees.get(tree)
      expect(t?.tiers.map((x) => x.points), id).toEqual(expect.arrayContaining(tiers))
      expect(t?.tiers.some((x) => x.name.startsWith(tierName)), `${id}: tier named ${tierName}`).toBe(true)
    }
  })

  it('defaults: Peak Performance and Fleet Feet on; the draw skills, Wrath Awoken and Latent Power off; the crit skills on', () => {
    expect(DEFAULT_TOGGLES).toMatchObject({
      'skill:peak-performance': true,
      'skill:fleet-feet': true,
      'skill:elemental-crit': true,
      'skill:status-crit': true,
      'skill:punishing-draw': false,
      'skill:sheath-control': false,
      'skill:critical-draw': false,
      'skill:wrath-awoken': false,
      'skill:latent-power': false,
    })
  })

  it('conditions are shown to the user', () => {
    expect(entry('skill:punishing-draw').toggle?.condition).toBe('unsheathe attack')
    expect(entry('skill:peak-performance').toggle?.condition).toBe('full health')
    expect(entry('skill:wrath-awoken').toggle?.condition).toBe('health below 40%')
    expect(entry('skill:latent-power').toggle?.condition).toBe('Latent Power active (90 s)')
    expect(entry('skill:elemental-crit').toggle?.condition).toBeUndefined()
  })

  it('the crit effects carry plain data: a default percent and a byClass map of known classes', () => {
    for (const id of ['skill:elemental-crit', 'skill:status-crit']) {
      const e = entry(id).effects[0]
      expect(typeof e.value).toBe('number')
      for (const c of Object.keys(e.byClass ?? {})) expect(BLADEMASTER_CLASSES as readonly string[], `${id} ${c}`).toContain(c)
    }
  })
})
