/**
 * The integrated chaos test of 2.0, beside 1.8's (chaos.test.ts: agents, a server, a render, Keep warm, window changes).
 * One run across three fresh contexts holds, at once: a cache rebuild nobody chose, a capability pack and a setting that
 * wait for a fresh context, a secret read from a file and masked, a command failing the same way, a decision that blocks
 * the run, queued work, a first clear Claude Code refuses, an old context's reading that arrives late, a watcher that waits
 * for a file, a reload in the middle, and a milestone finished with no check.
 *
 * What it proves: each thing happens once; what was found, chosen and decided is still there at the end; nothing is
 * compacted; no small model is asked; nothing secret is kept. All of it with a made-up host: no request is sent.
 */

import { describe, expect, test } from 'claude-code/testing'
import type { ToolCallResult } from 'claude-code'

import { STORE_ENTRIES } from '../hooks/constants'
import { Runtime } from '../hooks/app/runtime'
import * as Views from '../hooks/app/views'
import { defaultSettings } from '../hooks/core/settings'
import { projectKey, unpackProject } from '../hooks/features/history'
import { incidentsOf } from '../hooks/features/incidents'
import { findingsOf } from '../hooks/features/security/findings'
import { installed } from './fixtures/extensions'
import { fakeHost } from './fixtures/fake-host'

const OPUS = 'claude-opus-5-5'
const KEY = `gh${'p'}_q7Rz2Kv9Xw4Tn8Lb3Hs6Jd1Fm5Gp0YcaB3dE`
const NOTES = '/work/NEXT_SESSION_PROMPT.md'
const framed = (text: string | undefined) => `The project-sentinel plugin sent a message:\n${text ?? ''}`
const count = (list: readonly string[], part: string): number => list.filter(t => t.includes(part)).length

const PLAN = (...status: string[]) => ({
  objective: 'Ship the importer with its docs',
  milestones: ['Write the importer', 'Cover it with tests', 'Document it'].map((title, i) => ({ title, status: status[i] ?? 'pending' })),
})

describe('the integrated chaos test of 2.0', () => {
  test('one run, three contexts, a refused clear and a reload: each thing once, nothing lost, nothing compacted, no model asked', { timeoutMs: 60_000 }, async () => {
    const f = fakeHost()
    installed(f)
    const { kept, live, advance } = f
    let classified = 0
    f.host.classify = async () => (classified++, null as never)
    const s = defaultSettings()
    s.security.enabled = true
    s.security.actions.secrets = 'redact'
    kept.store['settings.v1'] = s
    kept.store['cache.v1'] = { v: 1, ttl: '1h', ttlSource: 'engine', verified: 'unknown', verifiedAt: null }
    live.workspace['/work/dist/importer.zip'] = null
    let rt = new Runtime()
    rt.bind(f.host)
    await rt.onClassicSessionStart({ source: 'startup', sessionId: 'S1' })
    await rt.onSessionStart({ cwd: '/work', surface: 'terminal', isInteractive: true })
    await advance(200)

    let n = 0
    const call = async (tool: string, input: Record<string, unknown>, answer: Record<string, unknown>): Promise<unknown> => {
      const id = `q${++n}`
      const until = Date.now() + 2
      while (Date.now() < until) {
        // evidence orders by the clock
      }
      const refusal = await rt.beforeTool(tool, input, id, undefined)
      if (refusal !== null) return { deny: refusal }
      rt.afterTool(tool, input, id, answer as ToolCallResult)
      return rt.lookedAt(tool, input, answer as ToolCallResult, undefined) ?? answer
    }
    const step = async (turnId: string, index: number, prompt: number, read: number, stop: 'tool_use' | 'end_turn') => {
      const e = { turnId, index, model: OPUS, effort: 'high' as const, messageCount: 3 + index }
      rt.stepRequest(e)
      await advance(1_000)
      rt.stepResponse(e, { turnId, index, answer: '', toolUses: [], stopReason: stop, usage: { input_tokens: 0, output_tokens: 10, cache_read_input_tokens: read, cache_creation_input_tokens: prompt - read, model: OPUS } })
    }
    const endTurn = async (message: string) => {
      await rt.onStop({ stopHookActive: false, lastMessage: message, background: [], wakeups: [], permissionMode: undefined })
      await rt.onTurnComplete({ agentId: undefined, reason: 'answer', answer: message })
      await advance(300)
    }
    const say = async (args: string) => ((await rt.runCommand(args)) as { text: string }).text
    const handoffTurn = async (id: string) => {
      await rt.onTurnStart({ turnId: id, text: framed(kept.submitted.at(-1)) })
      await call('Write', { file_path: NOTES, content: '# Next' }, { result: { type: 'create', filePath: NOTES, content: '# Next', structuredPatch: [], originalFile: null } })
      await step(id, 0, 706_000, 705_000, 'end_turn')
      await endTurn('Handoff written.')
      await advance(2_000)
    }

    // ------------------------------------------------------------------ context 1
    rt.onPromptSubmit('Ship the importer with its docs.', { kind: 'composer' })
    await rt.onTurnStart({ turnId: 'a', text: 'Ship the importer with its docs.' })
    rt.recordMilestones(PLAN('in_progress'), undefined)
    await step('a', 0, 300_000, 0, 'tool_use')
    await step('a', 1, 301_000, 300_000, 'tool_use')
    // A rebuild nobody chose, well inside the hour: one incident, explained as far as this machine can.
    await step('a', 2, 302_000, 0, 'tool_use')
    await advance(3_000)
    expect(incidentsOf(kept.store[STORE_ENTRIES.incidents]).map(i => [i.kind, i.status])).toEqual([['cache', 'open']])

    // A key read from a file: masked on its way to Claude, one finding, one notification, the value nowhere.
    expect(await call('Read', { file_path: '/work/.env' }, { result: { type: 'text', file: { filePath: '/work/.env', content: `T=${KEY}` } }, text: `T=${KEY}` })).toMatchObject({ result: { file: { content: 'T=ghp_••••' } } })
    // The same failure four times: one note, with one batch of results.
    for (let i = 0; i < 4; i++) await call('Bash', { command: 'npm test' }, { isError: true, result: 'Expected 1', text: 'Expected 1' })
    expect([...rt.notesForBatch(), ...rt.notesForBatch()].filter(t => t.includes('failed 3 times'))).toHaveLength(1)
    // Code changed, a milestone finished, no check since.
    await call('Edit', { file_path: '/work/src/importer.ts', old_string: 'a', new_string: 'b' }, { result: { filePath: '/work/src/importer.ts', structuredPatch: [{ oldStart: 1, oldLines: 1, newStart: 1, newLines: 1, lines: ['-a', '+b'] }] } })
    rt.recordMilestones(PLAN('completed', 'in_progress'), undefined)
    expect(rt.notesForBatch().join()).toContain('no check ran since')

    // With a large warm cache: a setting in the system prompt asks and is put off, a pack waits by itself.
    expect(rt.request(d => void (d.frontier.enabled = !d.frontier.enabled))).toBe('asking')
    rt.changes.later()
    const frontier = rt.settings.frontier.enabled
    await rt.extensions.refresh()
    expect(await say('pack minimal')).toContain('fresh context')
    expect(rt.extensions.view().pending.items.length).toBeGreaterThan(0)
    const isListed = () => rt.extensions.listing('Skills:\n\n- review: Reviews a change.\n', false).includes('review')
    expect(isListed()).toBe(true)

    // Queued work, a decision the run waits for.
    expect(rt.ops.queueAdd('Re-run the import of the big file', 'fresh')).toMatchObject({ ok: true })
    rt.ops.decisionTool({ question: 'CSV or Parquet?', options: ['CSV', 'Parquet'], blocking: true }, undefined)
    await step('a', 3, 303_000, 302_000, 'end_turn')
    await endTurn('Importer written.')
    await advance(20_000)
    expect(kept.notified.map(x => x.key.split(':')[0]).sort()).toEqual(['decision', 'finding'])

    // The context fills. The notes are written, and Claude Code refuses the clear: nothing is compacted or repeated.
    await rt.onTurnStart({ turnId: 'b', text: 'Carry on.' })
    await step('b', 0, 705_000, 303_000, 'tool_use')
    await endTurn('Step done.')
    await handoffTurn('h1')
    for (let t = 0; t < 30_000 && rt.autopilot.lastError === null; t += 1_000) await advance(1_000)
    expect(rt.autopilot).toMatchObject({ state: 'awaiting', lastError: 'the context was not cleared' })
    await advance(60 * 60_000)
    expect(kept.commands.filter(c => c === 'clear')).toHaveLength(1)
    expect(kept.compacted).toBe(0)
    expect(kept.notified.filter(x => x.key.startsWith('handoff:'))).toHaveLength(1)
    expect(Views.hudOf(rt).incidents.open).toBeGreaterThanOrEqual(2)
    // Nothing that waits for a fresh context slipped in meanwhile.
    expect(rt.settings.frontier.enabled).toBe(frontier)
    // The person presses Start fresh: this time it clears.
    void rt.startFreshContext()
    await advance(2_000)
    expect(kept.commands.filter(c => c === 'clear')).toHaveLength(2)

    // ------------------------------------------------------------------ context 2
    live.sessionId = 'S2'
    await rt.onClassicSessionStart({ source: 'clear', sessionId: 'S2' })
    const second = rt.takeFreshContext() ?? ''
    expect(second).toContain('Re-run the import of the big file')
    expect(second).toContain('CSV or Parquet?')
    // What waited is in force before the first request; the old context's reading is no one's.
    expect(rt.settings.frontier.enabled).toBe(!frontier)
    expect(rt.changes.staged).toBeNull()
    rt.onMeasure({ context: { tokens: 706_000, window: 1_000_000, percent: 71 }, cost: { usd: 3 }, changed: ['context'] })
    expect(Views.hudOf(rt).ctx.tokens).toBeNull()
    await advance(1_000)
    await rt.onTurnStart({ turnId: 'c', text: framed(kept.submitted.filter(t => t.includes('Context Autopilot continuation')).at(-1)) })
    await step('c', 0, 45_000, 0, 'tool_use')
    rt.recordMilestones(PLAN('completed', 'in_progress'), undefined)
    await step('c', 1, 46_000, 45_000, 'end_turn')
    await endTurn('Picked up.')
    await advance(3_000)
    expect(rt.autopilot.state).toBe('armed')
    // A fresh context's first write is no rebuild: no incident joined.
    expect(incidentsOf(kept.store[STORE_ENTRIES.incidents]).filter(i => i.kind === 'cache')).toHaveLength(1)

    // Parked until a file is there, reloaded while it waits, woken once.
    expect(await say('watch when file dist/importer.zip within 2h the build --warm')).toContain('W-1 wakes when importer.zip is there')
    rt.stopTimers()
    rt = new Runtime()
    f.host.classify = async () => (classified++, null as never)
    rt.bind(f.host)
    await rt.onSessionStart({ cwd: '/work', surface: 'terminal', isInteractive: true })
    await advance(3_000)
    expect(rt.run?.sessions.map(x => x.id)).toEqual(['S1', 'S2'])
    expect(rt.ops.current().watchers.map(w => `${w.id}:${w.status}:${w.event?.kind}`)).toEqual(['W-1:armed:file'])
    live.workspace['/work/dist/importer.zip'] = { content: 'zip', mtimeMs: 5 }
    await advance(60_000)
    expect(count(kept.submitted, '(W-1)')).toBe(1)
    await rt.onTurnStart({ turnId: 'd', text: framed(kept.submitted.at(-1)) })
    await step('d', 0, 47_000, 46_000, 'end_turn')
    await endTurn('The build is there.')
    await advance(3 * 60 * 60_000)
    expect(count(kept.submitted, '(W-1)')).toBe(1)
    // The decision is answered after the reload: it goes to Claude once.
    expect(rt.ops.answer('D-1', 'Parquet')).toEqual({ ok: true })
    await advance(3_000)
    expect(count(kept.submitted, 'Parquet')).toBe(1)
    await rt.onTurnStart({ turnId: 'e', text: framed(kept.submitted.at(-1)) })
    await step('e', 0, 48_000, 0, 'tool_use')
    await step('e', 1, 705_000, 48_000, 'end_turn')
    await endTurn('Parquet it is.')
    await handoffTurn('h2')
    for (let t = 0; t < 10_000 && kept.commands.filter(c => c === 'clear').length < 3; t += 500) await advance(500)
    expect(kept.commands.filter(c => c === 'clear')).toHaveLength(3)

    // ------------------------------------------------------------------ context 3
    live.sessionId = 'S3'
    await rt.onClassicSessionStart({ source: 'clear', sessionId: 'S3' })
    const third = rt.takeFreshContext() ?? ''
    expect(third).not.toContain('Re-run the import of the big file')
    await advance(1_000)
    await rt.onTurnStart({ turnId: 'g', text: framed(kept.submitted.filter(t => t.includes('Context Autopilot continuation')).at(-1)) })
    await step('g', 0, 50_000, 0, 'tool_use')
    rt.recordMilestones(PLAN('completed', 'completed', 'completed'), undefined)
    await step('g', 1, 51_000, 50_000, 'end_turn')
    await endTurn('All done.')
    await advance(5_000)

    // ------------------------------------------------------------------ the whole run, looked back on
    expect(rt.run?.sessions.map(x => x.id)).toEqual(['S1', 'S2', 'S3'])
    expect(rt.run?.objective).toContain('importer')
    expect(rt.plan().tasks.map(t => t.status)).toEqual(['completed', 'completed', 'completed'])
    expect(rt.autopilot).toMatchObject({ state: 'armed', loop: null })
    expect(count(kept.submitted, 'Context Autopilot continuation')).toBe(2)
    expect(rt.ops.current().queue.map(q => q.status)).toEqual(['delivered'])
    expect(rt.ops.current().decisions.map(d => `${d.status}:${d.answer}`)).toEqual(['delivered:Parquet'])
    // Never compacted, never asked a small model, every prompt of its own accounted for.
    expect(kept.compacted + kept.commands.filter(c => c.startsWith('compact')).length).toBe(0)
    expect(classified).toBe(0)
    expect(rt.run?.aux?.calls ?? 0).toBe(0)
    expect(kept.forks).toEqual([])
    // What was found waits until it is seen to, two contexts and a reload later.
    const found = findingsOf(kept.store[STORE_ENTRIES.findings])
    expect(found.map(x => [x.rule, x.status, x.where.session])).toEqual([['secrets/github-token', 'open', 1]])
    expect(incidentsOf(kept.store[STORE_ENTRIES.incidents]).some(i => i.kind === 'cache' && i.status === 'open')).toBe(true)
    // The history counts three contexts and the one rebuild; a context's first write is none.
    const history = unpackProject(kept.store[`${STORE_ENTRIES.historyPrefix}${projectKey('/work')}`])
    expect(history?.total.c).toMatchObject({ contexts: 3, handoffs: 2, compactions: 0 })
    // What Project Sentinel gave the two fresh contexts is counted as its own cost.
    expect(history?.total.c.notes).toBeGreaterThanOrEqual(2)
    expect(history?.total.c.noteChars).toBeGreaterThanOrEqual(second.length + third.length)
    // The journal tells it in order, once each.
    const titles = rt.journal.list().map(e => e.title)
    expect(titles.filter(t => t.startsWith('GitHub token'))).toHaveLength(1)
    expect(titles.filter(t => t.startsWith('The same command failed'))).toHaveLength(1)
    expect(rt.checkpoints.list().length).toBeGreaterThanOrEqual(2)
    // The key is in nothing that was kept, sent, said or logged; and all of it is small.
    expect(JSON.stringify(kept)).not.toContain(KEY.slice(4, 20))
    expect(JSON.stringify(kept.store).length).toBeLessThan(400_000)
    rt.stopTimers()
  })
})
