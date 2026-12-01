import { ARMOR_SLOTS, type ArmorSlot } from '@/data/types'
import { BUFFS } from '@/lib/buffRegistry'
import { defaultToggles, parseToggles, type Registry } from '@/lib/damage'
import { slotUsage } from '@/lib/slots'
import {
  armorById,
  capacityOf,
  decosOf,
  emptyBuild,
  findArmor,
  findDeco,
  weaponsById,
  type BuildContext,
  type BuildState,
  type Target,
} from './build'
import { consumablesOf, INITIAL_CONTROLS, parseAddedItems, type DamageControls } from './damageControls'

/*
 * Saving the current build in the browser. The stored text is untrusted: parseBuild accepts it only when every part of
 * it is something the UI could have produced, and otherwise rejects all of it (no partial recovery).
 * Not saved: the sharpness color, the Blademaster/Gunner toggle, the armor level.
 * Details: docs/persistence.md.
 */

// Shared origin (GitHub Pages): keys carry the project name.
export const BUILD_KEY = 'mh4u-set-builder:build'
export const BUILD_BACKUP_KEY = 'mh4u-set-builder:build-backup'
export const SCHEMA_VERSION = 1
/** Longest text read or written, in characters. */
export const MAX_TEXT = 32768
export const SAVE_DELAY_MS = 300
/** Decoration slots go up to 3 and a decoration is at least size 1. */
const MAX_DECOS = 3

export type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

/** What is saved: the equipment and the buff controls (toggle overrides and added items). */
export interface PersistState {
  build: BuildState
  controls: DamageControls
}

export type ParseResult = { ok: true; state: PersistState } | { ok: false; reason: string }

export const emptyState = (): PersistState => ({ build: emptyBuild(), controls: INITIAL_CONTROLS })

/** Ids and small numbers only. Overrides are sorted so equal states give equal text. */
export function serialize(s: PersistState, dataVersion: number): string {
  const { build, controls } = s
  const piece = (slot: ArmorSlot) => {
    const p = build.armor[slot]
    return p ? { id: p.armorId, decos: p.decos } : null
  }
  const w = build.weapon
  return JSON.stringify({
    v: SCHEMA_VERSION,
    dataVersion,
    equipment: {
      weapon: w.kind === 'data' ? { kind: 'data', id: w.weaponId } : w.kind === 'slots' ? { kind: 'slots', slots: w.slots } : { kind: 'none' },
      weaponDecos: build.weaponDecos,
      armor: Object.fromEntries(ARMOR_SLOTS.map((slot) => [slot, piece(slot)])),
      charm: { id: build.charm.charmId, decos: build.charm.decos },
    },
    toggles: Object.fromEntries(Object.entries(controls.overrides).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))),
    added: controls.added,
  })
}

const FORBIDDEN = new Set(['__proto__', 'constructor', 'prototype'])

function fail(reason: string): never {
  throw new Error(reason)
}

/** A plain object with exactly these keys (JSON.parse makes "__proto__" an own key, so it shows up here). */
function exact(v: unknown, keys: readonly string[], where: string): Record<string, unknown> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return fail(`${where} must be an object`)
  const own = Object.keys(v)
  for (const k of own) if (FORBIDDEN.has(k)) return fail(`${where} has a forbidden key`)
  if (own.length !== keys.length || !keys.every((k) => Object.hasOwn(v, k))) return fail(`${where} must have exactly the keys ${keys.join(', ')}`)
  return v as Record<string, unknown>
}

const int = (v: unknown, where: string): number => (Number.isSafeInteger(v) ? (v as number) : fail(`${where} must be an integer`))

function idList(v: unknown, where: string): number[] {
  if (!Array.isArray(v) || v.length > MAX_DECOS) return fail(`${where} must be a list of at most ${MAX_DECOS} ids`)
  return v.map((x, i) => int(x, `${where}[${i}]`))
}

function parseEquipment(raw: unknown, ctx: BuildContext): BuildState {
  const e = exact(raw, ['weapon', 'weaponDecos', 'armor', 'charm'], 'equipment')
  const build = emptyBuild()

  const w = e.weapon
  if (typeof w !== 'object' || w === null || Array.isArray(w)) return fail('weapon must be an object')
  const kind = (w as Record<string, unknown>).kind
  if (kind === 'none') exact(w, ['kind'], 'weapon')
  else if (kind === 'slots') {
    const slots = int(exact(w, ['kind', 'slots'], 'weapon').slots, 'weapon.slots')
    if (slots < 0 || slots > 3) return fail('weapon.slots must be 0 to 3')
    build.weapon = { kind: 'slots', slots: slots as 0 | 1 | 2 | 3 }
  } else if (kind === 'data') {
    const weaponId = int(exact(w, ['kind', 'id'], 'weapon').id, 'weapon.id')
    if (!weaponsById(ctx.data).has(weaponId)) return fail('unknown weapon id')
    build.weapon = { kind: 'data', weaponId }
  } else return fail('unknown weapon kind')
  build.weaponDecos = idList(e.weaponDecos, 'weaponDecos')

  const armor = exact(e.armor, ARMOR_SLOTS, 'armor')
  for (const slot of ARMOR_SLOTS) {
    const p = armor[slot]
    if (p === null) continue
    const o = exact(p, ['id', 'decos'], `armor.${slot}`)
    const armorId = int(o.id, `armor.${slot}.id`)
    if (!armorById(ctx.data).has(armorId)) return fail(`unknown armor id in ${slot}`)
    if (findArmor(ctx, armorId)?.slot !== slot) return fail(`armor id is not a ${slot} piece`)
    build.armor[slot] = { armorId, decos: idList(o.decos, `armor.${slot}.decos`) }
  }

  const c = exact(e.charm, ['id', 'decos'], 'charm')
  if (c.id !== null) {
    if (typeof c.id !== 'string' || !ctx.charms.some((x) => x.id === c.id)) return fail('unknown charm id')
    build.charm.charmId = c.id
  }
  build.charm.decos = idList(c.decos, 'charm.decos')

  // Every decoration exists and each container holds what is in it, as the UI enforces when equipping.
  const targets: Target[] = [{ kind: 'weapon' }, { kind: 'charm' }, ...ARMOR_SLOTS.map((slot): Target => ({ kind: 'armor', slot }))]
  for (const t of targets) {
    const decos = decosOf(build, t).map((id) => findDeco(ctx, id) ?? fail('unknown decoration id'))
    if (!slotUsage(capacityOf(build, t, ctx), decos).ok) return fail('decorations do not fit their slots')
  }
  return build
}

/** The text is hostile. Never throws. */
export function parseBuild(text: string, ctx: BuildContext, registry: Registry = BUFFS): ParseResult {
  try {
    if (typeof text !== 'string' || text.length > MAX_TEXT) return fail('text is too large')
    let json: unknown
    try {
      json = JSON.parse(text)
    } catch {
      return fail('not valid JSON')
    }
    const top = exact(json, ['v', 'dataVersion', 'equipment', 'toggles', 'added'], 'build')
    if (top.v !== SCHEMA_VERSION) return fail('unknown schema version')
    if (top.dataVersion !== ctx.data.meta.dataVersion) return fail('saved for a different data version')
    const build = parseEquipment(top.equipment, ctx)

    // The lenient parsers drop what they do not accept; here anything dropped means the whole text is rejected.
    const added = parseAddedItems(top.added, registry)
    if (!Array.isArray(top.added) || added.length !== top.added.length) return fail('added items must be unique known consumable ids')
    const t = top.toggles
    if (typeof t !== 'object' || t === null || Array.isArray(t)) return fail('toggles must be an object')
    const defaults = defaultToggles(registry)
    const keys = Object.keys(t)
    if (keys.length > Object.keys(defaults).length) return fail('too many toggles')
    const parsed = parseToggles(t, registry)
    const overrides: Record<string, boolean> = {}
    for (const k of keys) {
      const v = (t as Record<string, unknown>)[k]
      if (FORBIDDEN.has(k) || !Object.hasOwn(defaults, k) || typeof v !== 'boolean' || parsed[k] !== v) return fail('toggles must be known buff ids with true or false')
      // An override equal to the current default is redundant (a default may have changed since saving): drop it, keep the rest.
      if (v !== defaults[k]) overrides[k] = v
    }
    const consumables = new Set(consumablesOf(registry).map((b) => b.id))
    if (keys.some((k) => consumables.has(k) && !added.includes(k))) return fail('a consumable toggle needs its added item')

    return { ok: true, state: { build, controls: { overrides, sharpness: null, added } } }
  } catch (e) {
    return { ok: false, reason: e instanceof Error ? e.message : 'unreadable' }
  }
}

/**
 * Reads the saved build once (`load`), then writes changes (`save`, debounced; `flush` writes at once). Every storage call is
 * wrapped: a storage that is missing or throws means no persistence, never an error. Nothing is written before `load`
 * has finished, so the empty starting state can never replace a saved build. Last write wins across tabs.
 */
export function createBuildStore(storage: StorageLike | null, delayMs = SAVE_DELAY_MS) {
  let hydrated = false
  let enabled = false
  let dataVersion = 0
  let lastText: string | null = null
  let pending: string | null = null
  let timer: ReturnType<typeof setTimeout> | undefined

  /** A bad saved text: keep the raw text in the backup key (replacing the previous backup), then remove it from the main key. */
  function discard(s: StorageLike, raw: string) {
    try {
      if (raw.length <= MAX_TEXT) s.setItem(BUILD_BACKUP_KEY, raw)
    } catch {
      // No backup possible (quota): carry on with an empty build.
    }
    try {
      s.removeItem(BUILD_KEY)
    } catch {
      // The next save overwrites it.
    }
  }

  function flush() {
    clearTimeout(timer)
    timer = undefined
    const text = pending
    pending = null
    if (!enabled || !storage || text === null || text === lastText || text.length > MAX_TEXT) return
    try {
      storage.setItem(BUILD_KEY, text)
      lastText = text
    } catch {
      // Quota or blocked: the build in memory is still current, a later change tries again.
    }
  }

  return {
    get hydrated() {
      return hydrated
    },
    /** The saved state, or null for an empty start (nothing saved, bad text, or no storage). */
    load(ctx: BuildContext, registry: Registry = BUFFS): PersistState | null {
      dataVersion = ctx.data.meta.dataVersion
      lastText = serialize(emptyState(), dataVersion)
      let state: PersistState | null = null
      let raw: string | null = null
      try {
        raw = storage ? storage.getItem(BUILD_KEY) : null
        enabled = storage !== null
      } catch {
        enabled = false // Unreadable: never write over what may be saved there.
      }
      if (enabled && storage && raw !== null) {
        const r = parseBuild(raw, ctx, registry)
        if (r.ok) {
          state = r.state
          lastText = raw
        } else discard(storage, raw)
      }
      hydrated = true
      return state
    },
    save(s: PersistState) {
      if (!hydrated || !enabled) return
      pending = serialize(s, dataVersion)
      clearTimeout(timer)
      timer = setTimeout(flush, delayMs)
    },
    flush,
  }
}
export type BuildStore = ReturnType<typeof createBuildStore>
