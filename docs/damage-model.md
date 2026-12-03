# Damage model

Effective raw (EFR), effective element and effective status of a build. They depend only on the build, never on motion
values or monster hitzones. Code: `src/lib/damage.ts` (formula), `src/lib/buffRegistry.ts` (every buff),
`src/lib/damageTables.ts` (class and sharpness numbers), `src/state/damage.ts` (adapter).

**Source of every number and formula here: `in-game` (MH4U in-game knowledge), not the database.** Provenance tags used in this
file and in the code comments: `db` (taken from the MH4U database), `in-game` (known from playing, not verifiable from the game
files), `community` (from a community-maintained list), `assumption` (a modeling choice, not a confirmed game fact).
The only values read from the data are the weapon's own fields (`attack`, `affinity`, `affinityOptions`, `element`,
`element2`, `awaken`, `sharpness`, `class`) and the skill point totals of the build.

Blademasters only. A gunner gets no result (`ok: false`, with a reason). A blademaster whose weapon has no usable
sharpness (horn 7324, whose source text is malformed) also gets `ok: false`.

## The buff registry

Every buff is one entry of `BUFFS` in `buffRegistry.ts`; `calculateDamage` only collects the active effects, groups them
and combines them by type. `calculateDamage(input, registry = BUFFS)` takes the registry as an argument so a test can
inject a fake buff.

A buff: `id`, `label`, `source` (`skill`, `item`, `song`, `kinsect`), availability (`skill: {tree, tiers}`, `classes` and/or, for a horn song, `hornEffect`), an optional `toggle: {default, condition?}`, and `effects`. An effect: `type`, `group`, `value`, optional
`element` (applies to one element type only), optional `needs` (other buff ids that must be active) and optional `byClass`
(a value per weapon class; a class that is not listed uses `value`). An entry may also have a `short` name for the chips (none do yet).

- **Available** means the weapon class fits and the skill's total points reach one of its tiers. Items are always available.
- **Active** means available and, if the buff has a toggle, switched on (a missing id uses the default). A buff without a
  toggle is always on while available.
- **Every skill buff has a toggle, default on**, so a skill can be switched off in the calculation only (the build does not
  change). A skill that is switched off contributes none of its effects, flags included: Handicraft or Edgemaster off means
  the base sharpness bar; Tenderizer or Brutality off removes the weakness-exploit flag; Awaken off locks the awaken element.
- **Defaults:** Powercharm, Powertalon, Armorcharm and Armortalon on (players always carry them), every plain skill on,
  Challenger (raged monster) on, songs and kinsect buffs on. Peak Performance and Fleet Feet (full health) default on. The
  conditional skills Adrenaline, Fortify, Pro Dirty Fencer, Punishing Draw, Sheath Control, Critical Draw, Wrath Awoken and
  Latent Power default off. Any other item would default off.
- **One buff, one state:** a buff shows in every Buffs card section where it has effects (decided by its effect types, see
  `EFFECT_AREA`), and the same id is the same toggle in each: switching Adrenaline in the Attack section also switches it in
  the Defense section.
- A skill effect's `value` is per positive tier. A negative tier `-n` uses the value of tier `n` inverted: negated for an
  add type, divided for a mult type (percent `p` is the factor `1 + p/100`). Negative tiers are never written as separate numbers.
- **Exclusive sets:** buffs with the same `exclusiveSet` overwrite each other: only one applies, as a whole (see "Non-stacking groups").
- **Mixed groups:** when the effects of one group name come from different effect types (a flat and a percent, such as Adamant
  Seed `defenseFlat` +20 and Adamant Pill `defensePercent` +30%), only one buff can apply. Each candidate is evaluated alone with the
  final defense (or the final raw, for `rawPercent`/`rawFlat`) and the larger result wins; a tie goes to registry order. This is the
  general rule of the group resolver (`resolveMixedGroups` in damage.ts), not a special case. Groups of one type keep the rule below.
- **Groups:** inside a group (per effect type) the best positive value wins and the worst negative one still applies on top.
  Then add types sum their groups and mult types multiply them.
- **Ids are a storage format** (toggle states are saved by id, see `docs/persistence.md`): they match `/^[a-z0-9:_.-]{1,64}$/` and must never be
  renamed or reused.

### Effect types, in formula order

| Type | Kind | Where it applies |
|---|---|---|
| `rawPercent` | mult (percent) | multiplies true raw |
| `rawFlat` | add | added to raw, after `rawPercent` |
| `songRaw` | mult (percent) | final raw multiplier |
| `affinityAdd` | add (points) | added to the weapon's base affinity |
| `elementPercent` | mult (percent) | multiplies an element value |
| `elementMult` | mult (percent) | multiplies an element value ((Ele) Atk) |
| `elementFlat` | add | added to an element value, after the multipliers |
| `songElement` | mult (percent) | final element multiplier |
| `statusPercent` | mult (percent) | multiplies a status value |
| `songStatus` | mult (percent) | the Status Attack Boost song, a final status multiplier after `statusPercent` |
| `awaken`, `sharpnessPlus`, `weaknessExploit` | flag | no value |
| `defensePercent` | mult (percent) | multiplies base defense (armor + weapon bonus) |
| `defenseFlat` | add | added to defense, after `defensePercent` |
| `songDefense` | mult (percent) | final defense multiplier |
| `defenseDownImmunity` | flag | negative `defenseFlat` and `defensePercent` values are ignored (Iron Wall, Iron Skin) |
| `elementCrit` | mult (percent) | the crit multiplier m of Elemental Crit (+25 is m = 1.25), by weapon class; element instances |
| `statusCrit` | mult (percent) | the crit multiplier m of Status Crit, by weapon class; status instances |

Every type is also listed in `EFFECT_AREA` (attack or defense), which decides the Buffs card section.

### How to add a buff

Add one entry to `BUFFS`: pick an `id`, a `source`, availability, a `toggle` if the player can switch it, and its effects
with their types and group ids. Reuse a group id to share a best-wins group with existing buffs. No formula code changes.
Add a test that the skill tree and tiers exist (the registry integrity test does this for every skill buff).

`listToggles(weapon, skillTotals, registry)` returns the toggleable buffs to show for a build, by source. `parseToggles`
reads a stored id-to-boolean map: it accepts only a plain object, keeps only registry ids with boolean values, drops the rest
and never throws.

## The cards

The toggle overrides over the registry defaults and the list of added consumables are saved with the build (see `docs/persistence.md`). The chosen sharpness color is the only session-only item here.
The chosen sharpness color is dropped whenever the equipped weapon changes (including to no weapon), so returning to a
weapon shows the top color again; toggle overrides are kept. It also falls back to the top color for good if the active bar
no longer has it (Handicraft switched off).

- **Damage card:** (when an instance's crit factor is not 1, its row shows it as small muted text, "Elemental Crit x1.06" or "Status Crit x1.045".) EFR (the true value, large, with no in-game number; the "Raw after buffs" row keeps its in-game number because that is what the 3DS status screen shows; one decimal everywhere), one row per element or status
  instance ("Effective element: Fire", "Effective status: Poison" with the note that a higher value means faster buildup, not
  more damage), the breakdown (true raw, raw after buffs, affinity, crit factor, sharpness with its multipliers), the sharpness
  selector, and the Weakness Exploit note when the flag is set. Multipliers show their exact digits (x1.075). A result that
  is not available shows its reason and the true raw if it can be computed.
- **Buffs card:** an "Attack" section and a "Defense" section. Each lists the buffs that have effects in that area, as pill
  chips (a filled dot when on, a hollow one when off, with the condition as small text) in native collapsible groups by
  source, titled "Skills (on/total)" and so on; a group with 6 entries or fewer starts open, a larger one starts closed, and
  the open state is kept across toggles. A chip is a toggle: it can be switched on or off at any time.
  - Attack: Skills (the ones the build provides, named by the tier reached), Items, Songs (only the ones the equipped horn's
    notes can play, with a muted "Notes: PBR" line; a horn with none of the supported songs shows "No damage or defense
    songs for this horn") and Kinsect (Insect Glaive; the active combination as text, such as "Triple Up: +25% raw, +8%
    defense", "Red + White: +20% raw", "White + Orange: +6% defense" or "No combination active").
  - Defense: Defense skill, Adrenaline, Wrath Awoken, Iron Wall, Iron Skin, Fortify, Armorcharm and Armortalon, the horn
    songs and the kinsect buffs, plus the defense consumables.
  - A buff that an exclusive set overwrites (Challenger, Peak, Fleet Feet, Latent Power) keeps its chip and shows
    "(overridden)" after its name; it can still be toggled but applies nothing while another member of its set wins.
  - Each section ends with a native "Add item" select that lists that section's consumables not yet added, grouped by kind.
    Choosing one adds it as a chip, switched on, with a remove button; removing deletes the chip and its toggle. The select
    disappears when every item of that section is added. The attack select shows for any equipped weapon, including a gunner
    weapon, where damage is not modeled.
  - "Reset buffs" puts every toggle back to its registry default and keeps the chosen sharpness color. Added consumables stay
    as chips, but their default is off, so they turn off; use the chip's remove button to take one away.
- **Weapon picker:** every row has the name on its first line (indented by tree depth) and its stats on a second line at every screen width: "Atk", "True" (`attack / class multiplier`, an integer, for every class, such as "True 240"), "Aff", the element or status, and the slots. There is no column header row. The tree indent per level is the CSS token `--tree-indent` in `index.css`: 16px below 48rem (the dialog is full width there), 20px from 48rem (the dialog has reached its 48rem maximum) and 24px from 64rem. Depth is applied as a class built on the token (`pl-[calc(var(--tree-indent)*N)]`, no style attribute) to one block that holds both lines, so the stats line starts under the name text (the chevron slot is the only inner offset) and wraps onto further lines with the same indent when its items do not fit.
- **Mobile summary:** EFR and EFE (the shown value of each instance, "Status " before a status value, " / " between two,
  an en dash when unavailable) next to the defense total.

## Raw

- `trueRaw = attack / classMultiplier`. The data's `attack` is the displayed value; it divides exactly for all 2324
  weapons (a test checks this in integer arithmetic).
- Class multipliers: Switch Axe 5.4; Hammer and Hunting Horn 5.2; Great Sword 4.8; Charge Blade 3.6; Long Sword 3.3;
  Insect Glaive 3.1; Lance and Gunlance 2.3; Heavy Bowgun 1.5; Sword and Shield and Dual Blades 1.4; Light Bowgun 1.3; Bow 1.2.
- `rawBeforeSong = trueRaw * rawPercent + rawFlat`. The card's "raw after buffs" is `rawBeforeSong * songRaw`.
- `EFR = rawBeforeSong * songRaw * sharpnessRaw * critFactor`. The displayed value is `EFR * classMultiplier`.
- Raw flat groups: Attack (tree 31: -20/-15/-10 give -20/-15/-10; 10/15/20/25 give +10/+15/+20/+25) and Edgemaster (tree 2,
  10 points: +20) share one group; Powercharm +6 and Powertalon +9 (toggles, on by default); Challenger (tree 26: 10 points
  +10, 15 points +25) while "Raged monster" is on.
- Kinsect (Insect Glaive only; Red, White, Orange toggles, default on): all three ("Triple Up") +25%; else Red + White +20%; else nothing.
- Horn songs: see "Horn songs" below.

- Low-health and death-count raw bonuses (percent groups, so they multiply with each other and with the kinsect group):
  Adrenaline +2 (tree 46, 15 points) +30% in group "low-health"; Fortify (tree 96) fainted once +10% / twice +20% and Pro Dirty
  Fencer (tree 139) 1 death +10% / 2 deaths +21%, all in group "death-count" (best wins). All toggles default off.
  Wrath Awoken (tree 5, 10 points) +30% in the same "low-health" group (best wins with Adrenaline +2), default off,
  "health below 40%". **Source: in-game.** Its defense side is in the Defense section.
- Draw and full-health raw skills (**source: in-game**):
  - Punishing Draw (tree 21, 10 points) and Sheath Control (tree 8 "Readiness", 10 points): `rawFlat` +5 each, one group
    "draw-flat" (best wins, so +5 together). Default off, "unsheathe attack". Both exist in the data.
  - Peak Performance (tree 55, 10 points) and Fleet Feet (tree 13, 10 points): `rawFlat` +20 each, one group "full-health"
    (they do not stack). Default on, "full health".

## Defense

Source of every number: **in-game.** Resistances are not touched by any of these buffs.

- `base = armor defense + weapon defense bonus`
- `pre = base * product(defensePercent groups) + sum(defenseFlat groups)`
- `total = pre * songDefense`. Damage reduction (80 / (80 + defense)) uses this total.
- Percent groups multiply with each other; inside a group the best positive wins and a negative tier applies on top. A
  negative tier is the exact inverse of its positive tier.
- Entries (all in `buffRegistry.ts`):
  - Defense skill (tree 32): flat +10 / +15 / +20 / +25 by tier, negative tiers the inverse. Toggle, default on.
  - Adrenaline (tree 46): 10 points (Adrenaline +1) flat +40; 15 points (Adrenaline +2) flat +45 and raw +30%. Toggle,
    default off, "health below 40%". The -10 tier (Worrywart) is not an inverse and is not modeled.
  - Wrath Awoken (tree 5, 10 points): flat +45 in the same group as Adrenaline's defense ("low-health"; best wins across them, so
    Wrath with Adrenaline +1 or +2 gives +45, not a sum). One shared buff in both sections, with its own toggle (default off,
    "health below 40%"). **Source: in-game.**
  - Iron Wall (tree 9 "Resilience", 10 points): flat +20 in the Defense skill's positive group (best wins with Defense Up),
    plus immunity to Defense Down. Iron Skin (tree 62 "Def Lock", 10 points): the immunity only, no number of its own. Both
    toggles default on and show in the Defense section. **Source: in-game.**
  - **Immunity to Defense Down** is the flag `defenseDownImmunity`: while a skill with it is on, every negative `defenseFlat`
    and `defensePercent` value is ignored (today only the Defense skill's negative tiers exist). Positive tiers and all other
    effects stay. It was given as "in that group"; ignoring negatives of any group is the same today and is an assumption.
    A build with only Iron Skin does not show a defense number by itself (it has no number).
  - Fortify (tree 96, 10 points): two bullets, default off. Fainted once: raw +10%, defense +15%. Fainted twice: raw +20%,
    defense +30%. Both on: the stronger one in each group.
  - Pro Dirty Fencer (tree 139, 10 points): 1 death raw +10%, 2 deaths raw +21%, same group as Fortify's raw. No defense effect.
  - Armorcharm flat +12 and Armortalon flat +18 (separate groups, so they add to +30). Items, default on.
  - Horn songs: Defense Boost (S) +15% and (L) +20% as `songDefense`, best wins, and the defense part of Attack & Defense Boost (S); see "Horn songs".
  - Kinsect (Insect Glaive): White + Orange `defensePercent` +6%; Triple Up +8% (one best-wins group).
- The Defense card shows the total with up to one decimal (an exact integer without ".0") and a breakdown of base, percent
  factor, flat sum and song factor. The in-game rounding of a fractional defense is unverified.
- Armorcharm and Armortalon are on by default, so the default total is 30 above armor plus weapon bonus. An empty build still
  shows "-".

## Horn notes, the song card and the song filter

Display and picker logic only: no damage number and no song buff changes. The code is `src/lib/hornNotes.ts` (pure functions),
`src/components/horn/` (the circles and the song card) and `WeaponPicker.tsx`.

- **Notes:** a horn's notes code ("PBR") is drawn as colored circles with the letter inside: W white, P purple, R red, O orange,
  Y yellow, G green, B blue, C cyan. One CSS token per note in `index.css` (`--note-w` and so on) and one dark ink token
  (`--note-ink`). The accessible label spells the colors ("Purple, Blue, Red"); color is never the only carrier. An unexpected
  letter gets a neutral circle with the letter. Contrast of the ink on each circle: W 17.64, P 5.15, R 4.94, O 7.88, Y 11.51,
  G 7.81, B 6.05, C 9.19 (all at least 4.5:1).
- **Where:** on every Hunting Horn row of the weapon picker, on the row's second line between "True" and "Aff" (there is no
  Notes column), and in the Buffs card Songs group, in place of the old "Notes: XYZ" text. The "No damage or defense songs for
  this horn" message is unchanged.
- **Song card:** the notes are a button of their own. It opens a compact centered native `<dialog>` (`showModal()`, 28rem max
  width, scrolls inside) that closes with Esc, a backdrop click or the close button; the browser returns focus to the button.
  Esc does not reach the weapon picker behind it. The title is the horn's name and its notes. The body lists every row of
  `horn.json` for that notes code: the song's own note sequence, effect 1, effect 2 (only when the data has one; "N/A" is
  not shown), and "Duration" and "Extension" exactly as the data gives them (for example "90(120)" and "+60(+90)"; the data
  does not say what the parenthesis means or the unit, so none is claimed). The open state is session-only.
- **Counted marks:** a row whose effect 1 is a key of `SONG_BUFF_BY_EFFECT` shows "Counted in damage", "Counted in defense", or
  "Counted in damage and defense" (the buff has effects in both areas, as "Attack & Defense Boost (S)" does). The area comes from
  the registry (`buffAreas`). All other rows are information only. **Source: assumption** for the wording of the combined mark.
- **Filter:** in the Hunting Horn class view, a native select "Plays song effect" ("Any song" by default) lists every distinct
  effect name of `horn.json` (effect 1 and effect 2, exact strings, sorted; the placeholder "N/A" is not an effect). A horn
  matches when any row for its notes code has that name in either column. The upgrade tree is kept: matching horns and all
  their ancestors up to the root are shown, everything else is hidden, and ancestors that do not match are muted. While the
  filter is on the tree is shown unfolded (like a name search), and it combines with the name search and "Final forms only".
  If nothing matches the list says "No horns play this effect". The filter is session-only and not part of the saved build.

## Weapon picker filters

Display and picker logic only: no damage number changes (phial and shelling damage stay excluded). The code is
`src/lib/weaponFilters.ts` and `WeaponPicker.tsx`; no data file or converter change, because `weapons.json` already has the
values in `extra.phial` and `extra.shellingType` (every weapon of these classes has exactly one).

- **One mechanism:** `filterFor(class, horn rows, the class's weapons)` returns a label, the text of the default option, the
  options, a `matches(weapon, value)` predicate and the two messages, or nothing for a class without a filter. The picker shows a
  native select for it in the class view.
- **Filters:**
  - Hunting Horn: "Plays song effect" ("Any song"), see the horn section above.
  - Switch Axe and Charge Blade: "Phial type" ("Any phial"), the distinct `phial` values as the data gives them, sorted by text
    (Switch Axe: Dragon 12, Element 49, Exhaust 11, Paralysis 10, Poison 5, Power 69; Charge Blade: Element 30, Impact 70).
  - Gunlance: "Shelling" ("Any shelling"), the distinct `shellingType` values as the data gives them ("Long 3", "Normal 1",
    "Wide 5"), sorted by type and then by numeric level (15 values, three types by levels 1 to 5, 180 weapons).
- **Behavior (all filters alike):** matching weapons show normally, their ancestors up to the root are shown muted, everything
  else is hidden. The tree is unfolded while a filter is on, as for a name search, and the filter combines with the name search and
  "Final forms only". If nothing matches the list says "No weapons match" (horns keep "No horns play this effect"). The choice is
  session-only, is not saved with the build, and goes back to "Any" when you leave the class.
- **Row value:** the second (stats) line of a Switch Axe, Charge Blade or Gunlance row ends its stats with "Phial Power" or
  "Shelling Long 3" (plain text from the data, subject to the same wrapping as the other stats). Other classes show nothing. A
  weapon without a value would show nothing; the data has none.

## Consumables

**Source of every value: in-game.** A consumable is a registry entry with `consumable` (the selector's optgroup label) and a toggle
that defaults to off. It is not one of the always-present chips: the player adds it from the "Add item" selector in the Attack
or Defense section (the selector lists only that section's items that are not added yet). Adding sets its toggle on and shows
a chip with a remove button; removing deletes the chip and its toggle. The added list is saved with the build (and is not
cleared when the weapon changes, validated: known consumable ids only, no duplicates, at most as many as there are
consumables; `parseAddedItems` is the validating parse used when loading a saved build, in `persistBuild.ts`). "Reset buffs" puts every toggle back to its default (off, for a consumable)
and keeps the added chips. `calculateDamage` and `calculateDefense` only look at the toggles.

| Item (DB name) | Effect | Group |
|---|---|---|
| Attack Up (S) / (M) / (L) (meal) | `rawFlat` +3 / +5 / +7 | `raw-flat:consumable-c` |
| Demondrug, Mega Demondrug | `rawFlat` +5, +7 | `raw-flat:consumable-c` |
| Might Seed, Might Pill | `rawFlat` +10, +25 | `raw-flat:consumable-d` |
| Armorskin, Mega Armorskin | `defenseFlat` +15, +25 | `defense-flat:skin-food` |
| Defense Up (S) / (M) / (L) / (XL) (meal) | `defenseFlat` +10 / +15 / +20 / +25 | `defense-flat:skin-food` |
| Adamant Seed | `defenseFlat` +20 | `adamant` (mixed) |
| Adamant Pill | `defensePercent` +30% | `adamant` (mixed) |

Best wins inside each group; the groups add (flat) or multiply (percent) with each other and with the Defense skill group, Iron
Wall, Powercharm, Powertalon, Armorcharm and Armortalon. **Assumption: the Armorskins and the meal Defense Ups share
one group.** The meal entries are labeled "(meal)" so they are not confused with the Attack and Defense skills. The names are the
database names (items 16 Demondrug, 17 Mega Demondrug, 18 Might Pill, 19 Armorskin, 20 Mega Armorskin, 21 Adamant Pill, 193 Might
Seed, 194 Adamant Seed); `items.json` only ships Armorskin, so the names live in the registry. Adamant: with base 700 the Seed gives
720 and the Pill 910 (not stacked); with base 60 the Seed (80) beats the Pill (78); with base 70 the Pill (91) beats the Seed (90).

**Palico and Felyne buffs are intentionally not modeled** (Felyne Booster, Felyne Heroics, Cool Cat, Felyne Specialist, Felyne
Defender and the like).

## Horn songs

**Source of every value: in-game. Encore is always assumed (an `assumption`).** Which songs exist comes from the data: `horn.json` (the
`horn_melodies` table, 143 rows) has rows `notes, song, effect1, effect2, duration, extension`. A horn can play every row
whose `notes` equal its own `hornNotes` code (25 codes are in use).

- **Availability rule:** a song buff has a `hornEffect` (an exact `effect1` name). It is available when the equipped weapon's
  `hornNotes` match a row with that `effect1`. A weapon without notes (any non-horn) or a code with no matching row has no song.
  `calculateDamage`, `calculateDefense` and `listToggles` take the horn rows as an argument (default none, so no song is
  available) and all apply the same rule; a song that is toggled on but not available has no effect. The mapping from
  effect name to buff id is `SONG_BUFF_BY_EFFECT` in `buffRegistry.ts`, derived from the entries.

| horn.json `effect1` | Buff id | Effect | Group |
|---|---|---|---|
| Attack Boost (S) | `song:attack-s` | `songRaw` +15% (attack only) | `song:raw` |
| Attack Boost (L) | `song:attack-l` | `songRaw` +20% (attack only) | `song:raw` |
| Defense Boost (S) | `song:defense-s` | `songDefense` +15% (defense only) | `song:defense` |
| Defense Boost (L) | `song:defense-l` | `songDefense` +20% (defense only) | `song:defense` |
| Attack & Defense Boost (S) | `song:attack-defense-s` | `songRaw` +15% and `songDefense` +15% (one shared toggle) | `song:raw`, `song:defense` |
| Elemental Attack Boost | `song:element` | `songElement` +20% (element instances only) | `song:element` |
| Status Attack Boost | `song:status` | `songStatus` +13% at encore (status instances only) | `song:status` |
| Health Rec (S) & Affinity Boost | `song:affinity` | `affinityAdd` +20 points | `aff:song` |

Inside a group the best wins (S and L do not stack; Attack & Defense (S) competes with the others in each group).
- **Ignored effects** (not modeled): every other `effect1` (health, recovery, resistances, wind pressure, stamina, hearing,
  Psychic, Sonic Waves and so on) and Divine Protection (chance-based, so it is intentionally not modeled). Codes whose only
  songs are ignored (PCG, WCG, WYG) get none; POC has the Status Attack Boost song.
- Status Attack Boost: +13% at encore is **the +13% is `in-game`; the multiplier order is an `assumption`**:
  `effective status = shown * statusPercent * (1 + songStatus) * Status Crit factor`. It touches status instances only;
  raw, EFR, element and defense are unchanged. The availability string is `effect1` "Status Attack Boost" (horn.json).
- The ids `song:attack-s`, `song:attack-l`, `song:element` and `song:affinity` are unchanged; the labels are the data's effect names.
  The older "Attack and Defense Up" songs gave the defense effect to the attack songs; that was wrong and is removed.

## Affinity and crit

- Base: the weapon's `affinity`; a double-affinity weapon (`affinityOptions [a, b]`) uses `(a + b) / 2`.
- Groups (percentage points): Expert (tree 37: -20/-15/-10/+10/+15/+20/+30) and Brutality (tree 10, 10 points: +15) share one
  group; Challenger (tree 26: 10 points +10, 15 points +20, raged only) is its own group; horn Affinity Up (+20) is its own group.
- `affinity = clamp(base + groups, -100, 100)`. `A >= 0`: `crit = 1 + 0.25 * A`. `A < 0`: `crit = 1 - 0.25 * |A|`.
  (Crit damage is x1.25 for raw; no skill changes it.) `A` is the fraction, so 30 points is 0.30.
- More affinity skills (**source: in-game**, default off): Critical Draw (tree 20, 10 points) +100 points in its own group,
  "unsheathe attack"; Latent Power (tree 25 "Gloves Off") 10 points +30, 15 points +50 in its own group, "Latent Power active
  (90 s)" (its stamina effect is not modeled). They add to Critical Eye, Challenger and the others; the clamp still applies.

## Sharpness

- Raw multipliers by color (red, orange, yellow, green, blue, white, purple): 0.50, 0.75, 1.00, 1.05, 1.20, 1.32, 1.45.
- Element multipliers: 0.25, 0.50, 0.75, 1.00, 1.0625, 1.125, 1.20.
- The `plus` bar is used when the `sharpnessPlus` flag is active (Handicraft tree 19 or Edgemaster tree 2 at 10 points); else `base`.
- Selectable colors: those with points > 0 in the active bar. The default (and the fallback for an invalid choice) is the highest.

## Element and status instances

The weapon's `element`, `element2` and (when unlocked) `awaken` are separate instances. The exact `type` strings in
`weapons.json` decide the kind. A type in neither list is left out of the result.

- **Element** (Fire, Water, Thunder, Ice, Dragon): `effective = max(0, shown * elementPercent * elementMult + elementFlat) *
  songElement * sharpnessElement`. `shown` is the data value (true element x10).
  - `elementPercent` group (best wins, a negative divides): Elemental (tree 84: +10% / -10%), Amplify (tree 14, 10 points: +10%),
    Arcana (tree 140, 10 points: +10%).
  - (Ele) Atk trees 79 Fire, 80 Water, 81 Thunder, 82 Ice, 83 Dragon, only for an instance of the same type:
    10 points x1.05 +40; 15 x1.10 +60; 20 x1.15 +90; -10 is the inverse of the 10 tier (divide by 1.05, subtract 40).
- **Status** (Poison, Paralysis, Sleep, Blastblight): `effective = shown * statusPercent * songStatus * Status Crit factor`.
  Nothing else applies: no sharpness, no other songs, no Elemental, Amplify or (Ele) Atk. A higher value means faster buildup, not more damage.
  - `statusPercent` group (best wins): Status (tree 48: 10 points +12.5%, 15 points +25%, -10 divides by 1.125) and Enlightened
    Blade (tree 140, 10 points: +10%, same group). **The 12.5% and 25% values are `in-game`.**
- An `awaken` element counts only with the `awaken` flag (Awaken tree 17 or Enlightened Blade tree 140 at 10 points).

### Elemental Crit and Status Crit (**source: in-game**)

`critFactor = 1 + max(A, 0) * (m - 1)`, with `A` the final clamped affinity as a fraction (the same `A` as the raw crit).
Negative or zero affinity gives 1. The factor is the last multiplier of the instance:
`effective = shown * percent groups * song (element only) * sharpness (element only) * critFactor`. Elemental Crit changes
only element instances and Status Crit only status instances; each result instance carries its `critFactor` (1 when the
skill is off or does not apply). Both are plain toggles, default on.

| Weapon class | Elemental Crit m | Status Crit m |
|---|---|---|
| Great Sword | 1.20 | 1.15 |
| Sword and Shield, Dual Blades | 1.35 | 1.20 |
| Long Sword, Hammer, Hunting Horn, Lance, Gunlance, Switch Axe, Charge Blade, Insect Glaive | 1.25 | 1.20 |

Gunner values, **pending and unverified, not modeled** (gunners get no damage result): Elemental Crit Light and Heavy Bowgun
1.30, Bow 1.35; Status Crit Bow 1.50. The first value given was 1.5 for all ranged weapons for Status Crit; a later table gives Bow only
(the other ranged classes 1.20): unresolved.

## Weakness Exploit

Tenderizer (tree 29) or Brutality (tree 10) at 10 points sets the `weaknessExploit` flag. It changes no number.

## Pending

- **Not modeled on purpose:** Palico and Felyne buffs (Booster, Heroics, Cool Cat, Specialist, Defender), Worrywart (tree 46, -10 points, not an inverse of Adrenaline) and chance-based reductions.
- **Gunner damage**, including the gunner crit values above.
- **Defense rounding:** the in-game rounding of a fractional defense is unverified; the card shows up to one decimal.

## Non-stacking groups (audit against the community table)

**Source of the table: `community`** (a community-maintained list). The numbers inside it that were given separately stay `in-game`.

Members of one row do not stack with each other; different rows add (add types) or multiply (mult types). The registry's group
for each row:

| Row | Members | Registry group | Result |
|---|---|---|---|
| A | Powercharm +6 | `raw-flat:powercharm` | matches |
| B | Powertalon +9 | `raw-flat:powertalon` | matches |
| C | Demondrug, Mega Demondrug, Kitchen Atk Up S/M/L | `raw-flat:consumable-c` | matches (Consumables) |
| D | Might Seed, Might Pill (Cool Cat is a Felyne buff, not modeled) | `raw-flat:consumable-d` | matches |
| E | Felyne Booster | not modeled | out of scope |
| F | Attack Up skill tiers | `raw-flat:attack` | matches. Edgemaster (Honed Blade, +20) is in the same group today; pending a decision, not changed |
| G | Adrenaline, Wrath Awoken (Felyne Heroics is a Felyne buff, not modeled) | raw: `raw-pct:low-health`; defense: `defense-flat:low-health` | matches (Adrenaline's defense group was renamed from `defense-flat:adrenaline` so it is shared with Wrath) |
| H | Hunting Horn attack songs (S, L, and the attack part of Attack & Defense (S)) | `song:raw` | matches |
| I | Fortify | `raw-pct:death-count` (raw), `defense-pct:fortify` (defense) | matches. Pro Dirty Fencer, which is not in the table, shares `raw-pct:death-count` as given earlier (`in-game`) |
| J | Challenger, Peak Performance, Prudence (Fleet Feet), Latent Power | exclusive set `overwrite:j` | only one applies, as a whole (see below) |

Group J is an **exclusive set** (`exclusiveSet: 'overwrite:j'` on the four entries): the skills overwrite each other in game, so
only ONE of them applies, as a whole buff (all of its effects, such as Challenger's raw and its affinity), and the others apply
nothing. **The one-only rule is `in-game`. The winner rule is an `assumption`: the member whose full calculation gives the highest
EFR wins, and a tie goes to registry order.** `overriddenBuffs` (damage.ts) finds the members that are available, switched on
and have points (more than one), evaluates the calculation with each member alone and keeps the best; `calculateDamage` and the
Buffs card use that same helper. The loser chips stay toggleable and read "(overridden)" (also in their accessible name).
Numbers: Challenger (tree 26) `rawFlat` +10 (10 points) / +25 (15 points) and `affinityAdd` +10 / +20; Peak Performance (tree 55)
`rawFlat` +20 and Prudence (tree 13, "Fleet Feet") `rawFlat` +20, both still in the group `full-health`; Latent Power (tree 25)
`affinityAdd` +30 / +50. None of them has a defense effect, so defense is untouched. Peak with Prudence tie at the same EFR, so Peak
(first in the registry) wins and Prudence reads "(overridden)"; the number is the same as before. A build with only one member
active gives exactly the old numbers.

## Assumptions (not confirmed)

1. Affinity is clamped to [-100, 100] points.
2. The element percent group and the (Ele) Atk multiplier multiply together.
3. A negative tier inside a group applies on top of the best positive one. For a mult group a negative tier divides, so
   Amplify +10% with Elemental -10% cancels exactly.
4. Encore is always assumed for songs; durations and extensions in the data are not used. The status song multiplies after the status percent (the order is assumed).
5. Element damage is floored at 0 (a negative (Ele) Atk tier on a very low element value could otherwise go negative).
6. The default sharpness color is the highest one; the real gauge position is a user choice.
7. Gunners get no result, elements included.
8. Kinsect combinations other than the three in the registry (Triple Up, Red + White, White + Orange) give nothing (for example Orange alone).
