/**
 * Claude Code's own auto-compact point, followed as it moves. Seen live in 2.0 (Claude Code 2.1.348, Opus 5.5): a
 * conversation's point was raised from 400k to 852k while it ran, and went back at `/clear`. Project Sentinel read it
 * once, when it was loaded. Too low a figure hands off far below the setting; too high a one lets Claude Code compact
 * before the handoff.
 */

import { describe, expect, test } from 'claude-code/testing'

import { Runtime } from '../hooks/app/runtime'
import * as Views from '../hooks/app/views'
import { defaultSettings } from '../hooks/core/settings'
import { isCompactPointDue } from '../hooks/features/autopilot'
import { fakeHost } from './fixtures/fake-host'

const OPUS = 'claude-opus-5-5'

async function session(compactsAt: number | null) {
  const f = fakeHost()
  const { kept, live, advance } = f
  const s = defaultSettings()
  s.extensions.smart = 'manual'
  kept.store['settings.v1'] = s
  let asked = 0
  const point = { at: compactsAt }
  f.host.usageSummary = async () => {
    asked += 1
    return { ...live.usage, context: { ...live.usage.context, breakdown: { categories: [], isAutoCompactEnabled: point.at !== null, ...(point.at === null ? {} : { autoCompactThreshold: point.at }) } as never } }
  }
  const rt = new Runtime()
  rt.bind(f.host)
  await rt.onClassicSessionStart({ source: 'startup', sessionId: 'S1' })
  await rt.onSessionStart({ cwd: '/work', surface: 'terminal', isInteractive: true })
  await advance(200)
  const step = async (turnId: string, index: number, tokens: number, model = OPUS) => {
    const e = { turnId, index, model, effort: 'high' as const, messageCount: 3 + index }
    rt.stepRequest(e)
    await advance(500)
    rt.stepResponse(e, { turnId, index, answer: '', toolUses: [], stopReason: 'tool_use', usage: { input_tokens: 0, output_tokens: 10, cache_read_input_tokens: tokens - 1_000, cache_creation_input_tokens: 1_000, model } })
    await advance(500)
  }
  return { ...f, rt, step, point, asked: () => asked }
}

describe('Claude Code’s auto-compact point', () => {
  test('when it is read again: at once in a new context, once a minute near the handoff point, rarely half way, never below', () => {
    const at = (tokens: number, age: number | null) => isCompactPointDue({ readAt: age === null ? null : 1_000_000 - age, now: 1_000_000, tokens, threshold: 700_000 })
    expect(at(10_000, null)).toBe(true)
    expect(at(10_000, 900_000)).toBe(false)
    expect(at(400_000, 59_000)).toBe(false)
    expect(at(400_000, 600_000)).toBe(true)
    expect(at(640_000, 59_000)).toBe(false)
    expect(at(640_000, 60_000)).toBe(true)
    expect(isCompactPointDue({ readAt: null, now: 0, tokens: 1, threshold: null })).toBe(false)
  })

  test('raised while a conversation ran: the handoff waits for the point the person set, not for the old one', async () => {
    const f = await session(367_000)
    expect(f.rt.autopilot).toMatchObject({ threshold: 317_000, isClamped: true })
    // Every place says the point in force, never the set one beside another figure.
    expect(Views.autopilotStatus(f.rt).text).toBe('Hands off at 317k')
    expect(Views.historyOf(f.rt).handoffAt).toBe(317_000)
    await f.rt.onTurnStart({ turnId: 'a', text: 'Build it' })
    await f.step('a', 0, 200_000)
    f.point.at = 819_000
    await f.advance(120_000)
    // One answer takes it over the old point: the point is read before anything is decided.
    await f.step('a', 1, 330_000)
    expect(f.rt.autopilot).toMatchObject({ state: 'armed', threshold: 700_000, isClamped: false })
    expect(Views.autopilotStatus(f.rt).text).toBe('Hands off at 70%')
    await f.advance(120_000)
    await f.step('a', 2, 705_000)
    expect(f.rt.autopilot.state).not.toBe('armed')
    f.rt.stopTimers()
  })

  test('a context that is large from its first answer: the point read with it decides, not the one from before', async () => {
    const f = await session(367_000)
    await f.rt.onTurnStart({ turnId: 'd', text: 'Go' })
    // Claude Code raises the point with this very request.
    f.point.at = 819_000
    await f.step('d', 0, 410_000)
    expect(f.rt.autopilot).toMatchObject({ state: 'armed', threshold: 700_000, isClamped: false })
    expect(f.kept.toasts.filter(t => t.includes('handoff point'))).toEqual([])
    f.rt.stopTimers()
  })

  test('raised only after the handoff was announced: what has not begun is called off, its note with it', async () => {
    const f = await session(367_000)
    await f.rt.onTurnStart({ turnId: 'e', text: 'Go' })
    await f.step('e', 0, 410_000)
    expect(f.rt.autopilot.state).toBe('pending')
    f.point.at = 819_000
    await f.step('e', 1, 412_000)
    expect(f.rt.autopilot).toMatchObject({ state: 'armed', threshold: 700_000, triggeredTokens: null })
    expect(f.kept.toasts.at(-1)).toBe('The handoff point is 700k now, so this context carries on.')
    // Passed for good: announced again, and begun when the turn ends.
    await f.step('e', 2, 702_000)
    expect(f.rt.autopilot.state).toBe('pending')
    await f.rt.onTurnComplete({ agentId: undefined, reason: 'answer', answer: 'ok' })
    await f.advance(1_000)
    expect(f.kept.submitted.filter(t => t.includes('final handoff for this context window'))).toHaveLength(1)
    f.rt.stopTimers()
  })

  test('raised with the turn’s last request: the announced handoff is called off at the turn’s end, and no prompt goes out', async () => {
    const f = await session(367_000)
    await f.rt.onTurnStart({ turnId: 'g', text: 'Go' })
    await f.step('g', 0, 410_000)
    expect(f.rt.autopilot.state).toBe('pending')
    f.point.at = 819_000
    await f.rt.onTurnComplete({ agentId: undefined, reason: 'answer', answer: 'ok' })
    await f.advance(1_000)
    expect(f.rt.autopilot).toMatchObject({ state: 'armed', threshold: 700_000 })
    expect(f.kept.submitted).toEqual([])
    f.rt.stopTimers()
  })

  test('back to its usual size after a clear: the handoff comes before Claude Code would compact', async () => {
    const f = await session(819_000)
    expect(f.rt.autopilot).toMatchObject({ threshold: 700_000, isClamped: false })
    f.point.at = 367_000
    f.live.sessionId = 'S2'
    await f.rt.onClassicSessionStart({ source: 'clear', sessionId: 'S2' })
    await f.advance(1_000)
    await f.rt.onTurnStart({ turnId: 'b', text: 'Go on' })
    await f.step('b', 0, 40_000)
    expect(f.rt.autopilot).toMatchObject({ state: 'armed', threshold: 317_000, isClamped: true })
    // It has read itself in and started working: from here it has no more room than the point gives.
    f.rt.noteWorkStarted()
    await f.step('b', 1, 320_000)
    expect(f.rt.autopilot.state).not.toBe('armed')
    f.rt.stopTimers()
  })

  test('another model has another point; one that stays put is asked for no more than it must be; switched off, it bounds nothing', async () => {
    const f = await session(819_000)
    await f.rt.onTurnStart({ turnId: 'c', text: 'Go' })
    await f.step('c', 0, 50_000)
    const before = f.asked()
    for (let i = 1; i < 12; i++) await f.step('c', i, 50_000 + i * 1_000)
    expect(f.asked()).toBe(before)
    f.point.at = 367_000
    await f.step('c', 12, 70_000, 'claude-sonnet-5-5')
    expect(f.asked()).toBe(before + 1)
    expect(f.rt.autopilot.threshold).toBe(317_000)
    f.point.at = null
    await f.step('c', 13, 71_000)
    expect(f.rt.autopilot).toMatchObject({ threshold: 700_000, isClamped: false })
    f.rt.stopTimers()
  })
})
