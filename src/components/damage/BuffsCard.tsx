import { useState, type ReactNode } from 'react'
import { Section } from '@/components/layout/Section'
import { Button } from '@/components/ui/button'
import type { BuffArea, BuffSource } from '@/lib/buffRegistry'
import { kinsectText, type ToggleEntry } from '@/lib/damage'
import { cn } from '@/lib/utils'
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
      {note && <p className="mt-1 text-xs text-muted-foreground">{note}</p>}
    </details>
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
          note={g.source === 'song' ? `Notes: ${dmg.weapon?.hornNotes}` : g.source === 'kinsect' ? kinsectText(dmg.kinsect) : undefined}
        />
      ))}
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
