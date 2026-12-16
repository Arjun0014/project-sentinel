import { describe, expect, test } from 'claude-code/testing'

import { Runtime } from '../hooks/app/runtime'
import { MODULES } from '../hooks/core/modules'
import { defaultSettings, type Settings } from '../hooks/core/settings'
import { fakeHost } from './fixtures/fake-host'
import type { Host } from '../hooks/host'

// What Project Sentinel does while nothing happens, and what each optional part stops doing when it is off: every call it
// makes of Claude Code is counted. An idle hour is an hour of a made-up clock.

const OPUS = 'claude-opus-5-5'

async function session(patch: (s: Settings) => void) {
  const f = fakeHost()
  const s = defaultSettings()
  patch(s)
  f.kept.store['settings.v1'] = s
  const calls = new Map<string, number>()
  const host = new Proxy(f.host, {
    get: (target, key) => {
      const value = target[key as keyof Host]
      if (typeof value !== 'function' || key === 'time') return value
      return (...args: unknown[]) => {
        calls.set(String(key), (calls.get(String(key)) ?? 0) + 1)
        return (value as (...args: unknown[]) => unknown).apply(target, args)
      }
    },
  })
  const rt = new Runtime()
  rt.bind(host)
  await rt.onClassicSessionStart({ source: 'startup', sessionId: 'S1' })
  await rt.onSessionStart({ cwd: '/work', surface: 'terminal', isInteractive: true })
  await f.advance(5_000)
  const turn = async (id: string) => {
    await rt.onTurnStart({ turnId: id, text: 'Go.' })
    for (let i = 0; i < 20; i++) {
      await rt.beforeTool('Read', { file_path: `/work/${i}.ts` }, `${id}${i}`, undefined)
      rt.afterTool('Read', { file_path: `/work/${i}.ts` }, `${id}${i}`, { result: { file: { content: 'x' } }, text: 'x' } as never)
      await f.advance(500)
    }
    const e = { turnId: id, index: 0, model: OPUS, messageCount: 3 }
    rt.stepRequest(e)
    rt.stepResponse(e, { turnId: id, index: 0, answer: '', toolUses: [], stopReason: 'end_turn', usage: { input_tokens: 0, output_tokens: 1, cache_read_input_tokens: 0, cache_creation_input_tokens: 5_000, model: OPUS } })
    await rt.onStop({ stopHookActive: false, lastMessage: 'Done.', background: [], wakeups: [], permissionMode: undefined })
    await rt.onTurnComplete({ agentId: undefined, reason: 'answer', answer: 'done' })
    await f.advance(60_000)
  }
  const hour = async () => {
    calls.clear()
    await f.advance(3_600_000)
    return Object.fromEntries([...calls].filter(([, n]) => n > 0))
  }
  return { rt, f, calls, turn, hour }
}
const allOff = (s: Settings) => {
  for (const m of MODULES) m.set(s, false)
  s.cache.keepWarm = false
}
const REACHES_OUT = ['classify', 'fork', 'spawnSampler', 'systemInfo', 'memoryLevel', 'listPorts', 'listProcesses', 'processArgs', 'notify', 'readText', 'readRange', 'writeText']

describe('overhead', () => {
  test('every module off: an idle hour only redraws as the cache cools, a few times, and a working turn starts no program, reads no file, asks no model', async () => {
    const { turn, hour, calls } = await session(allOff)
    await turn('a')
    for (const name of REACHES_OUT) expect(calls.get(name) ?? 0, name).toBe(0)
    const idle = await hour()
    expect(Object.keys(idle).filter(k => !/^(?:after|publish)/.test(k))).toEqual([])
    expect(Object.values(idle).reduce((a, b) => a + b, 0)).toBeLessThan(20)
  })

  test('as it comes, an idle hour writes nothing to the store, starts nothing and asks nothing', async () => {
    const { turn, hour } = await session(() => undefined)
    await turn('a')
    const idle = await hour()
    for (const name of [...REACHES_OUT, 'storeSet', 'storeSetIf', 'stat', 'gitStatus', 'hashFiles', 'submit', 'toast']) expect(idle[name] ?? 0, name).toBe(0)
  })

  test('Security off takes no look and builds no rule; on, it looks once per call and result', async () => {
    const off = await session(s => void (s.security.enabled = false))
    await off.turn('a')
    expect(off.rt.security.view().cost).toEqual({ looks: 0, ms: 0, worst: 0, partial: 0 })
    const on = await session(s => void (s.security.enabled = true))
    await on.turn('a')
    expect(on.rt.security.view().cost.looks).toBe(20)
  })

  test('a long turn writes to the store a bounded number of times, however many calls it makes', async () => {
    const { turn, calls } = await session(() => undefined)
    await turn('a')
    calls.clear()
    await turn('b')
    expect((calls.get('storeSet') ?? 0) + (calls.get('storeSetIf') ?? 0)).toBeLessThan(12)
  })

  test('the session’s end leaves no timer behind', async () => {
    const { rt, f, hour, turn } = await session(s => {
      for (const m of MODULES) m.set(s, true)
    })
    await turn('a')
    rt.ops.armFrom('x', 'in 30m', 'warm')
    await rt.onSessionEnd({ reason: 'prompt_input_exit' } as never)
    await f.advance(1_000)
    expect(await hour()).toEqual({})
  })
})
