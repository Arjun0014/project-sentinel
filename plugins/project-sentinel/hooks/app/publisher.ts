/**
 * Publishes view models into `$.state`, coalesced and only when they
 * changed: each render site subscribes to the atoms it reads, so a change in
 * activity redraws the pages that show it and the spinner, not the transcript.
 * The panel reads `pane` (where the person is, the settings), `live` (what a
 * request changes) and `glance` (the run's figures, calmer than the status
 * bar's: app/panelViews.ts), never the status bar's own model.
 */

import { LIMITS } from '../constants'
import type { Host } from '../host'
import type { Runtime } from './runtime'
import * as Panel from './panelViews'
import * as Views from './views'

export type ViewKey = 'hud' | 'pane' | 'resources' | 'runtime' | 'extensions' | 'chain' | 'activity' | 'permissions' | 'security' | 'focus' | 'spinner' | 'ops' | 'history'

const ALL: readonly ViewKey[] = ['hud', 'pane', 'resources', 'runtime', 'extensions', 'chain', 'activity', 'permissions', 'security', 'focus', 'spinner', 'ops', 'history']

export class Publisher {
  private dirty = new Set<ViewKey>()
  private last = new Map<ViewKey | 'glance' | 'live', string>()
  private lastStatus: string | undefined | null = null
  private timer: { cancel: () => void } | null = null
  private isFlushing = false
  private readonly load = new Panel.CalmLoad()

  constructor(
    private readonly host: () => Host | null,
    private readonly rt: Runtime,
  ) {}

  mark(...keys: ViewKey[]): void {
    for (const k of keys) this.dirty.add(k)
    this.schedule()
  }

  markAll(): void {
    this.mark(...ALL)
  }

  /** After /clear the engine's `$.state` starts empty: publish everything again. */
  forgetPublished(): void {
    this.last.clear()
    this.lastStatus = null
  }

  private schedule(): void {
    const host = this.host()
    if (host === null || this.timer !== null) return
    this.timer = host.after(LIMITS.publishCoalesceMs, () => {
      this.timer = null
      void this.flush()
    })
  }

  async flush(): Promise<void> {
    const host = this.host()
    if (host === null || this.isFlushing) return
    this.isFlushing = true
    try {
      const keys = [...this.dirty]
      this.dirty.clear()
      // The status bar and the panel's calmer models come from one reading of the run.
      if (keys.includes('hud') || keys.includes('pane')) await this.publishRun(host, keys.includes('hud'))
      for (const key of keys) if (key !== 'hud' && key !== 'pane') await this.publish(host, key)
      await this.publishStatus(host)
    } finally {
      this.isFlushing = false
      if (this.dirty.size > 0) this.schedule()
    }
  }

  private async publishRun(host: Host, isHud: boolean): Promise<void> {
    const rt = this.rt
    const hud = Views.hudOf(rt)
    const pane = Views.paneOf(rt)
    if (isHud) await this.send('hud', hud, host.publishHud)
    await this.send('glance', Panel.glanceOf(rt, hud, this.load.next(hud.load, Date.now()), { handoff: pane.autopilot.canHandoff, fresh: pane.autopilot.canFresh, resume: rt.ops.resumeHealth().isHealthy }), host.publishGlance)
    await this.send('pane', Panel.shellOf(pane), host.publishPane)
    await this.send('live', Panel.liveOf(pane), host.publishLive)
  }

  private async publish(host: Host, key: Exclude<ViewKey, 'hud' | 'pane'>): Promise<void> {
    const rt = this.rt
    let value: unknown
    let send: (v: never) => Promise<void>
    switch (key) {
      case 'resources':
        value = Views.resourcesOf(rt)
        send = host.publishResources
        break
      case 'runtime':
        value = Views.runtimeOf(rt)
        send = host.publishRuntime
        break
      case 'extensions':
        value = Views.extensionsOf(rt)
        send = host.publishExtensions
        break
      case 'chain':
        value = Views.chainOf(rt)
        send = host.publishChain
        break
      case 'activity':
        value = Views.activityOf(rt)
        send = host.publishActivity
        break
      case 'permissions':
        value = Views.permissionsOf(rt)
        send = host.publishPermissions
        break
      case 'security':
        value = rt.security.view()
        send = host.publishSecurity
        break
      case 'focus':
        value = Views.focusOf(rt)
        send = host.publishFocus
        break
      case 'spinner':
        value = Views.spinnerOf(rt)
        send = host.publishSpinner
        break
      case 'ops':
        value = Views.opsOf(rt)
        send = host.publishOps
        break
      case 'history':
        value = Views.historyOf(rt)
        send = host.publishHistory
        break
    }
    await this.send(key, value as never, send)
  }

  /** One model, only when it differs from the last one sent. */
  private async send<T>(key: ViewKey | 'glance' | 'live', value: T, send: (v: T) => Promise<void>): Promise<void> {
    const json = JSON.stringify(value)
    if (this.last.get(key) === json) return
    this.last.set(key, json)
    await send(value).catch(() => {
      this.last.delete(key)
    })
  }

  private async publishStatus(host: Host): Promise<void> {
    const mode = this.rt.settings.ui.hud
    const text = mode === 'status' || mode === 'both' ? Views.statusLineOf(Views.hudOf(this.rt)) : undefined
    if (text === this.lastStatus) return
    this.lastStatus = text
    host.status(text)
  }
}
