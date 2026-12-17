import type { ProcessSpawnChunk, ProcessSpawnResult, SessionUsage } from 'claude-code'

import type { ConfigEnv } from '../../hooks/app/formerStore'
import type { Host, SpawnStream } from '../../hooks/host'
import { type ListedAgent, asListed } from './agents'

/** Lets every pending promise chain run (the test environment has no timers). */
export async function flush(rounds = 60): Promise<void> {
  for (let i = 0; i < rounds; i++) await Promise.resolve()
}

/** `systeminfo /fo csv /nh` for a machine with 10,000 MB of memory (its 23rd field is the total). */
export const SYSTEMINFO_10000_MB = `${'"-",'.repeat(22)}"10,000 MB","4,000 MB"\r\n`

/** One `typeperf` sample on Windows: the CPU % and the memory available, in MB of SYSTEMINFO_10000_MB's 10,000. */
export const typeperfLine = (cpu: number, availableMb: number): string =>
  `"10/08/2026 20:14:26.719","${cpu.toFixed(6)}","${(availableMb * 1024 * 1024).toFixed(6)}"`

/**
 * The engine as the Runtime sees it, in memory: a manual clock and a record
 * of every effect, so Runtime behaviour is tested without an engine at all.
 */
export function fakeHost(
  options: {
    cwd?: string
    samplerLines?: string[]
    /** What `systeminfo` writes on Windows (a 10,000 MB machine by default). */
    systemInfo?: string
    /** What `sysctl -n kern.memorystatus_level` writes on macOS ('63' by default: 37% in use). */
    memoryLevel?: string
    handoffMtime?: () => number | null
    /** The working directory, when it is not the root (a worktree session); the root when not given. */
    sessionCwd?: string
    /** The handoff notes' size in bytes (100 by default: too small to be healthy resume state). */
    handoffSize?: () => number
    files?: Record<string, string>
    /** When each of `files` was last written (1 when not given). */
    fileTimes?: Record<string, number>
    pluginRoot?: string
    /** The environment's configuration hints; none by default, so nothing is carried over at the load. */
    configEnv?: ConfigEnv
    /** Folders that exist (a configuration folder's `plugins/store`). */
    dirs?: string[]
    /** What Control Room, the former name, published as its status bar in this session. */
    formerHud?: unknown
    /** What Claude Code's environment and settings say of the cache lifetime (nothing by default). */
    ttlConfig?: import('../../hooks/features/cache').TtlConfig
  } = {},
) {
  let time = 1_000_000
  let seq = 0
  const timers: { id: number; at: number; every: number | null; fn: () => void; isCancelled: boolean }[] = []
  const kept = {
    submitted: [] as string[],
    commands: [] as string[],
    toasts: [] as string[],
    /** System notifications raised, and the keys of those taken back. */
    notified: [] as { text: string; title: string; key: string; delayMs?: number; untilBack?: boolean }[],
    notifyCancelled: [] as string[],
    statuses: [] as (string | undefined)[],
    store: {} as Record<string, unknown>,
    published: {} as Record<string, unknown>,
    spawned: [] as string[][],
    /** One-shot programs the samplers ran (`systeminfo`, `sysctl`). */
    ran: [] as string[],
    compacted: 0,
    scrolledToTop: 0,
    /** The pane elements scrolled into view, by the key each is drawn under (an Operations card's `card-ops-agents`). */
    scrolledTo: [] as string[],
    registeredTools: [] as string[],
    /** Keep warm's forks, by the time they went out. */
    forks: [] as number[],
    /** `git status` runs. */
    gitRuns: 0,
    /** How often Claude Code was asked to ask again which tools are offered. */
    offersAsked: 0,
    /** How often it was asked to ask again about the skill list. */
    listingsAsked: 0,
    /** `$.state`'s autopilot record: kept across a new Runtime (a reload), as the engine keeps it. */
    autopilotRecord: null as import('../../types').AutopilotRecord | null,
    /** `$.state`'s standby note: kept across a new Runtime (a reload), as the engine keeps it. */
    isStandbyNoted: false,
    /** `$.state`'s policy memo: the section the system prompt carries, kept across a reload. */
    policyMemo: null as { sessionId: string; text: string } | null,
    /** `$.state`'s cache memo: the cache's last request, kept across a reload. */
    cacheMemo: null as import('../../types').CacheMemo | null,
    /** `$.state`'s agent ledger: what the session saw of its agents, kept across a reload. */
    agentLedger: null as import('../../types').AgentMemo[] | null,
    /** What went back into the prompt box (the Cold Resume Guard's Cancel), and the person's words submitted as theirs. */
    filled: [] as string[],
    submittedAsUser: [] as string[],
    /** Each `$.ui.open` of the pane, and whether it asked for the keyboard (`focus`). */
    opens: [] as { id: string; isFocus: boolean }[],
    /** Messages sent to agents, and the pane fields focused. */
    sentToAgents: [] as { agentId: string; text: string }[],
    focused: [] as string[],
    /** Claude Code's question dialog: each question asked, with its options and header. */
    asked: [] as { question: string; options: readonly string[]; header?: string }[],
    /** The agents TaskStop was asked to stop. */
    stopped: [] as string[],
    /** The debug trace's lines (`ops: …`, `cold resume: …`). */
    traces: [] as string[],
    /** Each `git hash-object` call, by the paths it was given. */
    hashed: [] as string[][],
    /** Parts of files read by range (the transcript's end, at a rebuild), and files written (an export). */
    ranges: [] as { path: string; offset: number; length: number }[],
    written: {} as Record<string, string>,
  }
  const live = {
    usage: { startedAt: 0, context: { tokens: 10_000, window: 1_000_000, percent: 1 }, rateLimits: [], cost: { usd: 0.5 } } as SessionUsage,
    sessionId: 'S1',
    /** Whether the prompt box takes text back (the terminal's does; an SDK host has none). */
    isPromptBox: true,
    /** The prompt box's draft. Claude Code puts a dropped prompt's text back here; a test does that by hand. */
    box: '',
    /** The tools the session offers: no task list tool by default, as in Claude Code 2.1.29x. */
    tools: ['Bash', 'Read', 'Edit', 'Write'] as string[],
    /** What a fork reads from the cache: the whole prompt by default (a hit). */
    forkRead: 300_000,
    /** How long a fork takes to answer (Claude Code retrying it through a network outage); none by default. */
    forkDelayMs: 0,
    /** The API refuses forks with this kind of error (as a test proxy's 400 did live); null: forks are answered. */
    forkRefusal: null as string | null,
    /** The repository the session is in (none by default), and what `git status` says there. */
    repo: null as string | null,
    gitStatus: '## main...origin/main\n',
    /**
     * The project's files as milestone evidence sees them (`stat`, `git hash-object`): content and
     * modification time; null: deleted. Paths not here answer `stat` as before.
     */
    workspace: {} as Record<string, { content: string; mtimeMs: number } | null>,
    /** Paths whose `stat` fails for another reason than a missing file (a lock, a permission): the error's message. */
    statErrors: {} as Record<string, string>,
    /** What `git rev-parse HEAD` answers; null: not a repository. */
    head: 'c0ffee'.padEnd(40, '0') as string | null,
    /** `git hash-object` fails, as where Git is missing. */
    isHashBroken: false,
    /** `$.session.compact` refuses, as in a headless or SDK session (Desktop's host protocol). */
    isCompactTurnOnly: false,
    /** Refusals `$.session.compact` answers first, one per call (a turn under way, as while a prompt is still being dropped). */
    compactRefusals: [] as string[],
    /**
     * How the person answers Claude Code's question dialog: an option's words, a function of the
     * question, or null (dismissed, or a headless run: it rejects). Undefined: 'Deny', as before.
     */
    answer: undefined as string | null | ((question: string, options: readonly string[]) => string | null) | undefined,
    /** What Claude Code's agent list reports, and what TaskStop answers. */
    agents: [] as ListedAgent[],
    stopResult: { result: 'stopped' } as import('claude-code').ToolCallResult,
    /** What `$.prompt.submit` answers: a drop reason keeps the prompt out. */
    submitDrop: null as string | null,
    /** Refusals the pane's scroll and focus answer first, one per call (a panel that has not drawn Operations yet). */
    paneRefusals: [] as string[],
    /** Whether `$.ui.panes()` lists the Control Room pane as open (none is by default). */
    isPaneOpen: false,
    /** The session's model, as `$.session.model()` reads it (a /model switch changes it). */
    model: 'claude-opus-5-5',
    /** The surfaces drawing the session (`$.session.surfaces()`); Desktop attaches as `desktop`. */
    surfaces: ['terminal'] as import('claude-code').RenderSurface[],
    /** Claude Code's command list (`$.command.list()`), with an argument hint where a command has one. */
    commandList: [] as (import('claude-code').CommandInfo & { argumentHint?: string })[],
    /** The settings `$.settings.read()` answers (the advisorModel among them). */
    userSettings: {} as Record<string, unknown>,
    /** The transcript as `$.session.info()` names it; null: an engine that does not say. */
    transcriptPath: null as string | null,
    /** Whether the store keeps versions (Claude Code 2.1.333), and writes of other sessions that land between a read and a write. */
    isStoreVersioned: true,
    storeRaces: [] as ((raw: unknown) => unknown)[],
    /** Claude Code's version, its lists of servers and plugins, its bounds on agents, and whether a server connects. */
    version: '2.1.292',
    servers: null as { name: string; scope: string; state: string }[] | null,
    plugins: null as { name: string; scope: string; state: string }[] | null,
    agentLimits: null as { concurrent: number; depth: number; isBackgroundEnabled: boolean } | null,
    connects: true,
    /** Services & Ports: what the port list, `ps` and `ps -o args` print (features/services.ts), and the port list's exit code. */
    ports: '',
    /** How `$.ui.notify` answers; 'old': an engine without it. */
    notify: { isSent: true, channel: 'client' } as { isSent: true; channel: string } | { isSent: false; reason: string } | 'old',
    portsExit: 0,
    processes: '',
    processArgs: '',
    /** Whether `/advisor <model>` takes effect (it saves advisorModel), as where the account has the advisor. */
    advisorTakes: true,
  }
  const versions: Record<string, number> = {}
  const schedule = (ms: number, fn: () => void, every: number | null) => {
    const t = { id: ++seq, at: time + ms, every, fn, isCancelled: false }
    timers.push(t)
    return { cancel: () => void (t.isCancelled = true) }
  }

  const host: Host = {
    time: () => time,
    pluginRoot: options.pluginRoot ?? '/plugin',
    now: async () => time,
    after: (ms, fn) => schedule(ms, fn, null),
    every: (ms, fn) => schedule(ms, fn, ms),
    sessionId: async () => live.sessionId,
    sessionRoot: async () => options.cwd ?? '/work',
    sessionCwd: async () => options.sessionCwd ?? options.cwd ?? '/work',
    switchModel: async model => {
      kept.commands.push(`model ${model}`)
      live.model = model
    },
    sessionModel: async () => live.model,
    usage: async () => live.usage,
    usageSummary: async () => live.usage,
    version: async () => ({ version: live.version, base: live.version }),
    surfaces: async () => live.surfaces,
    compact: async () => {
      // A headless or SDK session (Claude Code 2.1.295): compaction runs only inside a turn, as a /compact prompt.
      if (live.isCompactTurnOnly) throw new Error('$.session.compact: not available in a headless (-p / SDK) session yet: compaction here runs inside a turn (a /compact prompt); catch it and carry on')
      const refusal = live.compactRefusals.shift()
      if (refusal !== undefined) throw new Error(refusal)
      kept.compacted += 1
      return { messages: [], tokensBefore: 900_000, tokensAfter: 40_000 }
    },
    submit: async text => {
      kept.submitted.push(text)
      return live.submitDrop === null ? { text } : { drop: live.submitDrop }
    },
    submitAsUser: async text => {
      kept.submittedAsUser.push(text)
      return { text }
    },
    fillPrompt: async text => {
      kept.filled.push(text)
      if (live.isPromptBox) live.box = text
      return { isFilled: live.isPromptBox }
    },
    readPrompt: async () => ({ text: live.isPromptBox ? live.box : '' }),
    sendToAgent: async (agentId, text) => {
      kept.sentToAgents.push({ agentId, text })
      return { isDelivered: true }
    },
    focusPane: async key => {
      const refusal = live.paneRefusals.shift()
      if (refusal !== undefined) return refusal
      kept.focused.push(key)
      return null
    },
    clearContext: async () => {
      kept.commands.push('clear')
      return { text: '' }
    },
    compactCommand: async instructions => {
      kept.commands.push(`compact ${instructions}`)
      return {}
    },
    registerCommand: async () => undefined,
    listCommands: async () => live.commandList,
    runAdvisor: async args => {
      kept.commands.push(`advisor ${args}`)
      if (live.advisorTakes) live.userSettings = { ...live.userSettings, advisorModel: args === 'off' ? undefined : args }
      return { text: live.advisorTakes ? `Advisor: ${args}` : '/advisor isn’t available in this environment.' }
    },
    listAgents: async () => asListed(live.agents),
    listTools: async () => live.tools.map(name => ({ name, description: '', mcp: false })),
    registerTool: async spec => {
      kept.registeredTools.push(spec.name)
      return `mcp__project-sentinel__${spec.name}`
    },
    stopTask: async id => {
      kept.stopped.push(id)
      return live.stopResult
    },
    classify: async () => 'premature',
    fork: async () => {
      kept.forks.push(time)
      if (live.forkDelayMs > 0) await new Promise<void>(resolve => schedule(live.forkDelayMs, resolve, null))
      if (live.forkRefusal !== null) return { isAnswered: false as const, reason: 'api-error' as const, status: 400, error: live.forkRefusal as never, usage: { input_tokens: 0, output_tokens: 0, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 } } as never
      return { isAnswered: true as const, text: 'ok', usage: { input_tokens: 20, output_tokens: 2, cache_read_input_tokens: live.forkRead, cache_creation_input_tokens: live.forkRead === 0 ? 300_000 : 0 } }
    },
    toast: text => void kept.toasts.push(text),
    notify: async (text, options) => {
      if (live.notify === 'old') throw new Error('$.ui.notify is not a function')
      kept.notified.push({ text, ...options })
      return live.notify
    },
    cancelNotify: async key => void kept.notifyCancelled.push(key),
    status: text => void kept.statuses.push(text),
    trace: text => void kept.traces.push(text),
    open: async pane => {
      kept.opens.push({ id: pane.id, isFocus: pane.focus === true })
      return { isPlaced: true }
    },
    close: async () => undefined,
    panes: async () => (live.isPaneOpen ? [{ id: 'control-room', title: 'Control Room', isShown: true, isFocused: false, isPlaced: true }] : []),
    scrollPaneToTop: async () => void (kept.scrolledToTop += 1),
    scrollPaneTo: async key => {
      const refusal = live.paneRefusals.shift()
      if (refusal !== undefined) return refusal
      kept.scrolledTo.push(key)
      return null
    },
    ask: async (question, options, header) => {
      kept.asked.push({ question, options, header })
      const a = typeof live.answer === 'function' ? live.answer(question, options) : live.answer
      if (a === undefined) return 'Deny'
      if (a === null) throw new Error('dismissed')
      return a
    },
    checkTool: async () => ({ decision: 'allow' as const }),
    copy: async () => true,
    readText: async path => options.files?.[path] ?? '',
    transcriptPath: async () => live.transcriptPath,
    readRange: async (path, offset, length) => {
      const text = options.files?.[path]
      if (text === undefined) throw new Error('ENOENT')
      kept.ranges.push({ path, offset, length })
      return text.slice(offset, offset + length)
    },
    writeText: async (path, text) => void (kept.written[path] = text),
    stat: async path => {
      const failure = live.statErrors[path]
      if (failure !== undefined) throw new Error(failure)
      if (path in live.workspace) {
        const f = live.workspace[path]
        if (f === null || f === undefined) throw new Error('ENOENT')
        return { kind: 'file', size: f.content.length, mtimeMs: f.mtimeMs, isLink: false }
      }
      if (path.endsWith('NEXT_SESSION_PROMPT.md')) {
        const m = options.handoffMtime?.() ?? time + 1
        if (m === null) throw new Error('ENOENT')
        return { kind: 'file', size: options.handoffSize?.() ?? 100, mtimeMs: m, isLink: false }
      }
      if (options.files?.[path] !== undefined) return { kind: 'file', size: options.files[path]!.length, mtimeMs: options.fileTimes?.[path] ?? 1, isLink: false }
      return { kind: 'dir', size: 0, mtimeMs: 0, isLink: false, realPath: path }
    },
    exists: async path => options.dirs?.includes(path) ?? false,
    storeGet: async key => kept.store[key],
    storeSet: async (key, value) => {
      versions[key] = (versions[key] ?? 0) + 1
      kept.store[key] = JSON.parse(JSON.stringify(value))
    },
    storeRead: async key => ({ value: kept.store[key] === undefined ? undefined : JSON.parse(JSON.stringify(kept.store[key])), version: live.isStoreVersioned ? (versions[key] ?? 0) : null }),
    storeSetIf: async (key, value, version) => {
      // Another session's write that lands first, once (a test's race).
      const race = live.storeRaces.shift()
      if (race !== undefined) {
        versions[key] = (versions[key] ?? 0) + 1
        kept.store[key] = race(kept.store[key])
      }
      if ((versions[key] ?? 0) !== version) return false
      versions[key] = version + 1
      kept.store[key] = JSON.parse(JSON.stringify(value))
      return true
    },
    storeKeys: async () => Object.keys(kept.store),
    storeDelete: async key => {
      versions[key] = (versions[key] ?? 0) + 1
      delete kept.store[key]
    },
    settings: async source => (source === undefined || source === 'user' ? live.userSettings : {}),
    cacheTtlConfig: async () => options.ttlConfig ?? {},
    configEnv: async () => options.configEnv ?? { claudeConfigDir: undefined, userProfile: undefined, home: undefined },
    formerHud: async () => options.formerHud,
    isStandbyNoted: async () => kept.isStandbyNoted,
    noteStandby: async () => void (kept.isStandbyNoted = true),
    spawnSampler: platform => {
      kept.spawned.push([platform])
      const lines = options.samplerLines ?? []
      async function* gen(): AsyncGenerator<ProcessSpawnChunk, ProcessSpawnResult> {
        for (const line of lines) yield { stream: 'stdout', text: `${line}\n` }
        // A real sampler never exits on its own; this one waits until the test ends.
        await new Promise<never>(() => undefined)
        return { code: 0, signal: null }
      }
      const g = gen()
      return Object.assign(g, { result: Promise.resolve({ code: 0, signal: null }) }) as SpawnStream
    },
    systemInfo: async () => {
      kept.ran.push('systeminfo')
      return { exitCode: 0, stdout: options.systemInfo ?? SYSTEMINFO_10000_MB, stderr: '', isStdoutTruncated: false, isStderrTruncated: false }
    },
    memoryLevel: async () => {
      kept.ran.push('sysctl')
      return { exitCode: 0, stdout: `${options.memoryLevel ?? '63'}\n`, stderr: '', isStdoutTruncated: false, isStderrTruncated: false }
    },
    listPorts: async platform => {
      kept.ran.push(`ports:${platform}`)
      return { exitCode: live.portsExit, stdout: live.ports, stderr: live.portsExit === 0 ? '' : 'refused', isStdoutTruncated: false, isStderrTruncated: false }
    },
    listProcesses: async () => ({ exitCode: 0, stdout: live.processes, stderr: '', isStdoutTruncated: false, isStderrTruncated: false }),
    processArgs: async pids => {
      kept.ran.push(`args:${pids.join(',')}`)
      return { exitCode: 0, stdout: live.processArgs, stderr: '', isStdoutTruncated: false, isStderrTruncated: false }
    },
    repoRoot: async () => live.repo,
    hashFiles: async paths => {
      kept.hashed.push([...paths])
      const done = (exitCode: number, stdout: string, stderr = '') => ({ exitCode, stdout, stderr, isStdoutTruncated: false, isStderrTruncated: false })
      if (live.isHashBroken) return done(127, '', 'git: not found')
      const missing = paths.find(p => live.workspace[p] === undefined || live.workspace[p] === null)
      if (missing !== undefined) return done(128, '', `fatal: could not open '${missing}' for reading`)
      return done(0, `${paths.map(p => blobOf(live.workspace[p]!.content)).join('\n')}\n`)
    },
    gitHead: async () => ({ exitCode: live.head === null ? 128 : 0, stdout: live.head === null ? '' : `${live.head}\n`, stderr: '', isStdoutTruncated: false, isStderrTruncated: false }),
    gitStatus: async () => {
      kept.gitRuns += 1
      return { exitCode: 0, stdout: live.gitStatus, stderr: '', isStdoutTruncated: false, isStderrTruncated: false }
    },
    publishHud: async v => void (kept.published.hud = v),
    publishPane: async v => void (kept.published.pane = v),
    publishLive: async v => void (kept.published.live = v),
    publishGlance: async v => void (kept.published.glance = v),
    publishResources: async v => void (kept.published.resources = v),
    publishRuntime: async v => void (kept.published.runtime = v),
    publishChain: async v => void (kept.published.chain = v),
    publishActivity: async v => void (kept.published.activity = v),
    publishPermissions: async v => void (kept.published.permissions = v),
    publishSecurity: async v => void (kept.published.security = v),
    publishFocus: async v => void (kept.published.focus = v),
    publishSpinner: async v => void (kept.published.spinner = v),
    publishOps: async v => void (kept.published.ops = v),
    publishHistory: async v => void (kept.published.history = v),
    saveAutopilotRecord: async record => void (kept.autopilotRecord = record === null ? null : JSON.parse(JSON.stringify(record))),
    loadAutopilotRecord: async () => kept.autopilotRecord,
    savePolicyMemo: async memo => void (kept.policyMemo = memo === null ? null : { ...memo }),
    loadPolicyMemo: async () => kept.policyMemo,
    saveCacheMemo: async memo => void (kept.cacheMemo = memo === null ? null : { ...memo }),
    loadCacheMemo: async () => kept.cacheMemo,
    saveAgentLedger: async list => void (kept.agentLedger = JSON.parse(JSON.stringify(list))),
    loadAgentLedger: async () => kept.agentLedger,
    publishExtensions: async v => void (kept.published.extensions = v),
    engineServers: async () => live.servers,
    enginePlugins: async () => live.plugins,
    invalidateOffers: () => void (kept.offersAsked += 1),
    invalidateListing: () => void (kept.listingsAsked += 1),
    connectServer: async name => {
      kept.commands.push(`connect ${name}`)
      return live.connects ? { isConnected: true } : { isConnected: false, message: 'not resolved' }
    },
    agentLimits: async () => live.agentLimits,
    invalidateDescribes: () => undefined,
    invalidatePromptContext: () => undefined,
  }

  /** A stand-in for Git's blob id: 40 hex digits that change with the content. */
  function blobOf(content: string): string {
    let h = 0x811c9dc5
    for (let i = 0; i < content.length; i++) h = Math.imul(h ^ content.charCodeAt(i), 0x01000193) >>> 0
    return h.toString(16).padStart(8, '0').repeat(5)
  }

  /** Moves the clock, firing due timers in order and letting their work settle. */
  async function advance(ms: number): Promise<void> {
    const end = time + ms
    for (;;) {
      await flush()
      const due = timers.filter(t => !t.isCancelled && t.at <= end).sort((a, b) => a.at - b.at)[0]
      if (due === undefined) break
      time = due.at
      if (due.every === null) due.isCancelled = true
      else due.at += due.every
      due.fn()
    }
    time = end
    await flush()
  }

  return { host, kept, live, advance, now: () => time }
}
