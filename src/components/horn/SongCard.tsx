import { X } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import { displayHeading } from '@/components/layout/Section'
import type { HornSong } from '@/data/types'
import { isBackdropClose, isOwnDialogEvent } from '@/lib/backdrop'
import { countedIn, notesLabel, songsForNotes } from '@/lib/hornNotes'
import { cn } from '@/lib/utils'
import { NoteCircles } from './NoteCircles'

/** The data writes "N/A" where an effect has no value. */
const hasValue = (s: string) => s !== '' && s !== 'N/A'

function SongRow({ song }: { song: HornSong }) {
  const counted = countedIn(song.effect1)
  return (
    <li className="space-y-1 border-b px-4 py-2.5 text-sm last:border-b-0">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <NoteCircles notes={song.song} small />
        {counted.length > 0 && (
          <span className="rounded border border-primary/50 px-1 text-[10px] leading-4 text-primary">{`Counted in ${counted.join(' and ')}`}</span>
        )}
      </div>
      <p>{song.effect1}</p>
      {hasValue(song.effect2) && <p className="text-muted-foreground">{song.effect2}</p>}
      <p className="text-xs text-muted-foreground">
        {`Duration ${song.duration}`}
        <span aria-hidden="true"> · </span>
        {` Extension ${song.extension}`}
      </p>
    </li>
  )
}

/**
 * A compact centered native <dialog> with every song of one notes code. Esc, a backdrop click and the close button close it,
 * and the browser returns focus to the opener. Esc is kept from reaching a parent dialog's key handler (the weapon picker steps back on Esc).
 */
export function SongCard({
  open,
  onClose,
  weaponName,
  notes,
  rows,
}: {
  open: boolean
  onClose: () => void
  weaponName: string
  notes: string
  rows: readonly HornSong[]
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const pressed = useRef<EventTarget | null>(null)
  const id = useId()
  const songs = songsForNotes(rows, notes)

  useEffect(() => {
    const d = ref.current
    if (!d) return
    if (open && !d.open) d.showModal()
    else if (!open && d.open) d.close()
  }, [open])


  return (
    <dialog
      ref={ref}
      className="song-card"
      aria-labelledby={`${id}-title`}
      onKeyDown={(e) => e.key === 'Escape' && e.stopPropagation()}
      onCancel={(e) => {
        if (!isOwnDialogEvent(e)) return
        e.preventDefault()
        onClose()
      }}
      onClose={(e) => isOwnDialogEvent(e) && onClose()}
      onPointerDown={(e) => (pressed.current = e.target)}
      onClick={(e) => {
        const backdrop = isBackdropClose(pressed.current, e.target, e.currentTarget)
        pressed.current = null
        if (backdrop) onClose()
      }}
    >
      {open && (
        <>
          <div className="flex items-center justify-between gap-2 border-b px-4 py-3">
            <h2 id={`${id}-title`} className={cn(displayHeading, 'flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 leading-normal')}>
              <span className="min-w-0 truncate">{weaponName}</span>
              <NoteCircles notes={notes} />
            </h2>
            <button type="button" aria-label="Close" className="rounded p-1 text-muted-foreground hover:bg-row-hover hover:text-foreground" onClick={onClose}>
              <X aria-hidden className="size-4" />
            </button>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto">
            {songs.length === 0 ? (
              <p className="px-4 py-3 text-sm text-muted-foreground">No songs in the data for these notes.</p>
            ) : (
              <ul aria-label="Songs">
                {songs.map((s, i) => (
                  <SongRow key={i} song={s} />
                ))}
              </ul>
            )}
          </div>
        </>
      )}
    </dialog>
  )
}

/**
 * The notes of a horn as a button that opens its song card. It is its own button (never the row's), and clicks inside it, or
 * inside the card, stop here so a parent row is not selected. The open state is session-only.
 * `className` styles the wrapper (default "inline-flex"), e.g. to show it at one width only.
 */
export function NotesButton({ weaponName, notes, rows, className }: { weaponName: string; notes: string; rows: readonly HornSong[]; className?: string }) {
  const [open, setOpen] = useState(false)
  return (
    <span className={className ?? 'inline-flex'} onClick={(e) => e.stopPropagation()}>
      <button
        type="button"
        aria-label={`Notes ${notesLabel(notes)}: show songs`}
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
        className="inline-flex items-center rounded-full p-0.5 outline-none hover:bg-row-hover focus-visible:ring-[3px] focus-visible:ring-ring/50"
      >
        <NoteCircles notes={notes} decorative />
      </button>
      <SongCard open={open} onClose={() => setOpen(false)} weaponName={weaponName} notes={notes} rows={rows} />
    </span>
  )
}
