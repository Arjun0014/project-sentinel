// Control Room's type contract: the settings schema and every view model the
// plugin keeps in `$.state` for its render sites. Self-contained by design
// (no imports); the hooks module imports these types from '../types'.

// ---------------------------------------------------------------------------
// Settings

/** Default leaves the call to Claude Code; Ask always asks the person first; Deny never runs it. */
export type PermissionState = 'default' | 'ask' | 'deny'

export type PermissionCategory =
  | 'install'
  | 'network'
  | 'download'
  | 'edit'
  | 'editOutside'
  | 'delete'
  | 'commit'
  | 'push'
  | 'gitDestructive'
  | 'deploy'
  | 'dangerous'

export type ModelAlias = 'session' | 'haiku' | 'sonnet' | 'opus' | 'fable'
/** The kinds of work the Agent Model Policy tells apart (features/agentModels.ts). */
export type AgentCategory = 'explore' | 'research' | 'planning' | 'implementation' | 'debugging' | 'review' | 'security' | 'general'
/** A category's model: the agent's own (`agent`), the main conversation's (`session`), or an alias Claude Code takes at a spawn. */
export type AgentModelChoice = 'agent' | 'session' | 'haiku' | 'sonnet' | 'opus' | 'fable'
export type ResourceLevel = 'off' | 'low' | 'medium' | 'high' | 'custom'
export type ResourceEnforcement = 'inform' | 'limit' | 'strict'
export type SubagentMode = 'unrestricted' | 'block' | 'ask' | 'limit'
export type GuardStrictness = 'lenient' | 'standard' | 'strict'
export type ContinuationMethod = 'clear' | 'compact' | 'manual'
export type HudPlacement = 'band' | 'status' | 'both' | 'off'

/** Claude Desktop's finish (2.1): Obsidian Glass, the default since 2.1.1, Sentinel Glass, the look as it was, or one of three more. Colors and light only. */
export type DesktopTheme = 'glass' | 'obsidian' | 'frosted' | 'graphite' | 'darkFrost'
/** The status bar's size: one line, its usual rows, or with the milestone, the checks and what runs as well. */
export type HudSize = 'compact' | 'standard' | 'expanded'

/** The optional parts (core/modules.ts). */
export type ModuleId = 'analytics' | 'security' | 'services' | 'load' | 'supervisor' | 'auxiliary' | 'watchers' | 'decisions' | 'notify' | 'companion'

/** What may raise a system notification: each only when it matters and nobody is looking. */
export type NotifyEvent = 'decision' | 'handoff' | 'budget' | 'finding' | 'watcher' | 'done' | 'usage'

// Security (features/security)
export type SecurityCategory = 'secrets' | 'personal' | 'commands' | 'downloads' | 'tampering' | 'egress' | 'injection' | 'code' | 'custom'
/** Monitor records; Warn also tells the person; Ask holds the call for them; Redact masks what Claude reads; Block refuses the call. */
export type SecurityAction = 'off' | 'monitor' | 'warn' | 'ask' | 'redact' | 'block'
export type SecuritySeverity = 'low' | 'medium' | 'high' | 'critical'

export type CustomSecurityRule = {
  id: string
  name: string
  kind: 'regex' | 'keyword' | 'path' | 'domain'
  pattern: string
  severity: SecuritySeverity
  action: SecurityAction
  /** The project it applies to (a fingerprint), or null for every project. */
  project: string | null
  enabled: boolean
}

/** A finding the person accepted: one rule, for one value (its fingerprint), path or domain, or everywhere in a project. */
export type SecurityException = { id: string; rule: string; match: string | null; project: string | null; reason: string; at: number }

export type SecuritySettings = {
  enabled: boolean
  actions: Record<SecurityCategory, SecurityAction>
  rules: CustomSecurityRule[]
  exceptions: SecurityException[]
}

// Extensions (features/extensions.ts)
export type SmartMode = 'manual' | 'suggest' | 'auto'

/** What Claude has access to, by name: apart from a profile, which is how it works. Only ever narrows what is installed and allowed. */
export type CapabilityPack = {
  id: string
  name: string
  tagline: string
  /** Extensions kept, by id ("mcp:github", "skill:review", "tool:WebSearch"); what is not named is left as it is. */
  keep: string[]
  hide: string[]
}
/**
 * How Claude writes to the person: Claude Code's own way, bottom line first,
 * Simplified Technical English (after ASD-STE100's writing rules), mission-control
 * status calls, or a quest log with XP for verified progress.
 */
export type AnswerStyle = 'standard' | 'brief' | 'ste' | 'mission' | 'quest'

export type ControlRoomSettings = {
  version: 1
  /**
   * Which version's defaults these settings were written under: 1 (or absent) before 1.7.0, 2 from 1.7.0, 3 from
   * 1.8.0, 4 from 2.0. An older one is brought forward once, at its load (core/migrations.ts).
   */
  defaults: number
  profile: string
  autopilot: {
    enabled: boolean
    thresholdMode: 'tokens' | 'percent'
    thresholdTokens: number
    thresholdPercent: number
    continuation: ContinuationMethod
    /** A clear that fails compacts instead. Off unless the person turns it on: the handoff then waits for them. */
    fallbackToCompact: boolean
    handoffFile: string
    autoContinue: boolean
    /**
     * How long a written handoff waits for finite background work (a test run, a build, a render)
     * before it goes on and leaves that work running for the fresh context, which Claude Code hands
     * its result to. 0: never waits. Servers and watchers are never waited for.
     */
    waitMinutes: number
  }
  /** Frontier Max: its engineering policy, nothing else. The model and the effort are the person's, in Claude Code. */
  frontier: { enabled: boolean }
  qa: { enabled: boolean }
  guard: { enabled: boolean; strictness: GuardStrictness; maxPerTurn: number; maxPerSession: number; modelCheck: boolean }
  /**
   * The Agent Model Policy (1.8.0; replaces the Model router, whose main-conversation routing was removed): a
   * subagent's model by its kind of work, with per-agent-type overrides. Never the main conversation's model.
   */
  agentModels: { enabled: boolean; overrides: { type: string; model: AgentModelChoice }[] } & Record<AgentCategory, AgentModelChoice>
  subagents: { mode: SubagentMode; limit: number; countTeammates: boolean }
  focus: { enabled: boolean; tools: 'compact' | 'hidden'; results: boolean; diffs: boolean; spinner: boolean }
  resources: { level: ResourceLevel; cpu: number; ram: number; intervalSec: number; enforcement: ResourceEnforcement }
  permissions: Record<PermissionCategory, PermissionState>
  /**
   * `milestones`: where Claude Code offers no task list of its own, give Claude Control Room's
   * milestones tool and ask it to keep the run's milestones, so run progress has something to count.
   */
  progress: { milestones: boolean }
  /** How Claude writes its messages to the person (never code, files or commit messages). */
  answers: { style: AnswerStyle }
  /**
   * The prompt cache. `keepWarm`: refresh it before it lapses while the person is away (a fork of
   * the last request), for at most `maxIdleMinutes` of idle time and only from `minTokens` of
   * context. `guardModelSwitch`: ask before a model switch forfeits a large warm cache.
   * `stablePolicies`: while the cache is warm, keep Control Room's system-prompt section as it was
   * and tell Claude of setting changes as notes.
   */
  cache: {
    keepWarm: boolean
    maxIdleMinutes: number
    minTokens: number
    guardModelSwitch: boolean
    stablePolicies: boolean
    /** Cold Resume Guard: ask before a message re-reads a large context whose prompt cache has surely lapsed. */
    coldResume: boolean
    /** The context, in tokens, from which a cold resume is asked about first. */
    coldResumeTokens: number
  }
  /**
   * The orchestration layer (Activity → Operations). `decisions`: offer Claude the
   * `decision_request` tool, so a non-urgent choice waits in Needs review instead of
   * interrupting. `watchers`: parking the run until a time. `scout`: after a turn, suggest a
   * watcher when Claude evidently waits for a future result (or arm one for an explicit wait).
   */
  ops: { decisions: boolean; watchers: boolean; scout: WatcherScout }
  /**
   * Analytics & History (2.0): counts of what happens, kept on this machine for `keepDays`. Off, nothing is counted or
   * stored; incidents (a costly cache rebuild, a failed handoff) are always kept. Never part of a profile.
   */
  analytics: { enabled: boolean; keepDays: number }
  /** Runtime (2.0). `services`: look at this machine's listening ports at a server's start, a handoff, or when Runtime is opened. */
  runtime: { services: boolean }
  /** Run supervision (2.0): rules over what happened (`signals`), and whether the two existing small-model checks may run, at most `perRun` times. */
  supervisor: { signals: boolean; calls: 'off' | 'essential'; perRun: number }
  /** System notifications for what needs the person, by kind; quiet between two local hours when set. */
  notify: { enabled: boolean; events: Record<NotifyEvent, boolean>; quietFrom: number | null; quietTo: number | null }
  /** Sentinel Security (2.0), off unless turned on. */
  security: SecuritySettings
  /** Extensions (2.0): whether Project Sentinel recommends what to load, and the person's own capability packs. */
  extensions: { smart: SmartMode; packs: CapabilityPack[] }
  /**
   * `liveLoad`: machine-wide CPU and memory in the status bar (runs the sampler). `companion`: the
   * pixel companion on the status bar. `reducedMotion`: still drawings instead of animation. `desktopTheme`: Claude Desktop's
   * finish (2.1), its look only, outside every profile.
   */
  ui: { hud: HudPlacement; hudSize: HudSize; toasts: boolean; openOnStart: boolean; liveLoad: boolean; companion: boolean; reducedMotion: boolean; desktopTheme: DesktopTheme }
  customProfiles: ControlRoomCustomProfile[]
}

/** Watcher suggestions after a turn: none, suggest one, or arm one when the wait is explicit. */
export type WatcherScout = 'off' | 'suggest' | 'auto'

export type ControlRoomSystems = Pick<
  ControlRoomSettings,
  'autopilot' | 'frontier' | 'qa' | 'guard' | 'agentModels' | 'subagents' | 'focus' | 'resources' | 'permissions' | 'progress' | 'answers' | 'cache' | 'ops'
>

export type ControlRoomCustomProfile = { id: string; name: string; createdAt: number; systems: ControlRoomSystems }

// ---------------------------------------------------------------------------
// View models

export type Tone = 'normal' | 'muted' | 'good' | 'warn' | 'bad' | 'accent' | 'info'

/**
 * What the run is doing now, as the status bar's headline says it: working on a milestone,
 * thinking, running a check, waiting for the person or for a result that will come by itself (a
 * background job, a scheduled wake-up), blocked, handing off, the last turn's outcome, or the
 * whole plan done.
 */
export type HudState =
  | 'ready'
  | 'idle'
  | 'thinking'
  | 'working'
  | 'validating'
  | 'waitingUser'
  | 'waitingExternal'
  | 'blocked'
  | 'handoff'
  | 'done'
  | 'complete'
  | 'failing'
  /** Parked by a watcher until it wakes the run. */
  | 'sleeping'

export type HudHeadline = {
  state: HudState
  /** The words: what Claude is doing, or what the run waits for ("Rewriting the cache scheduler"). */
  text: string
  /** Quiet context after them: where in the plan, how long ("step 3 of 8 · 2m 14s"). */
  detail: string | null
  tone: Tone
}

/** One stop on the work track: done, the one under way, being verified, waiting or blocked, to come. */
export type TrackStop = 'done' | 'now' | 'verify' | 'held' | 'open'

/** Something that needs a look, as a chip at the status bar's right ("Tests failing", "RAM 92%"); `opens` makes it a control that opens the place it is about. */
export type HudChip = { key: string; text: string; tone: Tone; opens?: 'ops' | 'agents' | 'incident' | 'activity' | 'machine' | 'cache'; ref?: string }

export type HudModel = {
  isVisible: boolean
  size: HudSize
  /** Claude Desktop's finish (2.1): carried here so the status bar is drawn again the moment it changes. */
  finish?: DesktopTheme
  /** The status bar's first line: what is happening, in words. */
  headline: HudHeadline
  /** What needs a look, most pressing first; empty when all is calm. */
  chips: HudChip[]
  isPaneOpen: boolean
  /** The readings pressed an odd number of times ("ctx", "machine"): their buttons have their other key (ui/desk/bar.tsx `readingKey`). */
  pressed: string[]
  /**
   * This context's size. `isProvisional`: not yet proven by a request of this context (after a reload: the last
   * figure seen, drawn with a "~" until this context's own reading arrives; never acted on by Autopilot).
   */
  ctx: { tokens: number | null; window: number | null; pct: number | null; threshold: number | null; tone: Tone; isProvisional: boolean }
  cost: { usd: number | null; runUsd: number | null; isRunPartial: boolean }
  /** The applied profile; `isModified` when settings changed since it was applied. */
  profile: { id: string; name: string; isModified: boolean }
  frontier: { isOn: boolean }
  /** `text` is the plain-language state ("Hands off at 70%", "Writing the handoff"). */
  autopilot: { isOn: boolean; state: string; text: string; tone: Tone }
  /** Live machine-wide readings while the sampler runs (status bar, governor); null otherwise. */
  load: { cpu: number | null; ram: number | null; cpuTone: Tone; ramTone: Tone; cpuSeries: number[]; ramSeries: number[] } | null
  agents: { running: number; limit: number | null; mode: string }
  guard: { isOn: boolean; continued: number }
  session: { run: number | null; index: number; handoffs: number }
  /**
   * A line of its own above the headline, with its actions, for what needs the person now: a
   * handoff, the machine, a watcher due on a run that changed (or whose fresh wake is not safe), a
   * watcher suggestion, the run's budget, a message the Cold Resume Guard held back.
   */
  alert: HudAlert | null
  /** The orchestration layer at a glance (Activity → Operations); null while it holds nothing. */
  ops: HudOps | null
  /** Run progress from Claude's own task list (milestones done of total), one stop per milestone; null until it keeps one. */
  work: { done: number; total: number; current: string | null; track: TrackStop[] } | null
  /** What Claude is doing right now, while a turn runs. */
  now: { text: string; source: 'plan' | 'tool' | 'thinking' } | null
  /** The milestone after the one under way; the expanded status bar names it. */
  next: string | null
  /** Checks whose latest run failed ("Tests"). */
  failing: string[]
  /** This turn's calls that still need a look: unresolved failures and refusals. */
  attention: number
  /**
   * The status bar's top line: what Claude is doing while a turn runs, or what
   * the last turn did once it ends; null before the first turn of a context.
   */
  activity: HudActivity | null
  /** The latest run of each kind of check in this context, strongest first ("Tests" passed). */
  checks: { label: string; status: ValidationStatus }[]
  /** Quest log only: the level and XP earned from verified progress; null otherwise. */
  quest: QuestHud | null
  /** The prompt cache at a glance; null before the first request of a context. */
  cache: HudCache | null
  /** Incidents of this project not seen to yet (a costly cache rebuild, a failed handoff), wherever in the run they happened. */
  incidents: { open: number; latest: { id: string; title: string; at: number; severity: 'info' | 'warn' | 'critical' } | null }
  /** The run's objective, for the top line before the first turn of a context; null when none is known. */
  objective: string | null
  /** Whether Desktop may animate (the current milestone's pulse); off under reduced motion. */
  isAnimated: boolean
  /** The companion's animation for what Claude is doing now; null while it is off. */
  companion: CompanionView | null
  /** The project's Git state in a line ("main · 3 uncommitted"), read in the terminal only; null elsewhere or outside a repository. */
  git: string | null
  /**
   * The agent band above the status bar, only while subagents run: a line per agent (what it is doing,
   * for how long, its own plan's count when it keeps one), or past three one line counting them by what
   * they do. Null when none runs: the band is gone.
   */
  agentBand: { lines: { id: string; name: string; status: string; doing: string; elapsedMs: number | null; plan: string | null; model: string | null }[]; summary: string | null } | null
  /**
   * The plan's usage windows as Claude Code reports them (`$.session.usage().rateLimits`): the status
   * bar's 5H reading, in place of the run's cost (which Overview, Context → Run and the Run Budget keep).
   */
  plan: PlanUsageModel
}

/**
 * The plan's five-hour window now (features/planUsage.ts). `pending`: no reading yet (before the first
 * response); `absent`: responses came with no five-hour window (an API key); `reset`: the window's reset
 * time passed and no response has read the new one; `limited`: a request was refused on the rate limit,
 * or the window reads 100% (`window` says which was full, null when none read so).
 */
export type PlanFiveHour =
  | { kind: 'pending' }
  | { kind: 'absent' }
  | { kind: 'reading'; percent: number; resetsAt: number | null; leftMs: number | null; isHigh: boolean }
  | { kind: 'reset'; at: number }
  | { kind: 'limited'; window: 'five_hour' | 'seven_day' | null; percent: number | null; resetsAt: number | null; leftMs: number | null }

export type PlanUsageModel = {
  five: PlanFiveHour
  /** Every window read (5-hour, 7-day), for Context → Run and /cr status. */
  windows: { key: 'five_hour' | 'seven_day'; name: string; percent: number | null; resetsAt: number | null; leftMs: number | null; isReset: boolean }[]
}

/**
 * `waiting`: a written handoff waits for background work (the Handoff Supervisor's ways out). `stuck`:
 * a handoff step that has not moved on (the supervisor found it stalled).
 */
export type HudAlertKind = 'pending' | 'awaiting' | 'waiting' | 'stuck' | 'load' | 'watcher' | 'suggest' | 'budget' | 'held' | 'loop' | 'window' | 'change'

export type HudAlert = {
  kind: HudAlertKind
  text: string
  tone: Tone
  /** What the line's buttons act on: a watcher's id, the suggestion's. */
  ref?: string
  /** A due watcher whose fresh wake is safe now (not Keep warm, the resume state healthy): Start fresh is offered. */
  canFresh?: boolean
  /** The suggestion carries a time of its own: Create watcher arms it there. */
  hasTime?: boolean
  /** A waiting handoff: Stop & hand off is offered (work it waits for runs), Keep waiting too once it is stalled. */
  canStop?: boolean
  canKeep?: boolean
  /** A stuck step: what the supervisor offers (features/supervisor.ts SupervisorAction). */
  offers?: string[]
  /** Waiting for the person after notes Project Sentinel could not verify: Start fresh anyway (asked) is offered. */
  canForce?: boolean
}

/** The orchestration layer as the status bar and Overview show it: counts, and the watcher that holds the run. */
export type HudOps = {
  /** Decisions waiting for the person, and a message held back. */
  review: number
  /** Of those, the decisions that block the run's current milestone. */
  blocking: number
  /** Queued items not yet delivered, and those due now. */
  queued: number
  due: number
  /** The armed watcher that wakes first; null with none. */
  watcher: {
    id: string
    label: string
    wakeAt: number
    /** Its time in words ("14:00", "tomorrow 09:00") and the countdown ("1h 42m"), as published (each minute). */
    at: string
    left: string
    /** What it waits for ("port 3000 is up"), when it is not its time: that is then the latest. */
    event: string | null
    isHeldWarm: boolean
    mode: 'warm' | 'fresh' | null
    status: string
    /** Why it waits for the person, when it does. */
    needs: string | null
  } | null
  /** The first decision that blocks the run, for the headline. */
  blockingQuestion: string | null
  watchers: number
  /** The run is parked by that watcher: no turn runs, and it will wake the run. */
  isSleeping: boolean
  /** Agents running now, as Claude Code lists them. */
  agents: number
  /** The run budget's state, when one is set. */
  budget: { text: string; tone: Tone; isReached: boolean } | null
}

/** What Kit, the optional companion, is doing: one of fifteen moods, from what the run is doing. */
export type KitMood =
  | 'idle'
  | 'think'
  | 'work'
  | 'search'
  | 'test'
  | 'celebrate'
  | 'worried'
  | 'waiting'
  | 'handoff'
  | 'wake'
  | 'sleepy'
  | 'dim'
  | 'sleep'
  | 'tend'
  | 'tired'

/**
 * Kit as the hooks module hands it to its surface module (hooks/kit.client.tsx): the mood,
 * what it is doing in words, the calm switches, whether a turn is running, the local hour
 * (night-time yawns), the context it belongs to (it walks in once per fresh context), and
 * one-shot signals as values the module compares with what it last saw: milestones done, a
 * green finish, failures, a Keep warm refresh. Plain data: everything Kit does between two
 * redraws of the status bar happens in the module, on the surface's own clock.
 */
export type CompanionView = {
  mood: KitMood
  caption: string
  isReduced: boolean
  /** The machine is busy: two frames a second at most, and no walking. */
  isBusy: boolean
  /** The machine is at its limit: one still pose. */
  isStrained: boolean
  isWorking: boolean
  hour: number
  /** When this context began (system clock), its identity for Kit; null before the first. */
  contextStartedAt: number | null
  /** The context began less than a minute ago: a Kit drawn now walks in from the left. */
  isFresh: boolean
  /** Milestones done in the run. */
  done: number
  /** When the last turn finished green; null when it did not. */
  greenAt: number | null
  /** Checks that failed in this context. */
  fails: number
  /** When Keep warm last refreshed the cache; null before it has. */
  refreshAt: number | null
}

export type CacheWarmth = 'none' | 'warm' | 'cold' | 'unknown'

export type HudCache = {
  warmth: CacheWarmth
  ttl: '5m' | '1h' | null
  /** Derived: the last request's time plus the TTL. */
  expiresAt: number | null
  /** Time left when published (republished each minute while it counts down), and as a share of the TTL. */
  leftMs: number | null
  fraction: number | null
  /** What the status bar says beside the clock, the cache's state alone: "52m", "warm", "cold", "lapsed?". */
  text: string
  /** Quiet while warm; amber near the expiry with no refresh coming. */
  tone: Tone
  cachedTokens: number
  keepWarm: boolean
  nextRefreshAt: number | null
  /**
   * A costly miss in the last few minutes that was not an expected rebuild: a chip of the status bar's top line (until its
   * incident says it) and a line of the reading's card, never the reading itself.
   */
  recentMiss: { label: string; recached: number; severity: 'info' | 'warn'; at: number } | null
  /**
   * Whether the status bar shows it: while the person is away and the cache is worth keeping (its time left, or that it
   * lapsed); never while Claude works.
   */
  isShown: boolean
  /** A turn is running: its requests keep the cache warm, so its time left is not worth a reading. */
  isInUse: boolean
  /**
   * While a watcher parks the run, what becomes of the cache, said instead of its time left: "held
   * warm" (to the wake) or "no keep-alive" (a fresh wake), with a shorter word for a narrow bar.
   */
  parked?: { text: string; short: string }
}

export type CacheMissView = {
  at: number
  cause: string
  label: string
  kind: 'preventable' | 'lifecycle' | 'unavoidable'
  severity: 'info' | 'warn'
  /** Proven: the engine or the request itself shows the cause. Likely: a change seen that usually rebuilds. Unknown: nothing seen. */
  certainty: 'proven' | 'likely' | 'unknown'
  recached: number
  /** What the request read from the cache, of the prompt the one before it sent (`prefix`). */
  read: number
  prefix: number
  /** It read part of the prompt: something changed part-way through the conversation, not at its start. */
  isPartial: boolean
  detail: string
  advice: string
  isRefresh: boolean
  /** What the evidence said of it, once gathered (a rebuild large enough to be an incident), and that incident. */
  verdict: RebuildVerdictView | null
  incidentId: string | null
}

/** One Keep warm refresh, from the fork to the conversation's next request (features/cache.ts RefreshRecord). */
export type RefreshView = {
  at: number
  /** The fork read the conversation's prompt from the cache. */
  isHit: boolean
  read: number
  written: number
  input: number
  status: 'sent' | 'hit' | 'missed' | 'awaiting' | 'verified' | 'consistent' | 'partial' | 'failed' | 'untested' | 'renewed'
  oldExpiry: number | null
  newExpiry: number | null
  /** The conversation's next request, and how much of the reusable prompt it read (null in a record from before 2.1). */
  main: { at: number; read: number; written: number; phase: 'before-old-expiry' | 'after-old-expiry' | 'after-new-expiry'; changed: string[]; coverage?: 'full' | 'partial' | 'none' | null } | null
  note: string | null
  /** What the fork could read: the conversation's cached prompt without the last request's uncached tail. */
  reusable?: number
  /** How much of it the fork read: `full` to a few hundred tokens, `partial`, or `none` (at most the system prompt and tools). */
  coverage?: 'full' | 'partial' | 'none' | null
  /** When the fork's answer came. */
  answeredAt?: number | null
  /** Claude Code's own expiry once the fork was answered (`promptCache.expiresAt`); null where it gave none. */
  nativeExpiry?: number | null
}

/** Keep warm's timing (features/cache.ts keepWarmTiming). */
export type KeepWarmTimingView = {
  phase: 'off' | 'ready' | 'idle' | 'stopped'
  headline: string
  requestedMs: number
  effectiveMs: number
  capWhy: string | null
  idleSince: number | null
  idleForMs: number | null
  stopsAt: number | null
  leftMs: number | null
  hold: { until: number; label: string | null } | null
  nextRefreshAt: number | null
  noRefreshWhy: string | null
  ttl: '5m' | '1h' | null
  ttlSource: string | null
  expiresAt: number | null
  refreshes: number
  lastRefresh: { at: number; status: string } | null
}

/** The prompt cache in full, for Context: derived figures are named as such where they are drawn. */
export type CacheView = {
  warmth: CacheWarmth
  ttl: '5m' | '1h' | null
  ttlSource: 'engine' | 'config' | 'observed' | 'probe' | 'stored' | 'plan' | null
  expiresAt: number | null
  /** The last use of the cache: the conversation's last request, or a Keep warm refresh after it. */
  lastRequestAt: number | null
  /** The conversation's own last request, and when its cache lapses without a refresh: the clock Claude Code's miss causes keep (2.1). */
  mainRequestAt?: number | null
  mainExpiresAt?: number | null
  cachedTokens: number
  requests: number
  hitRatio: number | null
  read: number
  written: number
  model: string | null
  keepWarm: {
    isOn: boolean
    nextAt: number | null
    isProbe: boolean
    reason: string | null
    refreshes: number
    lastAt: number | null
    lastRead: number | null
    lastHit: boolean | null
    verified: 'unknown' | 'yes' | 'no'
    maxIdleMinutes: number
    isRefreshing: boolean
    error: string | null
    /**
     * The conversation's check of the newest refresh: awaiting its next request; verified (it read
     * the cache after the expiry the refresh replaced); consistent (it came back before that expiry
     * and read it); failed (it rebuilt before the refreshed expiry with nothing changed); untested
     * (something changed, or it came back after the refreshed expiry too); none (no refresh to check).
     */
    main: 'none' | 'awaiting' | 'verified' | 'consistent' | 'partial' | 'failed' | 'untested'
    /** Why Keep warm paused itself in this context; null while it runs. */
    pausedReason: string | null
    /**
     * The pause this context was begun with (features/keepWarmScope.ts): `here`, this chat's own from before a reload; `repeated`, two
     * chats in a row: both still hold. `elsewhere`, one other chat's: this one started afresh. Null where there was none.
     */
    carried?: { kind: 'here' | 'elsewhere' | 'repeated'; at: number | null; reason: string | null } | null
    /** The latest refreshes, newest first. */
    log: RefreshView[]
    /** Keep warm's two clocks: the idle allowance (from the last turn's end, never reset by a refresh) and the cache's lifetime. */
    timing: KeepWarmTimingView
  }
  misses: CacheMissView[]
  policies: { isStable: boolean; isHolding: boolean }
  guardModelSwitch: boolean
  /**
   * Claude Code's own reading (2.1.333), beside the figures derived here; null where it gives none. `agrees`: both say
   * warm, or both say not; null while ours is not known. A warm reading is not a promise that the next request hits.
   */
  native: { at: number; isWarm: boolean; expiresAt: number | null; ttl: '5m' | '1h' | null; recacheTokens: number | null; causes: string[]; agrees: boolean | null } | null
}

export type ValidationStatus = 'passed' | 'failed' | 'running' | 'blocked' | 'background' | 'stopped'

export type HudActivity = {
  state: 'working' | 'done'
  /** Working: what Claude is doing. Done: the last turn in counted words ("Changed 4 files · tests passing"). */
  text: string
  source: 'plan' | 'tool' | 'thinking' | 'summary'
  /** The milestone under way and where it sits in the plan ("2 of 5"). */
  milestone: { subject: string; index: number; total: number } | null
  /** Working: how long the longest running call has run, once it passes 20 s; null otherwise. */
  runningMs: number | null
  /** Done: how long the turn took. */
  durationMs: number | null
}

export type QuestHud = { level: number; xp: number; intoLevel: number; levelSpan: number; runXp: number }

/** The panel's eight sections (ui/nav.ts names their views). */
export type TabId = 'dashboard' | 'run' | 'context' | 'agents' | 'runtime' | 'security' | 'extensions' | 'settings'

export type AutopilotView = {
  state: string
  note: string
  threshold: number | null
  isClamped: boolean
  autoCompactAt: number | null
  tokens: number | null
  window: number | null
  handoffPath: string
  lastError: string | null
  completed: number
  canHandoff: boolean
  /** Start fresh context is offered: a handoff waiting for the person, or one whose end went unseen (the press checks the notes first). */
  canFresh: boolean
  canSnooze: boolean
  /**
   * While a written handoff waits for background work: each task Claude Code reports still running,
   * with its class (`persistent` never holds the handoff) in words, and why it was classed so.
   */
  background: { id: string; description: string; class: 'persistent' | 'finite' | 'agent' | 'unknown'; classWords: string; why: string | null; by: string | null; isBlocking: boolean }[]
  /** While a handoff is under way: the Handoff Supervisor's latest look; null otherwise. */
  supervisor: SupervisorView | null
  /** While it waits: how much longer at most (then it goes on and leaves the work running), and whether the person said not to wait. */
  waitLeftMs: number | null
  skipWait: boolean
  waitMinutes: number
}

/** The Handoff Supervisor's look at a handoff under way (features/supervisor.ts Diagnosis). */
export type SupervisorView = {
  status: 'idle' | 'moving' | 'waiting' | 'stalled' | 'needs-you'
  phase: string
  forMs: number
  blocker: { kind: string; text: string } | null
  /** While a handoff waits: how long until it goes on by itself (measured on the engine's clock when published). */
  goesOnInMs: number | null
  actions: string[]
  /** What Project Sentinel does next by itself, in words; null when nothing. */
  next: string | null
  /** The notes as the canonical verdict last found them, in words; null before a look. */
  notes: string | null
}

export type SystemId = 'autopilot' | 'frontier' | 'qa' | 'guard' | 'agentModels' | 'subagents' | 'load' | 'focus' | 'answers'

export type StatusView = { text: string; tone: Tone }

export type AgentView = { id: string; type: string; description: string; status: string }

/** A change of settings that may rewrite a large warm cache (app/changes.ts): each setting, and what it does to the cache. */
export type ChangeItemView = { path: string; label: string; from: string; to: string; impact: 'none' | 'held' | 'potential' | 'confirmed'; why: string }

export type ChangeView = {
  /** Shown and not chosen on yet: at the next fresh context, now, or not at all. */
  asking: { what: string; cost: string; items: ChangeItemView[]; tokens: number } | null
  /** Waiting for the next fresh context. */
  staged: { what: string; items: ChangeItemView[]; at: number } | null
  /** What this context's start applied, and what did not take. */
  last: { at: number; applied: string[]; failed: string[] } | null
}

/** What the running Claude Code can draw beyond the oldest one supported (a prop it does not know voids the whole drawing). */
export type DrawCaps = {
  /** `Text` sizes and weights, named spacing (2.1.299). */
  type: boolean
  /** A `Button` that holds a block of elements, pressed anywhere on it (2.1.337). */
  card: boolean
}

export type PaneModel = {
  tab: TabId
  /** The section's view that is open (ui/nav.ts). */
  view: string
  /** What waits for a look in a section, as its count in the navigation. */
  badges: Partial<Record<TabId, number>>
  profile: { id: string; name: string; isModified: boolean }
  /** Settings: the words searched for, and the profile whose changes are shown before it is applied. */
  search: string
  preview: string | null
  change: ChangeView
  /** Setup lists every change from the profile, not only the most telling few. */
  showAllChanges: boolean
  /** The expandable picker that is open, by key (terminal and mobile draw choices in place). */
  openPicker: string | null
  /** Each system in plain words, as the HUD, the status line and /cr status say it. */
  status: Record<SystemId, StatusView>
  settings: ControlRoomSettings
  profileLabel: string
  runLabel: string
  engine: { version: string | null; isSupported: boolean }
  /** What became of the last system notification, in words; null before one. */
  notified: string | null
  surfaces: string[]
  autopilot: AutopilotView
  agents: { running: AgentView[]; spawned: number; denied: number; asked: number }
  /**
   * Models in this session: the main conversation's (never switched by Project Sentinel), the Agent Model Policy's
   * latest decisions, the ids Claude Code reported answering by family, and families it refused.
   */
  models: {
    /** The main conversation's model as Claude Code reports it ('' before it said). */
    session: string
    decisions: { at: number; agent: string; why: string; model: string | null }[]
    resolved: { alias: string; id: string }[]
    unavailable: string[]
    /** The model / effort guard's latest word ("before the request: effort high → low on …"), or null. */
    guard: { at: number; line: string } | null
    /** Claude Code's advisor (features/advisor.ts): offered models, the setting, its use in this context. */
    advisor: {
      /** Models offered here; null when Claude Code offers no advisor in this session. */
      available: string[] | null
      /** True when Claude Code named them; false: the documented ones, which Claude Code may not all offer this account. */
      isConfirmed: boolean
      configured: string | null
      line: string
      /** Whether the configured advisor pairs with the main model, in words; null when it cannot be told. */
      pairing: { isPaired: boolean; text: string } | null
      uses: number
      agentUses: number
      lastSet: { at: number; to: string; outcome: 'applied' | 'not-applied' | 'failed'; detail: string } | null
    }
  }
  guard: { turn: number; session: number; last: { verdict: string; score: number; reasons: string[]; at: number } | null; isActive: boolean; reason: string | null }
  /** `effort`: the one Claude Code sent the latest request with (read only); null before one, or on a model that takes none. */
  frontier: { effort: string | null; isComposeReached: boolean | null; delivery: FrontierDeliveryView }
  notes: string[]
  /** Categories whose saved Allow now reads as Default (Allow was removed in 1.4.0): Guardrails says so in this session. */
  allowRemoved: string[]
  savedAt: number | null
  /** Where run progress comes from: Claude Code's own task list, Control Room's milestones tool, or nothing. */
  planSource: 'tasks' | 'milestones' | 'none'
  /** The person's own Claude Code output style when one is chosen; it takes precedence over the answer style. */
  nativeOutputStyle: string | null
  cache: CacheView
  /**
   * A fresh install's first-run card (1.7.0), until the person dismisses it: what is on out of the box, in the
   * words the live settings give (the handoff point, Frontier Max's effort); null otherwise.
   */
  firstRun: { autopilot: string | null; frontier: string | null; guardrails: string } | null
  /** The run's latest handoff: what it left (health) and what the fresh context picked up (continuity); null before any. */
  handoff: HandoffView | null
}

/**
 * The panel reads what it draws and no more, so a page stays still while figures it does not show change. `PaneShell`:
 * where the person is and the settings; it changes when they do something. `LiveModel`: what a request may change.
 * `GlanceModel`: the status bar's figures, calmer (times by the minute, the machine's load a few times a minute).
 */
export type PaneShell = Omit<PaneModel, LiveKey>
export type LiveKey = 'autopilot' | 'cache' | 'handoff' | 'agents' | 'models' | 'guard' | 'frontier'
export type LiveModel = Pick<PaneModel, LiveKey>

export type GlanceModel = Pick<
  HudModel,
  'headline' | 'ctx' | 'cost' | 'autopilot' | 'agents' | 'session' | 'alert' | 'ops' | 'work' | 'next' | 'failing' | 'attention' | 'checks' | 'cache' | 'incidents' | 'objective' | 'isAnimated' | 'git' | 'plan'
> & {
  load: { cpu: number | null; ram: number | null; cpuTone: Tone; ramTone: Tone } | null
  canHandoff: boolean
  canFresh: boolean
  /** Whether a fresh context could take the run on now (features/resume.ts), as Run → Handoffs says it. */
  isResumeReady: boolean
  /** The newest incident not seen to yet, with what the evidence says of it. */
  incident: { id: string; title: string; headline: string | null; at: number; severity: 'info' | 'warn' | 'critical' } | null
}

/**
 * Frontier Max as Claude has it in this context, from the requests themselves (app/ledger.ts):
 * delivered (the latest request carried it), waiting (no request since it was turned on or the
 * context began), missing (requests went out without it), stale (turned off, still in force until
 * its note goes), off.
 */
export type FrontierDeliveryView = {
  state: 'delivered' | 'waiting' | 'missing' | 'stale' | 'off'
  /** How it travelled: the system prompt's section, the held section plus a note, a prompt's context, or not at all. */
  method: 'system' | 'held+note' | 'held' | 'context' | 'none' | null
  /** Whether this context's first request carried it; null before the first request. */
  isFirstRequest: boolean | null
  lastAt: number | null
  /** The effort Claude Code sent the latest request with. */
  effort: string | null
  requests: number
}

/** One item of Handoff Health or Continuity: `none` is neither good nor missing (nothing to do, or not needed). */
export type HandoffCheckView = { id: string; label: string; state: 'ok' | 'missing' | 'none'; detail: string }

export type HandoffView = {
  at: number
  fromSession: number
  /** The session that picked the work up; null for a handoff that compacted, or before the clear. */
  toSession: number | null
  via: 'clear' | 'compact' | 'manual'
  health: HandoffCheckView[]
  /** Null until the fresh context's first turn ends. */
  continuity: HandoffCheckView[] | null
  /** True while the fresh context's first turn is still under way. */
  isChecking: boolean
  /** What the handoff left running (servers, work it stopped waiting for), and each one's end once reported. */
  leftRunning: { id: string; description: string; isService: boolean; endedAt: number | null; status: string | null; fromSession: number }[]
  /** Completed milestones whose verification is stale or being changed now (the run's evidence, live). */
  evidence: EvidenceRowView[]
}

export type ResourcesView = {
  status: 'off' | 'starting' | 'live' | 'unavailable'
  platform: string
  cpu: number | null
  ram: number | null
  level: 'unknown' | 'ok' | 'elevated' | 'high' | 'critical'
  ceilings: { cpu: number; ram: number; maxHeavy: number } | null
  cpuSeries: number[]
  ramSeries: number[]
  background: { id: string; label: string; since: number }[]
  heavyRunning: string[]
  refused: number
  noticesSent: number
  error: string | null
}

export type ChainSessionView = {
  index: number
  id: string
  startedAt: number
  endedAt: number | null
  start: string
  end: string | null
  peakTokens: number
  window: number | null
  costUsd: number | null
  turns: number
  endNote: string | null
  transitions: number
}

export type ChainRunView = {
  id: string
  number: number
  startedAt: number
  status: string
  root: string
  sessions: ChainSessionView[]
  costUsd: number | null
  isCostPartial: boolean
  turns: number
  handoffs: number
  durationMs: number
}

export type ChainView = { current: ChainRunView | null; history: ChainRunView[]; /** The run's checkpoints, newest first. */ checkpoints: CheckpointView[] }

/** One run checkpoint (features/checkpoints.ts). `detail` only for the one that is open; its `differs` is null while the workspace is read. */
export type CheckpointView = {
  id: string
  at: number
  kind: 'handoff' | 'cleared' | 'milestone' | 'manual'
  why: string
  session: number
  done: number
  total: number
  detail: {
    objective: string | null
    milestones: { subject: string; status: string }[]
    git: string | null
    notes: string | null
    open: string[]
    running: string[]
    differs: string[] | null
    /** Claude Code's own command for the conversation it was taken in. */
    resume: string | null
  } | null
}

// ---------------------------------------------------------------------------
// Extensions (2.0)

export type ExtensionRowView = {
  /** "mcp:github", "skill:review", "plugin:easel", "tool:WebSearch". */
  id: string
  kind: 'mcp' | 'skill' | 'plugin' | 'tool'
  name: string
  origin: string
  state: 'connected' | 'pending' | 'failed' | 'needs-auth' | 'disabled' | 'held' | 'enabled' | null
  visibility: 'auto' | 'light' | 'manual' | 'off'
  isPinned: boolean
  isManaged: boolean
  isWholePlugin: boolean
  tools: number | null
  loaded: number | null
  uses: number
  tokens: number | null
  note: string | null
  /** Not connected from the next session on. */
  isHeldNext: boolean
}

export type ExtensionsView = {
  /** When the list was last read; null before. */
  at: number | null
  isReading: boolean
  /** Whether this Claude Code honours each kind of choice, and the version each needs. */
  can: { skills: boolean; servers: boolean; tools: boolean }
  since: { skills: string; servers: string; tools: string }
  smart: SmartMode
  search: string
  counts: { mcp: number; skill: number; plugin: number; tool: number }
  servers: ExtensionRowView[]
  skills: ExtensionRowView[]
  plugins: ExtensionRowView[]
  tools: ExtensionRowView[]
  more: { mcp: number; skill: number; plugin: number; tool: number }
  attention: { id: string; name: string; kind: string; state: string; note: string | null }[]
  recurring: number | null
  /** Chosen and not in this context yet, and the warm cache that applying them now would write again. */
  pending: { items: { id: string; label: string; from: string; to: string }[]; tokens: number }
  recommendations: { id: string; text: string; why: string; action: 'hide' | 'light' | 'pin' | 'fix' }[]
  contexts: { counted: number; enough: number }
  packs: { id: string; name: string; tagline: string; isCustom: boolean; isActive: boolean; isSuggested: boolean }[]
  preview: { id: string; name: string; kept: number; diff: { id: string; label: string; from: string; to: string }[] } | null
  /** What one kind of agent may not use, for the kind being looked at; and every kind with a limit. */
  agents: { kind: string; off: string[]; limited: { kind: string; n: number }[] }
  undo: { what: string; at: number } | null
  said: string | null
}

// ---------------------------------------------------------------------------
// Runtime (2.0): tasks, services, the journal

/** One background task: Claude Code's own, or one an earlier context left running. */
export type TaskRowView = {
  id: string
  description: string
  /** Masked; null when the description is the command. */
  command: string | null
  kind: string
  class: 'persistent' | 'finite' | 'agent' | 'unknown'
  why: string | null
  since: number | null
  /** The session that left it running; null for this context's own. */
  fromSession: number | null
  /** What a handoff does about it, in words; null with Autopilot off. */
  handoff: string | null
  url: string | null
  memory: number | null
  hasLog: boolean
  endedAt: number | null
  status: string | null
}

export type ServiceRowView = {
  key: string
  port: number
  url: string
  name: string
  command: string
  pid: number
  startedAt: number | null
  memory: number | null
  owner: 'task' | 'session' | 'project' | 'used'
  confidence: 'confirmed' | 'likely'
  why: string
  isLocalOnly: boolean
  task: { id: string; description: string } | null
}

/** One entry of the run's journal (features/journal.ts). */
export type JournalEntryView = {
  id: number
  at: number
  until: number
  type: 'work' | 'check' | 'problem' | 'agent' | 'task' | 'service' | 'milestone' | 'handoff' | 'cache' | 'decision' | 'security' | 'settings'
  outcome: 'good' | 'bad' | 'warn' | 'none'
  title: string
  detail: string | null
  n: number
  agent: string | null
  milestone: string | null
  session: number
  files?: string[]
}

export type JournalFilter = 'all' | 'work' | 'checks' | 'problems' | 'agents' | 'run'
export type JournalQueryView = { filter: JournalFilter; scope: 'context' | 'run'; agent: string | null; milestone: string | null }

export type RuntimeView = {
  /** Running first, then the last few that ended. */
  tasks: TaskRowView[]
  /** The end of one task's output, while it is open. */
  log: { id: string; text: string | null; at: number; error: string | null } | null
  services: {
    isOn: boolean
    /** When the machine's ports were last read; null before a first look. */
    at: number | null
    isLooking: boolean
    error: string | null
    rows: ServiceRowView[]
    /** Programs listening that are not the work's: counted, never named. */
    others: number
    duplicates: { what: string; ports: number[] }[]
    conflict: { port: number; what: string; at: number; holder: string | null } | null
  }
  journal: { entries: JournalEntryView[]; total: number; more: number; query: JournalQueryView; agents: string[]; milestones: string[]; session: number }
}

export type ActivityItemView = {
  id: string
  tool: string
  kind: string
  label: string
  status: string
  reason: string | null
  startedAt: number
  endedAt: number | null
  isSubagent: boolean
  heavy: string[]
}

export type FileChangeView = {
  path: string
  display: string
  added: number
  removed: number
  /** False when no tool reported the lines: drawn "diff unavailable", never "+0 −0". */
  hasDiff: boolean
  edits: number
  isCreated: boolean
  isDeleted: boolean
  lastAt: number
}

/** The run at a glance: what it is for, how far it is, what is under way and next. */
/**
 * A completed milestone's evidence as it stands (features/evidence.ts): `stale` (files changed since it
 * was verified, nothing re-verified them), `changing` (a later milestone under way is changing them),
 * `rebaselined` (a later verification covers them). `line` says what changed and what to rerun.
 */
export type EvidenceRowView = { subject: string; status: 'stale' | 'changing' | 'rebaselined'; line: string }

export type MissionView = {
  objective: string | null
  /** Claude's milestones (its task list), or null while it keeps none. */
  plan: {
    done: number
    total: number
    /**
     * A window around the work under way; `earlier` finished and `later` open ones are left out. `detail`:
     * evidence, or what blocks it. `evidence`: a completed milestone's verification, when it is not plainly current.
     */
    tasks: { subject: string; status: string; isCurrent: boolean; detail: string | null; evidence: EvidenceRowView | null }[]
    earlier: number
    later: number
    /** Completed milestones left out of the window whose verification is stale. */
    staleEarlier: EvidenceRowView[]
  } | null
  now: string | null
  /** What the run is doing or waiting for, as the status bar's headline tells it apart. */
  nowState: HudState
  next: string | null
  isWorking: boolean
  session: number
  handoffs: number
}

export type AttentionView = {
  id: string
  /** `stale`: a completed milestone whose verification is stale (its files changed since). */
  kind: 'failed' | 'blocked' | 'held' | 'running' | 'slow' | 'stale'
  title: string
  reason: string | null
  state: 'unresolved' | 'recovered' | null
  attempts: number
  /** How long it took (slow), or null. */
  durationMs: number | null
  /** When it started: a running call's elapsed time is drawn from this. */
  since: number
}

export type ValidationView = {
  kind: string
  label: string
  command: string
  status: ValidationStatus
  durationMs: number | null
  runs: number
  failures: number
  isRecovered: boolean
  /** Each run of this kind in this context, oldest first (the last 12): how the fixes went. */
  history: ValidationStatus[]
}

/** Where a turn's time went: one span per tool call of the main conversation, by kind. */
export type TimelineKind = 'read' | 'edit' | 'run' | 'check' | 'web' | 'agent' | 'other'

export type TurnTimelineView = {
  from: number
  /** The turn's end, or now while it runs. */
  to: number
  spans: { kind: TimelineKind; start: number; end: number; isFailed: boolean }[]
}

/** Quest log: XP for verified progress only, levels, and achievements. */
export type QuestView = {
  level: number
  xp: number
  /** XP into the current level, and the level's span (to the next one). */
  intoLevel: number
  levelSpan: number
  runXp: number
  /** The latest awards, newest first ("+50 · Milestone: Fix the renderer"). */
  recent: { at: number; xp: number; text: string }[]
  achievements: { id: string; name: string; hint: string; unlockedAt: number | null }[]
}

export type ChangeGroupView = { id: string; label: string; files: FileChangeView[] }

export type ActivityView = {
  /** The spinner's line: `Working · 27 tools · 6 files changed`. */
  summary: string
  turn: number
  sessionTools: number
  mission: MissionView
  /** What Claude did in the current (or last) turn, in a few counted lines. */
  turnSummary: { lines: string[]; isRunning: boolean; durationMs: number | null; tools: number }
  /** Where the turn's time went; null before the first tool call. */
  timeline: TurnTimelineView | null
  /** Quest log only; null otherwise. */
  quest: QuestView | null
  attention: AttentionView[]
  validation: ValidationView[]
  /** Changed files by kind, real project changes first; `generated` last. */
  groups: ChangeGroupView[]
  showGenerated: boolean
  /** Every tool call, newest first (the secondary view), as the log's search and filter leave them. */
  items: ActivityItemView[]
  log: { search: string; status: 'all' | 'trouble' | 'shell' | 'edits' | 'agents'; /** Calls that match, of those kept. */ found: number; kept: number }
  totals: { files: number; added: number; removed: number }
  selectedPath: string | null
  selectedHunks: string
}

export type PermissionLogEntry = {
  at: number
  tool: string
  category: string
  state: string
  evidence: string
  /** Denied by a Deny category; approved or declined by the person when asked; held back on a busy machine. */
  outcome: 'denied' | 'approved' | 'declined' | 'refused-heavy'
}

/** Sentinel Security's pages (2.0): what was found, the rules, the exceptions, the last scan. Values are masked before they get here. */
export type SecurityFindingView = {
  id: string
  rule: string
  name: string
  category: SecurityCategory
  severity: SecuritySeverity
  confidence: 'sure' | 'likely'
  evidence: string
  at: number
  lastAt: number
  n: number
  source: string
  place: string | null
  agent: string | null
  outcome: string
  status: 'open' | 'noted' | 'seen' | 'accepted'
  advice: string
  where: string
  isHere: boolean
}

export type SecurityView = {
  isOn: boolean
  /** Open findings of this project, by weight; and how many stand open in others. */
  counts: Record<SecuritySeverity, number>
  elsewhere: number
  total: number
  /** The gravest open ones of this project, whatever the list is narrowed to. */
  top: SecurityFindingView[]
  findings: SecurityFindingView[]
  more: number
  /** The page asks before it deletes them all. */
  isConfirming: boolean
  filter: { status: 'open' | 'all'; category: SecurityCategory | 'all'; where: 'project' | 'all' }
  selected: string | null
  actions: Record<SecurityCategory, SecurityAction>
  /** One kind's built-in rules, while they are being looked at. */
  builtin: { category: SecurityCategory; rules: { id: string; name: string; severity: SecuritySeverity; confidence: 'sure' | 'likely'; isOff: boolean }[] } | null
  rules: (CustomSecurityRule & { error: string | null; isHere: boolean })[]
  /** The rule being changed, the kind the next one will be, and what became of the last one given. */
  editing: string | null
  draftKind: CustomSecurityRule['kind']
  said: string | null
  exceptions: { id: string; name: string; scope: string; reason: string; at: number }[]
  scan: { kind: 'setup' | 'changed'; isRunning: boolean; at: number; files: number; found: number; skipped: number; words: string } | null
  /** What the rules said of the text given to the tester; the text itself is not here. */
  test: { chars: number; hits: { rule: string; name: string; severity: SecuritySeverity; evidence: string; action: SecurityAction; isAccepted: boolean }[] } | null
  /** What looking cost in this session, and how often a text was too long to be read whole. */
  cost: { looks: number; ms: number; worst: number; partial: number }
  /** Another plugin that looks at the same calls, when one is on. */
  other: string | null
}

export type PermissionsView = { recent: PermissionLogEntry[]; denied: number; asked: number }

export type FocusModel = { isOn: boolean; tools: 'compact' | 'hidden'; results: boolean; diffs: boolean; expanded: string[] }

export type SpinnerModel = { line: string | null }

/**
 * Context Autopilot's handoff in flight, kept in `$.state` so a reload of the
 * plugin mid-handoff resumes it instead of starting a second one. `$.state`
 * lasts as long as the session's process and starts empty after /clear, so
 * a record never outlives the context it belongs to.
 */
export type AutopilotRecord = {
  sessionId: string
  state: string
  triggeredTokens: number | null
  triggeredAt: number | null
  handoffSince: number | null
  retries: number
  snoozeUntil: number | null
  lastError: string | null
  note: string
  at: number
  /** The handoff turn's id, once it began (1.6.3; absent in a record written before). */
  handoffTurnId?: string | null
  /** The background work a written handoff waits for, as Claude Code last reported it (1.6.3), each with its class (1.7.0). */
  background?: BackgroundTaskRecord[]
  /** How many background tasks the handoff waited for, and when the last of them ended (1.6.3). */
  waitedFor?: number
  backgroundEndedAt?: number | null
  /** The wait's window, the person's word not to wait, the work left running for the fresh context, and when the state began (1.7.0). */
  waitSince?: number | null
  waitUntil?: number | null
  skipWait?: boolean
  leftRunning?: BackgroundTaskRecord[]
  stateSince?: number | null
}

/**
 * One background task as a handoff keeps it: what it is, and whether it holds the handoff back
 * (`persistent`: a server or watcher, never waited for; `finite`, `agent`, `unknown`: waited for, within
 * the wait's patience), and who decided that (these rules, the isolated classifier, the person).
 */
export type BackgroundTaskRecord = {
  id: string
  description: string
  class?: 'persistent' | 'finite' | 'agent' | 'unknown'
  why?: string
  by?: 'rule' | 'classifier' | 'person'
  command?: string
}

// ---------------------------------------------------------------------------
// Operations: the run over time (Activity → Operations)

/** When queued work goes to Claude: the next safe boundary, after this turn, after the current milestone, after the handoff. */
export type QueueTarget = 'boundary' | 'turn' | 'milestone' | 'fresh'

export type QueueItemView = {
  id: string
  text: string
  target: QueueTarget
  /** The target in words ("After the current milestone: Fix the renderer"). */
  when: string
  /** queued: waiting; due: goes at the next boundary; sending: on its way; unsure: sent before a reload; delivered; cancelled. */
  status: 'queued' | 'due' | 'sending' | 'unsure' | 'delivered' | 'cancelled'
  createdAt: number
  deliveredAt: number | null
}

export type DecisionView = {
  id: string
  question: string
  context: string | null
  options: string[]
  allowText: boolean
  urgency: 'low' | 'normal' | 'high'
  isBlocking: boolean
  milestone: string | null
  /** open: waits for the person; answered: waits to reach Claude; delivered; withdrawn. */
  status: 'open' | 'answered' | 'sending' | 'unsure' | 'delivered' | 'withdrawn'
  answer: string | null
  createdAt: number
  answeredAt: number | null
  deliveredAt: number | null
  /** How the answer reaches Claude, in words, while it waits to ("With Claude's next tool results"). */
  route: string | null
}

export type WatchStrategy = 'smart' | 'warm' | 'fresh'

export type WatcherView = {
  id: string
  label: string
  createdAt: number
  wakeAt: number
  strategy: WatchStrategy
  /** What Smart decided, and why ("Fresh · 6h wait · 742k context · resume state ready"). */
  decided: { mode: 'warm' | 'fresh'; hold: boolean; reason: string } | null
  /** armed; paused; due (waits for a turn's end, or for the person); stale (the run changed); waking; done; dismissed. */
  status: 'armed' | 'paused' | 'due' | 'stale' | 'waking' | 'done' | 'dismissed'
  milestone: string | null
  /** Armed while a turn ran: the run's checkpoint is taken when that turn ends. */
  isCheckpointPending: boolean
  /** Why it will not wake by itself, when it will not ("This run changed since it was armed: 2 turns"). */
  needs: string | null
  outcome: string | null
  source: 'person' | 'scout' | 'carried'
  /** What it waits for besides its time ("when port 3000 is up"); its time is then the latest it wakes. */
  event: string | null
}

/** One of Claude Code's own scheduled wake-ups (ScheduleWakeup, CronCreate), shown beside the watchers, read only. */
export type ExternalWakeView = { schedule: string; at: number | null; isRecurring: boolean }

export type AgentRowView = {
  id: string
  name: string | null
  type: string
  description: string
  /** As Claude Code reports it: pending, running, waiting, idle, completed, failed, killed. */
  status: string
  model: string | null
  /** From its spawn, when this runtime saw it; null when not known (it began before a reload). */
  isBackground: boolean | null
  isFork: boolean
  parentId: string | null
  startedAt: number | null
  endedAt: number | null
  /** What it is doing now: its latest call ("Reading src/cache.ts"). */
  activity: string | null
  calls: number
  /** The first line of its answer once it ended, or why it stopped. */
  result: string | null
  isFailed: boolean
  canStop: boolean
  canMessage: boolean
  /** A finished subagent Claude Code resumes from its transcript when sent a message. */
  canResume: boolean
  /** A teammate of the session's team (it goes idle between turns). */
  isTeammate: boolean
  /** A workflow run's agent (Claude Code never lists these): the run's id and its place in it. */
  workflow: { runId: string; index: number } | null
  /** When its loop last made a call or a request. */
  activeAt: number | null
  /** The plan it keeps in its own loop (a task list, milestones), as a Work-style track; null while it keeps none. Never a made-up percent. */
  plan: { done: number; total: number; current: string | null; track: TrackStop[] } | null
  /** Whether Claude Code's list names it now. */
  isListed: boolean
  /** Why an alive agent is not in Claude Code's list right now (starting, omitted for a look or two). */
  note: string | null
  /** The effort its latest request was sent with; null when not seen or the model takes none. */
  effort: string | null
  /** Its own compactions (it compacts its own context natively): how many, the latest's time, the size left. */
  compactions: number
  compactedAt: number | null
  compactedTo: number | null
  /** Its context as its latest request measured it, and how many requests it made; null before one was answered here. */
  tokens: number | null
  requests: number
  /** Its latest calls, newest first. */
  recent: { label: string; status: string }[]
  /** How it was first known: its spawn, Claude Code's list, or Claude Code's SubagentStart hook. */
  source: 'spawn' | 'list' | 'hook'
}

export type BudgetMetricView = { used: number | null; limit: number | null; tone: Tone; isPartial?: boolean }

export type BudgetView = {
  isSet: boolean
  cost: BudgetMetricView
  /** Wall-clock milliseconds since the run began. */
  time: BudgetMetricView
  handoffs: BudgetMetricView
  atLimit: 'notify' | 'ask' | 'finish'
  state: 'off' | 'ok' | 'near' | 'reached'
  /** The limits reached, in words ("Cost $30.12 of $30"). */
  reached: string[]
  /** Automation held at the limit, waiting for the person: what it would have started. */
  held: string | null
}

/** What a fresh context would get, and whether it is ready to (features/resume.ts). */
export type ResumeView = {
  isHealthy: boolean
  /** Why a fresh start is not offered, in words ("The handoff notes are older than the latest milestones"). */
  problems: string[]
  run: number | null
  objective: string | null
  done: string[]
  doneCount: number
  total: number
  current: string | null
  /** What Claude will restore or read, each with whether it is there. */
  reads: { label: string; isOk: boolean }[]
  notes: { path: string; writtenAt: number | null }
  queued: number
  decisions: number
  next: string | null
  /** Completed milestones whose verification is stale: the fresh context is told to rerun their checks. */
  stale: EvidenceRowView[]
}

export type ColdResumeView = {
  isOn: boolean
  threshold: number
  /** The cache has surely lapsed over a context at least this large: the next message is asked about. */
  isArmed: boolean
  tokens: number | null
  cause: string | null
  /** Claude Code's own estimate of re-caching it, when it gave one for this model; null otherwise. */
  usd: number | null
  priceNote: string | null
  last: { at: number; choice: string } | null
}

/** A message the Cold Resume Guard kept because the prompt box could not take it back. */
export type HeldPromptView = { text: string; at: number; hasAttachments: boolean }

/** The Watcher Scout's suggestion: what it would wait for, when, why, and the question in words ("Check the leaderboard again in two hours?"). */
export type SuggestionView = { id: string; label: string; wakeAt: number | null; reason: string; isExplicit: boolean; question: string }

/** Open operations an ended run of this project left: offered here, never moved without a press. */
export type ForeignOpsView = { runId: string; runNumber: number; watchers: number; queued: number; decisions: number; overdue: string | null }

export type OpsView = {
  settings: { decisions: boolean; watchers: boolean; scout: WatcherScout }
  queue: QueueItemView[]
  /** Delivered or cancelled lately, newest first (the last few). */
  queueDone: QueueItemView[]
  decisions: DecisionView[]
  decisionsDone: DecisionView[]
  watchers: WatcherView[]
  watchersDone: WatcherView[]
  externalWakes: ExternalWakeView[]
  agents: AgentRowView[]
  /**
   * Loops Claude Code reported tool calls from in the last few minutes that no agent record names (an engine
   * fork, or an agent started before a reload that its list does not name yet): counted, never made into rows.
   */
  unnamedLoops: number
  /** The main conversation, as the first row of Agents. */
  main: { state: HudState; text: string }
  budget: BudgetView
  resume: ResumeView
  cold: ColdResumeView
  held: HeldPromptView | null
  suggestion: SuggestionView | null
  foreign: ForeignOpsView | null
  /** What the layer did lately, newest first ("14:00 W-1 woke the run in this context"). */
  log: { at: number; text: string }[]
  isSleeping: boolean
  /** Claude Code's own bounds on agents (2.1.333); null where it does not say. */
  agentLimits: { concurrent: number; depth: number; isBackgroundEnabled: boolean } | null
  /** A turn runs now: queued work waits for its boundary, a watcher due now waits for its end. */
  isTurnRunning: boolean
  /** The page's own state: the forms' choices and drafts, what is open (module memory, per session). */
  ui: OpsUiView
}

export type OpsUiView = {
  queueTarget: QueueTarget
  /** The queued item being edited in place. */
  editing: string | null
  watchLabel: string
  watchStrategy: WatchStrategy
  /** An ambiguous wake time's readings, to pick one. */
  choices: { at: number; label: string }[] | null
  /** The last form's refusal, in words ("A watcher wakes within a week."). */
  error: string | null
  /** Rows with their details open. */
  expanded: string[]
  budgetOpen: boolean
  /** The watcher whose time is being changed in place. */
  rescheduling: string | null
  /** The agent a message is being written to. */
  messaging: string | null
}

// ---------------------------------------------------------------------------
// Analytics & History (2.0)

export type HistoryScope = 'context' | 'run' | 'project' | 'all'

/** Why a cache rebuild happened, as the evidence on this machine shows it (features/rebuild.ts). */
export type RebuildVerdictView = {
  level: 'confirmed' | 'suspected' | 'unobservable'
  headline: string
  causes: { id: string; level: 'confirmed' | 'suspected'; text: string; source: string }[]
  ruledOut: string[]
  unknown: string[]
  advice: string | null
  sources: string[]
}

/** One operational incident (features/incidents.ts). `open` asks for a look; `noted` and `acknowledged` do not. */
export type IncidentView = {
  id: string
  kind: 'cache' | 'handoff' | 'loop' | 'window' | 'keep-warm' | 'security' | 'budget'
  at: number
  severity: 'info' | 'warn' | 'critical'
  title: string
  status: 'open' | 'noted' | 'acknowledged'
  ackAt: number | null
  where: { project: string; projectLabel: string; runId: string | null; run: number | null; session: number; sessionId: string | null }
  verdict: RebuildVerdictView | null
  timeline: { at: number; text: string }[]
  cache: {
    model: string | null
    effort: string | null
    ttl: '5m' | '1h' | null
    gapMs: number
    prefix: number
    read: number
    written: number
    rebuilt: number
    usd: number | null
    cause: string
    /** Since the conversation's own request before it (2.1); `gapMs` counts from the last use of the cache, a refresh included. */
    mainGapMs?: number | null
    /** Keep warm's refresh between the two requests, as numbers and times (features/incidents.ts KeepWarmFacts). */
    keepWarm?: {
      mainAt: number | null
      mainExpiry: number | null
      refreshAt: number
      answeredAt: number | null
      read: number
      written: number
      reusable: number
      coverage: 'full' | 'partial' | 'none'
      isInTime: boolean
      oldExpiry: number | null
      newExpiry: number | null
      count: number
      nativeExpiry: number | null
      outcome: string | null
      apiReason: string | null
    } | null
  } | null
  detail: string | null
}

/** The counts a scope adds up to (features/history.ts Counts). */
export type HistoryTotals = {
  requests: number
  read: number
  written: number
  uncached: number
  output: number
  inits: number
  initTokens: number
  rebuilds: number
  rebuiltTokens: number
  refreshes: number
  refreshHits: number
  refreshRead: number
  usd: number
  turns: number
  contexts: number
  handoffs: number
  handoffsFailed: number
  compactions: number
  milestones: number
  agents: number
  agentsFailed: number
  tasks: number
  tasksFailed: number
  tools: number
  toolsFailed: number
  checksPassed: number
  checksFailed: number
  findingsCritical: number
  findingsWarn: number
  loadSamples: number
  cpuSum: number
  ramSum: number
  maxCpu: number
  maxRam: number
  auxCalls: number
  notes: number
  noteChars: number
  hookCalls: number
  hookMs: number
}

export type HistoryContextRow = {
  id: string
  run: number | null
  index: number
  startedAt: number
  endedAt: number | null
  start: string
  end: string | null
  model: string | null
  window: number | null
  baseline: number | null
  peak: number
  isCurrent: boolean
  growth: [minute: number, kTokens: number][]
  totals: HistoryTotals
}

export type HistoryView = {
  isOn: boolean
  /** Where this context hands off, in tokens; null with Autopilot off or the window unknown. */
  handoffAt: number | null
  keepDays: number
  scope: HistoryScope
  /** Days shown in the charts of Project and All time. */
  days: 7 | 30 | 90
  /** When recording began in this scope; null when nothing is recorded. */
  since: number | null
  totals: HistoryTotals | null
  /** Share of prompt tokens read from the cache; null before any. */
  hitRatio: number | null
  /** Rebuilds nobody chose (the rest are expected). */
  unexpected: { n: number; tokens: number }
  causes: { key: string; label: string; n: number; tokens: number; isExpected: boolean }[]
  models: { key: string; n: number; tokens: number }[]
  extensions: { key: string; kind: 'mcp' | 'skill' | 'other'; name: string; n: number }[]
  /** One entry per day, oldest first; null values: before recording began. Empty for a context or a run. */
  series: { day: string; read: number | null; written: number | null; rebuilt: number | null; usd: number | null; contexts: number | null }[]
  /** The scope's contexts, newest first (a context's own entry alone). */
  contexts: HistoryContextRow[]
  /** This context's own entry whatever the scope, and what is worth a look in it: Context → Now. */
  now: HistoryContextRow | null
  nowObservations: { id: string; text: string; advice: string | null }[]
  /**
   * What fills this context. `parts`: Claude Code's own estimate of what every request carries besides the conversation
   * (null before one was read), the schemas it left out apart. `results`: what tool results brought, by kind, and the
   * largest single sources: estimates from their length.
   */
  fill: {
    parts: { at: number; rows: { key: string; label: string; tokens: number }[]; total: number; deferred: number } | null
    results: { key: string; label: string; n: number; tokens: number }[]
    top: { key: string; label: string; n: number; tokens: number }[]
  }
  /** All time: each project. */
  projects: { key: string; label: string; contexts: number; usd: number; rebuiltTokens: number; updatedAt: number; isHere: boolean }[]
  observations: { id: string; text: string; advice: string | null }[]
  /** The scope's incidents, newest first, as filtered; `total` counts them all. */
  incidents: { shown: IncidentView[]; total: number; open: number }
  filter: 'all' | 'open' | 'cache' | 'handoff'
  selected: IncidentView | null
  /** Tools whose loading rebuilt the cache here before. */
  costlyTools: { name: string; loads: number; rebuilt: number }[]
  /** A deletion asked for and not confirmed yet. */
  confirming: 'project' | 'all' | null
  /** Where the last export went, or why not. */
  exported: string | null
}

/** What this session saw of an agent (its spawn, loop, plan, end), kept in `$.state` so a reload keeps it. */
export type AgentMemo = {
  id: string
  spawnedAt: number | null
  model: string | null
  isBackground: boolean | null
  isFork: boolean
  description: string
  type: string
  name: string | null
  parentId: string | null
  endedAt: number | null
  result: string | null
  isFailed: boolean
  /** 1.7.0: its observed status, a workflow run's id and place, its loop's calls and plan. */
  status?: string
  workflow?: { runId: string; index: number } | null
  toolUseId?: string | null
  listedAt?: number | null
  missed?: number
  calls?: number
  doing?: string | null
  activeAt?: number | null
  plan?: unknown
  isTeammate?: boolean
}

/** The prompt cache's last request, kept in `$.state` so a reload of the plugin keeps knowing when it lapses. */
/**
 * The cache as a reload of the plugin must keep knowing it. `lastRequestAt` is the last use (a Keep warm refresh included);
 * `lastMainAt` the conversation's own last request and `lastMainInput` its uncached tail (2.1: absent in an older memo).
 */
export type CacheMemo = { sessionId: string; lastRequestAt: number; lastPrefix: number; model: string | null; ttl: '5m' | '1h' | null; lastMainAt?: number | null; lastMainInput?: number }

declare module 'claude-code' {
  interface PluginState {
    'project-sentinel': {
      ops: OpsView
      /** Analytics & History: the scope being looked at (2.0). */
      history: HistoryView
      /** The prompt cache's last request in this context: a reload keeps it (Cold Resume Guard, Keep warm under a watcher). */
      cacheMemo: CacheMemo | null
      /** What this session saw of its agents' starts and ends: a reload keeps Stop, Message and the details. */
      agents: AgentMemo[] | null
      hud: HudModel
      pane: PaneShell
      live: LiveModel
      glance: GlanceModel
      resources: ResourcesView
      /** Claude's background tasks, the ports its servers listen on, the run's journal (2.0). */
      runtime: RuntimeView
      /** What Claude is offered in this project, and the person's choices about it (2.0). */
      extensions: ExtensionsView
      chain: ChainView
      activity: ActivityView
      permissions: PermissionsView
      security: SecurityView
      focus: FocusModel
      spinner: SpinnerModel
      autopilot: { record: AutopilotRecord | null }
      standby: { isNoted: boolean }
      /**
       * The policy section this context's system prompt carries, as last sent: a reload of the plugin
       * keeps sending it while the cache is warm instead of rebuilding the cache. Gone after /clear.
       */
      policy: { sessionId: string; text: string } | null
    }
    /** The plugin's former name: its status bar is only read, to tell whether Control Room still runs in the session. */
    'control-room': {
      hud: unknown
    }
  }
}
