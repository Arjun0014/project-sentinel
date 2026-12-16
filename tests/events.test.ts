import { describe, expect, test } from 'claude-code/testing'

import { Runtime } from '../hooks/app/runtime'
import * as Views from '../hooks/app/views'
import { classicSettings, type Settings } from '../hooks/core/settings'
import * as Events from '../hooks/features/watchEvents'
import { fakeHost, flush } from './fixtures/fake-host'

// Watchers that wait for something to happen: how it is read, how it is looked for, and that a run is woken once, at a moment
// it is parked, and never one that moved on. The clock, the files and the ports are made up.

const MIN = 60_000
const HOUR = 60 * MIN
const OPUS = 'claude-opus-5-5'

type Fake = ReturnType<typeof fakeHost>
type Started = Fake & { rt: Runtime }

async function started(patch: (s: Settings) => void = () => undefined, root = '/work'): Promise<Started> {
  const f = fakeHost({ cwd: root, handoffSize: () => 4000, handoffMtime: () => Date.now() })
  const s = classicSettings()
  patch(s)
  f.kept.store['settings.v1'] = s
  f.live.workspace['/work/dist/app.zip'] = null
  const rt = new Runtime()
  rt.bind(f.host)
  await rt.onSessionStart({ cwd: root, surface: 'terminal', isInteractive: true })
  await f.advance(200)
  return { ...f, rt }
}

let turns = 0
async function turn(f: Started, text: string, during?: () => Promise<void> | void, background: readonly { id: string; type: string; status: string; description: string; command?: string }[] = []): Promise<void> {
  const { rt } = f
  const turnId = `e${++turns}`
  await rt.onTurnStart({ turnId, text })
  const e = { turnId, index: 0, model: OPUS, messageCount: 3 }
  rt.stepRequest(e)
  await during?.()
  rt.stepResponse(e, { turnId, index: 0, answer: '', toolUses: [], stopReason: 'end_turn', usage: { input_tokens: 100, output_tokens: 50, cache_read_input_tokens: 0, cache_creation_input_tokens: 2_000, model: OPUS } })
  await rt.onStop({ stopHookActive: false, lastMessage: 'Done.', background: background as never, wakeups: [], permissionMode: undefined })
  await rt.onTurnComplete({ agentId: undefined, reason: 'answer', answer: 'done' })
  await f.advance(10)
}
const wakes = (f: Started) => f.kept.submitted.filter(t => t.includes('W-'))
const arm = (f: Started, text: string) => f.rt.ops.armWhen(text, '', 'warm')
const first = (f: Started) => f.rt.ops.current().watchers[0]!
const BUILD = { id: 'b7', type: 'shell', status: 'running', description: 'Render the film', command: 'npm run render' }
const listening = (port: number) => ['S\t1', `L\t${port}\t127.0.0.1\t42`, 'P\t42\t1\tnode.exe\t1000\t50000000\t10\tnode server.js'].join('\n')

describe('how an event is read', () => {
  const NOW = new Date(2026, 11, 16, 10, 0).getTime()
  const read = (t: string) => Events.parseEvent(t, NOW)

  test('a file, a port, a task and the usage window, each with a latest time and a name', () => {
    expect(read('when file dist/app.zip')).toEqual({ ok: true, event: { kind: 'file', path: 'dist/app.zip' }, by: null, label: '' })
    expect(read('when the file "my build/app.zip" is there within 3h the release build')).toEqual({ ok: true, event: { kind: 'file', path: 'my build/app.zip' }, by: NOW + 3 * HOUR, label: 'the release build' })
    expect(read('once port 3000 is up by 18:00 for the preview')).toEqual({ ok: true, event: { kind: 'port', port: 3000 }, by: NOW + 8 * HOUR, label: 'the preview' })
    expect(read('when localhost:8080 or at 14:30')).toMatchObject({ event: { kind: 'port', port: 8080 }, by: NOW + 4.5 * HOUR })
    expect(read('when task b7 ends within 1h 30m')).toMatchObject({ event: { kind: 'task', task: 'b7' }, by: NOW + 90 * MIN, label: '' })
    expect(read('when usage resets')).toMatchObject({ event: { kind: 'usage', window: 'five_hour' } })
    expect(read('when the weekly usage window resets')).toMatchObject({ event: { kind: 'usage', window: 'seven_day' } })
  })

  test('what is not one of them is refused in words, never guessed', () => {
    for (const t of ['when CI is green', 'when', 'when port 99999', 'when file *.zip', 'when port 3000 within 9 days', 'when port 3000 by 2']) expect(read(t), t).toMatchObject({ ok: false })
    expect(read('when port 3000 by 2')).toMatchObject({ error: expect.stringContaining('could be') })
    expect(Events.isEventText('in 2h')).toBe(false)
    expect(Events.isEventText('whenever')).toBe(false)
  })

  test('looks spread out, a port less often than a file, and twice as far apart on a busy machine', () => {
    expect([0, 10, 40].map(n => Events.nextLookMs(n, false, false))).toEqual([15_000, 30_000, 60_000])
    expect([0, 6, 20].map(n => Events.nextLookMs(n, true, false))).toEqual([20_000, 60_000, 120_000])
    expect(Events.nextLookMs(0, true, true)).toBe(40_000)
  })

  test('a stored event reads back; a damaged or unknown one leaves the watcher its time alone', () => {
    for (const e of [{ kind: 'file', path: '/a', had: { size: 1, mtimeMs: 2 } }, { kind: 'file', path: '/a', had: null }, { kind: 'port', port: 1 }, { kind: 'task', taskId: 'b1', what: 'x' }, { kind: 'usage', window: 'seven_day' }]) expect(Events.eventOf(JSON.parse(JSON.stringify(e)))).toEqual(e as never)
    for (const e of [null, 5, { kind: 'port', port: 'x' }, { kind: 'file' }, { kind: 'moon' }]) expect(Events.eventOf(e)).toBeNull()
  })
})

describe('waiting for it', () => {
  test('a file: woken once, when it is there and no longer growing, with what was seen', async () => {
    const f = await started()
    await turn(f, 'Build it.')
    expect(await arm(f, 'when file dist/app.zip the release build')).toMatchObject({ ok: true, words: expect.stringMatching(/^W-1 wakes when app\.zip is there, or .* at the latest, for the release build/) })
    expect(Views.hudOf(f.rt).headline.text).toBe('Sleeping until app.zip is there · the release build')
    await f.advance(2 * MIN)
    expect(wakes(f)).toHaveLength(0)
    f.live.workspace['/work/dist/app.zip'] = { content: 'abc', mtimeMs: 10 } as never
    await f.advance(16_000)
    f.live.workspace['/work/dist/app.zip'] = { content: 'abcdef', mtimeMs: 20 } as never
    await f.advance(5_500)
    expect(wakes(f)).toHaveLength(0)
    await f.advance(6_000)
    await flush()
    expect(wakes(f)).toHaveLength(1)
    expect(wakes(f)[0]).toContain('The file /work/dist/app.zip is there and no longer growing.')
    await turn(f, wakes(f)[0]!)
    await f.advance(5 * HOUR)
    expect(wakes(f)).toHaveLength(1)
    expect(first(f)).toMatchObject({ status: 'done', outcome: 'Woke the run in this context' })
  })

  test('a file that was there waits for a change; a folder and one that is already so are said at once', async () => {
    const f = await started()
    await turn(f, 'Go.')
    f.live.workspace['/work/log.txt'] = { content: 'one', mtimeMs: 5 } as never
    expect(await arm(f, 'when file log.txt')).toMatchObject({ ok: true, words: expect.stringContaining('when log.txt changes') })
    await f.advance(3 * MIN)
    expect(wakes(f)).toHaveLength(0)
    f.live.workspace['/work/log.txt'] = { content: 'one two', mtimeMs: 9 } as never
    await f.advance(40_000)
    expect(wakes(f)).toHaveLength(1)
    expect(await arm(f, 'when file some/folder')).toEqual({ ok: false, error: 'some/folder is a folder: name a file in it.' })
  })

  test('a port: read from the machine’s list, only while the run is parked; with Services off it is refused', async () => {
    const f = await started(undefined, 'C:\\work')
    await turn(f, 'Start it.')
    const looks = () => f.kept.ran.filter(x => x.startsWith('ports:')).length
    expect(await arm(f, 'when port 3000 within 2h')).toMatchObject({ ok: true })
    const before = looks()
    await f.advance(21_000)
    expect(looks()).toBe(before + 1)
    await f.rt.onTurnStart({ turnId: 'busy', text: 'Something else.' })
    await f.advance(5 * MIN)
    expect(looks()).toBe(before + 1)
    const g = await started(undefined, 'C:\\work')
    await turn(g, 'Start it.')
    await arm(g, 'when port 3000 within 2h the preview')
    g.live.ports = listening(3000)
    await g.advance(21_000)
    expect(wakes(g)).toHaveLength(1)
    expect(wakes(g)[0]).toContain('Something on this machine listens on port 3000 now.')
    expect(await arm(g, 'when port 3000')).toEqual({ ok: false, error: 'Something listens on port 3000 already: nothing to wait for.' })
    const unread = await started()
    await turn(unread, 'Go.')
    expect(await arm(unread, 'when port 3000')).toMatchObject({ ok: false, error: expect.stringContaining('could not be read: ports can be read on Windows') })
    const off = await started(s => void (s.runtime.services = false))
    await turn(off, 'Go.')
    expect(await arm(off, 'when port 3000')).toMatchObject({ ok: false, error: expect.stringContaining('needs Services & Ports') })
  })

  test('by the latest time it wakes all the same, and says it has not happened', async () => {
    const f = await started()
    await turn(f, 'Build it.')
    await arm(f, 'when file dist/app.zip within 30m')
    await f.advance(31 * MIN)
    expect(wakes(f)).toHaveLength(1)
    expect(wakes(f)[0]).toContain('The file /work/dist/app.zip is not there yet.')
  })

  test('a run that moved on is not woken: it waits for the person', async () => {
    const f = await started()
    await turn(f, 'Build it.')
    await arm(f, 'when file dist/app.zip')
    f.rt.onPromptSubmit('Do another thing.', undefined, undefined)
    await turn(f, 'Do another thing.')
    f.live.workspace['/work/dist/app.zip'] = { content: 'abc', mtimeMs: 10 } as never
    await f.advance(2 * MIN)
    expect(wakes(f)).toHaveLength(0)
    expect(first(f)).toMatchObject({ status: 'stale', needs: expect.stringContaining('changed since the watcher was armed') })
  })

  test('a background task: Claude Code hands its result over itself, so nothing is sent twice; one that never ends wakes at the latest time', async () => {
    const f = await started()
    await turn(f, 'Render it.', undefined, [BUILD])
    expect(await arm(f, 'when task moon ends')).toMatchObject({ ok: false, error: expect.stringContaining('b7 (Render the film)') })
    expect(await arm(f, 'when task render within 1h')).toMatchObject({ ok: true, words: expect.stringContaining('when “Render the film” ends') })
    f.rt.noteTaskEnded('b7', 'completed', 'its notification', f.now())
    expect(first(f)).toMatchObject({ status: 'done', outcome: 'It completed: Claude Code gave Claude the result' })
    await f.advance(2 * HOUR)
    expect(wakes(f)).toHaveLength(0)
    const g = await started()
    await turn(g, 'Render it.', undefined, [BUILD])
    await arm(g, 'when task b7 within 1h')
    await g.advance(61 * MIN)
    expect(wakes(g)).toHaveLength(1)
    expect(wakes(g)[0]).toContain('The background task “Render the film” is still running.')
  })

  test('the usage window: at its reset as Claude Code reported it, later when the report moved; unknown, it is refused', async () => {
    const f = await started()
    await turn(f, 'Go.')
    expect(await arm(f, 'when usage resets')).toMatchObject({ ok: false, error: expect.stringContaining('has not said') })
    const at = f.now() + HOUR
    const report = (ms: number) => f.rt.onMeasure({ context: f.live.usage.context, cost: { usd: 1 }, rateLimits: [{ kind: 'five_hour', percentUsed: 100, resetsAt: new Date(ms).toISOString() }], changed: ['rateLimits'] } as never)
    report(at)
    expect(await arm(f, 'when usage resets')).toMatchObject({ ok: true, words: expect.stringContaining('when the 5-hour usage window resets') })
    report(at + 30 * MIN)
    await f.advance(62 * MIN)
    expect(wakes(f)).toHaveLength(0)
    await f.advance(31 * MIN)
    expect(wakes(f)).toHaveLength(1)
    expect(wakes(f)[0]).toContain('The usage window has started anew.')
  })

  test('paused, dismissed and done watchers are not looked for; a reload goes on looking', async () => {
    const f = await started()
    await turn(f, 'Build it.')
    await arm(f, 'when file dist/app.zip')
    f.rt.ops.pause('W-1')
    f.live.workspace['/work/dist/app.zip'] = { content: 'abc', mtimeMs: 10 } as never
    await f.advance(5 * MIN)
    expect(first(f).status).toBe('paused')
    f.rt.ops.resume('W-1')
    f.rt.stopTimers()
    const rt = new Runtime()
    rt.bind(f.host)
    await rt.onSessionStart({ cwd: '/work', surface: 'terminal', isInteractive: true })
    await f.advance(60_000)
    expect(wakes(f)).toHaveLength(1)
  })

  test('/cr watch when …, and the form, take the same words', async () => {
    const f = await started()
    await turn(f, 'Build it.')
    const say = async (args: string) => ((await f.rt.runCommand(args)) as { text: string }).text
    expect(await say('watch when file dist/app.zip within 3h the release build --fresh')).toMatch(/^Watcher W-1 wakes when app\.zip is there, or .* for the release build: Fresh/)
    expect(await say('watch list')).toContain('wakes when app.zip is there, or')
    expect(await say('watch when CI is green')).toContain('A watcher can wait for a file, a port, a task or the usage window')
    expect(await say('watch')).toBeDefined()
  })
})
