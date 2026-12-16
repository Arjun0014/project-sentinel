/**
 * Every setting by name and by the words a person might type for it, with the place it is set: what the search in
 * Settings looks through. A setting lives in one place; this is how it is found.
 */

import type { TabId } from '../../types'

export type SettingEntry = { label: string; words: string; tab: TabId; view: string }

export const SETTINGS_INDEX: readonly SettingEntry[] = [
  { label: 'Context Autopilot', words: 'handoff hand off threshold percent tokens 70 limit fresh clear continue notes file', tab: 'context', view: 'autopilot' },
  { label: 'After the notes: start fresh, compact or wait', words: 'compact compaction fallback clearing fails continuation wait for me', tab: 'context', view: 'autopilot' },
  { label: 'Wait for background work', words: 'handoff background tests builds minutes wait', tab: 'context', view: 'autopilot' },
  { label: 'Keep warm', words: 'cache refresh idle away ttl expire stop after hours', tab: 'context', view: 'cache' },
  { label: 'Ask before a model switch', words: 'cache guard model effort switch protect', tab: 'context', view: 'cache' },
  { label: 'Keep policies stable', words: 'cache system prompt notes stable', tab: 'context', view: 'cache' },
  { label: 'Cold Resume Guard', words: 'cache lapsed resume ask expensive reread warn above', tab: 'context', view: 'cache' },
  { label: 'Record analytics', words: 'history statistics charts retention keep days export delete forget privacy', tab: 'context', view: 'analytics' },
  { label: 'Answer style', words: 'writing tone brief simplified english mission quest output', tab: 'settings', view: 'behavior' },
  { label: 'Frontier Max', words: 'policy engineering senior effort finish verify', tab: 'settings', view: 'behavior' },
  { label: 'Lazy-exit guard', words: 'stop early continue nudge strictness smart check', tab: 'settings', view: 'behavior' },
  { label: 'Release check', words: 'qa test verify before done', tab: 'settings', view: 'behavior' },
  { label: 'Milestones', words: 'progress steps tasks run plan', tab: 'settings', view: 'behavior' },
  { label: 'Profiles', words: 'normal guarded classic frontier low resource release save preset', tab: 'settings', view: 'profiles' },
  { label: 'Modules', words: 'turn off optional performance overhead model calls auxiliary', tab: 'settings', view: 'modules' },
  { label: 'Notifications', words: 'system notify alert away quiet hours sound decision finished limit', tab: 'settings', view: 'notifications' },
  { label: 'Run supervision', words: 'signals stalled failing again loop check rules', tab: 'settings', view: 'modules' },
  { label: 'Status bar', words: 'hud band above prompt compact expanded size hidden', tab: 'settings', view: 'display' },
  { label: 'Live CPU and memory', words: 'machine load readings sampler', tab: 'settings', view: 'display' },
  { label: 'Toasts', words: 'notes messages brief', tab: 'settings', view: 'display' },
  { label: 'Companion (Kit)', words: 'kit creature pixel cat animation', tab: 'settings', view: 'display' },
  { label: 'Reduce motion', words: 'animation accessibility still', tab: 'settings', view: 'display' },
  { label: 'Open at start', words: 'panel startup automatically', tab: 'settings', view: 'display' },
  { label: 'Focus view', words: 'transcript compact tool calls results diffs spinner hide', tab: 'settings', view: 'display' },
  { label: 'Subagents Claude may start', words: 'agents limit block ask teammates parallel', tab: 'agents', view: 'policy' },
  { label: 'Agent models by kind of work', words: 'haiku sonnet opus fable explore research model', tab: 'agents', view: 'policy' },
  { label: 'Advisor', words: 'consult stronger model', tab: 'agents', view: 'policy' },
  { label: 'Services & Ports', words: 'server port localhost preview dev listening duplicate reuse', tab: 'runtime', view: 'services' },
  { label: 'Machine load limit', words: 'cpu ram memory ceiling governor heavy jobs', tab: 'runtime', view: 'machine' },
  { label: 'Skills Claude sees', words: 'skill slash hide light manual off name only description visibility', tab: 'extensions', view: 'skills' },
  { label: 'MCP servers and connectors', words: 'mcp connector server connect hold hide tools account', tab: 'extensions', view: 'servers' },
  { label: 'Plugins and mods', words: 'plugin mod marketplace installed', tab: 'extensions', view: 'plugins' },
  { label: 'Claude Code’s optional tools', words: 'tool web search fetch notebook hide', tab: 'extensions', view: 'tools' },
  { label: 'Capability packs', words: 'pack minimal frontend game research release set of tools', tab: 'extensions', view: 'packs' },
  { label: 'Smart Extensions', words: 'suggest automatic recommend unused hide manual', tab: 'extensions', view: 'overview' },
  { label: 'What agents may use', words: 'agent explore tools servers restrict limit access kind', tab: 'agents', view: 'access' },
  { label: 'Security checks', words: 'scan secrets api keys tokens passwords mask redact refuse block ask warn prompt injection egress tampering off', tab: 'security', view: 'overview' },
  { label: 'Your own security rules', words: 'custom regex pattern word keyword path domain test try', tab: 'security', view: 'rules' },
  { label: 'Security exceptions', words: 'accept ignore false positive finding allow', tab: 'security', view: 'exceptions' },
  { label: 'Security scans', words: 'scan changed files configuration setup release', tab: 'security', view: 'scans' },
  { label: 'Permissions', words: 'guardrails ask deny edits network git push install dangerous commands', tab: 'security', view: 'permissions' },
  { label: 'Decision Inbox', words: 'decisions questions review ask me later', tab: 'run', view: 'ops' },
  { label: 'Watchers and suggestions', words: 'wake park time schedule scout', tab: 'run', view: 'ops' },
  { label: 'Run budget', words: 'cost limit time handoffs dollars', tab: 'run', view: 'ops' },
]

/** The settings whose name or words hold every word typed, the ones named so first. */
export function searchSettings(text: string): SettingEntry[] {
  const wanted = text.toLowerCase().split(/\s+/).filter(Boolean)
  if (wanted.length === 0) return []
  const score = (e: SettingEntry): number => {
    const label = e.label.toLowerCase()
    const all = `${label} ${e.words}`
    return wanted.every(w => all.includes(w)) ? 1 + wanted.filter(w => label.includes(w)).length : 0
  }
  return SETTINGS_INDEX.map(e => ({ e, n: score(e) }))
    .filter(x => x.n > 0)
    .sort((a, b) => b.n - a.n)
    .map(x => x.e)
}
