import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { BUFFS } from '@/lib/buffRegistry'
import { loadRealData } from '@/data/real-data-fixture'
import type { SavedCharm } from '@/data/types'
import { emptyBuild, type BuildContext, type BuildState } from './build'
import { INITIAL_CONTROLS } from './damageControls'
import {
  BUILD_BACKUP_KEY,
  BUILD_KEY,
  createBuildStore,
  emptyState,
  MAX_TEXT,
  parseBuild,
  serialize,
  type PersistState,
  type StorageLike,
} from './persistBuild'

// Real ids from the data (hand-checked in src/state/real-data.test.ts):
//   weapon 5007 Great Sword, 2 slots;  chest 2021 (2 slots);  head 1914 (1 slot);  legs 1953 and waist 1993 (0 slots)
//   deco 1573 size 2;  deco 1572 size 1;  saved charm 'c1' with 1 slot
const data = loadRealData()
const charm: SavedCharm = { id: 'c1', name: 'Test charm', slots: 1, skills: { '118': 1 } }
const ctx: BuildContext = { data, charms: [charm] }
const VERSION = data.meta.dataVersion

const build: BuildState = {
  weapon: { kind: 'data', weaponId: 5007 },
  weaponDecos: [1572],
  armor: {
    head: { armorId: 1914, decos: [1572] },
    chest: { armorId: 2021, decos: [1573] },
    arms: null,
    waist: { armorId: 1993, decos: [] },
    legs: { armorId: 1953, decos: [] },
  },
  charm: { charmId: 'c1', decos: [1572] },
  armorLevel: 'normal',
}
// item:powercharm is on by default (override off), punishing-draw is off by default (override on); two consumables are added and on.
const state: PersistState = {
  build,
  controls: {
    overrides: { 'item:powercharm': false, 'skill:punishing-draw': true, 'item:demondrug': true, 'item:might-pill': true },
    sharpness: null,
    added: ['item:demondrug', 'item:might-pill'],
  },
}

/** The saved text of `state` with one change made to the parsed JSON. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- test helper edits arbitrary parts of parsed JSON
type Json = any
const mutated = (change: (j: Json) => void, s = state) => {
  const j = JSON.parse(serialize(s, VERSION))
  change(j)
  return JSON.stringify(j)
}
const failing = (text: string) => {
  const r = parseBuild(text, ctx)
  expect(r.ok).toBe(false)
  return r.ok ? '' : r.reason
}

/** A Map-backed Storage that counts writes and can be told to throw. */
function fakeStorage(initial: Record<string, string> = {}, throws: Partial<Record<'getItem' | 'setItem' | 'removeItem', boolean>> = {}) {
  const map = new Map(Object.entries(initial))
  const writes: string[] = []
  const storage: StorageLike = {
    getItem: (k) => {
      if (throws.getItem) throw new Error('blocked')
      return map.get(k) ?? null
    },
    setItem: (k, v) => {
      if (throws.setItem) throw new Error('quota')
      writes.push(k)
      map.set(k, v)
    },
    removeItem: (k) => {
      if (throws.removeItem) throw new Error('blocked')
      map.delete(k)
    },
  }
  return { storage, map, writes }
}

describe('serialize and parseBuild', () => {
  it('round trips: weapon 5007, armor 1914/2021/1993/1953, decos 1572/1573, charm c1, 4 overrides, 2 added', () => {
    const r = parseBuild(serialize(state, VERSION), ctx)
    expect(r).toEqual({ ok: true, state })
  })

  it('round trips the empty build and a custom-slots weapon', () => {
    expect(parseBuild(serialize(emptyState(), VERSION), ctx)).toEqual({ ok: true, state: emptyState() })
    const s: PersistState = { build: { ...emptyBuild(), weapon: { kind: 'slots', slots: 3 }, weaponDecos: [1573, 1572] }, controls: INITIAL_CONTROLS }
    expect(parseBuild(serialize(s, VERSION), ctx)).toEqual({ ok: true, state: s })
  })

  it('does not store defaults, sharpness or the armor level', () => {
    const j = JSON.parse(serialize({ build: { ...emptyBuild(), armorLevel: 'max' }, controls: { ...INITIAL_CONTROLS, sharpness: { weaponId: 5007, color: 3 } } }, VERSION))
    expect(j).toEqual({
      v: 1,
      dataVersion: VERSION,
      equipment: { weapon: { kind: 'none' }, weaponDecos: [], armor: { head: null, chest: null, arms: null, waist: null, legs: null }, charm: { id: null, decos: [] } },
      toggles: {},
      added: [],
    })
  })

  it('gives the same text for the same overrides in a different order', () => {
    const a = serialize({ ...state, controls: { ...state.controls, overrides: { b: true, a: false } } }, VERSION)
    const b = serialize({ ...state, controls: { ...state.controls, overrides: { a: false, b: true } } }, VERSION)
    expect(a).toBe(b)
  })

  it('the size gate: 32768 characters pass it, 32769 do not', () => {
    const text = serialize(state, VERSION)
    expect(parseBuild(text + ' '.repeat(MAX_TEXT - text.length), ctx).ok).toBe(true)
    expect(failing(text + ' '.repeat(MAX_TEXT + 1 - text.length))).toMatch(/too large/)
  })

  it.each([
    ['invalid JSON', '{"v":1,'],
    ['not an object', '[]'],
    ['null', 'null'],
    ['a number', '1'],
  ])('rejects %s', (_n, text) => {
    failing(text)
  })

  it.each([
    ['equipment', 5],
    ['toggles', []],
    ['added', {}],
    ['v', '1'],
    ['dataVersion', null],
  ])('rejects the wrong type for %s', (key, value) => {
    failing(mutated((j) => (j[key] = value)))
  })

  it.each([
    ['weapon', 'x'],
    ['weaponDecos', 'x'],
    ['armor', []],
    ['charm', null],
  ])('rejects the wrong type for equipment.%s', (key, value) => {
    failing(mutated((j) => (j.equipment[key] = value)))
  })

  it('rejects unknown keys at every level', () => {
    failing(mutated((j) => (j.extra = 1)))
    failing(mutated((j) => (j.equipment.extra = 1)))
    failing(mutated((j) => (j.equipment.weapon.extra = 1)))
    failing(mutated((j) => (j.equipment.armor.helm = null)))
    failing(mutated((j) => (j.equipment.armor.head.name = 'x')))
    failing(mutated((j) => (j.equipment.charm.name = 'x')))
  })

  it('rejects unknown or non-integer ids', () => {
    failing(mutated((j) => (j.equipment.weapon.id = 999999)))
    failing(mutated((j) => (j.equipment.weapon.id = 5007.5)))
    failing(mutated((j) => (j.equipment.weapon.id = '5007')))
    failing(mutated((j) => (j.equipment.armor.chest.id = 999999)))
    failing(mutated((j) => (j.equipment.armor.head.decos = [999999])))
    failing(mutated((j) => (j.equipment.weaponDecos = [1.5])))
    failing(mutated((j) => (j.equipment.charm.id = 'missing')))
    failing(mutated((j) => (j.equipment.weapon = { kind: 'slots', slots: 4 })))
    failing(mutated((j) => (j.equipment.weapon = { kind: 'other' })))
  })

  it('rejects an armor id in the wrong slot', () => {
    expect(failing(mutated((j) => (j.equipment.armor.head.id = 2021)))).toMatch(/not a head piece/)
  })

  it('rejects decorations that do not fit', () => {
    // Head 1914 has 1 slot; deco 1573 is size 2.
    expect(failing(mutated((j) => (j.equipment.armor.head.decos = [1573])))).toMatch(/do not fit/)
    // Weapon 5007 has 2 slots: 1+1+1 is 3, and 3 ids is within the length cap.
    failing(mutated((j) => (j.equipment.weaponDecos = [1572, 1572, 1572])))
    // Too many ids for any container.
    failing(mutated((j) => (j.equipment.weaponDecos = [1572, 1572, 1572, 1572])))
    // No charm equipped, so no slots for a decoration.
    failing(mutated((j) => (j.equipment.charm = { id: null, decos: [1572] })))
    // No weapon, so no slots.
    failing(mutated((j) => (j.equipment.weapon = { kind: 'none' })))
  })

  it('rejects bad toggles and added items', () => {
    failing(mutated((j) => (j.toggles['no-such-buff'] = true)))
    failing(mutated((j) => (j.toggles['item:powercharm'] = 'false')))
    failing(mutated((j) => (j.added = ['no-such-item'])))
    failing(mutated((j) => (j.added = ['item:demondrug', 'item:demondrug'])))
    failing(mutated((j) => (j.added = ['skill:attack'])))
    failing(mutated((j) => (j.added = [1])))
    // Consumable toggle with no added entry.
    expect(failing(mutated((j) => (j.added = ['item:demondrug'])))).toMatch(/needs its added item/)
  })

  it('rejects a v or dataVersion mismatch', () => {
    expect(failing(mutated((j) => (j.v = 2)))).toMatch(/schema version/)
    expect(failing(mutated((j) => (j.dataVersion = VERSION + 1)))).toMatch(/data version/)
  })

  it('rejects __proto__, constructor and prototype keys and does not pollute Object.prototype', () => {
    const text = serialize(state, VERSION)
    failing(text.replace('"toggles":{', '"toggles":{"__proto__":{"polluted":true},'))
    failing(text.replace('"toggles":{', '"toggles":{"constructor":true,'))
    failing(text.replace('"toggles":{', '"toggles":{"prototype":true,'))
    failing(text.replace('"equipment":{', '"equipment":{"__proto__":{"polluted":true},'))
    failing(text.replace('"armor":{', '"armor":{"__proto__":null,'))
    expect(({} as Record<string, unknown>).polluted).toBeUndefined()
    expect(Object.keys(Object.prototype)).toEqual([])
  })
})

describe('redundant overrides are dropped on load', () => {
  const loaded = (text: string, registry = BUFFS) => {
    const r = parseBuild(text, ctx, registry)
    if (!r.ok) throw new Error(r.reason)
    return r.state.controls.overrides
  }

  it('drops an override equal to the default and keeps one that differs', () => {
    // item:powercharm defaults on (true), skill:punishing-draw defaults off.
    const text = mutated((j) => {
      j.toggles['item:powercharm'] = true
      j.toggles['skill:punishing-draw'] = true
    })
    expect(loaded(text)).toEqual({ 'skill:punishing-draw': true, 'item:demondrug': true, 'item:might-pill': true })
  })

  it('a default changed after saving does not discard the build; the now-redundant override is dropped', () => {
    const text = serialize(state, VERSION) // saved with item:powercharm: false
    const flipped = BUFFS.map((b) => (b.id === 'item:powercharm' ? { ...b, toggle: { default: false } } : b))
    const r = parseBuild(text, ctx, flipped)
    expect(r.ok && r.state.build).toEqual(build)
    expect(loaded(text, flipped)).toEqual({ 'skill:punishing-draw': true, 'item:demondrug': true, 'item:might-pill': true })
  })

  it('a redundant override on a consumable that is not added still fails', () => {
    // Consumables default off, so false is redundant, but its item is not in the added list.
    expect(failing(mutated((j) => ((j.toggles['item:armorskin'] = false)))).toString()).toMatch(/needs its added item/)
  })
})

describe('the store', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())
  const text = serialize(state, VERSION)

  it('writes nothing before the load has finished', () => {
    const { storage, writes, map } = fakeStorage({ [BUILD_KEY]: text })
    const store = createBuildStore(storage)
    expect(store.hydrated).toBe(false)
    store.save(emptyState())
    store.flush()
    vi.advanceTimersByTime(1000)
    expect(writes).toEqual([])
    expect(map.get(BUILD_KEY)).toBe(text)
  })

  it('loads a valid saved build and does not overwrite it with the state it restored or with the empty one at start', () => {
    const { storage, writes, map } = fakeStorage({ [BUILD_KEY]: text })
    const store = createBuildStore(storage)
    const loaded = store.load(ctx)
    expect(store.hydrated).toBe(true)
    expect(loaded).toEqual(state)
    store.save(loaded!) // what the autosave effect does on mount
    vi.advanceTimersByTime(1000)
    expect(writes).toEqual([])
    expect(map.get(BUILD_KEY)).toBe(text)
  })

  it('does not write the empty build when nothing was saved', () => {
    const { storage, writes } = fakeStorage()
    const store = createBuildStore(storage)
    expect(store.load(ctx)).toBeNull()
    store.save(emptyState())
    vi.advanceTimersByTime(1000)
    expect(writes).toEqual([])
  })

  it('after a failed load: empty build, the raw text in the backup key, the main key gone', () => {
    const bad = text.replace('"added":["item:demondrug","item:might-pill"]', '"added":["item:demondrug"]')
    const { storage, map } = fakeStorage({ [BUILD_KEY]: bad, [BUILD_BACKUP_KEY]: 'older backup' })
    const store = createBuildStore(storage)
    expect(store.load(ctx)).toBeNull()
    expect(map.get(BUILD_BACKUP_KEY)).toBe(bad)
    expect(map.has(BUILD_KEY)).toBe(false)
    expect(store.hydrated).toBe(true)
  })

  it('a failed load with an oversized text keeps the old backup and still removes the main key', () => {
    const huge = 'x'.repeat(MAX_TEXT + 1)
    const { storage, map } = fakeStorage({ [BUILD_KEY]: huge, [BUILD_BACKUP_KEY]: 'older backup' })
    expect(createBuildStore(storage).load(ctx)).toBeNull()
    expect(map.get(BUILD_BACKUP_KEY)).toBe('older backup')
    expect(map.has(BUILD_KEY)).toBe(false)
  })

  it('after a failed load, a later change is saved over the empty start', () => {
    const { storage, map } = fakeStorage({ [BUILD_KEY]: 'not json' })
    const store = createBuildStore(storage)
    store.load(ctx)
    store.save(state)
    vi.advanceTimersByTime(300)
    expect(map.get(BUILD_KEY)).toBe(text)
  })

  it('three quick changes make one write, 300 ms after the last', () => {
    const { storage, writes } = fakeStorage()
    const store = createBuildStore(storage)
    store.load(ctx)
    const w = (id: number): PersistState => ({ ...emptyState(), build: { ...emptyBuild(), weapon: { kind: 'data', weaponId: id } } })
    store.save(w(5007))
    vi.advanceTimersByTime(200)
    store.save(w(5008))
    vi.advanceTimersByTime(200)
    store.save(state)
    vi.advanceTimersByTime(299)
    expect(writes).toEqual([])
    vi.advanceTimersByTime(1)
    expect(writes).toEqual([BUILD_KEY])
  })

  it('flush writes pending changes at once and the timer then writes nothing more', () => {
    const { storage, writes, map } = fakeStorage()
    const store = createBuildStore(storage)
    store.load(ctx)
    store.save(state)
    store.flush()
    expect(writes).toEqual([BUILD_KEY])
    expect(map.get(BUILD_KEY)).toBe(text)
    vi.advanceTimersByTime(1000)
    expect(writes).toEqual([BUILD_KEY])
  })

  it('an unchanged state, or a change that is undone before the timer, does not rewrite', () => {
    const { storage, writes } = fakeStorage()
    const store = createBuildStore(storage)
    store.load(ctx)
    store.save(state)
    store.flush()
    store.save(state)
    store.flush()
    expect(writes).toHaveLength(1)
    store.save(emptyState())
    store.save(state)
    vi.advanceTimersByTime(1000)
    expect(writes).toHaveLength(1)
  })

  it('refuses to write more than the size cap', () => {
    const { storage, writes } = fakeStorage()
    const store = createBuildStore(storage)
    store.load(ctx)
    const big: PersistState = { ...state, controls: { ...state.controls, overrides: Object.fromEntries(Array.from({ length: 5000 }, (_, i) => [`k${i}`, true])) } }
    store.save(big)
    store.flush()
    expect(writes).toEqual([])
  })

  describe('a storage that fails never crashes the app', () => {
    it('no storage at all', () => {
      const store = createBuildStore(null)
      expect(store.load(ctx)).toBeNull()
      store.save(state)
      store.flush()
      expect(store.hydrated).toBe(true)
    })

    it('getItem throws: empty start, and nothing is ever written over what may be saved', () => {
      const { storage, writes } = fakeStorage({ [BUILD_KEY]: text }, { getItem: true })
      const store = createBuildStore(storage)
      expect(store.load(ctx)).toBeNull()
      store.save(state)
      vi.advanceTimersByTime(1000)
      expect(writes).toEqual([])
      expect(store.hydrated).toBe(true)
    })

    it('setItem throws (quota): nothing is thrown, and the next change tries again', () => {
      const fail = { setItem: true }
      const { storage } = fakeStorage({}, fail)
      const store = createBuildStore(storage)
      store.load(ctx)
      store.save(state)
      expect(() => {
        store.flush()
        vi.advanceTimersByTime(1000)
      }).not.toThrow()
      const ok = fakeStorage()
      const again = createBuildStore(ok.storage)
      again.load(ctx)
      again.save(state)
      again.flush()
      expect(ok.writes).toEqual([BUILD_KEY])
    })

    it('removeItem and the backup write throw during a failed load: still an empty start', () => {
      const { storage } = fakeStorage({ [BUILD_KEY]: 'not json' }, { removeItem: true, setItem: true })
      const store = createBuildStore(storage)
      expect(store.load(ctx)).toBeNull()
      expect(store.hydrated).toBe(true)
    })
  })
})
