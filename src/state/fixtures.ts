// Test-only builders for small GameData fixtures. Not imported by app code.
import { defaultToggles } from '@/lib/damage'
import type { Armor, ArmorSlot, Decoration, GameData, HornSong, SkillTree, Weapon } from '@/data/types'

export const mkArmor = (id: number, slot: ArmorSlot, slots: number, over: Partial<Armor> = {}): Armor => ({
  id,
  name: `armor${id}`,
  slot,
  hunterType: 'both',
  gender: 'both',
  slots,
  defense: 10,
  maxDefense: 100,
  res: { fire: 0, water: 0, thunder: 0, ice: 0, dragon: 0 },
  skills: {},
  torsoUp: false,
  rarity: 1,
  materials: [],
  ...over,
})

export const mkDeco = (id: number, size: number, skills: Record<string, number> = {}): Decoration => ({
  id,
  name: `deco${id}`,
  size,
  skills,
  color: 'red',
})

export const mkWeapon = (id: number, slots: number, over: Partial<Weapon> = {}): Weapon => ({
  id,
  name: `weapon${id}`,
  class: 'Great Sword',
  parentId: null,
  final: false,
  rarity: 1,
  attack: 100,
  maxAttack: null,
  affinity: 0,
  affinityOptions: null,
  element: null,
  element2: null,
  awaken: null,
  defenseBonus: 0,
  sharpness: null,
  slots,
  hornNotes: null,
  creationCost: null,
  upgradeCost: null,
  materials: [],
  requiresWeapon: { create: null, improve: null },
  extra: {
    shellingType: null,
    phial: null,
    charges: null,
    coatings: null,
    recoil: null,
    reloadSpeed: null,
    rapidFire: null,
    deviation: null,
    ammo: null,
    specialAmmo: null,
  },
  ...over,
})

export const mkData = (parts: Partial<GameData> = {}): GameData => ({
  meta: { dataVersion: 1, sourceUrl: '', sourceCommit: '', dbSha256: '', license: '', torsoUpTreeId: 0, counts: {} },
  skills: [] as SkillTree[],
  armor: [],
  decorations: [],
  weapons: [],
  horn: [],
  materials: [],
  monsters: [],
  locations: [],
  quests: [],
  items: [],
  ...parts,
})

/** Note code of the synthetic horn whose rows play every supported song (tests of the arithmetic, not of availability). */
export const ALL_SONGS_NOTES = 'TST'
export const ALL_SONG_ROWS: HornSong[] = [
  'Attack Boost (S)',
  'Attack Boost (L)',
  'Defense Boost (S)',
  'Defense Boost (L)',
  'Attack & Defense Boost (S)',
  'Elemental Attack Boost',
  'Status Attack Boost',
  'Health Rec (S) & Affinity Boost',
].map((effect1) => ({ notes: ALL_SONGS_NOTES, song: 'WW', effect1, effect2: 'N/A', duration: '', extension: '' }))

/** Every buff off except the ids in `on`, so a test turns on only what it checks. */
export const only = (...on: string[]) => ({
  ...Object.fromEntries(Object.keys(defaultToggles()).map((id) => [id, false])),
  ...Object.fromEntries(on.map((id) => [id, true])),
})
