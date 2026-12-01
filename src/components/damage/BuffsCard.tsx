import { useState, type ReactNode } from 'react'
import { Section } from '@/components/layout/Section'
import { NotesButton } from '@/components/horn/SongCard'
import { Button } from '@/components/ui/button'
import { buffAreas, type BuffArea, type BuffSource } from '@/lib/buffRegistry'
import { kinsectText, type ToggleEntry } from '@/lib/damage'
import { cn } from '@/lib/utils'
import { consumablesOf } from '@/state/damageControls'
import type { DamageState } from '@/state/useDamageControls'

const SOURCE_TITLE: Record<BuffSource, string> = { skill: 'Skills', item: 'Items', song: 'Songs', kinsect: 'Kinsect' }

/** A source group with more entries than this starts closed. */
export const OPEN_MAX_ENTRIES = 6

/** One area of the Buffs card. */
function BuffSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div>
      <h3 className="mb-1 text-[11px] uppercase tracking-wider text-muted-foreground">{title}</h3>
      <div className="space-y-1.5">{children}</div>
    </div>
  )
}

/** A pill toggle: filled dot when on, hollow when off (never color alone), with the condition as small text. */
export function BuffChip({
  entry,
  on,
  onChange,
  overridden = false,
}: {
  entry: ToggleEntry
  on: boolean
  onChange: (on: boolean) => void
  /** Another buff of its exclusive set applies instead: the chip stays toggleable and says so. */
  overridden?: boolean
}) {
  const name = entry.short ?? entry.label
  const full = entry.condition ? `${entry.label}: ${entry.condition}` : entry.label
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-label={overridden ? `${full} (overridden)` : entry.short ? full : undefined}
      onClick={() => onChange(!on)}
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-left text-sm outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50',
        on ? 'border-primary/50 bg-primary/10' : 'text-muted-foreground hover:bg-accent',
      )}
    >
      <span aria-hidden="true" className={cn('size-2.5 shrink-0 rounded-full border', on ? 'border-primary bg-primary' : 'border-muted-foreground')} />
      {name}
      {entry.condition && <span className="text-[11px] text-muted-foreground">{`· ${entry.condition}`}</span>}
      {overridden && <span className="text-[11px] text-muted-foreground">(overridden)</span>}
    </button>
  )
}

/**
 * One source group as a native <details>. The open state lives here, so a toggle (or any re-render) never
 * resets what the user opened or closed; it only starts from the entry count.
 */
export function BuffGroup({
  source,
  entries,
  toggles,
  onToggle,
  note,
  overridden = [],
}: {
  source: BuffSource
  entries: ToggleEntry[]
  toggles: Record<string, boolean>
  onToggle: (id: string, on: boolean) => void
  note?: ReactNode
  overridden?: readonly string[]
}) {
  const [open, setOpen] = useState(entries.length <= OPEN_MAX_ENTRIES)
  const state = (e: ToggleEntry) => toggles[e.id] ?? e.default
  const onCount = entries.filter(state).length
  return (
    <details open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary className="cursor-pointer rounded text-xs font-semibold outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
        {`${SOURCE_TITLE[source]} (${onCount}/${entries.length})`}
      </summary>
      <div className="mt-1 flex flex-wrap gap-1.5">
        {entries.map((e) => (
          <BuffChip key={e.id} entry={e} on={state(e)} onChange={(on) => onToggle(e.id, on)} overridden={overridden.includes(e.id)} />
        ))}
      </div>
      {note && <div className="mt-1 text-xs text-muted-foreground">{note}</div>}
    </details>
  )
}

/** The consumables of one area: the added ones as chips with a remove button, and a native selector to add the others. */
function Consumables({ dmg, area }: { dmg: DamageState; area: BuffArea }) {
  const all = consumablesOf().filter((b) => buffAreas(b).includes(area))
  const added = all.filter((b) => dmg.controls.added.includes(b.id))
  const options = all.filter((b) => !dmg.controls.added.includes(b.id))
  const optgroups = [...new Set(options.map((b) => b.consumable))]
  if (added.length === 0 && options.length === 0) return null
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {added.map((b) => (
        <span key={b.id} className="inline-flex items-center gap-0.5">
          <BuffChip
            entry={{ id: b.id, label: b.label, short: null, condition: null, default: false, areas: [area] }}
            on={dmg.toggles[b.id] ?? false}
            onChange={(on) => dmg.setToggle(b.id, on)}
          />
          <button
            type="button"
            aria-label={`Remove ${b.label}`}
            onClick={() => dmg.removeItem(b.id)}
            className="flex size-6 items-center justify-center rounded-full text-sm leading-none text-muted-foreground outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50"
          >
            <span aria-hidden="true">×</span>
          </button>
        </span>
      ))}
      {options.length > 0 && (
        <select
          aria-label="Add item"
          value=""
          onChange={(e) => e.target.value && dmg.addItem(e.target.value)}
          className="h-8 max-w-full rounded-md border border-input bg-card px-2 text-sm"
        >
          <option value="">Add item…</option>
          {optgroups.map((g) => (
            <optgroup key={g} label={g}>
              {options
                .filter((b) => b.consumable === g)
                .map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.label}
                  </option>
                ))}
            </optgroup>
          ))}
        </select>
      )}
    </div>
  )
}

/** The equipped horn's notes as circles; clicking them opens the song card. */
function HornNotes({ dmg }: { dmg: DamageState }) {
  const w = dmg.weapon
  if (!w?.hornNotes) return null
  return (
    <span className="inline-flex items-center gap-1.5">
      Notes <NotesButton weaponName={w.name} notes={w.hornNotes} rows={dmg.horn} />
    </span>
  )
}

/** The toggleable buffs of one area, by source. The same buff id is the same state wherever it shows. */
function AreaBuffs({ dmg, area }: { dmg: DamageState; area: BuffArea }) {
  const groups = dmg.groups
    .map((g) => ({ source: g.source, buffs: g.buffs.filter((b) => b.areas.includes(area)) }))
    .filter((g) => g.buffs.length > 0)
  return (
    <>
      {groups.map((g) => (
        <BuffGroup
          key={g.source}
          source={g.source}
          entries={g.buffs}
          toggles={dmg.toggles}
          onToggle={dmg.setToggle}
          overridden={dmg.overridden}
          note={g.source === 'song' ? <HornNotes dmg={dmg} /> : g.source === 'kinsect' ? kinsectText(dmg.kinsect) : undefined}
        />
      ))}
      <Consumables dmg={dmg} area={area} />
    </>
  )
}

/** A horn that can play none of the supported songs says so (once, in the Attack section), with its notes. */
const noSongs = (dmg: DamageState) => dmg.weapon?.class === 'Hunting Horn' && !dmg.groups.some((g) => g.source === 'song')

export function BuffsCard({ dmg }: { dmg: DamageState }) {
  return (
    <Section
      title="Buffs"
      aside={
        <Button type="button" variant="outline" size="xs" onClick={dmg.reset}>
          Reset buffs
        </Button>
      }
      className="p-3"
    >
      <div className="space-y-2.5">
        <BuffSection title="Attack">
          {dmg.weapon ? <AreaBuffs dmg={dmg} area="attack" /> : <p className="text-sm text-muted-foreground">Equip a weapon to see attack buffs.</p>}
          {noSongs(dmg) && (
            <p className="text-xs text-muted-foreground">
              {`No damage or defense songs for this horn${dmg.weapon?.hornNotes ? ` (notes: ${dmg.weapon.hornNotes})` : ''}`}
            </p>
          )}
        </BuffSection>
        <BuffSection title="Defense">
          <AreaBuffs dmg={dmg} area="defense" />
        </BuffSection>
      </div>
    </Section>
  )
}
