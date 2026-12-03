import { describe, expect, it } from 'vitest'
import { loadRealData } from '@/data/real-data-fixture'
import type { Weapon } from '@/data/types'
import { visibleWithAncestors } from './hornNotes'
import { byShelling, filterFor, traitOf } from './weaponFilters'
import { buildWeaponTree } from './weaponTree'

const data = loadRealData()
const of = (cls: string) => data.weapons.filter((w) => w.class === cls)
const count = (ws: Weapon[], pick: (w: Weapon) => string | null) => {
  const c: Record<string, number> = {}
  for (const w of ws) c[pick(w) ?? 'none'] = (c[pick(w) ?? 'none'] ?? 0) + 1
  return c
}
const phial = (w: Weapon) => w.extra.phial
const shelling = (w: Weapon) => w.extra.shellingType

// Counts taken from public/data/weapons.json (extra.phial, extra.shellingType): every weapon of these classes has exactly one value.
describe('values in the data', () => {
  it('Switch Axe: 156 weapons, 6 phial types', () => {
    expect(of('Switch Axe')).toHaveLength(156)
    expect(count(of('Switch Axe'), phial)).toEqual({ Dragon: 12, Element: 49, Exhaust: 11, Paralysis: 10, Poison: 5, Power: 69 })
  })
  it('Charge Blade: 100 weapons, 2 phial types', () => {
    expect(of('Charge Blade')).toHaveLength(100)
    expect(count(of('Charge Blade'), phial)).toEqual({ Element: 30, Impact: 70 })
  })
  it('Gunlance: 180 weapons, 15 shelling values (3 types x levels 1 to 5)', () => {
    expect(of('Gunlance')).toHaveLength(180)
    const c = count(of('Gunlance'), shelling)
    expect(c).toEqual({
      'Long 1': 11, 'Long 2': 17, 'Long 3': 15, 'Long 4': 20, 'Long 5': 11,
      'Normal 1': 12, 'Normal 2': 15, 'Normal 3': 13, 'Normal 4': 15, 'Normal 5': 11,
      'Wide 1': 5, 'Wide 2': 7, 'Wide 3': 10, 'Wide 4': 15, 'Wide 5': 3,
    })
    expect(Object.values(c).reduce((a, b) => a + b, 0)).toBe(180)
  })
  it('the counts add up to the class size, so no weapon is without a value', () => {
    for (const [cls, pick] of [['Switch Axe', phial], ['Charge Blade', phial], ['Gunlance', shelling]] as const) {
      expect(of(cls).every((w) => !!pick(w))).toBe(true)
    }
  })
})

describe('filterFor', () => {
  const opts = (cls: string) => filterFor(cls, data.horn, of(cls))!.options

  it('options: sorted, unique, non-empty', () => {
    expect(opts('Switch Axe')).toEqual(['Dragon', 'Element', 'Exhaust', 'Paralysis', 'Poison', 'Power'])
    expect(opts('Charge Blade')).toEqual(['Element', 'Impact'])
    expect(opts('Gunlance')).toHaveLength(15)
    for (const cls of ['Switch Axe', 'Charge Blade', 'Gunlance', 'Hunting Horn']) {
      const o = opts(cls)
      expect(new Set(o).size).toBe(o.length)
      expect(o.every((x) => x !== '')).toBe(true)
    }
  })

  it('Gunlance options sort by type, then numeric level', () => {
    expect(opts('Gunlance')).toEqual([
      'Long 1', 'Long 2', 'Long 3', 'Long 4', 'Long 5',
      'Normal 1', 'Normal 2', 'Normal 3', 'Normal 4', 'Normal 5',
      'Wide 1', 'Wide 2', 'Wide 3', 'Wide 4', 'Wide 5',
    ])
    expect(['Long 10', 'Long 2', 'Wide 1', 'Long 1'].sort(byShelling)).toEqual(['Long 1', 'Long 2', 'Long 10', 'Wide 1'])
  })

  it('labels and defaults', () => {
    const f = (cls: string) => filterFor(cls, data.horn, of(cls))!
    expect([f('Switch Axe').label, f('Switch Axe').any]).toEqual(['Phial type', 'Any phial'])
    expect([f('Charge Blade').label, f('Charge Blade').any]).toEqual(['Phial type', 'Any phial'])
    expect([f('Gunlance').label, f('Gunlance').any]).toEqual(['Shelling', 'Any shelling'])
    expect([f('Hunting Horn').label, f('Hunting Horn').any]).toEqual(['Plays song effect', 'Any song'])
  })

  it('other classes have no filter', () => {
    for (const cls of ['Great Sword', 'Long Sword', 'Hammer', 'Lance', 'Bow', 'Light Bowgun']) expect(filterFor(cls, data.horn, of(cls))).toBeNull()
  })

  it('the predicate returns exactly the weapons with that value', () => {
    const sa = filterFor('Switch Axe', data.horn, of('Switch Axe'))!
    expect(of('Switch Axe').filter((w) => sa.matches(w, 'Dragon')).map((w) => w.extra.phial)).toEqual(Array(12).fill('Dragon'))
    const gl = filterFor('Gunlance', data.horn, of('Gunlance'))!
    expect(of('Gunlance').filter((w) => gl.matches(w, 'Wide 5'))).toHaveLength(3)
    expect(of('Gunlance').filter((w) => gl.matches(w, 'Long 10'))).toHaveLength(0)
  })

  it('the horn filter keeps its messages', () => {
    const h = filterFor('Hunting Horn', data.horn, of('Hunting Horn'))!
    expect(h.empty).toBe('No horns play this effect')
    expect(h.count(35)).toBe('35 horns play this effect')
    expect(h.count(1)).toBe('1 horn plays this effect')
    expect(filterFor('Gunlance', data.horn, of('Gunlance'))!.empty).toBe('No weapons match')
  })
})

describe('traitOf (the value on the stats line)', () => {
  it('phial for Switch Axe and Charge Blade, shelling for Gunlance, nothing for other classes', () => {
    expect(traitOf(of('Switch Axe')[0])).toEqual({ label: 'Phial', value: of('Switch Axe')[0].extra.phial })
    expect(traitOf(of('Charge Blade')[0])?.label).toBe('Phial')
    expect(traitOf(of('Gunlance')[0])?.label).toBe('Shelling')
    expect(traitOf(of('Great Sword')[0])).toBeNull()
    expect(traitOf(of('Hunting Horn')[0])).toBeNull()
  })
  it('a weapon without a value shows nothing', () => {
    expect(traitOf({ ...of('Gunlance')[0], extra: { ...of('Gunlance')[0].extra, shellingType: null } })).toBeNull()
  })
})

describe('real trees with a filter', () => {
  const check = (cls: string, value: string) => {
    const ws = of(cls)
    const f = filterFor(cls, data.horn, ws)!
    const tree = buildWeaponTree(ws)
    const byId = new Map(ws.map((w) => [w.id, w]))
    const match = (id: number) => f.matches(byId.get(id)!, value)
    const { visible, ancestorOnly } = visibleWithAncestors(tree.rows.map((r) => ({ id: r.weapon.id, parentId: r.parentId })), match)
    const parentOf = new Map(tree.rows.map((r) => [r.weapon.id, r.parentId]))
    const matches = ws.filter((w) => match(w.id)).length
    expect(matches).toBeGreaterThan(0)
    expect(visible.size - ancestorOnly.size).toBe(matches)
    for (const id of visible) {
      const p = parentOf.get(id) ?? null
      if (p !== null && parentOf.has(p)) expect(visible.has(p)).toBe(true) // no visible node has a hidden parent
      if (ancestorOnly.has(id)) {
        expect(match(id)).toBe(false)
        expect(tree.rows.some((r) => r.parentId === id && visible.has(r.weapon.id))).toBe(true) // a path to a match
      } else expect(match(id)).toBe(true)
    }
  }
  it('Switch Axe, phial Dragon', () => check('Switch Axe', 'Dragon'))
  it('Gunlance, shelling Long 3', () => check('Gunlance', 'Long 3'))
})
