import { describe, expect, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'
import type { On } from 'claude-code'

import { defaultSettings } from '../hooks/core/settings'
import { LINE, type Rect, linesAt, measure, textAt } from '../hooks/ui/desk/measure'
import { type Tip, placeOf } from '../hooks/ui/desk/tips'
import { SECTIONS } from '../hooks/ui/nav'
import { drawsGlass } from './fixtures/engine'
import { worldWith } from './fixtures/extensions'
import { go } from './fixtures/pane'
import { PLACES } from './fixtures/places'
import { SESSION } from './fixtures/world'

/**
 * Hover labels on Claude Desktop (ui/desk/tips.tsx): over their marks where there is room, under them where there is not, inside
 * both edges, over everything else on the page. The owner's screenshot C: the one of Frontier Max, cut off at the pane's top.
 */

type Node = { type?: unknown; props?: Record<string, unknown>; children?: unknown[]; hover?: Record<string, unknown> }
const isNode = (n: unknown): n is Node => typeof n === 'object' && n !== null && !Array.isArray(n)
const textOf = (n: unknown): string => (typeof n === 'string' ? n : isNode(n) ? (n.children ?? []).map(textOf).join('') : '')
const find = (n: unknown, is: (n: Node) => boolean): Node | null => {
  if (!isNode(n)) return null
  if (is(n)) return n
  for (const c of n.children ?? []) {
    const f = find(c, is)
    if (f !== null) return f
  }
  return null
}
const keyed = (n: unknown, key: string): Node | null => find(n, x => x.props?.key === key)
const hoverOf = (n: Node | null): Record<string, unknown> | undefined => n?.hover ?? (n?.props?.hover as Record<string, unknown> | undefined)

const WORDS = 'Gives Claude an engineering policy: investigate before acting, finish the job, verify before calling it done. The model and the effort stay yours, in Claude Code (/model, /effort). “This context” is read from the requests themselves, not from what Claude says.'
const tip = (over: Partial<Tip> = {}): Tip => ({ at: 'help-at-x', text: WORDS, side: 'right', isName: false, ...over })
const mark = (x: number, y: number): Rect => ({ x, y, width: 14, height: 20 })
const PAGE = { width: 600, height: 1000 }
const view = (top: number, rows = 36) => ({ top: top * LINE, bottom: (top + rows) * LINE })

describe('where a hover label goes', () => {
  test('over its mark while it fits there, its right side with the mark’s', () => {
    const p = placeOf(tip(), mark(560, 500), view(13), PAGE)
    expect(p).toMatchObject({ isBelow: false, lines: null })
    expect(p.top + p.height).toBe(492)
    expect(p.left + p.width).toBe(574)
  })

  test('under it at the window’s top: how far one has scrolled decides, not where it stands on the page', () => {
    const at = mark(560, 350)
    expect(placeOf(tip(), at, view(0), PAGE).isBelow).toBe(false)
    // The owner's: row 13 first in view, the mark 90 px under it.
    const p = placeOf(tip(), at, view(13), PAGE)
    expect(p).toMatchObject({ isBelow: true, top: 378, lines: null })
    expect(p.top + p.height).toBeLessThan(view(13).bottom)
  })

  test('shifted inside both edges: a mark at the far left or right, a narrow panel', () => {
    for (const side of ['left', 'right'] as const)
      for (const x of [0, 4, 90, 300, 520, 586])
        for (const width of [300, 420, 600, 1300]) {
          const p = placeOf(tip({ side }), mark(Math.min(x, width - 14), 500), view(13), { width, height: 1000 })
          expect(p.left, `${side} ${x} ${width}`).toBeGreaterThanOrEqual(8)
          expect(p.left + p.width, `${side} ${x} ${width}`).toBeLessThanOrEqual(width - 8)
        }
  })

  test('in view wherever its mark is, in any window: no label leaves it, none reaches past the page’s end', () => {
    for (const rows of [8, 12, 20, 36, 60])
      for (let top = 0; top <= 50 - Math.min(50, rows); top += 3)
        for (let y = top * LINE; y <= (top + rows - 1) * LINE && y < 980; y += 35)
          for (const text of ['Edit', WORDS.slice(0, 60), WORDS, WORDS + WORDS]) {
            const window = view(top, rows)
            const p = placeOf(tip({ text }), mark(300, y), window, PAGE)
            const why = `${rows} rows from ${top}, the mark at ${y}, ${text.length} characters: ${JSON.stringify(p)}`
            const room = Math.max(y - window.top, window.bottom - y - 20)
            // Where not one line fits on either side there is nothing to choose; else it is whole, its edges clear.
            if (room < 70) continue
            expect(p.top, why).toBeGreaterThanOrEqual(window.top)
            expect(p.top + p.height, why).toBeLessThanOrEqual(Math.min(window.bottom, PAGE.height))
            expect(p.isBelow ? p.top >= y + 20 : p.top + p.height <= y, why).toBe(true)
            if (p.lines !== null) expect(textAt(text, 'footnote', p.width - 26).lines, why).toBeGreaterThan(p.lines)
          }
  })

  test('where neither side holds it: the roomier one, as wide as the panel, cut to whole lines (a press opens it all in the page)', () => {
    const long = `${WORDS} ${WORDS} ${WORDS}`
    const p = placeOf(tip({ text: long }), mark(300, 150), view(0, 14), { width: 400, height: 280 })
    expect(p.width).toBeGreaterThan(360)
    expect(p.lines).not.toBeNull()
    expect(p.height).toBe(p.lines! * 17 + 18)
    expect(p.top).toBeGreaterThanOrEqual(0)
  })

  test('a short name is as wide as it is; a mark scrolled out of view breaks nothing', () => {
    const p = placeOf(tip({ text: 'Remove', isName: true }), mark(560, 500), view(13), PAGE)
    expect(p.width).toBeLessThan(80)
    expect(p.height).toBe(19)
    for (const y of [-400, 0, 990, 5000]) expect(Number.isFinite(placeOf(tip(), mark(300, y), view(20), PAGE).top)).toBe(true)
  })
})

describe('where things stand on a page', () => {
  test('as the app’s own pane puts them: pages measured there (Claude Desktop 19.9903.1), every control within a few pixels', () => {
    for (const page of PLACES) {
      const { rects, height } = measure(page.tree, page.width)
      expect(Math.abs(height - page.height), page.name).toBeLessThan(6)
      const off = page.at.map(([key, x, y]) => ({ key, dx: Math.abs((rects.get(key)?.x ?? 9999) - x), dy: Math.abs((rects.get(key)?.y ?? 9999) - y) })).filter(o => o.dy > 5 || o.dx > 12)
      expect(off, page.name).toEqual([])
      expect(page.at.length, page.name).toBeGreaterThan(15)
    }
  })

  test('text: filled line by line, a word too long for one broken, an empty one no line', () => {
    expect(textAt('one two three', 'body', 1000).lines).toBe(1)
    expect(textAt('one two three', 'body', 40).lines).toBe(3)
    expect(textAt('a'.repeat(100), 'body', 100).lines).toBe(8)
    expect(textAt('two\nlines', 'footnote', 1000)).toMatchObject({ lines: 2, height: 34 })
    expect(linesAt([], 100)).toBe(1)
    expect(measure({ type: 'Box', props: { flexDirection: 'column' }, children: [{ type: 'Text', props: {}, children: [''] }, { type: 'Text', props: {}, children: ['x'] }] }, 100).height).toBe(20)
  })

  test('what is no drawing, or an empty one, is no fault', () => {
    for (const t of [null, undefined, 'x', {}, { type: 'Box' }, { type: 'Svg', props: {} }, { type: 'Box', props: { flexWrap: 'wrap', gap: 'sm' }, children: [] }]) expect(measure(t, 300).height).toBeGreaterThanOrEqual(0)
    expect(measure({ type: 'Box', props: { key: 'a' }, children: [] }, 0).rects.get('a')).toMatchObject({ width: 0 })
  })
})

const drawn =
  (run: ($: Engine, on: On) => Promise<void>) =>
  async ($: Engine, on: On): Promise<void> => {
    if (drawsGlass) await run($, on)
  }

describe('hover labels on the panel', () => {
  const started = async ($: Engine, on: On) => {
    const s = defaultSettings()
    const w = worldWith(on, { version: '2.1.345', tokens: 95_000, now: 1_797_000_000_000, settings: s as never })
    on('turn.start', ($, e) => ({ turnId: e.turnId }))
    on('turn.complete', ($, e) => ({ text: e.answer }))
    await $.session.start(SESSION)
    await w.clock.advance(300)
    return w
  }
  const mount = ($: Engine, offset: number, columns = 71, bodyRows = 36) =>
    $.ui.mount({ plugin: 'project-sentinel', surface: 'desktop', component: 'Pane', requestId: 'control-room', props: { title: 'Control Room', isFocused: true, bodyColumns: columns, placement: 'dock' as const, scroll: { offset, bodyRows }, view: {} }, viewport: { columns, rows: 60 } })

  test('Settings → Behavior, scrolled as in the owner’s screenshot: what Frontier Max’s mark says lies under it, in the page’s last layer, opened with the mark', drawn(async ($, on) => {
    const w = await started($, on)
    const at = async (offset: number, rows = 28): Promise<Node> => {
      const ui = await mount($, offset, 71, rows)
      await go(ui, w, 'settings', 'behavior')
      const tree = (await ui.drawn()) as Node
      await ui.unmount()
      return tree
    }
    // At the top of the page there is room over it.
    const top = await at(0)
    const y = measure(top, 600).rects.get('help-at-frontier')!.y
    const over = keyed(top, 'tip-help-at-frontier')
    expect(textOf(over)).toContain('Gives Claude an engineering policy')
    expect(Number(over?.props?.top) * LINE).toBeLessThan(y - 60)
    // Scrolled until its mark stands near the window's top: under it.
    const tree = await at(Math.max(1, Math.floor(y / LINE) - 3))
    const under = keyed(tree, 'tip-help-at-frontier')
    expect(Math.abs(Number(under?.props?.top) * LINE - (y + 28))).toBeLessThan(1)
    // Last in the page, so nothing is painted over it; one group opens it with the mark, whose own change the app needs to see.
    const last = (tree.children ?? []).at(-1) as Node
    expect(last.props).toMatchObject({ key: 'tips', position: 'absolute', top: 0 })
    expect(keyed(last, 'tip-help-at-frontier')).not.toBeNull()
    expect(find(keyed(tree, 'help-at-frontier'), n => n.props?.display === 'none')).toBeNull()
    expect(hoverOf(under)).toMatchObject({ display: 'flex', scope: 'tip-help-at-frontier' })
    expect(hoverOf(keyed(tree, 'help-at-frontier'))).toEqual({ scope: 'tip-help-at-frontier', backgroundColor: '#00000000' })
  }))

  test('every page, at every place it is scrolled to: each mark in view has one label, all of it in view, and none takes room', { timeoutMs: 90_000 }, drawn(async ($, on) => {
    const w = await started($, on)
    const faults: string[] = []
    const ROWS = 28
    let looked = 0
    for (const columns of [44, 71, 158])
      for (const offset of [0, 3, 9, 17]) {
        const ui = await mount($, offset, columns, ROWS)
        for (const s of SECTIONS)
          for (const v of s.views) {
            await go(ui, w, s.id, s.views.length > 1 ? v.id : undefined)
            const tree = (await ui.drawn()) as Node
            const where = `${s.id}/${v.id}, ${columns} columns, from row ${offset}`
            const layer = keyed(tree, 'tips')
            const width = columns * 8.4
            const bare = { ...tree, children: (tree.children ?? []).filter(c => c !== layer) }
            const page = measure(bare, width)
            if (Math.abs(page.height - measure(tree, width).height) > 0.01) faults.push(`${where}: the labels make the page longer`)
            if (find(bare, n => n.props?.position === 'absolute' && n.props.display === 'none' && textOf(n) !== '') !== null) faults.push(`${where}: a label outside the layer`)
            const seen = new Set<string>()
            for (const label of (layer?.children ?? []).filter(isNode)) {
              const at = String(label.props?.key).slice('tip-'.length)
              if (seen.has(at)) faults.push(`${where}: ${at} has two labels`)
              seen.add(at)
              const mark = page.rects.get(at)
              if (mark === undefined) faults.push(`${where}: ${at} is not on the page`)
              else if (mark.y >= offset * LINE && mark.y + mark.height <= (offset + ROWS) * LINE) {
                looked += 1
                const isName = label.props?.paddingY === 0
                const text = textAt(textOf(label), 'footnote', Number(label.props?.width) * 8.4 - (isName ? 18 : 26))
                const lines = Math.min(text.lines, Number((label.children?.[0] as Node | undefined)?.props?.maxLines ?? 99))
                const y = Number(label.props?.top) * LINE
                const end = y + (isName ? 19 : lines * 17 + 18)
                if (y < offset * LINE || end > (offset + ROWS) * LINE) faults.push(`${where}: ${at} from ${y} to ${end}`)
                if (y < mark.y + mark.height && end > mark.y) faults.push(`${where}: ${at} lies over its own mark`)
              }
            }
          }
        await ui.unmount()
      }
    expect(faults.slice(0, 12)).toEqual([])
    expect(looked).toBeGreaterThan(400)
  }))

  test('the keyboard, a finger and a reader have the same text by a press, in the page, wherever the label would lie', drawn(async ($, on) => {
    const w = await started($, on)
    const ui = await mount($, 14, 71, 24)
    await go(ui, w, 'settings', 'behavior')
    await ui.press({ key: 'help-frontier' })
    await w.clock.advance(300)
    const tree = (await ui.drawn()) as Node
    expect(textOf(keyed(tree, 'help-text-frontier'))).toContain('Gives Claude an engineering policy')
    expect(keyed(tree, 'tip-help-at-frontier')).toBeNull()
    expect(hoverOf(keyed(tree, 'help-at-frontier'))).toBeUndefined()
  }))
})
