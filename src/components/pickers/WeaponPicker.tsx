import { ChevronDown, ChevronRight } from 'lucide-react'
import { useEffect, useId, useMemo, useState, type KeyboardEvent } from 'react'
import { GameIcon } from '@/components/GameIcon'
import { NotesButton } from '@/components/horn/SongCard'
import { RarityBadge } from '@/components/equipment/parts'
import { displayHeading } from '@/components/layout/Section'
import type { PlayStyle } from '@/components/layout/Segmented'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Modal } from '@/components/ui/Modal'
import type { GameData, HornSong, Weapon } from '@/data/types'
import { trueRaw } from '@/lib/damage'
import { visibleWithAncestors } from '@/lib/hornNotes'
import { filterFor, traitOf } from '@/lib/weaponFilters'
import { rarityTextColor } from '@/lib/rarity'
import { cn } from '@/lib/utils'
import { BLADEMASTER_CLASSES, GUNNER_CLASSES, hunterTypeOfClass, type WeaponClass, WEAPON_CLASSES } from '@/lib/weaponClass'
import { elementColor, elementParts, formatAffinity, isDoubleAffinity } from '@/lib/weaponFormat'
import {
  ancestorIds,
  buildWeaponTree,
  collapsibleIds,
  flatTree,
  hasFinalForms,
  visibleRows,
  type VisibleRow,
} from '@/lib/weaponTree'
import type { WeaponSelection } from '@/state/build'
import { keyHint, selectClass } from './pickerStyles'

const DOUBLE_TITLE = 'Two possible values. Damage uses their average.'
const NO_FOLDS: ReadonlySet<number> = new Set()
/**
 * Tree indent: one class per depth, each a multiple of the --tree-indent token (index.css), so no style attribute is needed.
 * Written out in full so Tailwind finds the classes; a deeper tree than the list uses the last one.
 */
const DEPTH_INDENT = [
  'pl-0',
  'pl-[calc(var(--tree-indent)*1)]',
  'pl-[calc(var(--tree-indent)*2)]',
  'pl-[calc(var(--tree-indent)*3)]',
  'pl-[calc(var(--tree-indent)*4)]',
  'pl-[calc(var(--tree-indent)*5)]',
  'pl-[calc(var(--tree-indent)*6)]',
  'pl-[calc(var(--tree-indent)*7)]',
  'pl-[calc(var(--tree-indent)*8)]',
  'pl-[calc(var(--tree-indent)*9)]',
  'pl-[calc(var(--tree-indent)*10)]',
  'pl-[calc(var(--tree-indent)*11)]',
  'pl-[calc(var(--tree-indent)*12)]',
  'pl-[calc(var(--tree-indent)*13)]',
  'pl-[calc(var(--tree-indent)*14)]',
  'pl-[calc(var(--tree-indent)*15)]',
]
export const depthIndent = (depth: number): string => DEPTH_INDENT[Math.max(0, Math.min(depth, DEPTH_INDENT.length - 1))]
const knownClass = (c: string): c is WeaponClass => (WEAPON_CLASSES as readonly string[]).includes(c)
const hunterName = (h: PlayStyle) => (h === 'blade' ? 'Blademaster' : 'Gunner')

function ClassIcon({ weaponClass }: { weaponClass: string }) {
  return (
    <span aria-hidden="true" className="inline-flex shrink-0 rounded-sm outline outline-1 outline-border">
      <span className="md:hidden">
        <GameIcon kind="weapon" weaponClass={weaponClass} scale={0.5} />
      </span>
      <span className="hidden md:block">
        <GameIcon kind="weapon" weaponClass={weaponClass} />
      </span>
    </span>
  )
}

function SlotCircles({ count }: { count: number }) {
  return (
    <span className="inline-flex items-center gap-0.5" role="img" aria-label={`${count} ${count === 1 ? 'slot' : 'slots'}`}>
      {Array.from({ length: 3 }, (_, i) => (
        <span key={i} className={cn('size-2.5 rounded-full border-2', i < count ? 'border-slot-free' : 'border-border/50')} />
      ))}
    </span>
  )
}

function ClassStep({
  hunter,
  counts,
  onClass,
  onCustom,
}: {
  hunter: PlayStyle
  counts: Map<string, number>
  onClass: (c: WeaponClass) => void
  onCustom: (slots: 0 | 1 | 2 | 3) => void
}) {
  const group = (title: string, classes: readonly WeaponClass[]) => (
    <section className="space-y-2">
      <h3 className={cn(displayHeading, 'text-muted-foreground')}>
        {title} <span className="font-mono text-xs">{classes.length} classes</span>
      </h3>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {classes.map((c) => (
          <button
            key={c}
            type="button"
            className="flex items-center gap-3 rounded-lg border bg-card p-2 text-left hover:bg-row-hover"
            onClick={() => onClass(c)}
          >
            <ClassIcon weaponClass={c} />
            <span className="min-w-0">
              <span className="block truncate font-medium">{c}</span>
              <span className="font-mono text-xs text-muted-foreground">{counts.get(c) ?? 0} weapons</span>
            </span>
          </button>
        ))}
      </div>
    </section>
  )
  return (
    <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
      <p className="text-sm text-muted-foreground">
        Your toggle is on {hunterName(hunter)}. Picking a weapon switches it to that weapon&apos;s class type, and the armor
        pool follows.
      </p>
      {group('Blademaster', BLADEMASTER_CLASSES)}
      {group('Gunner', GUNNER_CLASSES)}
      <section className="flex flex-wrap items-center gap-2 rounded-lg border border-dashed p-3">
        <span className="text-sm">Custom weapon (slots only)</span>
        <span className="ml-auto flex gap-1">
          {([0, 1, 2, 3] as const).map((n) => (
            <Button key={n} variant="outline" size="sm" aria-label={`Custom weapon with ${n} ${n === 1 ? 'slot' : 'slots'}`} onClick={() => onCustom(n)}>
              {n}
            </Button>
          ))}
        </span>
      </section>
    </div>
  )
}

export function WeaponRow({
  row,
  id,
  active,
  foldable,
  onPick,
  onToggle,
  horn = [],
  muted = false,
}: {
  row: VisibleRow
  id: string
  active: boolean
  foldable: boolean
  onPick: (w: Weapon) => void
  onToggle: (id: number) => void
  /** The rows of horn.json, for the song card of a Hunting Horn's notes. */
  horn?: readonly HornSong[]
  /** Shown only as the path to a match of the song filter. */
  muted?: boolean
}) {
  const w = row.weapon
  const notes = w.class === 'Hunting Horn' ? w.hornNotes : null
  const double = isDoubleAffinity(w)
  const elements = elementParts(w)
  const trait = traitOf(w)
  const trueValue = trueRaw(w) // attack / class multiplier, an exact integer in the data; null for an unknown class
  return (
    <li
      id={id}
      role="treeitem"
      aria-level={row.depth + 1}
      aria-expanded={row.hasChildren && foldable ? row.expanded : undefined}
      aria-selected={active}
      className={cn('cursor-pointer border-b px-4 py-2', active ? 'bg-row-hover' : 'hover:bg-row-hover/60', (row.context || muted) && 'opacity-50')}
      onClick={() => onPick(w)}
    >
      <div className={depthIndent(row.depth)}>
        <div className="flex min-w-0 items-center gap-2">
          {row.hasChildren && foldable ? (
            <button
              type="button"
              tabIndex={-1}
              aria-hidden="true"
              className="shrink-0 rounded p-0.5 text-muted-foreground hover:bg-row-hover"
              onClick={(e) => {
                e.stopPropagation()
                onToggle(w.id)
              }}
            >
              {row.expanded ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}
            </button>
          ) : (
            <span className="size-5 shrink-0" />
          )}
          <span className="min-w-0 truncate font-medium" style={{ color: rarityTextColor(w.rarity) }}>
            {w.name}
          </span>
          <RarityBadge rarity={w.rarity} />
          {w.final && <span className="rounded border border-primary/50 px-1 text-[10px] leading-4 text-primary">FINAL</span>}
        </div>
        {/* pl-7 = the chevron slot (size-5) plus the gap (gap-2): the stats start under the name text and wrap with the same indent. */}
        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 pl-7 text-xs">
          <span>
            <span className="text-muted-foreground">Atk </span>
            <span className="font-mono">{w.attack}</span>
          </span>
          <span>
            <span className="text-muted-foreground">True </span>
            <span className="font-mono">{trueValue === null ? '-' : trueValue}</span>
          </span>
          {notes && <NotesButton weaponName={w.name} notes={notes} rows={horn} />}
          <span title={double ? DOUBLE_TITLE : undefined}>
            <span className="text-muted-foreground">Aff </span>
            <span className="font-mono">{formatAffinity(w)}</span>
          </span>
          {trait && (
            <span>
              <span className="text-muted-foreground">{trait.label} </span>
              {trait.value}
            </span>
          )}
          <span className="flex flex-wrap gap-x-2">
            {elements.length === 0 ? (
              <span className="text-muted-foreground">-</span>
            ) : (
              elements.map((e) => (
                <span key={e.kind} className={cn('inline-flex items-center gap-1', e.kind !== 'element' && 'text-muted-foreground')}>
                  <span aria-hidden="true" className="size-1.5 rounded-full bg-current" style={{ backgroundColor: elementColor(e.type) }} />
                  {e.label}
                </span>
              ))
            )}
          </span>
          <SlotCircles count={w.slots} />
        </div>
      </div>
    </li>
  )
}

function ClassList({
  cls,
  weapons,
  allById,
  equippedId,
  hunter,
  horn,
  onBack,
  onPick,
}: {
  cls: WeaponClass
  weapons: Weapon[]
  allById: ReadonlyMap<number, Weapon>
  equippedId: number | null
  hunter: PlayStyle
  horn: readonly HornSong[]
  onBack: () => void
  onPick: (w: Weapon) => void
}) {
  const base = useId()
  const optionId = (id: number) => `${base}-w${id}`
  const fullTree = useMemo(() => {
    const t = buildWeaponTree(weapons, allById)
    return t.hasCycle ? flatTree(weapons, t.issues) : t
  }, [weapons, allById])
  // A class filter (horns by song effect, phial type, shelling): matching weapons and their ancestors stay, the rest is hidden.
  // The choice lives here, so it resets to "any" when the class is left.
  const filter = useMemo(() => filterFor(cls, horn, weapons), [cls, horn, weapons])
  const [effect, setEffect] = useState('')
  const effectFilter = filter !== null && effect !== ''
  const { tree, ancestorOnly } = useMemo(() => {
    if (!effectFilter || !filter) return { tree: fullTree, ancestorOnly: new Set<number>() }
    const { visible, ancestorOnly } = visibleWithAncestors(
      fullTree.rows.map((r) => ({ id: r.weapon.id, parentId: r.parentId })),
      (id) => {
        const w = allById.get(id)
        return !!w && filter.matches(w, effect)
      },
    )
    const rows = fullTree.rows.filter((r) => visible.has(r.weapon.id))
    const parents = new Set(rows.map((r) => r.parentId))
    return { tree: { ...fullTree, rows: rows.map((r) => ({ ...r, hasChildren: parents.has(r.weapon.id) })) }, ancestorOnly }
  }, [fullTree, effectFilter, filter, effect, allById])
  const broken = tree.issues.some((i) => i.kind === 'cycle')
  const hasFinal = useMemo(() => hasFinalForms(weapons), [weapons])
  const matchCount = tree.rows.length - ancestorOnly.size

  const [query, setQuery] = useState('')
  const [finalOnly, setFinalOnly] = useState(false)
  // Starts folded to the roots, except the path to the equipped weapon.
  const [collapsed, setCollapsed] = useState<Set<number>>(() => {
    const s = collapsibleIds(tree)
    if (equippedId !== null) for (const a of ancestorIds(tree, equippedId)) s.delete(a)
    return s
  })
  const [activeId, setActiveId] = useState<number | null>(equippedId)

  const rows = useMemo(() => visibleRows(tree, { collapsed: effectFilter ? NO_FOLDS : collapsed, query, finalOnly: finalOnly && hasFinal }), [tree, collapsed, query, finalOnly, hasFinal, effectFilter])
  const foldable = query.trim() === '' && !(finalOnly && hasFinal) && !effectFilter
  const found = rows.findIndex((r) => r.weapon.id === activeId)
  const active = found >= 0 ? found : rows.length > 0 ? 0 : -1
  const activeWeapon = active >= 0 ? rows[active].weapon : null
  const activeKey = activeWeapon?.id

  // Not in the dialog yet on first mount (children mount before Modal calls showModal), hence the timeout.
  useEffect(() => {
    if (activeKey === undefined) return
    const t = setTimeout(() => document.getElementById(`${base}-w${activeKey}`)?.scrollIntoView({ block: 'nearest' }), 0)
    return () => clearTimeout(t)
  }, [activeKey, base])

  const toggle = (id: number) =>
    setCollapsed((prev) => {
      const next = new Set(prev)
      if (!next.delete(id)) next.add(id)
      return next
    })

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    const go = (j: number) => {
      e.preventDefault()
      const r = rows[Math.max(0, Math.min(rows.length - 1, j))]
      if (r) setActiveId(r.weapon.id)
    }
    const row = active >= 0 ? rows[active] : null
    const el = e.currentTarget
    const atStart = el.selectionStart === 0 && el.selectionEnd === 0
    const atEnd = el.selectionStart === el.value.length && el.selectionEnd === el.value.length
    if (e.key === 'ArrowDown') go(active + 1)
    else if (e.key === 'ArrowUp') go(active - 1)
    else if (e.key === 'Home') go(0)
    else if (e.key === 'End') go(rows.length - 1)
    else if (e.key === 'Enter' && row) {
      e.preventDefault()
      onPick(row.weapon)
    } else if (e.key === 'ArrowRight' && row && atEnd) {
      e.preventDefault()
      if (row.hasChildren && foldable) {
        if (!row.expanded) toggle(row.weapon.id)
        else go(active + 1)
      }
    } else if (e.key === 'ArrowLeft' && row && atStart) {
      e.preventDefault()
      if (row.hasChildren && foldable && row.expanded) toggle(row.weapon.id)
      else if (row.parentId !== null) {
        const p = rows.findIndex((r) => r.weapon.id === row.parentId)
        if (p >= 0) go(p)
      }
    }
  }

  const q = query.trim()
  const type = hunterTypeOfClass(cls)
  return (
    <>
      <div className="space-y-3 border-b p-4">
        <div className="flex items-center gap-3">
          <Button variant="outline" size="sm" onClick={onBack}>
            All classes
          </Button>
          <ClassIcon weaponClass={cls} />
          <span className="font-medium">{cls}</span>
          <span className="rounded-full border px-2 py-0.5 text-xs text-muted-foreground">{type === 'gunner' ? 'Gunner' : 'Blademaster'}</span>
          {type !== null && type !== hunter && <span className="text-xs text-muted-foreground">Picking switches your toggle.</span>}
        </div>
        <Input
          type="text"
          data-autofocus
          autoFocus // when stepping in from the tiles the dialog is already open; data-autofocus covers a fresh open
          placeholder="Search weapons by name"
          aria-label="Search weapons by name"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={onKeyDown}
          role="combobox"
          aria-expanded
          aria-haspopup="tree"
          aria-controls={`${base}-tree`}
          aria-activedescendant={activeKey !== undefined ? optionId(activeKey) : undefined}
          aria-autocomplete="list"
        />
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <label className={cn('flex items-center gap-2 text-sm', !hasFinal && 'text-muted-foreground')}>
            <input
              type="checkbox"
              role="switch"
              className="size-4 accent-primary"
              checked={finalOnly && hasFinal}
              disabled={!hasFinal}
              aria-describedby={hasFinal ? undefined : `${base}-nofinal`}
              onChange={(e) => setFinalOnly(e.target.checked)}
            />
            Final forms only
          </label>
          {!hasFinal && (
            <span id={`${base}-nofinal`} className="text-xs text-muted-foreground">
              No final-form data for this class
            </span>
          )}
          {filter && (
            <select aria-label={filter.label} value={effect} onChange={(e) => setEffect(e.target.value)} className={cn(selectClass, 'w-auto max-w-full')}>
              <option value="">{filter.any}</option>
              {filter.options.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          )}
          {foldable && !broken && (
            <span className="ml-auto flex gap-1">
              <Button variant="outline" size="sm" onClick={() => setCollapsed(new Set())}>
                Expand all
              </Button>
              <Button variant="outline" size="sm" onClick={() => setCollapsed(collapsibleIds(tree))}>
                Collapse all
              </Button>
            </span>
          )}
        </div>
        {broken && (
          <p role="alert" className="rounded-md border border-destructive/50 px-3 py-2 text-sm text-destructive">
            Upgrade tree data is missing. Showing a flat list, sorted by rarity.
          </p>
        )}
      </div>
      <p className="px-4 py-2 text-xs text-muted-foreground" aria-live="polite">
        {effectFilter && filter && rows.length === 0
          ? filter.empty
          : q !== ''
            ? `${rows.filter((r) => !r.context && !ancestorOnly.has(r.weapon.id)).length} matches for '${q}'`
            : effectFilter && filter
              ? filter.count(matchCount)
              : `${rows.length} ${rows.length === 1 ? 'weapon' : 'weapons'}`}
      </p>
      <ul id={`${base}-tree`} role="tree" aria-label={`${cls} weapons`} className="min-h-0 flex-1 overflow-y-auto border-t">
        {rows.map((r, i) => (
          <WeaponRow
            key={r.weapon.id}
            row={r}
            id={optionId(r.weapon.id)}
            active={i === active}
            foldable={foldable}
            onPick={onPick}
            onToggle={toggle}
            horn={horn}
            muted={ancestorOnly.has(r.weapon.id)}
          />
        ))}
      </ul>
      <p className={cn(keyHint, 'hidden min-h-9 md:block')} aria-live="polite">
        {activeWeapon ? <span className="font-medium text-foreground">{activeWeapon.name}</span> : null}
        {activeWeapon ? ' · ' : ''}Up/Down move, Left/Right fold, Enter equip, Esc back
      </p>
    </>
  )
}

/** Mount a fresh instance (new `key`) for every open: the starting step and fold state come from `current`. */
export function WeaponPicker({
  open,
  onClose,
  data,
  hunter,
  current,
  onPickWeapon,
  onPickCustom,
}: {
  open: boolean
  onClose: () => void
  data: GameData
  hunter: PlayStyle
  current: WeaponSelection
  onPickWeapon: (weapon: Weapon) => void
  onPickCustom: (slots: 0 | 1 | 2 | 3) => void
}) {
  const { byClass, byId } = useMemo(() => {
    const byClass = new Map<string, Weapon[]>()
    for (const w of data.weapons) byClass.set(w.class, [...(byClass.get(w.class) ?? []), w])
    return { byClass, byId: new Map(data.weapons.map((w) => [w.id, w])) }
  }, [data])
  const counts = useMemo(() => new Map([...byClass].map(([c, ws]) => [c, ws.length])), [byClass])

  const equipped = current.kind === 'data' ? (byId.get(current.weaponId) ?? null) : null
  const [cls, setCls] = useState<WeaponClass | null>(equipped && knownClass(equipped.class) ? equipped.class : null)

  return (
    <Modal
      open={open}
      onClose={onClose}
      onEscape={cls ? () => setCls(null) : undefined}
      fallbackFocus='[data-trigger="weapon"]'
      title="Choose a weapon"
      description="Pick a weapon class, then a weapon. Escape goes back one step."
      className="[--modal-max:48rem]"
    >
      {cls === null ? (
        <ClassStep hunter={hunter} counts={counts} onClass={setCls} onCustom={onPickCustom} />
      ) : (
        <ClassList
          key={cls}
          cls={cls}
          weapons={byClass.get(cls) ?? []}
          allById={byId}
          equippedId={equipped && equipped.class === cls ? equipped.id : null}
          hunter={hunter}
          horn={data.horn}
          onBack={() => setCls(null)}
          onPick={onPickWeapon}
        />
      )}
    </Modal>
  )
}
