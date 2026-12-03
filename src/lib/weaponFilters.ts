import type { HornSong, Weapon } from '@/data/types'
import { distinctEffects, effectsByNotes } from './hornNotes'

/** A picker filter for one weapon class: a native select with "any" first, then `options`; a weapon matches a chosen value or not. */
export interface WeaponFilter {
  label: string
  /** Text of the default option ("no filter"). */
  any: string
  options: string[]
  matches: (w: Weapon, value: string) => boolean
  /** Shown when nothing matches, and the summary line for n matches. */
  empty: string
  count: (n: number) => string
}

const byText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)

/** "Long 3" -> ["Long", 3]; a value without a trailing number sorts by its text. */
function typeAndLevel(v: string): [string, number] {
  const m = /^(.*?)\s*(\d+)$/.exec(v)
  return m ? [m[1], Number(m[2])] : [v, 0]
}

/** Shelling values sort by type, then by numeric level (so level 2 comes before level 10). */
export function byShelling(a: string, b: string): number {
  const [ta, la] = typeAndLevel(a)
  const [tb, lb] = typeAndLevel(b)
  return byText(ta, tb) || la - lb || byText(a, b)
}

/** The distinct non-empty values, in the order of `compare`. */
const distinct = (values: readonly (string | null)[], compare: (a: string, b: string) => number): string[] =>
  [...new Set(values.filter((v): v is string => v !== null && v !== ''))].sort(compare)

/** The value shown on a row's stats line: the phial of a Switch Axe or Charge Blade, the shelling of a Gunlance; null for any other class. */
export function traitOf(w: Weapon): { label: string; value: string } | null {
  const phial = w.class === 'Switch Axe' || w.class === 'Charge Blade'
  const value = phial ? w.extra.phial : w.class === 'Gunlance' ? w.extra.shellingType : null
  return value ? { label: phial ? 'Phial' : 'Shelling', value } : null
}

/** The filter of a class, or null when the class has none. `weapons` are the weapons of that class. */
export function filterFor(cls: string, horn: readonly HornSong[], weapons: readonly Weapon[]): WeaponFilter | null {
  if (cls === 'Hunting Horn') {
    const byNotes = effectsByNotes(horn)
    return {
      label: 'Plays song effect',
      any: 'Any song',
      options: distinctEffects(horn),
      matches: (w, value) => !!w.hornNotes && !!byNotes.get(w.hornNotes)?.has(value),
      empty: 'No horns play this effect',
      count: (n) => `${n} ${n === 1 ? 'horn plays' : 'horns play'} this effect`,
    }
  }
  const generic = { empty: 'No weapons match', count: (n: number) => `${n} ${n === 1 ? 'weapon matches' : 'weapons match'}` }
  if (cls === 'Switch Axe' || cls === 'Charge Blade') {
    return {
      label: 'Phial type',
      any: 'Any phial',
      options: distinct(weapons.map((w) => w.extra.phial), byText),
      matches: (w, value) => w.extra.phial === value,
      ...generic,
    }
  }
  if (cls === 'Gunlance') {
    return {
      label: 'Shelling',
      any: 'Any shelling',
      options: distinct(weapons.map((w) => w.extra.shellingType), byShelling),
      matches: (w, value) => w.extra.shellingType === value,
      ...generic,
    }
  }
  return null
}
