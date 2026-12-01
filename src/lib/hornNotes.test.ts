import { describe, expect, it } from 'vitest'
import { loadRealData } from '@/data/real-data-fixture'
import { buildWeaponTree } from './weaponTree'
import { countedIn, distinctEffects, effectsByNotes, notesLabel, noteName, songsForNotes, visibleWithAncestors } from './hornNotes'

const data = loadRealData()
const rows = data.horn
const hornWeapons = data.weapons.filter((w) => w.class === 'Hunting Horn')

describe('data facts these tests rely on (counted from public/data/horn.json and weapons.json)', () => {
  it('143 song rows with 26 notes codes; the 150 horns use 25 of them (WGR has rows but no weapon)', () => {
    expect(rows).toHaveLength(143)
    expect(new Set(rows.map((r) => r.notes)).size).toBe(26)
    expect(hornWeapons).toHaveLength(150)
    const used = new Set(hornWeapons.map((w) => w.hornNotes))
    expect(used.size).toBe(25)
    expect(used.has('WGR')).toBe(false)
  })
})

describe('songsForNotes', () => {
  it('PYR: the 6 rows of horn.json, 3 of them Attack Boost (S)', () => {
    const s = songsForNotes(rows, 'PYR')
    expect(s.map((r) => r.song)).toEqual(['PP', 'PRY', 'RYP', 'YPR', 'YRP', 'YYY'])
    expect(s.every((r) => r.notes === 'PYR')).toBe(true)
    expect(s.filter((r) => r.effect1 === 'Attack Boost (S)')).toHaveLength(3)
  })

  it('rows per code, over the 25 codes horns use, add up to 139 (143 rows minus the 4 rows of WGR)', () => {
    const codes = [...new Set(hornWeapons.map((w) => w.hornNotes!))]
    expect(codes.reduce((n, c) => n + songsForNotes(rows, c).length, 0)).toBe(139)
    expect(songsForNotes(rows, 'WGR')).toHaveLength(4)
  })

  it('an unknown code has no rows', () => {
    expect(songsForNotes(rows, 'ZZZ')).toEqual([])
  })
})

describe('distinctEffects', () => {
  const list = distinctEffects(rows)
  it('65 names, sorted, no empty or N/A, no duplicates', () => {
    expect(list).toHaveLength(65)
    expect(list).toEqual([...list].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)))
    expect(new Set(list).size).toBe(list.length)
    expect(list).not.toContain('')
    expect(list).not.toContain('N/A')
  })
  it('includes effects of both columns', () => {
    expect(list).toContain('Attack Boost (L)')
    expect(list).toContain('Defense Boost (S)')
    expect(list).toContain('Status Attack Boost')
    expect(list).toContain('Attack Boost Bonus') // only ever effect2
  })
})

describe('effectsByNotes', () => {
  const by = effectsByNotes(rows)
  it('Attack Boost (S) as effect1: PYR, WBR, WCR, WRY, WYR, and WGR (which no horn uses)', () => {
    const codes = [...by].filter(([c]) => rows.some((r) => r.notes === c && r.effect1 === 'Attack Boost (S)')).map(([c]) => c).sort()
    expect(codes).toEqual(['PYR', 'WBR', 'WCR', 'WGR', 'WRY', 'WYR'])
  })
  it('no code has Attack Boost (S) only as effect2', () => {
    const only2 = [...by].filter(([c, set]) => set.has('Attack Boost (S)') && !rows.some((r) => r.notes === c && r.effect1 === 'Attack Boost (S)'))
    expect(only2).toEqual([])
  })
  it('a code plays an effect from either column', () => {
    expect(by.get('PBR')?.has('Attack Boost (L)')).toBe(true)
    expect(by.get('PBR')?.has('Attack Boost Bonus')).toBe(true)
    expect(by.get('PBR')?.has('N/A')).toBe(false)
  })
})

describe('visibleWithAncestors', () => {
  // A has children B and D; B has child C.
  const nodes = [
    { id: 1, parentId: null }, // A
    { id: 2, parentId: 1 }, // B
    { id: 3, parentId: 2 }, // C
    { id: 4, parentId: 1 }, // D
  ]
  it('a match on C shows A, B and C; A and B are ancestor-only; D is hidden', () => {
    const r = visibleWithAncestors(nodes, (id) => id === 3)
    expect([...r.visible].sort()).toEqual([1, 2, 3])
    expect([...r.ancestorOnly].sort()).toEqual([1, 2])
  })
  it('matches on B and C: A is ancestor-only, B and C are matches', () => {
    const r = visibleWithAncestors(nodes, (id) => id === 2 || id === 3)
    expect([...r.visible].sort()).toEqual([1, 2, 3])
    expect([...r.ancestorOnly]).toEqual([1])
  })
  it('no match shows nothing', () => {
    const r = visibleWithAncestors(nodes, () => false)
    expect(r.visible.size).toBe(0)
    expect(r.ancestorOnly.size).toBe(0)
  })
  it('a parent outside the nodes ends the walk', () => {
    const r = visibleWithAncestors([{ id: 5, parentId: 99 }], () => true)
    expect([...r.visible]).toEqual([5])
  })

  it('real Hunting Horn tree, filter "Attack Boost (L)": every visible node is a match or an ancestor of one, none has a hidden parent', () => {
    const by = effectsByNotes(rows)
    const tree = buildWeaponTree(hornWeapons)
    const byId = new Map(hornWeapons.map((w) => [w.id, w]))
    const match = (id: number) => by.get(byId.get(id)?.hornNotes ?? '')?.has('Attack Boost (L)') === true
    const { visible, ancestorOnly } = visibleWithAncestors(tree.rows.map((r) => ({ id: r.weapon.id, parentId: r.parentId })), match)
    expect(visible.size).toBeGreaterThan(0)
    const parentOf = new Map(tree.rows.map((r) => [r.weapon.id, r.parentId]))
    for (const id of visible) {
      const p = parentOf.get(id) ?? null
      if (p !== null && parentOf.has(p)) expect(visible.has(p)).toBe(true)
      if (ancestorOnly.has(id)) {
        expect(match(id)).toBe(false)
        expect(tree.rows.some((r) => r.parentId === id && visible.has(r.weapon.id))).toBe(true) // has a visible child, so it is on a path to a match
      } else expect(match(id)).toBe(true)
    }
    // Horns with the notes PBR, PCR, PGR, POR play Attack Boost (L); every one of them is shown.
    for (const w of hornWeapons) if (['PBR', 'PCR', 'PGR', 'POR'].includes(w.hornNotes!)) expect(visible.has(w.id)).toBe(true)
  })
})

describe('notes and counted marks', () => {
  it('color names', () => {
    expect(noteName('P')).toBe('Purple')
    expect(notesLabel('PBR')).toBe('Purple, Blue, Red')
    expect(notesLabel('WOYGC')).toBe('White, Orange, Yellow, Green, Cyan')
    expect(notesLabel('X')).toBe('Unknown note X')
    expect(noteName('__proto__')).toBe('Unknown note __proto__')
  })
  it('counted in damage, defense, both, or not at all', () => {
    expect(countedIn('Attack Boost (L)')).toEqual(['damage'])
    expect(countedIn('Defense Boost (L)')).toEqual(['defense'])
    expect(countedIn('Attack & Defense Boost (S)')).toEqual(['damage', 'defense'])
    expect(countedIn('Health Boost (L)')).toEqual([])
    expect(countedIn('constructor')).toEqual([])
  })
})
