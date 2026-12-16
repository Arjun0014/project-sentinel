/**
 * The module manager (Settings → Modules): every optional part of Project Sentinel, what it does, what it costs, and
 * what stops when it is off. Off means its work stops (no look, no scan, no timer, no model call); what it recorded
 * stays. The core is not here because it cannot be turned off without changing what the plugin is: the run, its
 * milestones' evidence, handoffs, the context's measure, the prompt cache's figures, incidents.
 *
 * Pure: the Runtime reads the settings; each module's own code checks its switch before it works.
 */

import type { ModuleId } from '../../types'
import type { Settings } from './settings'

export type ModuleInfo = {
  id: ModuleId
  label: string
  what: string
  /** What turning it off means, in a sentence. */
  off: string
  /** What it costs while on. Model calls are named: none unless it says so. */
  cost: string
  isOn: (s: Settings) => boolean
  set: (s: Settings, isOn: boolean) => void
}

export const MODULES: readonly ModuleInfo[] = [
  {
    id: 'analytics',
    label: 'Analytics & History',
    what: 'Counts what happens per context, day and project, for the charts',
    off: 'Nothing is counted from then on; what was recorded stays until you delete it. Incidents are always kept.',
    cost: 'One small local write at each turn’s end',
    isOn: s => s.analytics.enabled,
    set: (s, on) => void (s.analytics.enabled = on),
  },
  {
    id: 'security',
    label: 'Security',
    what: 'Local checks for secrets, risky commands, tampering and prompt injection',
    off: 'Nothing is scanned and no rule is loaded; earlier findings stay readable. Claude Code’s own permissions are unchanged.',
    cost: 'A few milliseconds per tool call; no model calls, nothing leaves this machine',
    isOn: s => s.security.enabled,
    set: (s, on) => void (s.security.enabled = on),
  },
  {
    id: 'services',
    label: 'Services & Ports',
    what: 'Finds the servers this project runs, so a fresh context reuses them',
    off: 'Runtime lists Claude’s background tasks only, with no ports',
    cost: 'One look at the listening ports when a server starts, at a handoff, or when you open Runtime',
    isOn: s => s.runtime.services,
    set: (s, on) => void (s.runtime.services = on),
  },
  {
    id: 'load',
    label: 'Machine readings',
    what: 'CPU and memory in the status bar',
    off: 'No sampler runs, unless a machine-load limit needs one',
    cost: 'One small system program while a session is open',
    isOn: s => s.ui.liveLoad,
    set: (s, on) => void (s.ui.liveLoad = on),
  },
  {
    id: 'supervisor',
    label: 'Run supervision',
    what: 'Notices a command failing again and again, a stalled step, finished work without a check',
    off: 'No signals; handoffs, evidence and the Lazy-exit guard work as before',
    cost: 'None: rules over what already happened',
    isOn: s => s.supervisor.signals,
    set: (s, on) => void (s.supervisor.signals = on),
  },
  {
    id: 'auxiliary',
    label: 'Small model checks',
    what: 'Two existing checks may ask a small model: an unclear early stop, and a background task no rule recognises',
    off: 'Both decide by rules alone; Project Sentinel makes no model call of its own but Keep warm’s refreshes',
    cost: 'A few hundred tokens per check, at most the number you allow per run',
    isOn: s => s.supervisor.calls === 'essential',
    set: (s, on) => void (s.supervisor.calls = on ? 'essential' : 'off'),
  },
  {
    id: 'watchers',
    label: 'Watchers',
    what: 'Parks the run until a time or an event, then wakes it',
    off: 'No watcher can be set, and none is suggested',
    cost: 'One timer while a watcher is armed',
    isOn: s => s.ops.watchers,
    set: (s, on) => void (s.ops.watchers = on),
  },
  {
    id: 'decisions',
    label: 'Decision Inbox',
    what: 'Lets Claude leave you a question and go on with other work',
    off: 'Claude asks in the conversation instead',
    cost: 'One small tool in Claude’s list',
    isOn: s => s.ops.decisions,
    set: (s, on) => void (s.ops.decisions = on),
  },
  {
    id: 'notify',
    label: 'Notifications',
    what: 'A system notification when something needs you and you are elsewhere',
    off: 'Toasts inside the session only',
    cost: 'None',
    isOn: s => s.notify.enabled,
    set: (s, on) => void (s.notify.enabled = on),
  },
  {
    id: 'companion',
    label: 'Kit',
    what: 'A small companion on the status bar that shows what Claude is doing',
    off: 'No companion',
    cost: 'A few drawings a second, fewer when the machine is busy',
    isOn: s => s.ui.companion,
    set: (s, on) => void (s.ui.companion = on),
  },
]

export const moduleOf = (id: string): ModuleInfo | undefined => MODULES.find(m => m.id === id || m.label.toLowerCase() === id.toLowerCase())
