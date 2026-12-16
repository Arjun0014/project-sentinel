import { describe, expect, test } from 'claude-code/testing'

import { isQuietHour } from '../hooks/app/notifier'
import { Runtime } from '../hooks/app/runtime'
import { classicSettings, defaultSettings, type Settings } from '../hooks/core/settings'
import { fakeHost } from './fixtures/fake-host'
import { go } from './fixtures/pane'
import { SESSION, world } from './fixtures/world'

// System notifications: what raises one, once, and what does not. `$.ui.notify` is answered from memory.

async function started(patch: (s: Settings) => void = () => undefined) {
  const f = fakeHost()
  const s = classicSettings()
  patch(s)
  f.kept.store['settings.v1'] = s
  const rt = new Runtime()
  rt.bind(f.host)
  await rt.onClassicSessionStart({ source: 'startup', sessionId: 'S1' })
  await rt.onSessionStart({ cwd: '/work', surface: 'terminal', isInteractive: true })
  await f.advance(200)
  return { rt, f }
}
const ask = (rt: Runtime, question = 'Postgres or SQLite?', blocking = true) => rt.ops.decisionTool({ question, blocking }, undefined)

describe('notifications', () => {
  test('a decision that blocks the run knocks once, after a moment, and is taken back when it is answered', async () => {
    const { rt, f } = await started()
    ask(rt)
    await f.advance(10_000)
    expect(f.kept.notified).toEqual([])
    await f.advance(6_000)
    expect(f.kept.notified).toEqual([{ text: 'Claude waits for your decision: Postgres or SQLite?', title: 'Project Sentinel', key: 'decision:1:D-1', delayMs: 2_000, untilBack: true }])
    ask(rt)
    await f.advance(60_000)
    expect(f.kept.notified).toHaveLength(1)
    rt.ops.answer('D-1', 'SQLite')
    expect(f.kept.notifyCancelled).toEqual(['decision:1:D-1'])
  })

  test('what was settled within the moment, or does not block, is never sent', async () => {
    const { rt, f } = await started()
    ask(rt)
    rt.ops.answer('D-1', 'SQLite')
    ask(rt, 'Which colour?', false)
    await f.advance(60_000)
    expect(f.kept.notified).toEqual([])
  })

  test('off, off for its kind, in the quiet hours, or too many in an hour: nothing goes out', async () => {
    for (const patch of [(s: Settings) => void (s.notify.enabled = false), (s: Settings) => void (s.notify.events.decision = false)]) {
      const { rt, f } = await started(patch)
      ask(rt)
      await f.advance(60_000)
      expect(f.kept.notified).toEqual([])
    }
    const quiet = await started()
    const hour = new Date(quiet.rt.clock()).getHours()
    quiet.rt.update(s => void Object.assign(s.notify, { quietFrom: hour, quietTo: (hour + 1) % 24 }))
    ask(quiet.rt)
    await quiet.f.advance(60_000)
    expect(quiet.f.kept.notified).toEqual([])
    const many = await started()
    for (let i = 0; i < 12; i++) many.rt.notifier.raise('decision', `x${i}`, 'x')
    await many.f.advance(60_000)
    expect(many.f.kept.notified).toHaveLength(8)
    expect([isQuietHour(23, 22, 7), isQuietHour(3, 22, 7), isQuietHour(7, 22, 7), isQuietHour(12, 9, 17), isQuietHour(12, null, 7), isQuietHour(5, 5, 5)]).toEqual([true, true, false, true, false, false])
  })

  test('a watcher that cannot wake the run, a budget reached, a critical finding; the finished run only when asked for', async () => {
    const { rt, f } = await started(s => {
      s.security.enabled = true
      s.notify.events.done = true
    })
    rt.security.after('Read', { file_path: '/work/.env' }, { file: { content: `gh${'p'}_q7Rz2Kv9Xw4Tn8Lb3Hs6Jd1Fm5Gp0YcaB3dE` } }, undefined)
    f.live.usage = { ...f.live.usage, cost: { usd: 31 } }
    await rt.onTurnStart({ turnId: 'a', text: 'Go.' })
    rt.ops.setBudget({ costUsd: 30 })
    rt.recordMilestones({ milestones: [{ title: 'Ship it', status: 'completed' }] }, undefined)
    await rt.onTurnComplete({ agentId: undefined, reason: 'answer', answer: 'done' })
    await f.advance(60_000)
    const keys = f.kept.notified.map(n => n.key.split(':')[0])
    expect(keys).toContain('finding')
    expect(keys).toContain('budget')
    expect(keys).toContain('done')
    expect(JSON.stringify(f.kept.notified)).not.toContain('q7Rz2')
  })

  test('a test says what became of it: sent, no channel, or a Claude Code from before it', async () => {
    const { rt, f } = await started()
    expect(await rt.notifier.test()).toContain('through the app')
    f.live.notify = { isSent: false, reason: 'no-channel' }
    expect((await rt.runCommand('notify test')) as { text: string }).toMatchObject({ text: expect.stringContaining('preferredNotifChannel') })
    f.live.notify = 'old'
    expect(await rt.notifier.test()).toContain('from 2.1.295')
    expect(((await rt.runCommand('notify quiet 22-7')) as { text: string }).text).toContain('Quiet from 22:00 to 7:00')
    expect(rt.settings.notify).toMatchObject({ quietFrom: 22, quietTo: 7 })
    expect(((await rt.runCommand('notify usage on')) as { text: string }).text).toBe('Notifications for usage: on.')
    expect(((await rt.runCommand('notify quiet 25-7')) as { text: string }).text).toContain('Use /cr notify')
    expect(((await rt.runCommand('notify')) as { text: string }).text).toContain('quiet from 22:00 to 7:00')
  })

  test('/cr module lists the parts with what each does, and turns one off and on', async () => {
    const { rt } = await started()
    const say = async (args: string) => ((await rt.runCommand(args)) as { text: string }).text
    expect(await say('module')).toContain('● supervisor Run supervision')
    expect(await say('module supervisor off')).toBe('Run supervision is off. No signals; handoffs, evidence and the Lazy-exit guard work as before')
    expect(rt.settings.supervisor.signals).toBe(false)
    expect(await say('module run supervision on')).toContain('Run supervision is on.')
    expect(await say('module moon on')).toContain('There is no module “moon”.')
  })

  test('Settings → Notifications on both surfaces: switches, quiet hours, one now', { timeoutMs: 30_000 }, async ($, on) => {
    const w = world(on, { settings: defaultSettings(), version: '2.1.296' })
    await $.session.start(SESSION)
    await w.clock.advance(400)
    const textOf = (v: unknown): string => (typeof v === 'string' ? v : typeof v === 'object' && v !== null ? ((v as { type?: string }).type === 'Button' ? `[${String((v as { props?: { label?: string } }).props?.label ?? '')}]` : ((v as { children?: unknown[] }).children ?? []).map(textOf).join('')) : '')
    for (const surface of ['terminal', 'desktop'] as const) {
      const ui = await $.ui.mount({ plugin: 'project-sentinel', surface, component: 'Pane', requestId: 'control-room', props: { title: 'Control Room', isFocused: true, bodyColumns: 70, placement: 'dock' as const, scroll: { offset: 0, bodyRows: 80 }, view: {} } })
      await go(ui, w, 'settings', 'notifications')
      expect(textOf(await ui.drawn()), surface).toContain('A decision that blocks the run')
      await ui.press({ key: 'notify-quiet' })
      await w.clock.advance(300)
      expect(textOf(await ui.drawn()), surface).toContain('22:00')
      await ui.press({ key: 'notify-from-inc' })
      await w.clock.advance(300)
      expect(textOf(await ui.drawn()), surface).toContain('23:00')
      await ui.press({ key: 'notify-quiet' })
      await ui.press({ key: 'notify-done' })
      await w.clock.advance(1_000)
      await ui.press({ key: 'notify-done' })
      await w.clock.advance(1_000)
      await ui.unmount?.()
    }
  })
})
