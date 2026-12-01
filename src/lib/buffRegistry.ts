/*
 * Every damage buff as a data entry. Adding a buff means adding one entry here; the formula (damage.ts) never changes.
 * SOURCE (provenance tags: db, in-game, community, assumption): every number is `in-game` (known from playing MH4U, not
 * verifiable from the game files and not taken from the database; see docs/damage-model.md). Do not "correct" a value
 * without confirming it.
 *
 * Every skill buff has a toggle so a skill can be switched off in the calculation only. They default on, except the
 * conditional ones (Adrenaline, Fortify, Pro Dirty Fencer, Punishing Draw, Critical Draw, Wrath Awoken, Latent Power), which
 * default off. Peak Performance and Fleet Feet have a condition (full health) but default on. Powercharm, Powertalon, Armorcharm and
 * Armortalon default on (players always carry them); any other item would default off.
 *
 * IDS ARE A STORAGE FORMAT: toggle states will be saved by buff id. NEVER rename or reuse an id; to retire a buff,
 * delete the entry and leave its id unused. Ids match /^[a-z0-9:_.-]{1,64}$/.
 */

export const BUFF_ID_PATTERN = /^[a-z0-9:_.-]{1,64}$/

export type BuffSource = 'skill' | 'item' | 'song' | 'kinsect'
/** Order the groups are listed in. */
export const BUFF_SOURCES: readonly BuffSource[] = ['skill', 'item', 'song', 'kinsect']

/**
 * How an effect combines, and where it sits in the formula (damage.ts uses them in this order):
 *   rawPercent       percent, multiplies true raw
 *   rawFlat          adds to raw (after rawPercent)
 *   songRaw          percent, final raw multiplier
 *   affinityAdd      adds affinity points
 *   elementPercent   percent, multiplies an element value
 *   elementMult      percent, multiplies an element value (an (Ele) Atk multiplier)
 *   elementFlat      adds to an element value (after the multipliers)
 *   songElement      percent, final element multiplier
 *   statusPercent    percent, multiplies a status value
 *   songStatus       percent, final status multiplier (the Status Attack Boost song), after statusPercent
 *   awaken, sharpnessPlus, weaknessExploit   flags, no value
 *   defensePercent   percent, multiplies base defense (armor + weapon bonus)
 *   defenseFlat      adds to defense (after defensePercent)
 *   songDefense      percent, final defense multiplier
 *   defenseDownImmunity  flag: negative defensePercent and defenseFlat values are ignored (Iron Wall, Iron Skin)
 *   elementCrit      percent, the crit multiplier m of Elemental Crit (+25 means m = 1.25); element instances only
 *   statusCrit       percent, the crit multiplier m of Status Crit; status instances only
 * The crit factor of an instance is 1 + max(A, 0) * (m - 1), A the final clamped affinity as a fraction, and it is the last
 * multiplier of that instance.
 * 'add' types sum their groups; 'mult' types multiply them. To add a type: add it here (and to EFFECT_SECTION) and use it
 * in damage.ts.
 */
export const EFFECT_TYPES = {
  rawPercent: 'mult',
  rawFlat: 'add',
  songRaw: 'mult',
  affinityAdd: 'add',
  elementPercent: 'mult',
  elementMult: 'mult',
  elementFlat: 'add',
  songElement: 'mult',
  statusPercent: 'mult',
  songStatus: 'mult',
  awaken: 'flag',
  sharpnessPlus: 'flag',
  weaknessExploit: 'flag',
  defensePercent: 'mult',
  defenseFlat: 'add',
  songDefense: 'mult',
  defenseDownImmunity: 'flag',
  elementCrit: 'mult',
  statusCrit: 'mult',
} as const
export type EffectType = keyof typeof EFFECT_TYPES

/** Which section of the Buffs card an effect type belongs to (every type must be listed). */
export type BuffArea = 'attack' | 'defense'
export const EFFECT_AREA: Record<EffectType, BuffArea> = {
  rawPercent: 'attack',
  rawFlat: 'attack',
  songRaw: 'attack',
  affinityAdd: 'attack',
  elementPercent: 'attack',
  elementMult: 'attack',
  elementFlat: 'attack',
  songElement: 'attack',
  statusPercent: 'attack',
  songStatus: 'attack',
  awaken: 'attack',
  sharpnessPlus: 'attack',
  weaknessExploit: 'attack',
  defensePercent: 'defense',
  defenseFlat: 'defense',
  songDefense: 'defense',
  defenseDownImmunity: 'defense',
  elementCrit: 'attack',
  statusCrit: 'attack',
}

/** Value per POSITIVE tier threshold. A negative tier -n uses the value of tier n, inverted (negated or divided). */
export type TierValues = Readonly<Record<number, number>>

export interface Effect {
  type: EffectType
  /**
   * Inside one group (per effect type) the best positive value wins and the worst negative one still applies on top.
   * Percent values: +12.5 means x1.125; the inverse of a tier divides by that factor. Flags carry no value.
   */
  group: string
  /** A number for items, songs and kinsect; per-tier values for a skill. For an effect with `byClass`, the value of the classes not listed. */
  value?: number | TierValues
  /** Value per weapon class (the exact `class` strings of weapons.json); a class that is not listed uses `value`. */
  byClass?: Readonly<Record<string, number>>
  /** Element and status effects that apply to one element type only (an (Ele) Atk skill). */
  element?: string
  /** The effect applies only while all of these buffs are active (the kinsect combinations). */
  needs?: readonly string[]
}

export interface Buff {
  id: string
  label: string
  /** Optional shorter name for the compact chips; the full label stays the accessible name. */
  short?: string
  source: BuffSource
  /** The tree's total points must reach one of these tiers (negative tiers included) for the buff to exist. */
  skill?: { tree: number; tiers: readonly number[] }
  /** Weapon classes the buff exists for. Absent: every class. */
  classes?: readonly string[]
  /**
   * Buffs with the same set id overwrite each other: only one applies, as a whole (all its effects), and the others apply
   * nothing. The one-only rule is `in-game`; the winner (the highest EFR, ties to registry order) is an `assumption`.
   */
  exclusiveSet?: string
  /**
   * A consumable (drug, seed, pill, meal): not listed among the always-present chips; the player adds it from the card's
   * "Add item" selector. The value is the selector's optgroup label. It counts only while its toggle is on (default off).
   */
  consumable?: string
  /** A horn song: exists only while the equipped horn's notes have a horn.json row with this effect1 name. */
  hornEffect?: string
  /** Absent: always on whenever available. */
  toggle?: { default: boolean; condition?: string }
  effects: readonly Effect[]
}

const GLAIVE = ['Insect Glaive'] as const
/** Challenger, Peak Performance, Prudence (Fleet Feet) and Latent Power overwrite each other (in-game). */
const EXCLUSIVE_J = 'overwrite:j'

const eleAtk = (id: string, tree: number, element: string): Buff => ({
  id: `skill:${id}`,
  label: `${element} Atk`,
  source: 'skill',
  skill: { tree, tiers: [-10, 10, 15, 20] },
  toggle: { default: true },
  effects: [
    { type: 'elementMult', group: `ele-atk:${element}`, element, value: { 10: 5, 15: 10, 20: 15 } },
    { type: 'elementFlat', group: `ele-atk:${element}`, element, value: { 10: 40, 15: 60, 20: 90 } },
  ],
})

const consumable = (id: string, label: string, optgroup: string, effects: readonly Effect[]): Buff => ({
  id: `item:${id}`,
  label,
  source: 'item',
  consumable: optgroup,
  toggle: { default: false },
  effects,
})

export const BUFFS: readonly Buff[] = [
  // Skills: raw
  {
    id: 'skill:attack',
    label: 'Attack',
    source: 'skill',
    skill: { tree: 31, tiers: [-20, -15, -10, 10, 15, 20, 25] },
    toggle: { default: true },
    effects: [{ type: 'rawFlat', group: 'raw-flat:attack', value: { 10: 10, 15: 15, 20: 20, 25: 25 } }],
  },
  {
    id: 'skill:edgemaster',
    label: 'Edgemaster (Honed Blade)',
    source: 'skill',
    skill: { tree: 2, tiers: [10] },
    toggle: { default: true },
    effects: [
      { type: 'rawFlat', group: 'raw-flat:attack', value: { 10: 20 } },
      { type: 'sharpnessPlus', group: 'sharpness-plus' },
    ],
  },
  {
    id: 'skill:handicraft',
    label: 'Handicraft (Sharpness +1)',
    source: 'skill',
    skill: { tree: 19, tiers: [10] },
    toggle: { default: true },
    effects: [{ type: 'sharpnessPlus', group: 'sharpness-plus' }],
  },
  {
    id: 'skill:challenger',
    label: 'Challenger',
    source: 'skill',
    exclusiveSet: EXCLUSIVE_J,
    skill: { tree: 26, tiers: [10, 15] },
    toggle: { default: true, condition: 'raged monster' },
    effects: [
      { type: 'rawFlat', group: 'raw-flat:challenger', value: { 10: 10, 15: 25 } },
      { type: 'affinityAdd', group: 'aff:challenger', value: { 10: 10, 15: 20 } },
    ],
  },
  // Skills: affinity and weakness
  {
    id: 'skill:expert',
    label: 'Critical Eye (Expert)',
    source: 'skill',
    skill: { tree: 37, tiers: [-20, -15, -10, 10, 15, 20, 30] },
    toggle: { default: true },
    effects: [{ type: 'affinityAdd', group: 'aff:crit', value: { 10: 10, 15: 15, 20: 20, 30: 30 } }],
  },
  {
    id: 'skill:brutality',
    label: 'Ruthlessness (Brutality)',
    source: 'skill',
    skill: { tree: 10, tiers: [10] },
    toggle: { default: true },
    effects: [
      { type: 'affinityAdd', group: 'aff:crit', value: { 10: 15 } },
      { type: 'weaknessExploit', group: 'weakness-exploit' },
    ],
  },
  {
    id: 'skill:tenderizer',
    label: 'Weakness Exploit (Tenderizer)',
    source: 'skill',
    skill: { tree: 29, tiers: [10] },
    toggle: { default: true },
    effects: [{ type: 'weaknessExploit', group: 'weakness-exploit' }],
  },
  // Skills: element and status
  {
    id: 'skill:elemental',
    label: 'Element Atk (Elemental)',
    source: 'skill',
    skill: { tree: 84, tiers: [-10, 10] },
    toggle: { default: true },
    effects: [{ type: 'elementPercent', group: 'ele-pct', value: { 10: 10 } }],
  },
  {
    id: 'skill:amplify',
    label: 'Elementality (Amplify)',
    source: 'skill',
    skill: { tree: 14, tiers: [10] },
    toggle: { default: true },
    effects: [{ type: 'elementPercent', group: 'ele-pct', value: { 10: 10 } }],
  },
  {
    id: 'skill:arcana',
    label: 'Enlightened Blade (Arcana)',
    source: 'skill',
    skill: { tree: 140, tiers: [10] },
    toggle: { default: true },
    effects: [
      { type: 'elementPercent', group: 'ele-pct', value: { 10: 10 } },
      { type: 'statusPercent', group: 'status-pct', value: { 10: 10 } },
      { type: 'awaken', group: 'awaken' },
    ],
  },
  {
    id: 'skill:awaken',
    label: 'Awaken',
    source: 'skill',
    skill: { tree: 17, tiers: [10] },
    toggle: { default: true },
    effects: [{ type: 'awaken', group: 'awaken' }],
  },
  {
    id: 'skill:status',
    label: 'Status Atk (Status)',
    source: 'skill',
    skill: { tree: 48, tiers: [-10, 10, 15] },
    toggle: { default: true },
    effects: [{ type: 'statusPercent', group: 'status-pct', value: { 10: 12.5, 15: 25 } }],
  },

  // Skills: draw attacks, full health and low health (in-game values)
  {
    id: 'skill:punishing-draw',
    label: 'Punishing Draw',
    source: 'skill',
    skill: { tree: 21, tiers: [10] },
    toggle: { default: false, condition: 'unsheathe attack' },
    effects: [{ type: 'rawFlat', group: 'draw-flat', value: { 10: 5 } }],
  },
  {
    id: 'skill:sheath-control',
    label: 'Sheath Control',
    source: 'skill',
    skill: { tree: 8, tiers: [10] },
    toggle: { default: false, condition: 'unsheathe attack' },
    effects: [{ type: 'rawFlat', group: 'draw-flat', value: { 10: 5 } }],
  },
  {
    id: 'skill:critical-draw',
    label: 'Critical Draw',
    source: 'skill',
    skill: { tree: 20, tiers: [10] },
    toggle: { default: false, condition: 'unsheathe attack' },
    effects: [{ type: 'affinityAdd', group: 'aff:critical-draw', value: { 10: 100 } }],
  },
  {
    id: 'skill:peak-performance',
    label: 'Peak Performance',
    source: 'skill',
    exclusiveSet: EXCLUSIVE_J,
    skill: { tree: 55, tiers: [10] },
    toggle: { default: true, condition: 'full health' },
    effects: [{ type: 'rawFlat', group: 'full-health', value: { 10: 20 } }],
  },
  {
    id: 'skill:fleet-feet',
    label: 'Fleet Feet',
    source: 'skill',
    exclusiveSet: EXCLUSIVE_J,
    skill: { tree: 13, tiers: [10] },
    toggle: { default: true, condition: 'full health' },
    effects: [{ type: 'rawFlat', group: 'full-health', value: { 10: 20 } }],
  },
  {
    id: 'skill:wrath-awoken',
    label: 'Wrath Awoken',
    source: 'skill',
    skill: { tree: 5, tiers: [10] },
    toggle: { default: false, condition: 'health below 40%' },
    // SOURCE: in-game. Raw +30% and defense +45, each in the same group as Adrenaline's (best wins across them).
    effects: [
      { type: 'rawPercent', group: 'raw-pct:low-health', value: { 10: 30 } },
      { type: 'defenseFlat', group: 'defense-flat:low-health', value: { 10: 45 } },
    ],
  },
  // Latent Power (Gloves Off): the stamina effect is not modeled.
  {
    id: 'skill:latent-power',
    label: 'Latent Power',
    source: 'skill',
    exclusiveSet: EXCLUSIVE_J,
    skill: { tree: 25, tiers: [10, 15] },
    toggle: { default: false, condition: 'Latent Power active (90 s)' },
    effects: [{ type: 'affinityAdd', group: 'aff:latent-power', value: { 10: 30, 15: 50 } }],
  },
  // Crit skills: the value is the multiplier m as a percent (+25 is x1.25), by weapon class. Blademaster classes only.
  {
    id: 'skill:elemental-crit',
    label: 'Elemental Crit',
    source: 'skill',
    skill: { tree: 130, tiers: [10] },
    toggle: { default: true },
    effects: [
      {
        type: 'elementCrit',
        group: 'ele-crit',
        value: 25,
        byClass: { 'Great Sword': 20, 'Sword and Shield': 35, 'Dual Blades': 35 },
      },
    ],
  },
  {
    id: 'skill:status-crit',
    label: 'Status Crit',
    source: 'skill',
    skill: { tree: 131, tiers: [10] },
    toggle: { default: true },
    effects: [{ type: 'statusCrit', group: 'status-crit', value: 20, byClass: { 'Great Sword': 15 } }],
  },

  // Skills: defense and low-health / death-count attack (in-game values)
  {
    id: 'skill:defense',
    label: 'Defense',
    source: 'skill',
    skill: { tree: 32, tiers: [-20, -15, -10, 10, 15, 20, 25] },
    toggle: { default: true },
    effects: [{ type: 'defenseFlat', group: 'defense-flat:skill', value: { 10: 10, 15: 15, 20: 20, 25: 25 } }],
  },
  // Iron Wall and Iron Skin. SOURCE: in-game. Iron Wall is Defense Up (L): +20 in the Defense skill's group (best wins), plus
  // immunity to Defense Down (the flag drops every negative defense value). Iron Skin is the immunity only.
  {
    id: 'skill:iron-wall',
    label: 'Iron Wall',
    source: 'skill',
    skill: { tree: 9, tiers: [10] },
    toggle: { default: true },
    effects: [
      { type: 'defenseFlat', group: 'defense-flat:skill', value: { 10: 20 } },
      { type: 'defenseDownImmunity', group: 'defense-down-immunity' },
    ],
  },
  {
    id: 'skill:iron-skin',
    label: 'Iron Skin',
    source: 'skill',
    skill: { tree: 62, tiers: [10] },
    toggle: { default: true },
    effects: [{ type: 'defenseDownImmunity', group: 'defense-down-immunity' }],
  },
  // Worrywart (the -10 tier) is not an inverse of Adrenaline and is not modeled.
  {
    id: 'skill:adrenaline',
    label: 'Adrenaline',
    source: 'skill',
    skill: { tree: 46, tiers: [10, 15] },
    toggle: { default: false, condition: 'health below 40%' },
    effects: [
      { type: 'defenseFlat', group: 'defense-flat:low-health', value: { 10: 40, 15: 45 } },
      { type: 'rawPercent', group: 'raw-pct:low-health', value: { 15: 30 } },
    ],
  },
  // Fortify and Pro Dirty Fencer: one bullet per death count; the raw bonuses share one best-wins group.
  ...[
    { n: 1, when: 'fainted once', raw: 10, def: 15 },
    { n: 2, when: 'fainted twice', raw: 20, def: 30 },
  ].map(
    ({ n, when, raw, def }): Buff => ({
      id: `skill:fortify-${n}`,
      label: 'Fortify',
      source: 'skill',
      skill: { tree: 96, tiers: [10] },
      toggle: { default: false, condition: when },
      effects: [
        { type: 'rawPercent', group: 'raw-pct:death-count', value: { 10: raw } },
        { type: 'defensePercent', group: 'defense-pct:fortify', value: { 10: def } },
      ],
    }),
  ),
  ...[
    { n: 1, when: '1 death', raw: 10 },
    { n: 2, when: '2 deaths', raw: 21 },
  ].map(
    ({ n, when, raw }): Buff => ({
      id: `skill:dirty-fencer-${n}`,
      label: 'Pro Dirty Fencer',
      source: 'skill',
      skill: { tree: 139, tiers: [10] },
      toggle: { default: false, condition: when },
      effects: [{ type: 'rawPercent', group: 'raw-pct:death-count', value: { 10: raw } }],
    }),
  ),
  eleAtk('fire-atk', 79, 'Fire'),
  eleAtk('water-atk', 80, 'Water'),
  eleAtk('thunder-atk', 81, 'Thunder'),
  eleAtk('ice-atk', 82, 'Ice'),
  eleAtk('dragon-atk', 83, 'Dragon'),

  // Items
  {
    id: 'item:powercharm',
    label: 'Powercharm',
    source: 'item',
    toggle: { default: true },
    effects: [{ type: 'rawFlat', group: 'raw-flat:powercharm', value: 6 }],
  },
  {
    id: 'item:powertalon',
    label: 'Powertalon',
    source: 'item',
    toggle: { default: true },
    effects: [{ type: 'rawFlat', group: 'raw-flat:powertalon', value: 9 }],
  },

  {
    id: 'item:armorcharm',
    label: 'Armorcharm',
    source: 'item',
    toggle: { default: true },
    effects: [{ type: 'defenseFlat', group: 'defense-flat:armorcharm', value: 12 }],
  },
  {
    id: 'item:armortalon',
    label: 'Armortalon',
    source: 'item',
    toggle: { default: true },
    effects: [{ type: 'defenseFlat', group: 'defense-flat:armortalon', value: 18 }],
  },

  // Consumables (SOURCE: in-game; Palico and Felyne buffs (Booster, Heroics, Cool Cat, Specialist, Defender) are intentionally
  // not modeled). Added from the "Add item" selector, default off. Attack: rawFlat, best wins inside each group, groups add.
  ...[
    { id: 'kitchen-attack-s', label: 'Attack Up (S) (meal)', v: 3 },
    { id: 'kitchen-attack-m', label: 'Attack Up (M) (meal)', v: 5 },
    { id: 'kitchen-attack-l', label: 'Attack Up (L) (meal)', v: 7 },
    { id: 'demondrug', label: 'Demondrug', v: 5 },
    { id: 'mega-demondrug', label: 'Mega Demondrug', v: 7 },
  ].map(({ id, label, v }): Buff => consumable(id, label, 'Demondrug and meals', [{ type: 'rawFlat', group: 'raw-flat:consumable-c', value: v }])),
  ...[
    { id: 'might-seed', label: 'Might Seed', v: 10 },
    { id: 'might-pill', label: 'Might Pill', v: 25 },
  ].map(({ id, label, v }): Buff => consumable(id, label, 'Might Seed and Pill', [{ type: 'rawFlat', group: 'raw-flat:consumable-d', value: v }])),
  // Defense. The Armorskins and the meal Defense Ups share one flat group (assumption: they share one group).
  ...[
    { id: 'armorskin', label: 'Armorskin', v: 15 },
    { id: 'mega-armorskin', label: 'Mega Armorskin', v: 25 },
    { id: 'meal-defense-s', label: 'Defense Up (S) (meal)', v: 10 },
    { id: 'meal-defense-m', label: 'Defense Up (M) (meal)', v: 15 },
    { id: 'meal-defense-l', label: 'Defense Up (L) (meal)', v: 20 },
    { id: 'meal-defense-xl', label: 'Defense Up (XL) (meal)', v: 25 },
  ].map(({ id, label, v }): Buff => consumable(id, label, 'Armorskin and meals', [{ type: 'defenseFlat', group: 'defense-flat:skin-food', value: v }])),
  // Adamant: a MIXED group (flat versus percent); the group resolver keeps the candidate with the larger final defense.
  consumable('adamant-seed', 'Adamant Seed', 'Adamant Seed and Pill', [{ type: 'defenseFlat', group: 'adamant', value: 20 }]),
  consumable('adamant-pill', 'Adamant Pill', 'Adamant Seed and Pill', [{ type: 'defensePercent', group: 'adamant', value: 30 }]),

  // Hunting Horn songs. SOURCE: in-game. Encore is always assumed (assumption). A song exists only when the equipped horn's notes
  // have a horn.json row with its effect name (`hornEffect`); the other effects of the table (health, resistances, wind
  // pressure, Divine Protection (chance-based)) are ignored.
  {
    id: 'song:attack-s',
    label: 'Attack Boost (S)',
    source: 'song',
    hornEffect: 'Attack Boost (S)',
    toggle: { default: true },
    effects: [{ type: 'songRaw', group: 'song:raw', value: 15 }],
  },
  {
    id: 'song:attack-l',
    label: 'Attack Boost (L)',
    source: 'song',
    hornEffect: 'Attack Boost (L)',
    toggle: { default: true },
    effects: [{ type: 'songRaw', group: 'song:raw', value: 20 }],
  },
  {
    id: 'song:defense-s',
    label: 'Defense Boost (S)',
    source: 'song',
    hornEffect: 'Defense Boost (S)',
    toggle: { default: true },
    effects: [{ type: 'songDefense', group: 'song:defense', value: 15 }],
  },
  {
    id: 'song:defense-l',
    label: 'Defense Boost (L)',
    source: 'song',
    hornEffect: 'Defense Boost (L)',
    toggle: { default: true },
    effects: [{ type: 'songDefense', group: 'song:defense', value: 20 }],
  },
  {
    id: 'song:attack-defense-s',
    label: 'Attack & Defense Boost (S)',
    source: 'song',
    hornEffect: 'Attack & Defense Boost (S)',
    toggle: { default: true },
    effects: [
      { type: 'songRaw', group: 'song:raw', value: 15 },
      { type: 'songDefense', group: 'song:defense', value: 15 },
    ],
  },
  {
    id: 'song:affinity',
    label: 'Health Rec (S) & Affinity Boost',
    source: 'song',
    hornEffect: 'Health Rec (S) & Affinity Boost',
    toggle: { default: true },
    effects: [{ type: 'affinityAdd', group: 'aff:song', value: 20 }],
  },
  {
    id: 'song:element',
    label: 'Elemental Attack Boost',
    source: 'song',
    hornEffect: 'Elemental Attack Boost',
    toggle: { default: true },
    effects: [{ type: 'songElement', group: 'song:element', value: 20 }],
  },

  // Status Attack Boost: SOURCE: in-game, +13% at encore, a final multiplier after statusPercent (the value is confirmed
  // from in-game knowledge; the order is an assumption).
  {
    id: 'song:status',
    label: 'Status Attack Boost',
    source: 'song',
    hornEffect: 'Status Attack Boost',
    toggle: { default: true },
    effects: [{ type: 'songStatus', group: 'song:status', value: 13 }],
  },

  // Insect Glaive kinsect buffs: three toggles, and two hidden combinations that carry the values (best wins).
  { id: 'kinsect:red', label: 'Red', source: 'kinsect', classes: GLAIVE, toggle: { default: true }, effects: [] },
  { id: 'kinsect:white', label: 'White', source: 'kinsect', classes: GLAIVE, toggle: { default: true }, effects: [] },
  { id: 'kinsect:orange', label: 'Orange', source: 'kinsect', classes: GLAIVE, toggle: { default: true }, effects: [] },
  {
    id: 'kinsect:red-white',
    label: 'Red + White',
    source: 'kinsect',
    classes: GLAIVE,
    effects: [{ type: 'rawPercent', group: 'raw-pct:kinsect', value: 20, needs: ['kinsect:red', 'kinsect:white'] }],
  },
  {
    id: 'kinsect:white-orange',
    label: 'White + Orange',
    source: 'kinsect',
    classes: GLAIVE,
    effects: [{ type: 'defensePercent', group: 'defense-pct:kinsect', value: 6, needs: ['kinsect:white', 'kinsect:orange'] }],
  },
  {
    id: 'kinsect:triple',
    label: 'Triple Up',
    source: 'kinsect',
    classes: GLAIVE,
    effects: [
      { type: 'rawPercent', group: 'raw-pct:kinsect', value: 25, needs: ['kinsect:red', 'kinsect:white', 'kinsect:orange'] },
      { type: 'defensePercent', group: 'defense-pct:kinsect', value: 8, needs: ['kinsect:red', 'kinsect:white', 'kinsect:orange'] },
    ],
  },
]

/**
 * The Buffs card sections a buff belongs to, from its effect types. A buff without effects of its own (the three kinsect
 * toggles) belongs to the sections of the combinations that need it.
 */
export function buffAreas(b: Buff, registry: readonly Buff[] = BUFFS): BuffArea[] {
  const effects = [...b.effects, ...registry.flatMap((x) => x.effects.filter((e) => e.needs?.includes(b.id)))]
  const areas = new Set(effects.map((e) => EFFECT_AREA[e.type]))
  return (['attack', 'defense'] as const).filter((a) => areas.has(a))
}

/** Horn song effect name (horn.json effect1) -> buff id: the one mapping table, derived from the entries' `hornEffect`. */
export const SONG_BUFF_BY_EFFECT: Readonly<Record<string, string>> = Object.fromEntries(
  BUFFS.flatMap((b) => (b.hornEffect ? [[b.hornEffect, b.id]] : [])),
)
