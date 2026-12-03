import { readFileSync } from 'node:fs'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { loadRealData } from '@/data/real-data-fixture'
import type { Weapon } from '@/data/types'
import { trueRaw } from '@/lib/damage'
import { depthIndent, WeaponPicker, WeaponRow } from './WeaponPicker'

const data = loadRealData()
const real = (id: number): Weapon => {
  const w = data.weapons.find((x) => x.id === id)
  if (!w) throw new Error(`weapon ${id}`)
  return w
}
const noop = () => {}
const row = (w: Weapon) =>
  renderToStaticMarkup(
    <ul>
      <WeaponRow row={{ weapon: w, depth: 0, hasChildren: false, parentId: null, context: false, expanded: false }} id="r" active={false} foldable={false} onPick={noop} onToggle={noop} />
    </ul>,
  )
const text = (html: string) => html.replace(/<!-- -->/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')

// [class, real id, attack, expected true raw]
const CASES = [
  ['Great Sword', 5014, 1152, 240],
  ['Hunting Horn', 5984, 1248, 240],
  ['Insect Glaive', 6746, 713, 230],
  ['Bow', 7169, 300, 250],
  ['Light Bowgun', 6874, 377, 290],
  ['Heavy Bowgun', 7035, 435, 290],
] as const

describe('weapon picker: True column', () => {
  it.each(CASES)('%s %i: attack %i shows true raw %i, without decimals', (cls, id, attack, expected) => {
    const w = real(id)
    expect(w).toMatchObject({ class: cls, attack })
    expect(trueRaw(w)).toBe(expected)
    const html = row(w)
    // The stats line: Attack, then True, as plain integers.
    expect(html).toContain(`<span class="font-mono">${attack}</span></span><span><span class="text-muted-foreground">True </span><span class="font-mono">${expected}</span>`)
    expect(html).not.toContain(`${expected}.`)
  })

  it.each(CASES)('%s %i: the stats line carries a visible "True" label and the value', (_cls, id, attack, expected) => {
    const t = text(row(real(id)))
    // A horn shows its notes between True and Affinity.
    expect(t).toContain(`Atk ${attack} True ${expected}`)
    expect(t).toContain('Aff')
  })

  it('an unknown class shows a dash instead of a number', () => {
    expect(text(row({ ...real(5014), class: 'Spoon' }))).toContain('True -')
  })

  it('uses no style prop for the new cell and no hover-only title for it', () => {
    const cell = row(real(5014)).match(/True <\/span>.*?<\/span>/)?.[0] ?? ''
    expect(cell).not.toMatch(/style=|title=/)
  })
})

describe('weapon picker: one row layout at every width', () => {
  const HORN = real(5984) // Hunting Horn, notes PBR
  const rowHtml = (w: Weapon) => row(w)

  it.each(CASES)('%s %i: a second line with Atk, True and Aff', (_cls, id) => {
    const t = text(rowHtml(real(id)))
    expect(t).toMatch(/Atk \d+ True (\d+|-) .*Aff /)
  })

  it('a Hunting Horn row has one notes button on the stats line; other classes have none', () => {
    const h = rowHtml(HORN)
    expect(h.match(/show songs/g)).toHaveLength(1)
    expect(h.indexOf('Atk')).toBeLessThan(h.indexOf('show songs'))
    expect(h.indexOf('show songs')).toBeLessThan(h.indexOf('Aff'))
    expect(rowHtml(real(5014))).not.toContain('show songs')
  })

  it('no column header row, no Notes column and no responsive column classes', () => {
    for (const w of [real(5014), HORN]) {
      const h = rowHtml(w)
      expect(h).not.toMatch(/md:grid|md:contents|md:hidden|hidden md:|grid-cols/)
      expect(h).not.toContain('>Notes<')
    }
  })

  it('no style attribute on the Atk, True, Aff and notes markup, and no button inside a button', () => {
    for (const w of [real(5014), HORN]) {
      const h = rowHtml(w)
      const stats = h.slice(h.indexOf('Atk'), h.indexOf('Aff') + 120) // before the element dots, which color themselves
      expect(stats).not.toContain('style=')
      expect(h).not.toMatch(/<button[^>]*>(?:(?!<\/button>).)*<button/s)
    }
  })
})

describe('weapon picker: tree indent', () => {
  const at = (w: Weapon, depth: number) =>
    renderToStaticMarkup(
      <ul>
        <WeaponRow row={{ weapon: w, depth, hasChildren: false, parentId: null, context: false, expanded: false }} id="r" active={false} foldable={false} onPick={noop} onToggle={noop} />
      </ul>,
    )
  const HORN = real(5984)

  it('depth gives a class built on the --tree-indent token, not a style attribute or padding-left', () => {
    expect(depthIndent(0)).toBe('pl-0')
    expect(depthIndent(3)).toBe('pl-[calc(var(--tree-indent)*3)]')
    expect(depthIndent(40)).toBe('pl-[calc(var(--tree-indent)*15)]') // deeper than the list uses the last class
    expect(depthIndent(-1)).toBe('pl-0')
    const h = at(real(5014), 4)
    expect(h).toContain('class="pl-[calc(var(--tree-indent)*4)]"')
    expect(h).not.toContain('padding-left')
    expect(h.match(/<div class="pl-\[calc[^>]*>/)?.[0]).not.toContain('style=')
  })

  it('the name line and the stats line are inside the same indented container', () => {
    for (const w of [real(5014), HORN]) {
      const h = at(w, 2)
      const start = h.indexOf('<div class="pl-[calc(var(--tree-indent)*2)]">')
      expect(start).toBeGreaterThan(-1)
      // The container holds the name line, then the stats line; only the stats line carries a fixed inner offset (pl-7, under the name text).
      const inner = h.slice(start)
      expect(inner.indexOf(w.name)).toBeGreaterThan(-1)
      expect(inner.indexOf(w.name)).toBeLessThan(inner.indexOf('Atk'))
      expect(h.match(/pl-\[calc/g)).toHaveLength(1)
    }
  })

  it('the stats line wraps (flex-wrap) and the notes button is its own unbroken control', () => {
    const h = at(HORN, 1)
    expect(h).toMatch(/<div class="mt-1 flex flex-wrap [^"]*pl-7[^"]*">/)
    expect(h).not.toMatch(/<button[^>]*>(?:(?!<\/button>).)*<button/s)
    expect(h.match(/show songs/g)).toHaveLength(1)
  })

  it('index.css has the token, 16px by default, 20px from md (48rem) and 24px from lg (64rem)', () => {
    const css = readFileSync(new URL('../../index.css', import.meta.url), 'utf8')
    expect(css).toMatch(/--tree-indent:\s*16px;/)
    expect(css).toMatch(/@media \(min-width: 48rem\) \{\s*:root \{\s*--tree-indent:\s*20px;/)
    expect(css).toMatch(/@media \(min-width: 64rem\) \{\s*:root \{\s*--tree-indent:\s*24px;/)
  })
})

describe('weapon picker: class filters and the value on a row', () => {
  const firstOf = (cls: string) => data.weapons.find((w) => w.class === cls)!
  const picker = (w: Weapon) =>
    renderToStaticMarkup(<WeaponPicker open onClose={noop} data={data} hunter="blade" current={{ kind: 'data', weaponId: w.id }} onPickWeapon={noop} onPickCustom={noop} />)

  it.each([
    ['Switch Axe', 'Phial type', 'Any phial'],
    ['Charge Blade', 'Phial type', 'Any phial'],
    ['Gunlance', 'Shelling', 'Any shelling'],
    ['Hunting Horn', 'Plays song effect', 'Any song'],
  ])('%s has a select labeled "%s" with "%s" first', (cls, label, any) => {
    const h = picker(firstOf(cls))
    expect(h).toContain(`<select aria-label="${label}"`)
    expect(h).toMatch(new RegExp(`<select aria-label="${label}"[^>]*><option value="" selected="">${any}</option>`))
    expect(h.match(/<select /g)).toHaveLength(1)
  })

  it('other classes have no filter select', () => {
    for (const cls of ['Great Sword', 'Hammer', 'Bow']) expect(picker(firstOf(cls))).not.toContain('<select')
  })

  it('Switch Axe, Charge Blade and Gunlance rows show their value on the stats line; other classes do not', () => {
    for (const [cls, label] of [['Switch Axe', 'Phial'], ['Charge Blade', 'Phial'], ['Gunlance', 'Shelling']] as const) {
      const w = firstOf(cls)
      const t = text(row(w))
      const value = label === 'Phial' ? w.extra.phial : w.extra.shellingType
      expect(t).toContain(`Aff ${t.match(/Aff (\S+)/)?.[1]} ${label} ${value}`)
    }
    expect(text(row(firstOf('Great Sword')))).not.toMatch(/Phial|Shelling/)
    expect(text(row(firstOf('Hunting Horn')))).not.toMatch(/Phial|Shelling/)
  })

  it('no style attribute and no nested button in what the filters and values add', () => {
    for (const cls of ['Switch Axe', 'Gunlance']) {
      const h = picker(firstOf(cls))
      expect(h.match(/<select[^>]*>/)?.[0]).not.toContain('style=')
      expect(h).not.toMatch(/<button[^>]*>(?:(?!<\/button>).)*<button/s)
      const stats = row(firstOf(cls))
      const seg = stats.slice(stats.indexOf('Atk'), stats.indexOf('Aff') + 200)
      expect(seg).not.toContain('style=')
    }
  })
})
