import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { SkillTree, Weapon } from '@/data/types'
import { applyAction, emptyBuild, type BuildContext } from '@/state/build'
import { addItem, chooseSharpness, computeDamage, INITIAL_CONTROLS, setToggle, type DamageControls } from '@/state/damageControls'
import { deriveBuild } from '@/state/derive'
import { ALL_SONG_ROWS, ALL_SONGS_NOTES, mkArmor, mkData, mkWeapon } from '@/state/fixtures'
import { loadRealData } from '@/data/real-data-fixture'
import type { DamageState } from '@/state/useDamageControls'
import type { ToggleEntry } from '@/lib/damage'
import { BuffChip, BuffGroup, BuffsCard, OPEN_MAX_ENTRIES } from './BuffsCard'
import { DamageCard } from './DamageCard'

const tree = (id: number, name: string, tiers: [number, string][]): SkillTree => ({
  id,
  name,
  tiers: tiers.map(([points, n]) => ({ points, name: n, description: null })),
})
const trees = [
  tree(31, 'Attack', [[20, 'Attack Up (L)']]),
  tree(29, 'Tenderizer', [[10, 'Weakness Exploit']]),
  tree(26, 'Spirit', [[15, 'Challenger +2']]),
]
const WHITE = { base: [0, 0, 0, 0, 0, 1, 0], plus: [0, 0, 0, 0, 0, 1, 0] } as Weapon['sharpness']
const MANY = { base: [1, 1, 1, 1, 1, 1, 0], plus: [1, 1, 1, 1, 1, 1, 1] } as Weapon['sharpness']
const weapons = [
  mkWeapon(1, 0, { attack: 1152, affinity: 30, sharpness: WHITE }), // Great Sword
  mkWeapon(2, 0, { class: 'Hunting Horn', hornNotes: ALL_SONGS_NOTES, attack: 1248, affinity: 0, sharpness: WHITE }),
  mkWeapon(3, 0, { class: 'Insect Glaive', attack: 744, affinity: 0, sharpness: WHITE }),
  mkWeapon(4, 0, { class: 'Bow', attack: 120 }),
  mkWeapon(5, 0, { attack: 1152, affinity: 0, sharpness: WHITE, element: { type: 'Poison', value: 470 } }),
  mkWeapon(6, 0, { attack: 1152, affinity: 0, sharpness: WHITE, awaken: { type: 'Ice', value: 410 } }),
  mkWeapon(7, 0, { attack: 1152, affinityOptions: [-45, 20], affinity: null, sharpness: WHITE }),
  mkWeapon(8, 0, { attack: 1296, affinity: 0, sharpness: MANY, element: { type: 'Fire', value: 620 } }),
  mkWeapon(9, 0, { class: 'Hunting Horn', attack: 1248, affinity: 0, sharpness: null }),
  mkWeapon(10, 0, { attack: 1152, affinity: 30, sharpness: WHITE, element: { type: 'Fire', value: 620 } }),
  mkWeapon(11, 0, { class: 'Hunting Horn', hornNotes: 'PCG', attack: 1248, affinity: 0, sharpness: WHITE }), // no supported song
  mkWeapon(12, 0, { class: 'Hunting Horn', hornNotes: 'PBR', attack: 1248, affinity: 0, sharpness: WHITE }), // attack L, defense L
]
const REAL_HORN = loadRealData().horn
const armors = [
  mkArmor(1, 'head', 0, { skills: { '31': 20 } }),
  mkArmor(2, 'head', 0, { skills: { '29': 10 } }),
  mkArmor(3, 'head', 0, { skills: { '26': 15 } }),
  mkArmor(4, 'head', 0, { skills: { '130': 10 } }),
  mkArmor(5, 'head', 0, { skills: { '26': 15, '55': 10, '25': 15 } }),
]
const ctx: BuildContext = { data: mkData({ skills: trees, armor: armors, weapons }), charms: [] }

const noop = () => {}
function state(weaponId: number | null, armorId: number | null = null, controls: DamageControls = INITIAL_CONTROLS, horn = ALL_SONG_ROWS): DamageState {
  let s = emptyBuild()
  if (weaponId !== null) s = applyAction(s, { type: 'setWeapon', weapon: { kind: 'data', weaponId } }, ctx)
  if (armorId !== null) s = applyAction(s, { type: 'setArmor', slot: 'head', armorId }, ctx)
  return { ...computeDamage(deriveBuild(s, ctx), trees, controls, horn), setToggle: noop, reset: noop, chooseColor: noop, addItem: noop, removeItem: noop }
}
/** Rendered text: markup, React's text-node separators and the contents of selects (see the Consumables tests) removed. */
const text = (node: React.ReactElement) =>
  renderToStaticMarkup(node).replace(/<select[\s\S]*?<\/select>/g, ' ').replace(/<!-- -->/g, '').replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ')
const html = (node: React.ReactElement) => renderToStaticMarkup(node)
const card = (d: DamageState) => text(<DamageCard dmg={d} />)

describe('DamageCard', () => {
  it('Great Sword: the EFR headline is the true value only; the breakdown keeps its in-game numbers', () => {
    const t = card(state(1, 1)) // Attack Up (L) 20, Powercharm and Powertalon on: raw 275
    expect(t).toContain('Effective raw (EFR) 390.2 True raw') // 275 * 1.32 * 1.075 = 390.225
    expect(t).not.toContain('1873.1') // the in-game EFR (390.225 * 4.8) is not shown
    expect(t).toContain('True raw (weapon) 240.0 (1152 in game)')
    expect(t).toContain('Raw after buffs 275.0 (1320.0 in game)')
    expect(t).toContain('Affinity +30.0%')
    expect(t).toContain('Crit factor ×1.075')
    expect(t).toContain('Sharpness White raw ×1.32 · element ×1.125')
    expect(t).not.toContain('Weakness Exploit')
  })

  it('toggling a buff changes the displayed EFR', () => {
    const before = card(state(1, 1))
    const after = card(state(1, 1, setToggle(setToggle(INITIAL_CONTROLS, 'item:powercharm', false), 'item:powertalon', false)))
    expect(after).toContain('Effective raw (EFR) 368.9') // 260 * 1.32 * 1.075 = 368.94
    expect(after).toContain('Raw after buffs 260.0 (1248.0 in game)')
    expect(after).not.toBe(before)
    const noSkill = card(state(1, 1, setToggle(INITIAL_CONTROLS, 'skill:attack', false)))
    expect(noSkill).toContain('True raw (weapon) 240.0')
    expect(noSkill).toContain('Raw after buffs 255.0')
  })

  it('the sharpness selector shows one pressed button per selectable color and changes values', () => {
    const d = state(8)
    const h = html(<DamageCard dmg={d} />)
    expect(h.match(/<button[^>]*aria-pressed="(true|false)"/g)).toHaveLength(6) // red..white
    expect(h).toMatch(/aria-pressed="true"[^>]*>(<[^>]+>)*\s*White/)
    expect(text(<DamageCard dmg={d} />)).toContain('Sharpness (simulate wear or a higher level)')
    const green = card(state(8, null, chooseSharpness(INITIAL_CONTROLS, 8, 3)))
    expect(green).toContain('Sharpness Green raw ×1.05 · element ×1.00')
    expect(green).toContain('Effective element: Fire 620.0') // element x1.00 at green
    expect(card(d)).toContain('Effective element: Fire 697.5') // 620 * 1.125 at white
  })

  it('Weakness Exploit note only when the flag is set', () => {
    expect(card(state(1, 2))).toContain('Weakness Exploit: +5 to hitzones of 45 or more.')
    expect(card(state(1, 2))).toContain('Not included in EFR.')
    expect(card(state(1, 2, setToggle(INITIAL_CONTROLS, 'skill:tenderizer', false)))).not.toContain('Weakness Exploit')
  })

  it('a status weapon: status label and the buildup note', () => {
    const t = card(state(5))
    expect(t).toContain('Effective status: Poison 470.0')
    expect(t).toContain('Higher value means faster buildup, not more damage.')
    expect(card(state(8))).not.toContain('Higher value means faster buildup')
  })

  it('a locked awaken weapon says so', () => {
    expect(card(state(6))).toContain('Awaken element inactive: needs the Awaken skill')
    expect(card(state(1))).not.toContain('Awaken element inactive')
  })

  it('double affinity adds the average note', () => {
    expect(card(state(7))).toContain('Affinity −12.5% average of two values')
    expect(card(state(1))).not.toContain('average of two values')
  })

  it('a gunner shows the reason and the true raw, no EFR', () => {
    const t = card(state(4))
    expect(t).toContain('Gunner damage is not modeled yet.')
    expect(t).toContain('True raw (weapon) 100.0 (120 in game)')
    expect(t).not.toContain('Effective raw')
    expect(html(<DamageCard dmg={state(4)} />)).not.toContain('aria-pressed')
  })

  it('no usable sharpness: reason, still the true raw', () => {
    const t = card(state(9))
    expect(t).toContain('No usable sharpness data for this weapon.')
    expect(t).toContain('True raw (weapon) 240.0 (1248 in game)')
  })

  it('no weapon: an empty state', () => {
    expect(card(state(null))).toContain('Equip a weapon to see effective raw and element.')
  })

  it('an instance changed by Elemental Crit shows the factor in muted text; one that is not, shows none', () => {
    expect(card(state(10, 4))).toContain('Effective element: Fire Elemental Crit ×1.06')
    expect(card(state(10))).not.toContain('Elemental Crit')
    expect(card(state(8, 4))).not.toContain('Elemental Crit') // affinity 0: factor 1
  })

  it('does not use the style prop or hover-only titles', () => {
    const h = html(<DamageCard dmg={state(8, 2)} />) + html(<BuffsCard dmg={state(2, 1)} />)
    expect(h).not.toMatch(/\sstyle="/)
    expect(h).not.toMatch(/\stitle="/)
  })
})

describe('BuffsCard', () => {
  const buffs = (d: DamageState) => text(<BuffsCard dmg={d} />)
  const pressed = (d: DamageState) => [...html(<BuffsCard dmg={d} />).matchAll(/<button[^>]*aria-pressed="(true|false)"[^>]*>(.*?)<\/button>/g)].map((m) => [m[2].replace(/<[^>]+>/g, '').replace(/&amp;/g, '&'), m[1]])

  it('Great Sword: an Attack and a Defense section, each with its own buffs; no songs or kinsect', () => {
    const d = state(1, 1)
    const t = buffs(d)
    expect(t).toContain('Buffs')
    expect(t).toContain('Reset buffs')
    expect(t).toContain('Attack Skills (1/1) Attack Up (L) Items (2/2) Powercharm Powertalon Defense Items (2/2) Armorcharm Armortalon')
    expect(t).not.toContain('Songs')
    expect(t).not.toContain('Kinsect')
    expect(pressed(d)).toEqual([['Attack Up (L)', 'true'], ['Powercharm', 'true'], ['Powertalon', 'true'], ['Armorcharm', 'true'], ['Armortalon', 'true']])
  })

  it('bullets show their state: off after a toggle', () => {
    const off = setToggle(INITIAL_CONTROLS, 'item:powertalon', false)
    expect(pressed(state(1, 1, off))).toContainEqual(['Powertalon', 'false'])
  })

  it('a conditional skill shows its condition', () => {
    expect(pressed(state(1, 3))).toContainEqual(['Challenger +2· raged monster', 'true'])
  })

  it('Hunting Horn: songs in both sections, with the horn notes; attack-only and defense-only songs go to their own section', () => {
    const t = buffs(state(2))
    expect(t).toContain('Songs (6/6) Attack Boost (S) Attack Boost (L) Attack & Defense Boost (S) Health Rec (S) & Affinity Boost Elemental Attack Boost Status Attack Boost Notes T S T')
    expect(t).toContain('Songs (3/3) Defense Boost (S) Defense Boost (L) Attack & Defense Boost (S) Notes T S T')
    expect(t).not.toContain('not yet limited')
    expect(pressed(state(2)).map((p) => p[0])).toEqual([
      'Powercharm', 'Powertalon', 'Attack Boost (S)', 'Attack Boost (L)', 'Attack & Defense Boost (S)', 'Health Rec (S) & Affinity Boost', 'Elemental Attack Boost', 'Status Attack Boost',
      'Armorcharm', 'Armortalon', 'Defense Boost (S)', 'Defense Boost (L)', 'Attack & Defense Boost (S)',
    ])
  })

  it('a PBR horn (real data) lists only Attack Boost (L) and Defense Boost (L), with its notes', () => {
    const d = state(12, null, INITIAL_CONTROLS, REAL_HORN)
    expect(pressed(d).map((p) => p[0])).toEqual(['Powercharm', 'Powertalon', 'Attack Boost (L)', 'Armorcharm', 'Armortalon', 'Defense Boost (L)'])
    const t = buffs(d)
    expect(t).toContain('Notes P B R')
    expect(t).not.toContain('No damage or defense songs')
  })

  it('a horn whose notes have no supported song says so, and shows no song chips', () => {
    const d = state(11, null, INITIAL_CONTROLS, [{ notes: 'PCG', song: 'PP', effect1: 'Health Recovery (S)', effect2: 'N/A', duration: '', extension: '' }])
    const t = buffs(d)
    expect(t).toContain('No damage or defense songs for this horn (notes: PCG)')
    expect(t).not.toContain('Songs (')
    expect(pressed(d).map((p) => p[0])).toEqual(['Powercharm', 'Powertalon', 'Armorcharm', 'Armortalon'])
    expect(buffs(state(1, 1))).not.toContain('No damage or defense songs') // not a horn
  })

  it('Insect Glaive: kinsect toggles and the combination text, for all four states', () => {
    expect(buffs(state(3))).toContain('Kinsect (3/3) Red White Orange Triple Up: +25% raw, +8% defense')
    const noOrange = setToggle(INITIAL_CONTROLS, 'kinsect:orange', false)
    expect(buffs(state(3, null, noOrange))).toContain('Red + White: +20% raw')
    const noRed = setToggle(INITIAL_CONTROLS, 'kinsect:red', false)
    expect(buffs(state(3, null, noRed))).toContain('White + Orange: +6% defense')
    const noWhite = setToggle(INITIAL_CONTROLS, 'kinsect:white', false)
    expect(buffs(state(3, null, noWhite))).toContain('No combination active')
  })

  it('no weapon: attack buffs say to equip one; the Defense section and Reset buffs are still there', () => {
    const t = buffs(state(null))
    expect(t).toContain('Equip a weapon to see attack buffs.')
    expect(t).toContain('Defense Items (2/2) Armorcharm Armortalon')
    expect(t).toContain('Reset buffs')
  })

  it('every chip has a dot (not only color) and visible text', () => {
    const h = html(<BuffsCard dmg={state(1, 1)} />)
    expect(h.match(/<svg/g)).toBeNull()
    expect(h.match(/<span aria-hidden="true" class="size-2.5/g)).toHaveLength(5)
  })

  it('summaries count the buffs that are on, per group and per section; all off reads 0/total', () => {
    expect(buffs(state(2))).toContain('Songs (6/6)')
    const allOff = ['item:powercharm', 'item:powertalon', 'item:armorcharm', 'item:armortalon', 'song:attack-s', 'song:attack-l', 'song:defense-s', 'song:defense-l', 'song:attack-defense-s', 'song:affinity', 'song:element', 'song:status']
      .reduce((c, id) => setToggle(c, id, false), INITIAL_CONTROLS)
    const t = buffs(state(2, null, allOff))
    expect(t).toContain('Items (0/2) Powercharm Powertalon')
    expect(t).toContain('Songs (0/6)')
    expect(t).toContain('Items (0/2) Armorcharm Armortalon')
    expect(pressed(state(2, null, allOff)).every((p) => p[1] === 'false')).toBe(true)
  })

  it('every group of a small build is open; the markup keeps the toggles and the Reset button', () => {
    const h = html(<BuffsCard dmg={state(2)} />)
    expect(h.match(/<details open=""/g)).toHaveLength(4)
    expect(h).toContain('Reset buffs')
  })
})

describe('overridden buffs (exclusive set)', () => {
  // Great Sword (true raw 240, affinity 30, white), Powercharm and Powertalon on (+15 raw). Challenger 15: raw 280, affinity 50,
  // 280 * 1.32 * 1.125 = 415.8 (the winner); Peak: 275 * 1.32 * 1.075 = 390.225; Latent Power: affinity 80, 255 * 1.32 * 1.2 = 403.92.
  const on = setToggle(INITIAL_CONTROLS, 'skill:latent-power', true)
  const chip = (d: DamageState, name: string) => pressed(d).find((p) => p[0].startsWith(name))?.[0] ?? ''
  const pressed = (d: DamageState) => [...html(<BuffsCard dmg={d} />).matchAll(/<button[^>]*aria-pressed="(true|false)"[^>]*>(.*?)<\/button>/g)].map((m) => [m[2].replace(/<[^>]+>/g, ''), m[1]])

  it('the suffix appears only on the losers, and the chips stay toggleable', () => {
    const d = state(1, 5, on)
    expect(d.overridden).toEqual(['skill:peak-performance', 'skill:latent-power'])
    expect(chip(d, 'Challenger')).not.toContain('overridden')
    expect(chip(d, 'Peak Performance')).toContain('(overridden)')
    expect(chip(d, 'Latent Power')).toContain('(overridden)')
    const h = html(<BuffsCard dmg={d} />)
    expect(h).toContain('aria-label="Peak Performance: full health (overridden)"')
    expect(h).not.toContain('aria-label="Challenger')
    expect(h.match(/aria-pressed="true"/g)?.length).toBeGreaterThan(3) // overridden chips are still on
    expect(d.result?.ok && d.result.efrTrue).toBeCloseTo(415.8, 6) // Challenger: (240 + 15 items + 25) * 1.32 * 1.125
  })

  it('no suffix when only one of them is active', () => {
    const d = state(1, 5)
    expect(d.overridden).toEqual(['skill:peak-performance']) // Latent Power is off by default: Challenger beats Peak
    expect(html(<BuffsCard dmg={state(1, 3)} />)).not.toContain('overridden')
  })
})

describe('Consumables in the Buffs card', () => {
  const pressed = (d: DamageState) => [...html(<BuffsCard dmg={d} />).matchAll(/<button[^>]*aria-pressed="(true|false)"[^>]*>(.*?)<\/button>/g)].map((m) => [m[2].replace(/<[^>]+>/g, '').replace(/&amp;/g, '&'), m[1]])
  const options = (h: string) => [...h.matchAll(/<select[^>]*aria-label="Add item"[^>]*>([\s\S]*?)<\/select>/g)].map((m) => [...m[1].matchAll(/<option value="([^"]*)"/g)].map((o) => o[1]))
  const optgroups = (h: string) => [...h.matchAll(/<optgroup label="([^"]*)"/g)].map((m) => m[1])

  it('two selectors (Attack and Defense) list only their own section items, grouped; no consumable is on until added', () => {
    const h = html(<BuffsCard dmg={state(1, 1)} />)
    const [atk, def] = options(h)
    expect(atk).toEqual(['', 'item:kitchen-attack-s', 'item:kitchen-attack-m', 'item:kitchen-attack-l', 'item:demondrug', 'item:mega-demondrug', 'item:might-seed', 'item:might-pill'])
    expect(def).toEqual(['', 'item:armorskin', 'item:mega-armorskin', 'item:meal-defense-s', 'item:meal-defense-m', 'item:meal-defense-l', 'item:meal-defense-xl', 'item:adamant-seed', 'item:adamant-pill'])
    expect(optgroups(h)).toEqual(['Demondrug and meals', 'Might Seed and Pill', 'Armorskin and meals', 'Adamant Seed and Pill'])
    expect(h).not.toMatch(/\sstyle="/)
    expect(pressed(state(1, 1)).map((p) => p[0])).toEqual(['Attack Up (L)', 'Powercharm', 'Powertalon', 'Armorcharm', 'Armortalon'])
    expect(h).not.toContain('aria-label="Remove')
    expect(html(<BuffsCard dmg={state(null)} />)).toContain('aria-label="Add item"') // Defense still has its selector
    expect(options(html(<BuffsCard dmg={state(null)} />))).toHaveLength(1)
  })

  it('an added item is a chip (on) with a Remove button and leaves the selector', () => {
    const c = addItem(addItem(INITIAL_CONTROLS, 'item:might-pill'), 'item:adamant-pill')
    const d = state(1, 1, c)
    const h = html(<BuffsCard dmg={d} />)
    expect(pressed(d)).toEqual(expect.arrayContaining([['Might Pill', 'true'], ['Adamant Pill', 'true']]))
    expect(h).toContain('aria-label="Remove Might Pill"')
    expect(h).toContain('aria-label="Remove Adamant Pill"')
    const [atk, def] = options(h)
    expect(atk).not.toContain('item:might-pill')
    expect(atk).toContain('item:might-seed')
    expect(def).not.toContain('item:adamant-pill')
    expect(def).toContain('item:adamant-seed')
    expect(d.result?.ok && d.result.rawBeforeSong).toBe(240 + 20 + 15 + 25) // Attack Up (L), charm and talon, Might Pill
  })

  it('when every item of a section is added, its selector is gone', () => {
    const c = ['item:armorskin', 'item:mega-armorskin', 'item:meal-defense-s', 'item:meal-defense-m', 'item:meal-defense-l', 'item:meal-defense-xl', 'item:adamant-seed', 'item:adamant-pill'].reduce((acc, id) => addItem(acc, id), INITIAL_CONTROLS)
    expect(options(html(<BuffsCard dmg={state(1, 1, c)} />))).toHaveLength(1) // only the Attack one is left
  })
})

describe('BuffChip', () => {
  const entry = (over: Partial<ToggleEntry> = {}): ToggleEntry => ({ id: 'x', label: 'Full Name', short: null, condition: null, default: true, areas: ['attack'], ...over })
  const chip = (e: ToggleEntry, on: boolean) => html(<BuffChip entry={e} on={on} onChange={noop} />)

  it('on: pressed with a filled dot; off: not pressed with a hollow dot', () => {
    expect(chip(entry(), true)).toMatch(/aria-pressed="true"[\s\S]*border-primary bg-primary/)
    const off = chip(entry(), false)
    expect(off).toContain('aria-pressed="false"')
    expect(off).toContain('border-muted-foreground')
    expect(off).not.toContain('bg-primary"')
  })

  it('shows the condition as secondary text inside the chip', () => {
    expect(text(<BuffChip entry={entry({ label: 'Challenger', condition: 'raged monster' })} on onChange={noop} />)).toContain('Challenger · raged monster')
  })

  it('shows the label without a short name, and no aria-label', () => {
    const h = chip(entry(), true)
    expect(h).toContain('Full Name')
    expect(h).not.toContain('aria-label')
  })

  it('shows the short name when there is one, with the full label as the accessible name', () => {
    const h = chip(entry({ short: 'Short' }), true)
    expect(text(<BuffChip entry={entry({ short: 'Short' })} on onChange={noop} />)).toBe(' Short ')
    expect(h).toContain('aria-label="Full Name"')
    expect(chip(entry({ short: 'Short', condition: 'raged' }), true)).toContain('aria-label="Full Name: raged"')
  })
})

describe('BuffGroup default open state', () => {
  const many = (n: number): ToggleEntry[] =>
    Array.from({ length: n }, (_, i) => ({ id: `b${i}`, label: `Buff ${i}`, short: null, condition: null, default: true, areas: ['attack'] }))
  const group = (n: number) => html(<BuffGroup source="skill" entries={many(n)} toggles={{}} onToggle={noop} />)

  it('opens at the threshold and closes above it', () => {
    expect(OPEN_MAX_ENTRIES).toBe(6)
    expect(group(6)).toContain('<details open="">')
    expect(group(7)).toContain('<details>')
    expect(group(7)).toContain('Skills (7/7)')
  })
})
