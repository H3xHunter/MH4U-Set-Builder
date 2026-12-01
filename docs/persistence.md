# Saving the current build

The current build is saved automatically in the browser's `localStorage`. Nothing is sent anywhere. The code is in
`src/state/persistBuild.ts` (pure functions and the store), `src/state/useAutosave.ts` (the thin hook) and `src/state/useBuild.ts`
(where it is read).

## What is saved

- Equipment: the weapon (none, a custom slot count, or a weapon id), the armor piece of each slot, the decorations in every
  container, and the equipped charm (its id; the charm itself is in the saved charm list, see below).
- The buff toggle overrides (only the buffs whose state differs from the registry default) and the list of added consumables.

Not saved: the sharpness choice, the Blademaster/Gunner header toggle, and the armor level toggle. They start at their defaults on
every load. There is no "new build" or "clear" control: the saved build follows the current state, so clearing a build means
removing the equipment by hand (an empty build is saved like any other).

## Storage

| Key | Content |
|---|---|
| `mh4u-set-builder:build` | the current build, one JSON object |
| `mh4u-set-builder:build-backup` | the raw text of the last saved build that failed validation |

Keys carry the project name because a GitHub Pages site shares one origin with the other projects of the same account. The charm
list has its own keys (`mh4u-set-builder:charms` and its backups); this feature does not change them.

Schema version 1. Ids and small numbers only, no names, free text or derived values:

```json
{
  "v": 1,
  "dataVersion": 1,
  "equipment": {
    "weapon": { "kind": "data", "id": 5007 },
    "weaponDecos": [1572],
    "armor": { "head": null, "chest": { "id": 2021, "decos": [1573] }, "arms": null, "waist": null, "legs": null },
    "charm": { "id": "c1", "decos": [] }
  },
  "toggles": { "item:powercharm": false },
  "added": ["item:demondrug"]
}
```

`weapon` is `{ "kind": "none" }`, `{ "kind": "slots", "slots": 0-3 }` or `{ "kind": "data", "id": n }`. `armor` always has the five
slots, each `null` or `{ id, decos }`. `charm.id` is `null` or the id of a saved charm.

## Loading and the discard-all rule

The saved text is read once, when the builder opens (the game data is ready and the saved charms are loaded, so the charm id can
be checked). The text is treated as untrusted. It is accepted only when all of this holds:

- at most 32768 characters (checked before parsing), valid JSON, exactly the keys above and no others;
- `v` and `dataVersion` match the app and the loaded data;
- no key named `__proto__`, `constructor` or `prototype` in any object;
- every id is an integer that exists in the data; each armor piece is in its own slot; each container holds its decorations
  (the sum of the sizes is at most its slots; at most 3 ids per container); the charm id is one of the saved charms;
- every toggle key is a known buff id with a true or false value, at most one entry per buff;
- every added id is a known consumable id, with no duplicates; a toggle override for a consumable needs that consumable in the
  added list (the two load together).

A toggle override that equals the buff's current default is not a failure: it is dropped on load and everything else is kept
(a default may have changed since the build was saved). Saving still writes only the values that differ from the default.
The rule about consumables comes first: an override for a consumable that is not in the added list fails even when it equals the
default.

If anything fails, all of it is discarded and the app starts with an empty build, without a notice. The raw text is first copied to
the backup key (replacing the previous backup; skipped when the text is larger than the cap) and the main key is removed.
There is no partial recovery. If the saved charm that a build uses is no longer in the charm list, the build is discarded too.

If the storage cannot be read (blocked site data, private mode), the app works without saving and never writes over what may be
stored there.

## Saving

Changes to the equipment, toggles or added items are written after a 300 ms pause, and at once when the page is hidden or
closed. A write is skipped when the text equals what was last written or loaded, or when it would be longer than 32768
characters. Nothing is written before the load has finished, so the empty starting state never replaces a saved build. Every
storage call is wrapped; a failure (quota, blocked storage) is ignored and the app keeps working. With several tabs open the last
write wins; tabs do not sync.
