/**
 * The view models the panel is drawn from, each changing only when something a page shows did.
 *
 *   shell    where the person is, and the settings: changes when they do something
 *   live     what a request may change: the cache, the handoff, the models
 *   glance   the status bar's figures, calmer: times by the minute, the machine's load a few times a minute
 *
 * The panel scrolls in its host's own window, and each drawing answers with the place it was asked at. A page that is
 * drawn again every two seconds for a figure it does not even show gives a wheel scroll that many chances to be pulled
 * back, so nothing here carries a running clock: milliseconds are cut to the minute they are shown by.
 */

import type { GlanceModel, HudModel, LiveModel, PaneModel, PaneShell, PlanUsageModel } from '../../types'
import type { Runtime } from './runtime'

const MINUTE = 60_000
/** A time gone by, to the minute and never more than it is. */
const gone = (ms: number): number => Math.floor(Math.max(0, ms) / MINUTE) * MINUTE
/** A time left, to the minute and never less than it is. */
const left = (ms: number): number => Math.ceil(Math.max(0, ms) / MINUTE) * MINUTE
const orNull = (ms: number | null, cut: (ms: number) => number): number | null => (ms === null ? null : cut(ms))

/** "step 3 of 8 · running tests · 2m 14s" without its seconds: "step 3 of 8 · running tests · 2m". */
export const calmDetail = (detail: string): string =>
  detail
    .replace(/\b(\d+m) \d+s\b/g, '$1')
    .replace(/(^| · )\d+s\b/g, '')
    .replace(/^ · /, '')

/** The panel shows a load reading at most this often; the status bar and Runtime → Machine show each one. */
const CALM_LOAD_MS = 15_000

export function shellOf(pane: PaneModel): PaneShell {
  const { autopilot: _a, cache: _c, handoff: _h, agents: _g, models: _m, guard: _u, frontier: _f, ...shell } = pane
  // The load's words carry its latest reading; the panel's own place for it is Runtime → Machine.
  return { ...shell, status: { ...shell.status, load: { text: shell.status.load.text.split(' · ')[0] ?? '', tone: 'muted' } } }
}

export function liveOf(pane: PaneModel): LiveModel {
  const a = pane.autopilot
  const t = pane.cache.keepWarm.timing
  return {
    autopilot: {
      ...a,
      waitLeftMs: orNull(a.waitLeftMs, left),
      supervisor: a.supervisor === null ? null : { ...a.supervisor, forMs: gone(a.supervisor.forMs), goesOnInMs: orNull(a.supervisor.goesOnInMs, left) },
    },
    cache: { ...pane.cache, keepWarm: { ...pane.cache.keepWarm, timing: { ...t, idleForMs: orNull(t.idleForMs, gone), leftMs: orNull(t.leftMs, left) } } },
    handoff: pane.handoff,
    agents: pane.agents,
    models: pane.models,
    guard: pane.guard,
    // How often and when it last went is for /cr diagnostics; the panel says that it did.
    frontier: { ...pane.frontier, delivery: { ...pane.frontier.delivery, lastAt: null, requests: 0 } },
  }
}

function planOf(plan: PlanUsageModel): PlanUsageModel {
  const f = plan.five
  return {
    five: f.kind === 'reading' || f.kind === 'limited' ? { ...f, leftMs: orNull(f.leftMs, left) } : f,
    windows: plan.windows.map(w => ({ ...w, leftMs: orNull(w.leftMs, left) })),
  }
}

/** The load as the panel shows it: the reading taken last, unless it crossed into another tone. */
export class CalmLoad {
  private shown: GlanceModel['load'] = null
  private at = 0

  next(load: HudModel['load'], now: number): GlanceModel['load'] {
    if (load === null) {
      this.shown = null
      return null
    }
    const was = this.shown
    const isDue = was === null || was.cpu === null || now - this.at >= CALM_LOAD_MS || was.cpuTone !== load.cpuTone || was.ramTone !== load.ramTone
    if (isDue) {
      this.at = now
      this.shown = { cpu: load.cpu === null ? null : Math.round(load.cpu), ram: load.ram === null ? null : Math.round(load.ram), cpuTone: load.cpuTone, ramTone: load.ramTone }
    }
    return this.shown
  }
}

export function glanceOf(rt: Runtime, hud: HudModel, load: GlanceModel['load'], can: { handoff: boolean; fresh: boolean; resume: boolean }): GlanceModel {
  const open = hud.incidents.latest
  const incident = open === null ? null : (rt.historian.incidents.find(i => i.id === open.id) ?? null)
  return {
    // A long call's running time moves every few seconds on the status bar; here it is told by the minute.
    headline: { ...hud.headline, detail: hud.headline.detail === null ? null : calmDetail(hud.headline.detail) },
    ctx: hud.ctx,
    cost: hud.cost,
    autopilot: hud.autopilot,
    agents: hud.agents,
    session: hud.session,
    alert: hud.alert,
    ops: hud.ops,
    work: hud.work,
    next: hud.next,
    failing: hud.failing,
    attention: hud.attention,
    checks: hud.checks,
    cache: hud.cache === null ? null : { ...hud.cache, leftMs: orNull(hud.cache.leftMs, left), fraction: hud.cache.fraction === null ? null : Math.round(hud.cache.fraction * 20) / 20 },
    incidents: hud.incidents,
    objective: hud.objective,
    isAnimated: hud.isAnimated,
    git: hud.git,
    plan: planOf(hud.plan),
    load,
    canHandoff: can.handoff,
    canFresh: can.fresh,
    isResumeReady: can.resume,
    incident: incident === null ? null : { id: incident.id, title: incident.title, headline: incident.verdict?.headline ?? incident.detail, at: incident.at, severity: incident.severity },
  }
}
