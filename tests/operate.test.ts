import { describe, expect, test } from 'claude-code/testing'

import { Runtime } from '../hooks/app/runtime'
import * as Views from '../hooks/app/views'
import { STORE_ENTRIES } from '../hooks/constants'
import { MASK, maskSecrets } from '../hooks/core/mask'
import { classicSettings, defaultSettings, type Settings } from '../hooks/core/settings'
import * as Chain from '../hooks/features/chain'
import * as C from '../hooks/features/checkpoints'
import * as U from '../hooks/features/contextUse'
import * as J from '../hooks/features/journal'
import { continuationContext } from '../hooks/features/prompts'
import * as S from '../hooks/features/services'
import { fakeHost } from './fixtures/fake-host'
import { go } from './fixtures/pane'
import { SESSION, world } from './fixtures/world'

// Runtime (processes, services and ports, the journal), run checkpoints, and what fills the context. Ports and processes
// are the printed lists of a made-up machine; no program is started and no port is opened.

// ---------------------------------------------------------------------------
// The mask

describe('the mask over what is shown', () => {
  test('cuts credentials in the forms programs print them, and leaves ordinary words alone', () => {
    const cut = (text: string) => maskSecrets(text)
    // Built in pieces: a whole key in a test file is what scanners look for.
    const ant = `sk-ant-${'api03-Ab12Cd34Ef56Gh78Ij90'}`
    const gh = `ghp_${'a1B2c3D4e5F6g7H8i9J0k1L2m3N4o5P6q7R8'}`
    expect(cut(`export ANTHROPIC_API_KEY=${ant}`)).not.toContain('Ab12Cd34')
    expect(cut(`git push https://me:${gh}@github.com/x/y`)).not.toContain(gh)
    expect(cut('curl -H "Authorization: Bearer abcdef0123456789abcdef"')).toBe(`curl -H "Authorization: Bearer abcd${MASK}"`)
    expect(cut('psql postgres://app:hunter22@db:5432/main')).toBe(`psql postgres://app:${MASK}@db:5432/main`)
    expect(cut('login --password s3cr3t-Value9')).not.toContain('s3cr3t-Value9')
    expect(cut('{"client_secret": "Zx9Yw8Vu7Ts6"}')).not.toContain('Zx9Yw8Vu7Ts6')
    expect(cut(`-----BEGIN RSA ${'PRIVATE KEY'}-----\nMIIEow\nabc\n-----END RSA ${'PRIVATE KEY'}-----`)).not.toContain('MIIEow')
    for (const plain of ['npm run dev -- --port 5173', 'the token limit is 200k', 'password: required', 'API_KEY=$API_KEY node x.js', 'secret scanning is on', 'PASSWORD=<your password>']) expect(cut(plain)).toBe(plain)
    // Masked text is stable: a second pass changes nothing.
    const once = cut(`TOKEN=${gh}`)
    expect(cut(once)).toBe(once)
  })

  test('a long run of any character is read in no time', () => {
    const at = Date.now()
    for (const unit of ['a', 'password=', 'eyJ', 'https://a:', '-----BEGIN ', ' ', '"token": "']) maskSecrets(unit.repeat(40_000 / unit.length))
    expect(Date.now() - at).toBeLessThan(1500)
  })
})

// ---------------------------------------------------------------------------
// Ports

const T = '\t'
/** A Windows machine: Claude Code 100 runs a shell 200 that runs node 300 on 5173; a database 900 nobody here started. */
const WINDOWS = [
  `S${T}100`,
  `L${T}5432${T}0.0.0.0${T}900`,
  `P${T}900${T}4${T}postgres.exe${T}1000${T}50000000${T}900000000${T}C:\\pg\\bin\\postgres.exe -D C:\\pg\\data`,
  `P${T}4${T}0${T}System${T}900${T}100${T}0${T}`,
  `L${T}5173${T}127.0.0.1${T}300`,
  `L${T}5173${T}::1${T}300`,
  `P${T}300${T}200${T}node.exe${T}60000${T}120000000${T}20000000${T}node C:\\Web\\app\\node_modules\\vite\\bin\\vite.js --token=abcdef123456`,
  `P${T}200${T}100${T}bash.exe${T}59000${T}1000${T}0${T}bash -c "eval 'npm run dev'"`,
  `P${T}100${T}50${T}claude.exe${T}2000${T}1${T}0${T}claude`,
].join('\r\n')

const task = (patch: Partial<S.ServiceTask> = {}): S.ServiceTask => ({ id: 'b1', description: 'Start the dev server', command: 'npm run dev', isServer: true, since: 58_000, output: '', ...patch })

describe('services and ports', () => {
  test('each system’s own list is read: netstat with its processes, lsof, ss, ps', () => {
    const win = S.parseWindows(WINDOWS)
    expect(win.self).toBe(100)
    expect(win.listeners).toHaveLength(3)
    expect(win.procs.find(p => p.pid === 300)).toMatchObject({ ppid: 200, name: 'node.exe', startedAt: 60_000, cpuSec: 2 })
    expect(S.parseLsof('p812\nf23\nn127.0.0.1:3000\nn[::1]:3000\np99\nf5\nn*:7000\n')).toEqual([
      { port: 3000, address: '127.0.0.1', pid: 812 },
      { port: 3000, address: '::1', pid: 812 },
      { port: 7000, address: '*', pid: 99 },
    ])
    expect(S.parseSs('LISTEN 0 511 *:5173 *:* users:(("node",pid=1234,fd=20))\nLISTEN 0 128 127.0.0.1:631 0.0.0.0:*\n')).toEqual([{ port: 5173, address: '*', pid: 1234 }])
    const ps = S.parsePs('  812     1  20480 00:01:02.50 Wed Dec 16 14:03:12 2026 /usr/local/bin/node\n  900   700   1024 0:00.01 Wed Dec 16 14:10:00 2026 ps\n')
    expect(ps.self).toBe(700)
    expect(ps.procs[0]).toMatchObject({ pid: 812, name: 'node', rss: 20_971_520, cpuSec: 62.5 })
    expect(new Date(ps.procs[0]!.startedAt!).getFullYear()).toBe(2026)
    expect(S.withArgs(ps.procs, '812 node server.js --port 3000\n')[0]!.command).toBe('node server.js --port 3000')
  })

  test('a port is the work’s only on evidence, which is said; a stranger’s is counted and never named', () => {
    const table = S.parseWindows(WINDOWS)
    const find = (tasks: S.ServiceTask[], extra: Partial<S.CorrelateInput> = {}) => S.correlate({ table, tasks, root: 'C:\\Web\\app', used: new Set(), ...extra })
    const byCommand = find([task()])
    expect(byCommand.others).toBe(1)
    expect(byCommand.services).toHaveLength(1)
    expect(byCommand.services[0]).toMatchObject({ port: 5173, owner: 'task', taskId: 'b1', confidence: 'confirmed', isLocalOnly: true, url: 'http://localhost:5173', why: 'it runs under the command that task started' })
    expect(byCommand.services[0]!.command).not.toContain('abcdef123456')
    // Its own output names the port, with the path it serves.
    expect(find([task({ command: 'make up', output: '  ➜  Local:   http://localhost:5173/app/\n' })]).services[0]).toMatchObject({ confidence: 'confirmed', url: 'http://localhost:5173/app/' })
    // This session's, though nothing ties it to a task; and the project's, once nothing ties it to the session.
    expect(find([]).services[0]).toMatchObject({ owner: 'session', taskId: null })
    expect(S.correlate({ table: { ...table, self: 1 }, tasks: [], root: 'C:\\Web\\app', used: new Set() }).services[0]).toMatchObject({ owner: 'project', confidence: 'likely' })
    // A folder whose name only begins alike is another project.
    expect(S.correlate({ table: { ...table, self: 1 }, tasks: [], root: 'C:\\Web\\ap', used: new Set() }).services).toHaveLength(0)
    // A test that only talked to the database does not own it: it is known as used, not as Claude's.
    const talked = find([task({ id: 't1', description: 'Run the tests', command: 'npm test', isServer: false, output: 'connected to localhost:5432' })])
    expect(talked.services.find(s => s.port === 5432)).toMatchObject({ owner: 'used', taskId: null, confidence: 'likely' })
  })

  test('a process number given to another program since ends the chain', () => {
    const procs = [
      { pid: 10, ppid: 20, name: 'node', startedAt: 1_000, rss: null, cpuSec: null, command: '' },
      { pid: 20, ppid: 1, name: 'claude', startedAt: 90_000, rss: null, cpuSec: null, command: '' },
    ]
    expect(S.chainOf(10, procs).map(p => p.pid)).toEqual([10])
    expect(S.chainOf(10, procs.map(p => ({ ...p, startedAt: 1_000 }))).map(p => p.pid)).toEqual([10, 20])
  })

  test('ports in words, a port taken, the same server twice', () => {
    expect(S.portsIn('curl http://localhost:3000/x && open http://127.0.0.1:8080 and [::1]:9000, example.com:443')).toEqual([3000, 8080, 9000])
    expect(S.conflictIn('Error: listen EADDRINUSE: address already in use :::3000')).toBe(3000)
    expect(S.conflictIn('Port 5173 is already in use')).toBe(5173)
    expect(S.conflictIn('3 tests failed')).toBeNull()
    expect(S.duplicates([], [task(), task({ id: 'b2', command: 'npm  run "dev"' })])).toEqual([{ what: 'Start the dev server', ports: [] }])
    expect(S.duplicates([], [task(), task({ id: 'b2', command: 'npm run dev -- --port 4000' })])).toEqual([])
  })
})

// ---------------------------------------------------------------------------
// The journal

const entry = (e: Partial<J.JournalInput> & Pick<J.JournalInput, 'type'>): J.JournalInput => ({ at: 1000, outcome: 'none', detail: null, agent: null, milestone: 'M1', session: 1, ...e })

describe('the journal', () => {
  test('edits join the piece of work they belong to, past the checks between them; another milestone’s do not', () => {
    let list: J.JournalEntry[] = []
    list = J.withEntry(list, entry({ type: 'work', files: ['src/ui/a.ts'] }))
    expect(list[0]!.title).toBe('Changed src/ui/a.ts')
    list = J.withEntry(list, entry({ type: 'check', title: 'Tests failed', outcome: 'bad', at: 2000 }))
    list = J.withEntry(list, entry({ type: 'work', files: ['src/ui/b.ts', 'src/ui/a.ts'], at: 3000 }))
    expect(list).toHaveLength(2)
    expect(list[0]).toMatchObject({ title: 'Changed 2 files in src/ui', n: 2, until: 3000 })
    list = J.withEntry(list, entry({ type: 'work', files: ['src/ui/c.ts'], milestone: 'M2', at: 4000 }))
    expect(list).toHaveLength(3)
    // Many files: the count goes on past the names kept.
    for (let i = 0; i < 20; i++) list = J.withEntry(list, entry({ type: 'work', files: [`src/f${i}.ts`], milestone: 'M2', at: 5000 + i }))
    expect(list.at(-1)).toMatchObject({ n: 21, title: 'Changed 21 files' })
    expect(list.at(-1)!.files).toHaveLength(J.JOURNAL_LIMITS.files)
  })

  test('a check passing again is counted; one that failed and passes is news', () => {
    let list: J.JournalEntry[] = []
    const check = (ok: boolean, at: number) => (list = J.withEntry(list, entry({ type: 'check', title: ok ? 'Tests passed' : 'Tests failed', outcome: ok ? 'good' : 'bad', at })))
    check(true, 1)
    check(true, 2)
    check(false, 3)
    check(true, 4)
    expect(list.map(e => [e.title, e.n])).toEqual([['Tests passed', 2], ['Tests failed', 1], ['Tests passed', 1]])
  })

  test('filters by kind, by whom, for which milestone and from which context; what does not read is dropped', () => {
    let list: J.JournalEntry[] = []
    list = J.withEntry(list, entry({ type: 'work', files: ['a.ts'] }))
    list = J.withEntry(list, entry({ type: 'agent', title: 'Explore: finished', outcome: 'good', agent: 'Explore', session: 2 }))
    list = J.withEntry(list, entry({ type: 'problem', title: 'curl failed', outcome: 'bad', milestone: 'M2', session: 2 }))
    const q: J.JournalQuery = { filter: 'all', scope: 'run', agent: null, milestone: null }
    expect(J.selectEntries(list, q, 2).map(e => e.id)).toEqual([3, 2, 1])
    expect(J.selectEntries(list, { ...q, scope: 'context' }, 2)).toHaveLength(2)
    expect(J.selectEntries(list, { ...q, filter: 'problems' }, 2).map(e => e.title)).toEqual(['curl failed'])
    expect(J.selectEntries(list, { ...q, agent: 'Explore' }, 2)).toHaveLength(1)
    expect(J.selectEntries(list, { ...q, agent: 'main', milestone: 'M1' }, 2).map(e => e.type)).toEqual(['work'])
    expect(J.journalOf([{ at: 'x' }, null, { type: 'nope', at: 1, title: 't' }, ...list])).toHaveLength(3)
    for (let i = 0; i < 200; i++) list = J.withEntry(list, entry({ type: 'service', title: `s${i}`, at: i }))
    expect(list).toHaveLength(J.JOURNAL_LIMITS.kept)
    expect(J.keptOfEnded(list)).toHaveLength(J.JOURNAL_LIMITS.keptEnded)
  })
})

// ---------------------------------------------------------------------------
// Checkpoints

const checkpoint = (patch: Partial<C.CheckpointInput> = {}): C.CheckpointInput => ({
  at: 1_000_000,
  kind: 'milestone',
  why: '“Fix the parser” verified',
  session: 1,
  sessionId: 'S1',
  objective: 'Ship the parser',
  done: 1,
  total: 3,
  milestones: [{ subject: 'Fix the parser', status: 'completed' }, { subject: 'Port the renderer', status: 'in_progress' }],
  evidence: { verified: 1, stale: [] },
  notes: { path: '/work/NEXT_SESSION_PROMPT.md', state: 'valid', mtimeMs: 5_000 },
  git: { head: 'a'.repeat(40), branch: 'main', dirty: 2 },
  open: { decisions: [], queued: 0, watchers: 0 },
  running: [{ id: 'b1', description: 'Start the dev server', isService: true }],
  setup: { profile: 'normal', pack: null, staged: [] },
  tokens: 100_000,
  ...patch,
})

describe('checkpoints', () => {
  test('milestones verified together are one; past the limit a milestone’s goes before a handoff’s; numbers are never used twice', () => {
    let list = C.addCheckpoint([], checkpoint())
    list = C.addCheckpoint(list, checkpoint({ at: 1_030_000, why: '“Port the renderer” verified', done: 2 }))
    expect(list).toHaveLength(1)
    expect(list[0]).toMatchObject({ id: 'C-1', done: 2 })
    expect(list[0]!.why).toContain('Fix the parser')
    list = C.addCheckpoint(list, checkpoint({ kind: 'handoff', at: 1_040_000, why: 'Handoff at 702k tokens' }))
    for (let i = 0; i < 20; i++) list = C.addCheckpoint(list, checkpoint({ at: 2_000_000 + i * 100_000 }))
    expect(list).toHaveLength(C.CHECKPOINT_LIMITS.kept)
    expect(list.some(c => c.kind === 'handoff')).toBe(true)
    expect(new Set(list.map(c => c.id)).size).toBe(list.length)
    expect(list.at(-1)!.id).toBe('C-22')
    expect(C.checkpointsOf(JSON.parse(JSON.stringify(list)))).toEqual(list)
    expect(C.checkpointsOf([{ id: 'x' }, 4, null])).toEqual([])
  })

  test('what differs now is said in lines, and nothing is when nothing moved', () => {
    const c = C.addCheckpoint([], checkpoint())[0]!
    const same: C.CheckpointNow = { head: 'a'.repeat(40), branch: 'main', dirty: 2, notesMtimeMs: 5_000, done: 1, total: 3, stale: [], runningIds: ['b1'] }
    expect(C.differences(c, same)).toEqual([])
    const moved = C.differences(c, { head: 'b'.repeat(40), branch: 'dev', dirty: 0, notesMtimeMs: null, done: 2, total: 3, stale: ['Fix the parser'], runningIds: [] })
    expect(moved).toHaveLength(7)
    expect(moved.join('\n')).toContain('HEAD moved from aaaaaaaa to bbbbbbbb')
    const text = C.continuationText(c, moved, 12)
    expect(text).toContain('Continue run 12 from checkpoint C-1')
    expect(text).toContain('nothing was rolled back')
    expect(text).toContain('ask me before any reset, checkout or deletion')
    expect(C.resumeCommand(c)).toBe('claude --resume S1')
  })

  test('an old ended run keeps the last few; a recent or active one keeps them all', () => {
    let list: C.RunCheckpoint[] = []
    for (let i = 0; i < 9; i++) list = C.addCheckpoint(list, checkpoint({ at: i * 200_000, kind: 'handoff' }))
    const run = { ...Chain.newRun({ id: 'r', number: 1, sessionId: 's', root: '/w', profile: 'normal', start: 'startup', now: 0 }), checkpoints: list }
    const day = 86_400_000
    expect(Chain.tidied(run, 100 * day)).toBe(run)
    const ended = { ...run, status: 'ended' as const }
    expect(Chain.tidied(ended, 2 * day)).toBe(ended)
    expect(Chain.tidied(ended, 30 * day).checkpoints).toHaveLength(C.CHECKPOINT_LIMITS.keptEnded)
  })
})

// ---------------------------------------------------------------------------
// What fills the context

describe('what fills the context', () => {
  test('a file read whole again and again, and one very large result, are worth a word; small work is not', () => {
    let use = U.emptyUse()
    const read = (file: string, chars: number, extra: Record<string, unknown> = {}) => (use = U.withResult(use, { tool: 'Read', input: { file_path: file, ...extra }, chars }))
    read('/w/src/small.ts', 900)
    read('/w/src/small.ts', 900)
    read('/w/src/small.ts', 900)
    expect(U.useObservations(use)).toEqual([])
    for (let i = 0; i < 4; i++) read('C:\\w\\src\\runtime.ts', 40_000)
    read('/w/src/ranged.ts', 80_000, { offset: 1, limit: 100 })
    use = U.withResult(use, { tool: 'Bash', input: { command: 'cat build.log' }, chars: 200_000 })
    const said = U.useObservations(use)
    expect(said.map(o => o.id)).toEqual(['repeat-read', 'large-result'])
    expect(said[0]!.text).toContain('read whole 4 times (about 40k tokens in all)')
    expect(said[1]!.text).toContain('cat build.log')
    expect(U.useRows(use)[0]).toMatchObject({ key: 'read', n: 8 })
    expect(U.topSources(use)[0]!.label).toBe('cat build.log')
  })

  test('Claude Code’s estimate of what every request carries: the conversation left out, deferred schemas apart', () => {
    const fill = U.fillOf(
      {
        categories: [
          { id: 'system_prompt', name: 'System prompt', tokens: 4_000, kind: 'used', isDeferred: false },
          { id: 'mcp_tools', name: 'MCP tools', tokens: 30_000, kind: 'used', isDeferred: false },
          { id: 'memory_files', name: 'Memory files', tokens: 12_000, kind: 'used', isDeferred: false },
          { id: 'messages', name: 'Messages', tokens: 90_000, kind: 'used', isDeferred: false },
          { id: 'mcp_tools_deferred', name: 'MCP tools (deferred)', tokens: 70_000, kind: 'deferred', isDeferred: true },
          { id: 'free_space', name: 'Free space', tokens: 500_000, kind: 'free', isDeferred: false },
        ],
        mcpTools: [{ serverName: 'github', tokens: 18_000, isLoaded: true }, { serverName: 'slack', tokens: 40_000, isLoaded: false }],
        memoryFiles: [{ path: '/w/CLAUDE.md', tokens: 12_000 }],
      },
      5,
    )
    expect(fill).toMatchObject({ at: 5, total: 46_000, deferred: 70_000 })
    expect(fill!.rows.map(r => r.key)).toEqual(['mcp_tools', 'memory_files', 'system_prompt'])
    expect(U.fillObservation(fill)!.advice).toContain('github')
    expect(U.fillObservation({ ...fill!, total: 20_000 })).toBeNull()
    expect(U.fillOf(undefined, 1)).toBeNull()
  })
})

// ---------------------------------------------------------------------------
// Through the Runtime

async function started(patch: (s: Settings) => void = () => undefined, options: Parameters<typeof fakeHost>[0] = {}, repo: string | null = null) {
  const f = fakeHost(options)
  f.live.repo = repo
  const s = classicSettings()
  patch(s)
  f.kept.store['settings.v1'] = s
  f.kept.store['onboarding.v1'] = { at: 1, dismissedAt: 1 }
  const rt = new Runtime()
  rt.bind(f.host)
  await rt.onClassicSessionStart({ source: 'startup', sessionId: 'S1' })
  await rt.onSessionStart({ cwd: options.cwd ?? '/work', surface: 'terminal', isInteractive: true })
  await f.advance(200)
  return { rt, f }
}

const OUTPUT = 'C:\\tmp\\tasks\\b1.output'
const inBackground = (id: string, path = OUTPUT) => ({ result: { stdout: '', stderr: '', interrupted: false, backgroundTaskId: id }, text: `Command running in background with ID: ${id}. Output is being written to: ${path}. You will be notified when it completes.` })

async function call(rt: Runtime, tool: string, input: Record<string, unknown>, result: Record<string, unknown>, id = `c${Math.random()}`) {
  await rt.beforeTool(tool, input, id, undefined)
  rt.afterTool(tool, input, id, result as never)
}

describe('a server Claude starts', () => {
  const cwd = 'C:\\Web\\app'

  test('is found on its port a few seconds later, its page shows it, and the fresh context is told to use it', async () => {
    const { rt, f } = await started(s => void (s.autopilot.enabled = true), { cwd, files: { [OUTPUT]: 'VITE ready\n  Local: http://localhost:5173/\n' } })
    f.live.ports = WINDOWS
    await rt.onTurnStart({ turnId: 't1', text: 'Start the app.' })
    await call(rt, 'Bash', { command: 'npm run dev', description: 'Start the dev server', run_in_background: true }, inBackground('b1'))
    expect(f.kept.ran).not.toContain('ports:windows')
    await f.advance(4_100)
    expect(f.kept.ran.filter(r => r === 'ports:windows')).toHaveLength(1)
    let view = Views.runtimeOf(rt)
    expect(view.services.rows).toHaveLength(1)
    expect(view.services.rows[0]).toMatchObject({ port: 5173, owner: 'task', confidence: 'confirmed', url: 'http://localhost:5173/' })
    expect(view.services.others).toBe(1)
    expect(view.tasks[0]).toMatchObject({ id: 'b1', class: 'persistent', url: 'http://localhost:5173/', handoff: 'keeps running across a handoff', hasLog: true })
    expect(rt.journal.list().map(e => e.title)).toContain('Server up at http://localhost:5173/')
    // Nothing looks again by itself.
    await f.advance(10 * 60_000)
    expect(f.kept.ran.filter(r => r === 'ports:windows')).toHaveLength(1)
    // Its output, opened and closed, masked.
    await rt.services.openLog('b1')
    expect(Views.runtimeOf(rt).log).toMatchObject({ id: 'b1', error: null })
    expect(Views.runtimeOf(rt).log!.text).toContain('VITE ready')
    await rt.services.openLog('b1')
    expect(Views.runtimeOf(rt).log).toBeNull()
    // Stopped: gone from the services at once.
    await rt.stopBackgroundTask('b1')
    await f.advance(10)
    view = Views.runtimeOf(rt)
    expect(view.services.rows).toHaveLength(0)
    expect(view.tasks[0]).toMatchObject({ status: 'killed' })
    expect(rt.journal.list().at(-1)!.title).toBe('Start the dev server: stopped')
  })

  test('with Services & Ports off, the machine is never looked at, and the task is still listed', async () => {
    const { rt, f } = await started(s => void (s.runtime.services = false), { cwd })
    await rt.onTurnStart({ turnId: 't1', text: 'Start the app.' })
    await call(rt, 'Bash', { command: 'npm run dev', description: 'Start the dev server' }, inBackground('b1'))
    await f.advance(60_000)
    rt.setTab('runtime', 'services')
    await f.advance(1_000)
    expect(f.kept.ran.filter(r => r.startsWith('ports:'))).toEqual([])
    expect(Views.runtimeOf(rt).tasks).toHaveLength(1)
    expect(Views.runtimeOf(rt).services.isOn).toBe(false)
  })

  test('a port already taken is explained once, by what holds it; opening the page reads again only when stale', async () => {
    const { rt, f } = await started(() => undefined, { cwd })
    f.live.ports = WINDOWS
    await rt.onTurnStart({ turnId: 't1', text: 'Start it.' })
    await call(rt, 'Bash', { command: 'node db.js' }, { isError: true, text: 'Error: listen EADDRINUSE: address already in use :::5432' })
    await f.advance(100)
    const conflict = Views.runtimeOf(rt).services.conflict!
    expect(conflict).toMatchObject({ port: 5432 })
    expect(conflict.holder).toContain('postgres.exe')
    expect(conflict.holder).toContain('Claude did not start')
    rt.setTab('runtime', 'services')
    await f.advance(100)
    expect(f.kept.ran.filter(r => r === 'ports:windows')).toHaveLength(1)
    rt.services.opened(true)
    await f.advance(100)
    expect(f.kept.ran.filter(r => r === 'ports:windows')).toHaveLength(2)
  })

  test('a list that cannot be read is said, never guessed at', async () => {
    const { rt, f } = await started(() => undefined, { cwd })
    f.live.portsExit = 5
    await rt.services.look('a test')
    expect(Views.runtimeOf(rt).services).toMatchObject({ error: 'refused', rows: [], at: null })
  })

  test('a fresh context is told the address of what still runs, and of servers no task stands for', () => {
    const text = continuationContext({ runNumber: 1, sessionNumber: 2, handoffPath: 'N.md', policies: [], leftRunning: [{ id: 'b1', description: 'Start the dev server at http://localhost:5173/', class: 'persistent' }], services: ['http://localhost:4000 (node, since 14:02)'] })
    expect(text).toContain('Start the dev server at http://localhost:5173/ (task b1)')
    expect(text).toContain('Already listening for this project: http://localhost:4000 (node, since 14:02). Use it instead of starting another.')
  })
})

describe('the run’s record', () => {
  test('a verified milestone and a clear each leave a checkpoint; going on from one is a prompt in the box, and no file changes', async () => {
    const { rt, f } = await started(() => undefined, {}, '/work')
    await rt.onTurnStart({ turnId: 't1', text: 'Fix the parser and port the renderer, then write the docs.' })
    rt.recordMilestones({ objective: 'Ship the parser', milestones: [{ title: 'Fix the parser', status: 'in_progress' }, { title: 'Port the renderer', status: 'pending' }] }, undefined)
    await call(rt, 'Edit', { file_path: '/work/src/parser.ts' }, { result: { filePath: '/work/src/parser.ts', structuredPatch: [{ oldStart: 1, oldLines: 1, newStart: 1, newLines: 1, lines: ['-a', '+b'] }] } })
    await call(rt, 'Bash', { command: 'npm test' }, { result: { stdout: 'ok' }, text: 'ok' })
    rt.recordMilestones({ milestones: [{ title: 'Fix the parser', status: 'completed' }, { title: 'Port the renderer', status: 'in_progress' }] }, undefined)
    await f.advance(100)
    await rt.onTurnComplete({ agentId: undefined, reason: 'answer', answer: 'done' })
    await f.advance(100)
    expect(rt.checkpoints.list()).toHaveLength(1)
    expect(rt.checkpoints.list()[0]).toMatchObject({ id: 'C-1', kind: 'milestone', done: 1, total: 2, objective: 'Ship the parser' })
    expect(rt.checkpoints.list()[0]!.git).toMatchObject({ branch: 'main', dirty: 0 })
    expect(rt.journal.list().map(e => e.title)).toEqual(['Changed src/parser.ts', 'Tests passed', 'Finished “Fix the parser”'])
    // The person clears: the run goes on, with how it stood kept.
    f.live.sessionId = 'S2'
    await rt.onClassicSessionStart({ source: 'clear', sessionId: 'S2' })
    await f.advance(100)
    expect(rt.checkpoints.list().map(c => [c.id, c.kind, c.session])).toEqual([['C-1', 'milestone', 1], ['C-2', 'cleared', 1]])
    expect(rt.journal.list().at(-1)).toMatchObject({ type: 'handoff', session: 2, title: 'Session 2 began in a fresh context' })
    // Looked at: what differs now.
    f.live.head = 'd'.repeat(40)
    await rt.checkpoints.look('C-1')
    const open = Views.chainOf(rt).checkpoints.find(c => c.id === 'C-1')!
    expect(open.detail!.differs!.join()).toContain('HEAD moved')
    expect(open.detail!.resume).toBe('claude --resume S1')
    const said = await rt.checkpoints.prepare('C-1')
    expect(said).toContain('in the prompt box')
    expect(f.kept.filled.at(-1)).toContain('from checkpoint C-1')
    expect(f.kept.submitted).toEqual([])
    expect(f.kept.written).toEqual({})
    // The box holds a draft: it is left alone.
    f.live.box = 'my own words'
    expect(await rt.checkpoints.prepare('C-2')).toContain('copied')
    expect(f.live.box).toBe('my own words')
    // Kept with the run: a runtime that loads later finds them.
    await f.advance(3_000)
    const again = new Runtime()
    again.bind(f.host)
    await again.onSessionStart({ cwd: '/work', surface: 'terminal', isInteractive: true })
    expect(again.checkpoints.list().map(c => c.id)).toEqual(['C-1', 'C-2'])
    expect(again.journal.list().length).toBe(rt.journal.list().length)
  })

  test('what went wrong in a turn is told at its end, once, unless it was put right', async () => {
    const { rt, f } = await started()
    await rt.onTurnStart({ turnId: 't1', text: 'Look around.' })
    await call(rt, 'Bash', { command: 'curl http://x' }, { isError: true, text: 'curl: (6) Could not resolve host: x' }, 'a1')
    await call(rt, 'Bash', { command: 'curl http://x' }, { isError: true, text: 'curl: (6) Could not resolve host: x' }, 'a2')
    await call(rt, 'Bash', { command: 'ls /nope' }, { isError: true, text: 'No such file' }, 'a3')
    await call(rt, 'Bash', { command: 'ls /nope' }, { result: {}, text: 'ok' }, 'a4')
    expect(rt.journal.list()).toEqual([])
    await rt.onTurnComplete({ agentId: undefined, reason: 'answer', answer: 'done' })
    await f.advance(10)
    expect(rt.journal.list().map(e => [e.type, e.title])).toEqual([['problem', 'curl http://x failed 2 times']])
  })

  test('the commands say the same in words, and take a checkpoint on request', async () => {
    const { rt, f } = await started(() => undefined, { dirs: ['/proc/stat'] })
    const say = async (args: string) => ((await rt.runCommand(args)) as { text: string }).text
    expect(await say('checkpoints')).toContain('No checkpoint in this run yet')
    expect(await say('checkpoint before the big change')).toContain('C-1 recorded')
    await f.advance(10)
    expect(await say('checkpoints')).toContain('before the big change')
    expect(await say('checkpoint c-1')).toContain('Continue from it: /cr checkpoint C-1 continue')
    expect(await say('checkpoint c-9')).toContain('There is no checkpoint C-9')
    expect(await say('tasks')).toBe('Nothing runs in the background.')
    expect(await say('journal')).toContain('Nothing in this run')
    expect(await say('services')).toContain('No server of this project listens')
  })
})

// ---------------------------------------------------------------------------
// The pages, through the engine

type Node = { type?: unknown; props?: Record<string, unknown>; children?: unknown[] }
const isNode = (n: unknown): n is Node => typeof n === 'object' && n !== null && !Array.isArray(n)
const textOf = (n: unknown): string => (typeof n === 'string' ? n : isNode(n) ? (n.type === 'Button' ? `[${String(n.props?.label ?? '')}]` : n.type === 'Code' ? String(n.props?.source ?? '') : (n.children ?? []).map(textOf).join('')) : '')
const paneProps = (bodyColumns: number) => ({ title: 'Control Room', isFocused: true, bodyColumns, placement: 'dock' as const, scroll: { offset: 0, bodyRows: 80 }, view: {} })

describe('the pages', () => {
  test('Processes, Services, Activity, the tool log and Checkpoints, in the terminal and on Desktop', { timeoutMs: 30_000 }, async ($, on) => {
    on('tool.call', { tool: 'Bash' }, ($, e) => ({ result: { stdout: '', stderr: '', interrupted: false, ...(e.run_in_background === true ? { backgroundTaskId: 'b7' } : {}) } as never, text: e.run_in_background === true ? 'Command running in background with ID: b7.' : 'ok' }))
    const w = world(on, { tokens: 100_000, now: Date.now(), settings: defaultSettings(), run: argv => (argv[0] === 'ss' ? { exitCode: 0, stdout: 'LISTEN 0 511 127.0.0.1:5173 *:* users:(("node",pid=300,fd=20))\n' } : argv[0] === 'ps' && argv[1] === '-axo' ? { exitCode: 0, stdout: '300 200 20480 0:01.00 Wed Dec 16 14:03:12 2026 node\n200 100 20 0:00.10 Wed Dec 16 14:03:11 2026 bash\n100 1 20 0:00.10 Wed Dec 16 10:00:00 2026 claude\n400 100 20 0:00.01 Wed Dec 16 14:05:00 2026 ps\n' } : argv[0] === 'ps' ? { exitCode: 0, stdout: '300 node /work/node_modules/.bin/vite\n' } : undefined), exists: ['/proc/stat'] })
    await $.session.start(SESSION)
    await $.tool.call({ tool: 'Bash', command: 'npm run preview', description: 'Start the preview server', run_in_background: true })
    await $.tool.call({ tool: 'Bash', command: 'npm test' })
    await w.clock.advance(5_000)
    for (const surface of ['terminal', 'desktop'] as const) {
      for (const columns of [60, 150]) {
        const where = `${surface} ${columns}`
        const ui = await $.ui.mount({ plugin: 'project-sentinel', surface, component: 'Pane', requestId: 'control-room', props: paneProps(columns) })
        await go(ui, w, 'runtime', 'processes')
        let text = textOf(await ui.drawn())
        for (const expected of ['RUNNING IN THE BACKGROUND', 'Start the preview server', 'http://localhost:5173', 'Keeps running across a handoff', '[Stop]', '[Copy address]']) expect(text, `${where}: ${expected}`).toContain(expected)
        await go(ui, w, 'runtime', 'services')
        text = textOf(await ui.drawn())
        for (const expected of ['SERVICES', 'http://localhost:5173', 'process 300', 'this machine only', '[Look again]']) expect(text, `${where}: ${expected}`).toContain(expected)
        await go(ui, w, 'runtime', 'activity')
        text = textOf(await ui.drawn())
        for (const expected of ['WHAT HAPPENED', 'Tests passed', 'Server up at http://localhost:5173']) expect(text, `${where}: ${expected}`).toContain(expected)
        await go(ui, w, 'runtime', 'log')
        expect(textOf(await ui.drawn()), where).toContain('npm test')
        await ui.press({ key: 'log-status:trouble' })
        await w.clock.advance(300)
        expect(textOf(await ui.drawn()), where).toContain('No call matches.')
        await ui.press({ key: 'log-clear' })
        await w.clock.advance(300)
        await go(ui, w, 'run', 'handoffs')
        await ui.press({ key: 'checkpoint-take' })
        await w.clock.advance(300)
        text = textOf(await ui.drawn())
        expect(text, where).toContain('CHECKPOINTS')
        expect(text, where).toContain('You asked for it')
        expect(text, where).not.toMatch(/NaN|undefined|Infinity/)
        await ui.unmount?.()
      }
    }
    expect(w.store[STORE_ENTRIES.runCounter]).toBe(1)
  })
})
