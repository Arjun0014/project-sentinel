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
  })
})
