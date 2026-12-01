import { describe, expect, it } from 'vitest'
import { loadRealData } from '@/data/real-data-fixture'
import type { Weapon } from '@/data/types'
import { mkWeapon } from '@/state/fixtures'
import { BUFFS, SONG_BUFF_BY_EFFECT } from './buffRegistry'
import { calculateDamage, calculateDefense, defaultToggles, hornSongs, listToggles } from './damage'

const data = loadRealData()
const horns = data.weapons.filter((w) => w.class === 'Hunting Horn')
const IDS = Object.keys(defaultToggles())
/** Every buff off except the ids in `on`, so a test turns on only what it checks. */
const only = (...on: string[]) => ({ ...Object.fromEntries(IDS.map((id) => [id, false])), ...Object.fromEntries(on.map((id) => [id, true])) })
const real = (id: number) => data.weapons.find((w) => w.id === id) as Weapon

/** The song buff ids a note code can play, by the registry's own availability (through listToggles). */
const songsOf = (notes: string): string[] => {
  const w = mkWeapon(1, 0, { class: 'Hunting Horn', hornNotes: notes })
  return (listToggles(w, {}, BUFFS, [], data.horn).find((g) => g.source === 'song')?.buffs ?? []).map((b) => b.id).sort()
}

// The in-game table: which supported songs each of the 25 note codes can play (everything else is ignored).
const EXPECTED: Record<string, string[]> = {
  PBR: ['song:attack-l', 'song:defense-l'],
  PBY: ['song:defense-l'],
  PCB: ['song:defense-l'],
  PCG: [],
  PCR: ['song:attack-l'],
  PGB: ['song:defense-l'],
  PGR: ['song:attack-l'],
  POB: ['song:attack-defense-s', 'song:defense-l'],
  POC: ['song:status'],
  POG: ['song:affinity'],
  POR: ['song:attack-l'],
  POY: ['song:element'],
  PYC: ['song:element'],
  PYG: ['song:element'],
  PYR: ['song:attack-s'],
  WBR: ['song:attack-s', 'song:defense-s'],
  WBY: ['song:defense-s'],
  WCB: ['song:defense-s'],
  WCG: [],
  WCR: ['song:attack-s'],
  WGB: ['song:defense-s'],
  WRY: ['song:attack-s'],
  WYC: ['song:element'],
  WYG: [],
  WYR: ['song:attack-s'],
}

describe('which songs a horn can play', () => {
  it('the 25 note codes of the real horns are exactly the ones in the table', () => {
    expect([...new Set(horns.map((h) => h.hornNotes))].sort()).toEqual(Object.keys(EXPECTED).sort())
  })

  it('literal table: the available song buffs per note code', () => {
    for (const [notes, ids] of Object.entries(EXPECTED)) expect(songsOf(notes), notes).toEqual([...ids].sort())
  })

  it('data-driven: a code gets a song buff exactly when horn.json has a row with its effect name', () => {
    for (const notes of new Set(horns.map((h) => h.hornNotes))) {
      const fromData = data.horn
        .filter((r) => r.notes === notes && r.effect1 in SONG_BUFF_BY_EFFECT)
        .map((r) => SONG_BUFF_BY_EFFECT[r.effect1])
      expect(songsOf(notes as string), String(notes)).toEqual([...new Set(fromData)].sort())
    }
  })

  it('every mapped effect name exists in horn.json, and every song buff has one', () => {
    const names = new Set(data.horn.map((r) => r.effect1))
    for (const effect of Object.keys(SONG_BUFF_BY_EFFECT)) expect(names.has(effect), effect).toBe(true)
    expect(Object.values(SONG_BUFF_BY_EFFECT).sort()).toEqual(BUFFS.filter((b) => b.source === 'song').map((b) => b.id).sort())
  })

  it('a weapon without notes, a missing code or no rows plays nothing', () => {
    expect(hornSongs(real(5014), data.horn).size).toBe(0) // Great Sword
    expect(hornSongs({ hornNotes: 'XXX' }, data.horn).size).toBe(0)
    expect(hornSongs(real(5984), []).size).toBe(0)
    expect(hornSongs(null, data.horn).size).toBe(0)
  })
})

describe('song arithmetic (explicit toggles, items off)', () => {
  const dmg = (w: Weapon, on: string[], horn = data.horn) => {
    const r = calculateDamage({ weapon: w, skills: {}, toggles: only(...on), horn })
    if (!r.ok) throw new Error(r.reason)
    return r
  }
  const def = (w: Weapon, on: string[], base = 700) =>
    calculateDefense({ base, weaponClass: w.class, hornNotes: w.hornNotes, horn: data.horn, skills: {}, toggles: only(...on) })

  it('Rinforzato 5984 (PBR, true raw 240, affinity 0, white): Attack Boost (L) 240 * 1.2 * 1.32 = 380.16; off 240 * 1.32 = 316.8', () => {
    const w = real(5984)
    expect(w).toMatchObject({ hornNotes: 'PBR', attack: 1248, affinity: 0 })
    expect(dmg(w, ['song:attack-l']).efrTrue).toBeCloseTo(380.16, 9)
    expect(dmg(w, []).efrTrue).toBeCloseTo(316.8, 9)
  })

  it('Defense Boost (S) is not available on a PBR horn: toggled on, it changes nothing', () => {
    const w = real(5984)
    expect(dmg(w, ['song:defense-s']).efrTrue).toBeCloseTo(316.8, 9)
    expect(def(w, ['song:defense-s']).total).toBe(700)
    expect(def(w, ['song:defense-l']).total).toBeCloseTo(840, 9) // available: 700 * 1.2
  })

  it('no horn rows given: no song has any effect', () => {
    expect(dmg(real(5984), ['song:attack-l'], []).efrTrue).toBeCloseTo(316.8, 9)
  })

  it('a POB horn (Vadya Muse 6082, true raw 170): Attack & Defense Boost (S) is +15% attack and +15% defense', () => {
    const w = real(6082)
    expect(w).toMatchObject({ hornNotes: 'POB', attack: 884 })
    const r = dmg(w, ['song:attack-defense-s'])
    expect(r.trueRaw).toBeCloseTo(170, 9)
    expect(r.rawAfterBuffs).toBeCloseTo(170 * 1.15, 9) // 195.5
    expect(def(w, ['song:attack-defense-s']).total).toBeCloseTo(805, 9) // 700 * 1.15
  })

  it('POB with Defense Boost (L) also on: the defense song group takes the best, 20%: 840; the attack stays 15%', () => {
    const w = real(6082)
    const on = ['song:attack-defense-s', 'song:defense-l']
    expect(def(w, on).total).toBeCloseTo(840, 9)
    expect(dmg(w, on).rawAfterBuffs).toBeCloseTo(170 * 1.15, 9)
  })

  it('the shared toggle: Attack & Defense Boost (S) off removes its attack and its defense effect, and lists in both sections', () => {
    const w = real(6082)
    const off = ['song:defense-l'] // the shared buff stays off
    expect(dmg(w, off).rawAfterBuffs).toBeCloseTo(170, 9)
    expect(def(w, off).total).toBeCloseTo(840, 9)
    expect(def(w, ['song:attack-defense-s']).songFactor).toBeCloseTo(1.15, 12)
    const shared = listToggles(w, {}, BUFFS, [], data.horn).flatMap((g) => g.buffs).find((b) => b.id === 'song:attack-defense-s')
    expect(shared?.areas).toEqual(['attack', 'defense'])
  })

  it('a Great Sword with a song toggled on gets no song effect', () => {
    const gs = real(5014)
    const all = ['song:attack-s', 'song:attack-l', 'song:defense-s', 'song:defense-l', 'song:attack-defense-s', 'song:affinity', 'song:element', 'song:status']
    expect(dmg(gs, all).efrTrue).toBeCloseTo(240 * 1.32 * 1.075, 9)
    expect(def(gs, all).total).toBe(700)
  })

  it('Elemental Attack Boost (+20% element) and the affinity song (+20 points) keep their values', () => {
    const w = mkWeapon(1, 0, {
      class: 'Hunting Horn',
      hornNotes: 'POG',
      attack: 1248,
      affinity: 0,
      sharpness: { base: [0, 0, 0, 0, 0, 1, 0], plus: [0, 0, 0, 0, 0, 1, 0] },
    })
    expect(dmg(w, ['song:affinity']).affinity).toBe(20)
    const e = mkWeapon(1, 0, { ...w, hornNotes: 'POY', element: { type: 'Fire', value: 470 } })
    expect(dmg(e, ['song:element']).instances[0].effectiveShown).toBeCloseTo(470 * 1.2 * 1.125, 9)
  })

  it('the song entries have the in-game values', () => {
    const v = (id: string, type: string) => BUFFS.find((b) => b.id === id)?.effects.find((e) => e.type === type)?.value
    expect([v('song:attack-s', 'songRaw'), v('song:attack-l', 'songRaw'), v('song:defense-s', 'songDefense'), v('song:defense-l', 'songDefense')]).toEqual([15, 20, 15, 20])
    expect([v('song:attack-defense-s', 'songRaw'), v('song:attack-defense-s', 'songDefense'), v('song:element', 'songElement'), v('song:affinity', 'affinityAdd')]).toEqual([15, 15, 20, 20])
  })
})
