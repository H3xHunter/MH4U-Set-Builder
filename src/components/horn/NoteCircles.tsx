import { notesLabel } from '@/lib/hornNotes'
import { cn } from '@/lib/utils'

// Full class strings so Tailwind finds them. An unexpected letter gets the neutral circle.
const NOTE_CLASS: Readonly<Record<string, string>> = {
  W: 'bg-[var(--note-w)] text-[var(--note-ink)]',
  P: 'bg-[var(--note-p)] text-[var(--note-ink)]',
  R: 'bg-[var(--note-r)] text-[var(--note-ink)]',
  O: 'bg-[var(--note-o)] text-[var(--note-ink)]',
  Y: 'bg-[var(--note-y)] text-[var(--note-ink)]',
  G: 'bg-[var(--note-g)] text-[var(--note-ink)]',
  B: 'bg-[var(--note-b)] text-[var(--note-ink)]',
  C: 'bg-[var(--note-c)] text-[var(--note-ink)]',
}
const UNKNOWN_CLASS = 'bg-[var(--note-unknown)] text-[var(--note-unknown-ink)]'

/**
 * Notes as colored circles with the letter inside. Alone it is one image labeled with the full color names ("Purple, Blue, Red");
 * `decorative` hides it from assistive tech when the parent (a button) carries the label.
 */
export function NoteCircles({ notes, small = false, decorative = false }: { notes: string; small?: boolean; decorative?: boolean }) {
  return (
    <span
      className="inline-flex items-center gap-0.5"
      {...(decorative ? { 'aria-hidden': true } : { role: 'img', 'aria-label': notesLabel(notes) })}
    >
      {[...notes].map((letter, i) => (
        <span
          key={i}
          className={cn(
            'inline-flex shrink-0 items-center justify-center rounded-full font-mono font-bold leading-none ring-1 ring-black/30',
            small ? 'size-4 text-[9px]' : 'size-5 text-[11px]',
            Object.hasOwn(NOTE_CLASS, letter) ? NOTE_CLASS[letter] : UNKNOWN_CLASS,
          )}
        >
          {letter}
        </span>
      ))}
    </span>
  )
}
