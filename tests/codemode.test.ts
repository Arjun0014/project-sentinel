/**
 * Code Mode (experimental, from Claude Code 2.1.323): Claude writes a script and the `REPL` tool runs it. Each call the
 * script makes is raised like any other, under the tool's own name, with an id starting `repl_` or `toolu_cc_`; the script's
 * own call ends after them. Written from the documentation (code.claude.com/docs/en/code-mode): Code Mode does not start
 * against a stand-in for the API, so no real script was run here.
 */

import { describe, expect, test } from 'claude-code/testing'
import type { ToolCallResult } from 'claude-code'

import { Runtime } from '../hooks/app/runtime'
import * as Views from '../hooks/app/views'
import { defaultSettings, type Settings } from '../hooks/core/settings'
import { attentionOf } from '../hooks/features/digest'
import { findingsOf } from '../hooks/features/security/findings'
import { STORE_ENTRIES } from '../hooks/constants'
import { fakeHost } from './fixtures/fake-host'

const KEY = `gh${'p'}_q7Rz2Kv9Xw4Tn8Lb3Hs6Jd1Fm5Gp0YcaB3dE`
const CODE = "const files = await $`rg -l retry src`.text();\nawait edit('src/retry.ts', 'a', 'b');\nawait $`npm test`.nothrow()"

async function started(patch: (s: Settings) => void = () => undefined) {
  const f = fakeHost()
  const s = defaultSettings()
  patch(s)
  f.kept.store['settings.v1'] = s
  const rt = new Runtime()
  rt.bind(f.host)
  await rt.onClassicSessionStart({ source: 'startup', sessionId: 'S1' })
  await rt.onSessionStart({ cwd: '/work', surface: 'terminal', isInteractive: true })
  await f.advance(200)
  await rt.onTurnStart({ turnId: 't', text: 'Raise the retry limit' })
  const begin = async (tool: string, input: Record<string, unknown>, id: string) => rt.beforeTool(tool, input, id, undefined)
  const end = (tool: string, input: Record<string, unknown>, id: string, answer: Record<string, unknown>) => rt.afterTool(tool, input, id, answer as ToolCallResult)
  return { rt, f, begin, end }
}

describe('a script of Code Mode', () => {
  test('its calls are the work: checks, changes and failures are counted from them; the script is neither slow nor a check, and what its calls gave does not fill the context', async () => {
    const { rt, begin, end } = await started()
    const edit = { file_path: '/work/src/retry.ts', old_string: 'a', new_string: 'b' }
    expect(await begin('REPL', { code: CODE }, 'toolu_01')).toBeNull()
    for (const [tool, input, id, answer] of [
      ['Bash', { command: 'rg -l retry src' }, 'repl_1', { result: { stdout: 'src/retry.ts' }, text: 'x'.repeat(400_000) }],
      ['Edit', edit, 'repl_2', { result: { filePath: '/work/src/retry.ts', structuredPatch: [{ oldStart: 1, oldLines: 1, newStart: 1, newLines: 1, lines: ['-a', '+b'] }] }, text: 'ok' }],
      ['Bash', { command: "cd '/work' && npm test" }, 'toolu_cc_3', { result: {}, text: 'ok' }],
    ] as const) {
      expect(await begin(tool, input, id)).toBeNull()
      end(tool, input, id, answer)
    }
    end('REPL', { code: CODE }, 'toolu_01', { result: { code: CODE, result: 'src/retry.ts', stdout: '', stderr: '', toolsUsed: ['Bash', 'Edit'] }, text: 'src/retry.ts' })
    // Only the script's own output is in the context.
    expect(rt.use.chars).toBe('src/retry.ts'.length)
    expect(rt.activity.changeList().map(c => c.path)).toEqual(['/work/src/retry.ts'])
    expect(rt.activity.validationRuns().map(v => v.kind)).toEqual(['tests'])
    const script = rt.activity.items.find(i => i.tool === 'REPL')
    expect(script).toMatchObject({ status: 'ok', kind: 'other', validation: null, label: 'const files = await $`rg -l retry src`.text();' })
    await rt.onTurnComplete({ agentId: undefined, reason: 'answer', answer: 'done' })
    expect(Views.hudOf(rt).headline.text).toContain('Ran tests once, passing')
    // A script under way for minutes is no finding of its own: the call it waits for is.
    const at = script!.startedAt
    const running = [{ ...script!, status: 'running' as const, endedAt: null }, { ...script!, id: 'repl_9', tool: 'Bash', kind: 'shell' as const, label: 'node build.mjs', status: 'running' as const, endedAt: null }]
    expect(attentionOf(running, at + 300_000).map(a => a.title)).toEqual(['node build.mjs'])
  })

  test('the permissions of Control Room hold for a call a script makes, past the cd Claude Code puts before it', async () => {
    const { begin } = await started(s => {
      s.permissions.push = 'deny'
      s.permissions.delete = 'deny'
    })
    expect(await begin('REPL', { code: CODE }, 'toolu_01')).toBeNull()
    expect(String(await begin('Bash', { command: "cd 'app' && git push" }, 'repl_1'))).toContain('push')
    expect(await begin('Bash', { command: "cd 'app' && git status" }, 'repl_2')).toBeNull()
    expect(await begin('Bash', { command: 'rm -rf build' }, 'toolu_cc_3')).not.toBeNull()
  })

  test('Security masks what the script gives back, and keeps the shape Claude Code asks for', async () => {
    const { rt, f } = await started(s => {
      s.security.enabled = true
      s.security.actions.secrets = 'redact'
    })
    const answer = { result: { code: "(await $`cat .env`.text())", result: `T=${KEY}`, stdout: '', stderr: '', toolsUsed: ['Bash'] } } as unknown as ToolCallResult
    expect(rt.lookedAt('REPL', { code: "(await $`cat .env`.text())" }, answer, undefined)).toEqual({ result: { code: "(await $`cat .env`.text())", result: 'T=ghp_••••', stdout: '', stderr: '', toolsUsed: ['Bash'] } })
    await f.advance(2_000)
    expect(findingsOf(f.kept.store[STORE_ENTRIES.findings])).toHaveLength(1)
  })
})
