/**
 * System notifications (`$.ui.notify`, Claude Code 2.1.295), for the few moments that need the person while they are away: a
 * decision that blocks the run, a handoff that waits, a budget reached, a critical finding, a watcher that could not wake the
 * run by itself; and, when they turn them on, the run finished and the plan's limit reached. Everything else stays a toast
 * or a line in the panel.
 *
 * Each is held for a moment first: what was settled by then is never sent, and an app that raises notifications is told to
 * throw it away if the person is back. One thing is notified once. Between the quiet hours nothing is sent, and nothing is
 * caught up on afterwards. A notification is a knock on the door: nothing here takes it for proof that anyone saw it.
 */

import * as fmt from '../core/format'
import { clean } from '../core/text'
import type { NotifyEvent } from '../../types'
import type { Runtime } from './runtime'

/** The first Claude Code that raises them. */
export const NOTIFY_SINCE = '2.1.295'
/** Held this long before it goes out; then an app holds it a moment more, for someone who is just back. */
const HOLD_MS = 15_000
const UNTIL_BACK_MS = 2_000
/** A run that goes wrong in many ways at once still knocks only so often. */
const PER_HOUR = 8
const TITLE = 'Project Sentinel'

type Timer = { cancel: () => void }

export const isQuietHour = (hour: number, from: number | null, to: number | null): boolean => from !== null && to !== null && from !== to && (from < to ? hour >= from && hour < to : hour >= from || hour < to)

const REASON_WORDS: Record<string, string> = {
  disabled: 'notifications are turned off in Claude Code’s settings',
  'no-channel': 'this terminal has none that Claude Code knows how to use (its setting preferredNotifChannel names one)',
  'no-surface': 'no terminal or app is attached to this session',
  refused: 'another hook refused it',
}

export class Notifier {
  private readonly held = new Map<string, Timer>()
  private readonly sent = new Map<string, number>()
  /** What became of the last one, for Settings → Notifications. */
  last: string | null = null

  constructor(private readonly rt: Runtime) {}

  isOn(event: NotifyEvent): boolean {
    const s = this.rt.settings.notify
    return s.enabled && s.events[event]
  }

  private isQuiet(): boolean {
    const s = this.rt.settings.notify
    return isQuietHour(new Date(this.rt.clock()).getHours(), s.quietFrom, s.quietTo)
  }

  /** Something needs the person. `isStill`: whether it does when the moment has passed. */
  raise(event: NotifyEvent, id: string, text: string, isStill: () => boolean = () => true): void {
    const host = this.rt.host
    const key = `${event}:${this.rt.run?.number ?? 0}:${id}`
    if (host === null || !this.isOn(event) || this.sent.has(key) || this.held.has(key)) return
    this.held.set(
      key,
      host.after(HOLD_MS, () => {
        this.held.delete(key)
        if (!this.isOn(event) || !isStill()) return
        if (this.isQuiet()) return this.rt.trace(`notify: ${key} not sent (quiet hours)`)
        const now = this.rt.clock()
        for (const [k, at] of this.sent) if (now - at > 24 * 3_600_000) this.sent.delete(k)
        if ([...this.sent.values()].filter(at => now - at < 3_600_000).length >= PER_HOUR) return this.rt.trace(`notify: ${key} not sent (${PER_HOUR} in the last hour)`)
        this.sent.set(key, now)
        void this.send(clean(text, 240), key, true)
      }),
    )
  }

  /** It was seen to: not sent if it still waits, taken back where an app still shows it. */
  settle(event: NotifyEvent, id: string): void {
    const key = `${event}:${this.rt.run?.number ?? 0}:${id}`
    const held = this.held.get(key)
    if (held !== undefined) {
      held.cancel()
      this.held.delete(key)
      return
    }
    if (this.sent.has(key)) void this.rt.host?.cancelNotify(key).catch(() => undefined)
  }

  /** The person asked for one now: what became of it, in words. */
  async test(): Promise<string> {
    await this.send('This is how a notification looks. Nothing needs you.', 'test', false)
    return this.last ?? 'Nothing was sent.'
  }

  private async send(text: string, key: string, isUntilBack: boolean): Promise<void> {
    const rt = this.rt
    const host = rt.host
    if (host === null) return
    const at = fmt.clock(rt.clock())
    try {
      const r = await host.notify(text, { title: TITLE, key, ...(isUntilBack ? { delayMs: UNTIL_BACK_MS, untilBack: true } : {}) })
      this.last = r.isSent ? `Last sent ${at}${r.channel === 'client' ? ' through the app' : r.channel === 'terminal_bell' ? ' as a bell: this terminal shows no words' : ' through your terminal'}` : `Not sent at ${at}: ${REASON_WORDS[r.reason] ?? r.reason}`
    } catch {
      this.last = `Not sent at ${at}: this Claude Code does not raise notifications for plugins (from ${NOTIFY_SINCE})`
    }
    rt.trace(`notify: ${key}: ${this.last}`)
    rt.publisher.mark('pane')
  }

  stop(): void {
    for (const t of this.held.values()) t.cancel()
    this.held.clear()
  }
}
