import type { HornSong } from '@/data/types'
import { buffAreas, BUFFS, SONG_BUFF_BY_EFFECT } from './buffRegistry'

/** Note letter -> color name (the accessible label never relies on color alone). */
export const NOTE_NAMES: Readonly<Record<string, string>> = {
  W: 'White',
  P: 'Purple',
  R: 'Red',
  O: 'Orange',
  Y: 'Yellow',
  G: 'Green',
  B: 'Blue',
  C: 'Cyan',
}

export const noteName = (letter: string): string => (Object.hasOwn(NOTE_NAMES, letter) ? NOTE_NAMES[letter] : `Unknown note ${letter}`)

/** "PBR" -> "Purple, Blue, Red". */
export const notesLabel = (notes: string): string => [...notes].map(noteName).join(', ')

/** The rows of horn.json for one notes code, in file order. */
export const songsForNotes = (rows: readonly HornSong[], notes: string): HornSong[] => rows.filter((r) => r.notes === notes)

/** The data writes "N/A" where a column has no value. */
const named = (s: string) => s !== '' && s !== 'N/A'

/** Every distinct effect name in effect1 and effect2 (exact strings, no empty or "N/A"), sorted alphabetically. */
export const distinctEffects = (rows: readonly HornSong[]): string[] =>
  [...new Set(rows.flatMap((r) => [r.effect1, r.effect2]).filter(named))].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))

/** Notes code -> the effects (effect1 or effect2) its songs can play. Built once. */
export function effectsByNotes(rows: readonly HornSong[]): ReadonlyMap<string, ReadonlySet<string>> {
  const out = new Map<string, Set<string>>()
  for (const r of rows) {
    const set = out.get(r.notes) ?? new Set<string>()
    for (const e of [r.effect1, r.effect2]) if (named(e)) set.add(e)
    out.set(r.notes, set)
  }
  return out
}

/** Where the calculator counts a song's effect1: 'damage' and/or 'defense', or null for an information-only row. */
export function countedIn(effect1: string): ('damage' | 'defense')[] {
  if (!Object.hasOwn(SONG_BUFF_BY_EFFECT, effect1)) return []
  const buff = BUFFS.find((b) => b.id === SONG_BUFF_BY_EFFECT[effect1])
  return buff ? buffAreas(buff).map((a) => (a === 'attack' ? 'damage' : 'defense')) : []
}

export interface TreeNode {
  id: number
  parentId: number | null
}

/**
 * The nodes to show for a filter: every node the predicate accepts plus all of their ancestors up to the root.
 * `ancestorOnly` are the shown nodes that do not match themselves. A parent outside `nodes` ends the walk.
 */
export function visibleWithAncestors(
  nodes: readonly TreeNode[],
  predicate: (id: number) => boolean,
): { visible: Set<number>; ancestorOnly: Set<number> } {
  const parentOf = new Map(nodes.map((n) => [n.id, n.parentId]))
  const matched = new Set(nodes.filter((n) => predicate(n.id)).map((n) => n.id))
  const visible = new Set(matched)
  for (const id of matched) {
    for (let p = parentOf.get(id) ?? null; p !== null && parentOf.has(p) && !visible.has(p); p = parentOf.get(p) ?? null) visible.add(p)
  }
  return { visible, ancestorOnly: new Set([...visible].filter((id) => !matched.has(id))) }
}
