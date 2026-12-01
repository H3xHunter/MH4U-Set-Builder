import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { WeaponRow } from '@/components/pickers/WeaponPicker'
import { loadRealData } from '@/data/real-data-fixture'
import type { Weapon } from '@/data/types'
import { songsForNotes } from '@/lib/hornNotes'
import { NoteCircles } from './NoteCircles'
import { NotesButton, SongCard } from './SongCard'

const data = loadRealData()
const rows = data.horn
const weapon = (id: number): Weapon => data.weapons.find((w) => w.id === id)!
const pbr = weapon(5984) // Rinforzato, notes PBR
const noop = () => {}
const card = (notes: string, name = 'Test horn') => renderToStaticMarkup(<SongCard open onClose={noop} weaponName={name} notes={notes} rows={rows} />)
const text = (html: string) => html.replace(/<!-- -->/g, '').replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ')
const pickerRow = (w: Weapon) =>
  renderToStaticMarkup(
    <ul>
      <WeaponRow row={{ weapon: w, depth: 0, hasChildren: false, parentId: null, context: false, expanded: false }} id="r" active={false} foldable={false} onPick={noop} onToggle={noop} horn={rows} />
    </ul>,
  )

describe('NoteCircles', () => {
  it('is one image labeled with the full color names, one circle per letter', () => {
    const h = renderToStaticMarkup(<NoteCircles notes="PBR" />)
    expect(h).toContain('role="img"')
    expect(h).toContain('aria-label="Purple, Blue, Red"')
    expect(text(h)).toBe(' P B R ')
  })
  it('decorative circles are hidden from assistive tech', () => {
    const h = renderToStaticMarkup(<NoteCircles notes="PBR" decorative />)
    expect(h).toContain('aria-hidden="true"')
    expect(h).not.toContain('aria-label')
  })
  it('an unexpected letter gets the neutral circle with the letter, and no style attribute is used', () => {
    const h = renderToStaticMarkup(<NoteCircles notes="PXz" />)
    expect(h).toContain('--note-unknown')
    expect(h).toContain('aria-label="Purple, Unknown note X, Unknown note z"')
    expect(h).not.toMatch(/style=/)
  })
})

describe('song card', () => {
  it('PBR: one entry per row of the data (5), in order', () => {
    const h = card('PBR')
    const songs = songsForNotes(rows, 'PBR')
    expect(songs).toHaveLength(5)
    expect(h.match(/<li /g)).toHaveLength(5)
    const t = text(h)
    for (const s of songs) {
      expect(t).toContain(s.effect1)
      expect(t).toContain(`Duration ${s.duration}`)
    }
    // Source: horn.json, PBR "PRBP": effect1 Attack Boost (L), effect2 Attack Boost Bonus, duration 90(120), extension +60(+90).
    expect(t).toContain('Attack Boost (L) Attack Boost Bonus Duration 90(120) · Extension +60(+90)')
  })

  it('Counted marks appear only on modeled effect1 rows: PBR has Attack Boost (L) (damage) and Defense Boost (L) (defense)', () => {
    const t = text(card('PBR'))
    expect(t.match(/Counted in/g)).toHaveLength(2)
    expect(t).toContain('Counted in damage')
    expect(t).toContain('Counted in defense')
  })

  it('a code with no modeled song has no marks (PCG)', () => {
    const h = card('PCG')
    expect(h.match(/<li /g)).toHaveLength(5)
    expect(text(h)).not.toContain('Counted in')
  })

  it('effect2 is written only when present: N/A is not shown as an effect', () => {
    const t = text(card('PCG'))
    expect(t).toContain('Health Recovery (S) Duration N/A')
  })

  it('title has the horn name and the notes; no style attribute; a labeled close button', () => {
    const h = card('PBR', 'Rinforzato')
    expect(h).toMatch(/<h2[^>]*>.*Rinforzato.*aria-label="Purple, Blue, Red"/)
    expect(h).toContain('aria-label="Close"')
    expect(h).not.toMatch(/style=/)
  })

  it('closed: no content', () => {
    expect(renderToStaticMarkup(<SongCard open={false} onClose={noop} weaponName="x" notes="PBR" rows={rows} />)).not.toContain('<li')
  })
})

describe('the notes button and the rows', () => {
  it('is its own button with the full color names in its label', () => {
    const h = renderToStaticMarkup(<NotesButton weaponName="x" notes="PBR" rows={rows} />)
    expect(h).toContain('aria-label="Notes Purple, Blue, Red: show songs"')
    expect(h).toContain('type="button"')
  })

  it('a horn row in the picker renders its notes (wide and narrow copies); a non-horn row renders none', () => {
    const h = pickerRow(pbr)
    expect(h.match(/aria-label="Notes Purple, Blue, Red: show songs"/g)).toHaveLength(2) // the Notes column (md and up) and the narrow line
    expect(pickerRow(weapon(5014))).not.toContain('show songs') // Great Sword
  })

  it('the song buttons are not nested inside another button', () => {
    expect(pickerRow(pbr)).not.toMatch(/<button[^>]*>(?:(?!<\/button>).)*<button/s)
  })

  it('the markup added to a horn row has no style attribute', () => {
    const notes = pickerRow(pbr).match(/<span class="inline-flex(?: md:hidden)?"[^>]*><button[^>]*aria-label="Notes.*?<\/span><\/button>/gs) ?? []
    expect(notes).toHaveLength(2)
    for (const n of notes) expect(n).not.toMatch(/style=/)
  })
})
