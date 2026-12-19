/**
 * Names and limits shared across Control Room. Everything here is plain data.
 */

/** The plugin's manifest name; `$.state` contracts are keyed by it. */
export const PLUGIN = 'project-sentinel'

/** The Control Centre pane's id (also its `ui.render` requestId). */
export const PANE_ID = 'control-room'

export const PANE_TITLE = 'Control Room'

/** The slash command the person types: `/control-room`. */
export const COMMAND = 'control-room'

/** A short alias, registered only when no other command already uses it. */
export const SHORT_COMMAND = 'cr'

/** The names of the entries in the plugin's `$.store` (one JSON file per plugin, shared by all sessions). */
export const STORE_ENTRIES = {
  settings: 'settings.v1',
  runsIndex: 'runs.index.v1',
  runCounter: 'runs.counter.v1',
  runPrefix: 'run.v1.',
  /** Quest log: lifetime XP, achievements and the latest awards. */
  quest: 'quest.v1',
  /** The prompt cache: the lifetime learned and Keep warm's verdict on itself. */
  cache: 'cache.v1',
  /** The chats Keep warm paused itself in, at most two (features/keepWarmScope.ts). */
  keepWarm: 'keepwarm.v1',
  /** A fresh install's first-run card (1.7.0): when it was shown, and when the person dismissed it. */
  onboarding: 'onboarding.v1',
  /**
   * Project Sentinel's own /clear in flight (1.8.0): the run, the session it leaves, and the first prompt the fresh
   * context is owed. A runtime that loads after the clear (a reload, a restarted process) adopts the run and
   * delivers that prompt once; the runtime that ran the clear deletes it when it saw the fresh session itself.
   */
  clearInFlight: 'handoff.pending.v1',
  /** Analytics & History (2.0): one record per project, by a fingerprint of its root (features/history.ts). */
  historyPrefix: 'history.p.v1.',
  /** Operational incidents, newest first (features/incidents.ts). */
  incidents: 'incidents.v1',
  /**
   * Tools loaded through ToolSearch and how often the cache was rebuilt after it (features/history.ts ToolLoads). v1 (to 2.1.0)
   * counted a load against the request before the one that carried it whenever Claude Code answered that one after the tool had
   * run, so the rebuilds loads caused read as none: it is no longer read, and is deleted (`formerToolLoads`).
   */
  toolLoads: 'cache.loads.v2',
  formerToolLoads: 'cache.loads.v1',
  /** Changes the person chose to apply at the next fresh context (features/cacheChange.ts). */
  staged: 'settings.staged.v1',
  /** A project's extension choices: what is hidden, kept to its name, pinned (features/extensions.ts). */
  extensionsPrefix: 'ext.p.v1.',
  /** Security's findings, masked (features/security/findings.ts). */
  findings: 'security.findings.v1',
} as const

/** The handoff file Context Autopilot asks Claude to create or update. */
export const DEFAULT_HANDOFF_FILE = 'NEXT_SESSION_PROMPT.md'

export const LIMITS = {
  /** Recent tool calls kept for the Activity tab. */
  activityItems: 300,
  /** Files tracked in the Changes tab. */
  changedFiles: 200,
  /** Hunk text kept per changed file (Code elements cap at 10 000 chars). */
  hunkChars: 6000,
  /** Runs kept in the Session Chain history. */
  runsKept: 30,
  /** Sessions kept per run. */
  sessionsPerRun: 60,
  /** Custom profiles a person may save. */
  customProfiles: 12,
  /** Debounce for settings and run writes to `$.store`. */
  persistDebounceMs: 1500,
  /** Coalescing window for view-model publication. */
  publishCoalesceMs: 120,
  /** How often Activity's running times refresh while a tool call runs. */
  runningTickMs: 5000,
  /** Minimum gap between two resource pressure notices sent to Claude. */
  pressureNoticeGapMs: 45_000,
  /** How long a sample may be stale before monitoring reads as unavailable. */
  sampleStaleMs: 30_000,
  /** Delay between the handoff turn ending and the automatic /clear. */
  clearDelayMs: 1200,
  /** How long the handoff waits for its /compact command's compaction (a long context takes a while) before it gives up. */
  compactByCommandMs: 10 * 60_000,
  /**
   * How long Control Room waits for the fresh session after its /clear
   * resolves. The interactive terminal finishes the reset after the command
   * returns; the Desktop host protocol before it.
   */
  clearSettleMs: 15_000,
  /** Characters of the person's request and Claude's answer the guard reads. */
  guardTextChars: 6000,
  /** Model classification timeout for the guard. */
  classifyTimeoutMs: 12_000,
  /** From this much warm cached context, a model switch the person makes is confirmed first. */
  guardSwitchTokens: 100_000,
  /** From this much written again, a rebuild's evidence is gathered and kept as an incident. */
  incidentTokens: 20_000,
  /** The counts of Analytics wait at most this long for a write while requests go (a turn's end writes them at once). */
  historyFlushMs: 20_000,
  /** What Analytics & History may hold in the store in all, in characters (the engine allows 4 MiB for the whole plugin). */
  historyBudget: 1_200_000,
} as const

/** The plugin's version, as in its manifest (kept in step on release). */
export const VERSION = '2.1.0'

/** Version floor this release was verified on (Desktop 2.1.289, CLI 2.1.292). */
export const MIN_ENGINE = '2.1.289'
