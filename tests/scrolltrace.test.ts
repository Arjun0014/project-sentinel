import { describe, expect, test } from 'claude-code/testing'

import { ScrollTrace, stretches, turns } from '../hooks/features/scrollTrace'
import { Runtime } from '../hooks/app/runtime'
import { diagnosticsText } from '../hooks/app/commands'
import { fakeHost } from './fixtures/fake-host'

const clock = (at: number): string => `t${at}`
/** Places as the app names them: [milliseconds, first row]. */
function traced(steps: readonly (readonly [number, number])[], page = 'run/ops'): ScrollTrace {
  const t = new ScrollTrace()
  for (const [at, row] of steps) t.note(at, row, 36, page)
  return t
}

describe('where the panel stood on Claude Desktop', () => {
  test('a wheel that went one way: its rows, no turn; a redraw at the same place adds nothing', () => {
    const t = traced([[0, 0], [50, 3], [60, 3], [100, 6], [900, 9]])
    expect(t.places).toHaveLength(4)
    expect(stretches(t.places, clock)).toEqual(['t0  run/ops · 36 rows in view · row 0 › 3 › 6 › (0.8s) 9'])
  })

  test('a page that pulls back while the wheel goes on is told by its turns', () => {
    const t = traced([[0, 0], [50, 5], [120, 4], [200, 3], [260, 8], [330, 7], [400, 6], [460, 11]])
    expect(turns(t.places)).toBe(4)
    expect(stretches(t.places, clock)[0]).toEndWith('row 0 › 5 › 4 › 3 › 8 › 7 › 6 › 11 · turned round 4 times')
  })

  test('Project Sentinel’s own moves are named and are no turn; one that never showed names nothing later', () => {
    const t = traced([[0, 0], [50, 9], [100, 18]])
    t.moving(150)
    t.note(400, 0, 36, 'run/ops')
    t.note(500, 4, 36, 'run/ops')
    expect(t.places.map(p => p.isOurs)).toEqual([false, false, false, true, false])
    expect(turns(t.places)).toBe(0)
    expect(stretches(t.places, clock)[0]).toContain('18 › (0.3s) 0 by itself › 4')
    t.moving(600)
    t.note(9_000, 7, 36, 'run/ops')
    expect(t.places.at(-1)!.isOurs).toBe(false)
  })

  test('another page and a rest each begin anew; few are kept, and what is no row is not noted', () => {
    const t = traced([[0, 0], [50, 3], [10_000, 6], [10_050, 9]])
    t.note(10_100, 0, 36, 'dashboard/')
    t.note(10_150, 2, 36, 'dashboard/')
    expect(stretches(t.places, clock).map(s => s.slice(0, 22))).toEqual(['t10100  dashboard/ · 3', 't10000  run/ops · 36 r', 't0  run/ops · 36 rows '])
    // A page opened at a card and not scrolled since: our own move alone is worth its line.
    const opened = traced([[0, 0]])
    opened.moving(10)
    opened.note(300, 27, 36, 'run/watch')
    expect(stretches(opened.places, clock)).toEqual(['t300  run/watch · 36 rows in view · row 27 by itself'])
    t.note(10_200, undefined, 36, 'dashboard/')
    t.note(10_200, '4', 36, 'dashboard/')
    expect(t.places).toHaveLength(6)
    for (let i = 0; i < 300; i++) t.note(20_000 + i, i, 36, 'run/ops')
    expect(t.places).toHaveLength(80)
  })

  test('a stretch that turns round more than a wheel does is kept by itself, to its end, through all that is scrolled later', () => {
    const t = new ScrollTrace()
    const down = (from: number, rows: number, at: number, page = 'run/ops') => Array.from({ length: rows }, (_, i) => t.note(at + i * 40, from + i, 36, page))
    down(0, 30, 0)
    expect(t.caught).toEqual([])
    // Down by the wheel, back by itself, three times over in a second and a half.
    for (const [at, row] of [[10_000, 40], [10_300, 44], [10_400, 43], [10_500, 42], [10_800, 47], [10_900, 46], [11_000, 45], [11_300, 50]] as const) t.note(at, row, 36, 'run/ops')
    expect(t.caught).toHaveLength(1)
    t.note(11_400, 49, 36, 'run/ops')
    expect(t.caught[0]!.map(p => p.row)).toEqual([40, 44, 43, 42, 47, 46, 45, 50, 49])
    for (let i = 0; i < 5; i++) down(0, 60, 60_000 + i * 60_000, 'dashboard/')
    expect(t.places.every(p => p.page === 'dashboard/')).toBe(true)
    expect(stretches(t.caught[0]!, clock)).toEqual(['t10000  run/ops · 36 rows in view · row 40 › (0.3s) 44 › 43 › 42 › (0.3s) 47 › 46 › 45 › (0.3s) 50 › 49 · turned round 5 times'])
  })

  test('a person who looks up and down is no pull, nor is a page Project Sentinel moves; the last three pulls are kept', () => {
    const calm = traced([[0, 0], [400, 9], [2_000, 3], [4_500, 12], [7_000, 2], [9_900, 8]])
    expect(calm.caught).toEqual([])
    const ours = new ScrollTrace()
    for (let i = 0; i < 8; i++) {
      ours.moving(i * 100)
      ours.note(i * 100 + 10, i % 2 === 0 ? 0 : 20, 36, 'run/ops')
    }
    expect(ours.caught).toEqual([])
    const t = new ScrollTrace()
    for (let n = 0; n < 5; n++) for (let i = 0; i < 6; i++) t.note(n * 60_000 + i * 100, i % 2 === 0 ? 10 + n : 20, 36, 'run/ops')
    expect(t.caught.map(c => c[0]!.row)).toEqual([12, 13, 14])
    // However long one goes on, it holds no more than the last places do.
    for (let i = 0; i < 400; i++) t.note(300_000 + i * 100, i % 2, 36, 'run/ops')
    expect(t.caught).toHaveLength(3)
    expect(Math.max(...t.caught.map(c => c.length))).toBeLessThanOrEqual(80)
  })

  test('/cr diagnostics shows it only where there is something: a surface that names no place has no such lines', async () => {
    const f = fakeHost()
    const rt = new Runtime()
    rt.bind(f.host)
    await rt.onSessionStart({ cwd: '/work', surface: 'desktop', isInteractive: true })
    await f.advance(200)
    expect(diagnosticsText(rt)).not.toContain('Panel scrolled')
    rt.scrollTrace.note(rt.clock(), 0, 36, 'run/ops')
    rt.scrollTrace.note(rt.clock() + 40, 5, 36, 'run/ops')
    expect(diagnosticsText(rt)).toContain('Panel scrolled (newest first; the first row in view at each step)')
    // Another section opened: the page's top is ours.
    rt.setTab('context')
    rt.scrollTrace.note(rt.clock() + 80, 2, 36, 'run/ops')
    expect(rt.scrollTrace.places.at(-1)!.isOurs).toBe(true)
    expect(diagnosticsText(rt)).not.toContain('Panel pulled back')
    for (const [i, row] of [9, 8, 14, 12, 20].entries()) rt.scrollTrace.note(rt.clock() + 10_000 + i * 100, row, 36, 'run/ops')
    expect(diagnosticsText(rt)).toMatch(/Panel pulled back, kept when it happened \(newest first\)\n  .* row 9 › 8 › 14 › 12 › 20 · turned round 3 times/)
  })
})
