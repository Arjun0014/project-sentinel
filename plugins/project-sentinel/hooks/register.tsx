/**
 * Control Room — the hooks module.
 *
 * This file is deliberately thin: it builds the Host adapter from `$` (the
 * one place the engine interface is spelled, as `claude plugin validate`
 * requires) and registers every hook, each a few lines delegating to the
 * Runtime. Gating hooks carry a `.catch` that falls back to Claude Code's
 * own behaviour — never to anything looser.
 */

import { atom, read } from 'claude-code'
import type { EngineInterface, Register, RenderElement, RenderSurface } from 'claude-code'

import type { DesktopTheme } from '../types'

import { PANE_ID } from './constants'
import { POLICY_SECTION_ID } from './core/policy'
import { isObviouslyDangerous } from './features/permissions/categories'
import { isEditTool, isShellTool } from './features/permissions/decide'
import { actionsOf } from './app/actions'
import { Runtime } from './app/runtime'
import * as Panel from './app/panelViews'
import * as Views from './app/views'
import type { Host } from './host'
import { type Kit, placementOf, uiOf } from './ui/kit'
import { CardNumbers, glassHud } from './ui/desk/bar'
import { finishUi } from './ui/desk/elements'
import { DEFAULT_FINISH, PALETTES, finishOf, setFinish } from './ui/desk/finish'
import { isGlass } from './ui/desk/parts'
import { hudView } from './ui/hud'
import { viewOf } from './ui/nav'
import { paneView } from './ui/pane/frame'
import { collapseBar, compactToolRow, hiddenRow } from './ui/rows'

// ---------------------------------------------------------------------------
// `$.state` atoms: literal references, as the validator requires.

const HUD = { plugin: 'project-sentinel', key: 'hud' } as const
const PANE = { plugin: 'project-sentinel', key: 'pane' } as const
const LIVE = { plugin: 'project-sentinel', key: 'live' } as const
const GLANCE = { plugin: 'project-sentinel', key: 'glance' } as const
const RESOURCES = { plugin: 'project-sentinel', key: 'resources' } as const
const RUNTIME = { plugin: 'project-sentinel', key: 'runtime' } as const
const EXTENSIONS = { plugin: 'project-sentinel', key: 'extensions' } as const
const CHAIN = { plugin: 'project-sentinel', key: 'chain' } as const
const ACTIVITY = { plugin: 'project-sentinel', key: 'activity' } as const
const PERMISSIONS = { plugin: 'project-sentinel', key: 'permissions' } as const
const SECURITY = { plugin: 'project-sentinel', key: 'security' } as const
const FOCUS = { plugin: 'project-sentinel', key: 'focus' } as const
const SPINNER = { plugin: 'project-sentinel', key: 'spinner' } as const
const AUTOPILOT = { plugin: 'project-sentinel', key: 'autopilot' } as const
/** Control Room's status bar (the former name), read only: while it runs in this session, Project Sentinel stands by. */
const FORMER_HUD = { plugin: 'control-room', key: 'hud' } as const
/** Whether the standby note was shown in this session: kept across reloads, so it shows once. */
const STANDBY = { plugin: 'project-sentinel', key: 'standby' } as const
/** The policy section this context's system prompt carries: a reload keeps sending it while the cache is warm. */
const POLICY = { plugin: 'project-sentinel', key: 'policy' } as const
/** The orchestration layer's view (Run → Operations, the Dashboard, Context). */
const OPS = { plugin: 'project-sentinel', key: 'ops' } as const
/** Analytics & History: the scope being looked at. */
const HISTORY = { plugin: 'project-sentinel', key: 'history' } as const
/** The prompt cache's last request in this context: a reload keeps knowing when it lapses. */
const CACHE_MEMO = { plugin: 'project-sentinel', key: 'cacheMemo' } as const
const AGENT_LEDGER = { plugin: 'project-sentinel', key: 'agents' } as const
/** Claude Code's own lists (2.1.333), read only: the inventory in Extensions. */
const ENGINE_SERVERS = { plugin: 'engine', key: 'servers' } as const
const ENGINE_PLUGINS = { plugin: 'engine', key: 'plugins' } as const

const blank = new Runtime()
const blankHud = Views.hudOf(blank)
const blankPane = Views.paneOf(blank)
const hudAtom = atom(HUD, blankHud)
const paneAtom = atom(PANE, Panel.shellOf(blankPane))
const liveAtom = atom(LIVE, Panel.liveOf(blankPane))
const glanceAtom = atom(GLANCE, Panel.glanceOf(blank, blankHud, null, { handoff: false, fresh: false, resume: false }))
const resourcesAtom = atom(RESOURCES, Views.resourcesOf(blank))
const runtimeAtom = atom(RUNTIME, Views.runtimeOf(blank))
const extensionsAtom = atom(EXTENSIONS, Views.extensionsOf(blank))
const chainAtom = atom(CHAIN, Views.chainOf(blank))
const activityAtom = atom(ACTIVITY, Views.activityOf(blank))
const permissionsAtom = atom(PERMISSIONS, Views.permissionsOf(blank))
const securityAtom = atom(SECURITY, blank.security.view())
const focusAtom = atom(FOCUS, Views.focusOf(blank))
const spinnerAtom = atom(SPINNER, Views.spinnerOf(blank))
const opsAtom = atom(OPS, Views.opsOf(blank))
const historyAtom = atom(HISTORY, Views.historyOf(blank))

/**
 * Services & Ports on Windows: the listening TCP ports (netstat), and for each the process behind it and what started that
 * one, as tab-separated lines (features/services.ts parseWindows). It reads and prints; it changes nothing.
 */
const WINDOWS_PORTS = [
  "$ErrorActionPreference='SilentlyContinue'",
  '[Console]::OutputEncoding=[Text.Encoding]::UTF8',
  '$t=[char]9',
  '$b=@{}',
  'Get-CimInstance Win32_Process -Property ProcessId,ParentProcessId,Name,CreationDate,CommandLine,WorkingSetSize,KernelModeTime,UserModeTime|ForEach-Object{$b[[int]$_.ProcessId]=$_}',
  "'S'+$t+$b[$PID].ParentProcessId",
  '$n=@{}',
  "netstat.exe -ano|ForEach-Object{if($_ -match '^\\s*TCP\\s+(\\S+):(\\d+)\\s+(?:0\\.0\\.0\\.0|\\[::\\]):0\\s+\\S+\\s+(\\d+)\\s*$'){$i=[int]$Matches[3];'L'+$t+$Matches[2]+$t+$Matches[1].Trim('[',']')+$t+$i;while($i -and $b.ContainsKey($i) -and -not $n.ContainsKey($i)){$n[$i]=1;$p=$b[$i];$s='';if($p.CreationDate){$s=[DateTimeOffset]::new($p.CreationDate).ToUnixTimeMilliseconds()};$c=[string]$p.CommandLine;if($c.Length -gt 800){$c=$c.Substring(0,800)};(@('P',$i,$p.ParentProcessId,$p.Name,$s,$p.WorkingSetSize,($p.KernelModeTime+$p.UserModeTime),($c -replace '[\\t\\r\\n]+',' ')) -join $t);$i=[int]$p.ParentProcessId}}}",
].join(';')

// ---------------------------------------------------------------------------
// The Host: every engine call Control Room makes, spelled once.

function hostOf($: EngineInterface): Host {
  return {
    pluginRoot: $.plugin.root,
    now: () => $.clock.now(),
    after: (ms, fn) => $.clock.after(ms, fn),
    every: (ms, fn) => $.clock.every(ms, fn),

    sessionId: () => $.session.id(),
    sessionRoot: () => $.session.root(),
    sessionCwd: () => $.session.cwd(),
    switchModel: model => $.command.run({ command: 'model', args: model }),
    sessionModel: () => $.session.model(),
    usage: () => $.session.usage(),
    usageSummary: () => $.session.usage({ breakdown: 'summary' }),
    version: () => $.session.version(),
    surfaces: () => $.session.surfaces(),
    compact: instructions => $.session.compact({ instructions }),

    submit: text => $.prompt.submit({ text }),
    submitAsUser: text => $.prompt.submit({ text, asUser: true }),
    fillPrompt: text => $.prompt.fill({ text }).then(r => ({ isFilled: r.isFilled, refusal: r.refusal })),
    readPrompt: () => $.prompt.read().then(r => ({ text: r.text })),
    clearContext: () => $.command.run({ command: 'clear', args: '' }),
    compactCommand: instructions => $.command.run({ command: 'compact', args: instructions }),
    runAdvisor: args => $.command.run({ command: 'advisor', args }),
    registerCommand: spec => $.command.register(spec),
    listCommands: () => $.command.list(),

    listAgents: () => $.agent.list(),
    listTools: () => $.tool.list(),
    registerTool: spec => $.tool.register(spec).then(r => r.tool),
    stopTask: taskId => $.tool.call({ tool: 'TaskStop', task_id: taskId }),
    sendToAgent: (agentId, text) => $.session.send({ to: { agentId }, text }).then(r => ({ isDelivered: r.isDelivered, reason: r.reason })),
    classify: (text, labels, model) => $.model.classify(text, labels, model === undefined ? undefined : { model }),
    fork: prompt => $.model.fork({ prompt }),

    toast: (text, timeoutMs) => $.ui.toast(text, timeoutMs === undefined ? undefined : { timeoutMs }),
    // Newer than the floor (2.1.295): an engine without it rejects here, and Settings says so.
    notify: async (text, options) => {
      const answer = await ($.ui as unknown as { notify: (text: string, options: object) => Promise<{ isSent?: unknown; channel?: unknown; reason?: unknown }> }).notify(text, options)
      return answer.isSent === true ? { isSent: true as const, channel: String(answer.channel ?? '') } : { isSent: false as const, reason: String(answer.reason ?? 'refused') }
    },
    cancelNotify: async key => ($.ui as unknown as { cancelNotify: (key: string) => Promise<unknown> }).cancelNotify(key),
    status: text => $.ui.status(text),
    open: pane => $.ui.open(pane),
    close: pane => $.ui.close(pane),
    panes: () => $.ui.panes(),
    scrollPaneToTop: () => $.ui.scroll({ in: PANE_ID, to: 'start' }).then(() => undefined),
    scrollPaneTo: key => $.ui.scroll({ in: PANE_ID, to: { key }, block: 'start' }).then(r => r.deny ?? null),
    focusPane: key => $.ui.focus({ requestId: PANE_ID, key }).then(r => r.deny ?? null),
    ask: (question, options, header) => $.ui.ask(question, header === undefined ? options : { options, header }),
    checkTool: (tool, input) => $.tool.check({ tool, input }),
    copy: (text, surface) => $.ui.copy({ text, surface }).then(r => r.isCopied),

    readText: path => $.fs.read(path),
    stat: (path, resolve) => $.fs.stat(path, { resolve }),
    exists: path => $.fs.exists(path),

    // Newer than the floor (2.1.333): an engine without it rejects here, and the session's start names the path instead.
    transcriptPath: async () => {
      const { transcriptPath } = await ($.session as unknown as { info: () => Promise<{ transcriptPath?: string }> }).info()
      return transcriptPath === undefined || transcriptPath === '' ? null : transcriptPath
    },
    readRange: (path, offset, length) => ($.fs.read as unknown as (path: string, range: { offset: number; length: number }) => Promise<string>)(path, { offset, length }),
    writeText: (path, text) => $.fs.write(path, text).then(() => undefined),

    storeGet: key => $.store.get(key),
    storeRead: async key => {
      const held = await ($.store.get as unknown as (key: string, options: { isVersioned: true }) => Promise<unknown>)(key, { isVersioned: true })
      // Before 2.1.333 the option is not known, and the value itself comes back.
      return isRecord(held) && typeof held.version === 'number' && Object.keys(held).every(k => k === 'value' || k === 'version') ? { value: held.value, version: held.version } : { value: held, version: null }
    },
    storeSetIf: async (key, value, version) => {
      const answer = await ($.store.set as unknown as (key: string, value: unknown, options: { ifVersion: number }) => Promise<{ isSet?: boolean } | undefined>)(key, value, { ifVersion: version })
      return answer?.isSet !== false
    },
    storeKeys: () => $.store.keys(),
    storeSet: (key, value) => $.store.set(key, value),
    storeDelete: key => $.store.delete(key),

    settings: source => $.settings.read(source === undefined ? undefined : { source }),
    cacheTtlConfig: async () => ({
      force5m: await $.env.get('FORCE_PROMPT_CACHING_5M'),
      envTtl: await $.env.get('CLAUDE_CODE_PROMPT_CACHE_TTL'),
      setting: ((await $.settings.read().catch(() => ({}))) as Record<string, unknown>).promptCacheTtl,
      enable1h: await $.env.get('ENABLE_PROMPT_CACHING_1H'),
    }),
    configEnv: async () => ({
      claudeConfigDir: await $.env.get('CLAUDE_CONFIG_DIR'),
      userProfile: await $.env.get('USERPROFILE'),
      home: await $.env.get('HOME'),
    }),
    formerHud: () => $.state.get(FORMER_HUD).then(read => read.value),
    isStandbyNoted: () => $.state.get(STANDBY).then(read => read.value?.isNoted === true),
    noteStandby: () => $.state.set(STANDBY, { isNoted: true }).then(() => undefined),
    // The CPU and memory samplers: each one program by name with fixed arguments, no shell, reading
    // machine-wide totals only (the 2 in each is SAMPLER_EVERY_SEC).
    spawnSampler: platform =>
      platform === 'windows'
        ? $.process.spawn({ argv: ['typeperf.exe', '\\Processor(_Total)\\% Processor Time', '\\Memory\\Available Bytes', '-si', '2'] })
        : $.process.spawn({ argv: ['top', '-l', '0', '-s', '2', '-n', '0'] }),
    systemInfo: () => $.process.run(['systeminfo.exe', '/fo', 'csv', '/nh'], { timeoutMs: 30_000 }),
    memoryLevel: () => $.process.run(['sysctl', '-n', 'kern.memorystatus_level'], { timeoutMs: 5_000 }),
    // Services & Ports: one look at what listens on this machine, when a server starts, at a handoff, or when asked.
    listPorts: platform =>
      platform === 'windows'
        ? $.process.run(['powershell.exe', '-NoProfile', '-NonInteractive', '-Command', WINDOWS_PORTS], { timeoutMs: 15_000 })
        : platform === 'macos'
          ? $.process.run(['lsof', '-nP', '-iTCP', '-sTCP:LISTEN', '-Fpn'], { timeoutMs: 10_000 })
          : $.process.run(['ss', '-H', '-ltnp'], { timeoutMs: 10_000 }),
    listProcesses: () => $.process.run(['ps', '-axo', 'pid=,ppid=,rss=,time=,lstart=,comm='], { timeoutMs: 10_000, env: { LC_ALL: 'C' } }),
    processArgs: pids => $.process.run(['ps', '-o', 'pid=,args=', '-p', pids.map(Number).join(',')], { timeoutMs: 10_000 }),
    repoRoot: () => $.session.repo().then(r => r?.root ?? null),
    gitStatus: () => $.process.run(['git', 'status', '--porcelain=v1', '--branch', '--untracked-files=normal'], { timeoutMs: 10_000 }),
    hashFiles: paths => $.process.run(['git', 'hash-object', '--no-filters', '--', ...paths], { timeoutMs: 10_000 }),
    gitHead: () => $.process.run(['git', 'rev-parse', '--verify', '-q', 'HEAD'], { timeoutMs: 5_000 }),

    publishHud: v => $.state.set(HUD, v).then(() => undefined),
    publishPane: v => $.state.set(PANE, v).then(() => undefined),
    publishLive: v => $.state.set(LIVE, v).then(() => undefined),
    publishGlance: v => $.state.set(GLANCE, v).then(() => undefined),
    publishResources: v => $.state.set(RESOURCES, v).then(() => undefined),
    publishRuntime: v => $.state.set(RUNTIME, v).then(() => undefined),
    publishExtensions: v => $.state.set(EXTENSIONS, v).then(() => undefined),
    publishChain: v => $.state.set(CHAIN, v).then(() => undefined),
    publishActivity: v => $.state.set(ACTIVITY, v).then(() => undefined),
    publishPermissions: v => $.state.set(PERMISSIONS, v).then(() => undefined),
    publishSecurity: v => $.state.set(SECURITY, v).then(() => undefined),
    publishFocus: v => $.state.set(FOCUS, v).then(() => undefined),
    publishSpinner: v => $.state.set(SPINNER, v).then(() => undefined),
    publishOps: v => $.state.set(OPS, v).then(() => undefined),
    publishHistory: v => $.state.set(HISTORY, v).then(() => undefined),

    saveAutopilotRecord: record => $.state.set(AUTOPILOT, { record }).then(() => undefined),
    loadAutopilotRecord: () => $.state.get(AUTOPILOT).then(read => read.value?.record ?? null),
    savePolicyMemo: memo => $.state.set(POLICY, memo).then(() => undefined),
    loadPolicyMemo: () => $.state.get(POLICY).then(read => read.value ?? null),
    saveCacheMemo: memo => $.state.set(CACHE_MEMO, memo).then(() => undefined),
    loadCacheMemo: () => $.state.get(CACHE_MEMO).then(read => read.value ?? null),
    saveAgentLedger: list => $.state.set(AGENT_LEDGER, list).then(() => undefined),
    loadAgentLedger: () => $.state.get(AGENT_LEDGER).then(read => read.value ?? null),

    engineServers: () => $.state.get(ENGINE_SERVERS as never).then(read => listedOf((read as { value?: unknown }).value)),
    enginePlugins: () => $.state.get(ENGINE_PLUGINS as never).then(read => listedOf((read as { value?: unknown }).value)),
    // `tool.offer` is newer than the oldest engine supported: one that does not know it refuses here, and nothing was asked.
    invalidateOffers: () => {
      try {
        $.ui.invalidate('tool.offer' as never)
      } catch {
        // An older Claude Code: Extensions says that hiding a tool needs a newer one.
      }
    },
    invalidateListing: () => $.ui.invalidate('prompt.attachment'),
    connectServer: name => $.mcp.connect(name as never).then(r => r as { isConnected: boolean; message?: string }),
    agentLimits: async () => {
      const limits = await ($.agent as unknown as { limits: () => Promise<unknown> }).limits()
      return isRecord(limits) && typeof limits.concurrent === 'number' && typeof limits.depth === 'number' ? { concurrent: limits.concurrent, depth: limits.depth, isBackgroundEnabled: limits.isBackgroundEnabled !== false } : null
    },
    invalidateDescribes: () => $.ui.invalidate('tool.describe'),
    invalidatePromptContext: () => $.ui.invalidate('prompt.context'),
    trace: text => $.ui.log(text, { to: 'debug' }),
  }
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

/** One of Claude Code's own lists, in the fields read here; null for anything else. */
const listedOf = (v: unknown): { name: string; scope: string; state: string }[] | null =>
  Array.isArray(v) ? v.filter(isRecord).map(x => ({ name: String(x.name ?? ''), scope: String(x.scope ?? ''), state: String(x.state ?? '') })).filter(x => x.name !== '') : null

export const register: Register = on => {
  const rt = new Runtime()
  const actions = actionsOf(rt)
  /**
   * The surface's element table and what it is drawn with. `finish`: Claude Desktop's (ui/desk/finish.ts), set here, where every
   * drawing begins, so all of the drawing is made in it; only Desktop's own look takes one (the status bar and the panel, which
   * pass the setting), every other drawing Sentinel Glass's, the transcript's rows (Focus) included.
   */
  const kitOf = (table: Parameters<typeof uiOf>[0], columns: number, surface: RenderSurface, placement?: Kit['placement'], finish?: DesktopTheme): Kit => {
    const caps = Views.capsOf(rt.engineVersion)
    const ui = uiOf(table, surface)
    const isOwnLook = surface === 'desktop' && caps.card === true && ui.Svg !== undefined && finish !== undefined
    const id = isOwnLook ? finishOf(finish) : 'glass'
    setFinish(id)
    return {
      ui: id === 'glass' ? ui : finishUi(ui, PALETTES[id]),
      actions,
      columns: Math.max(20, columns),
      surface,
      now: Date.now(),
      openPicker: null,
      placement,
      caps,
    }
  }

  // -------------------------------------------------------------------------
  // Session lifecycle

  on('session.start', async ($, e, next) => {
    if (rt.host === null) rt.bind(hostOf($))
    const started = await next(e)
    // Control Room still runs in this session (an update loaded both): stand by until it restarts.
    if (await rt.checkStandby()) return started
    await rt.onSessionStart(e)
    return started
  })

  on('session.end', async ($, e, next) => {
    if (rt.isStandby) return next(e)
    if (rt.host === null) rt.bind(hostOf($))
    await rt.onSessionEnd(e).catch(() => undefined)
    return next(e)
  })

  // A session begins, or a fresh context after /clear: noted, and passed on unchanged (the fresh
  // context's notes ride its first prompt instead, so the session's start is Claude Code's own).
  on('classic.SessionStart', async ($, e, next) => {
    if (rt.isStandby) return next(e)
    if (rt.host === null) rt.bind(hostOf($))
    if (e.permission_mode !== undefined) rt.permissionMode = e.permission_mode
    await rt.onClassicSessionStart({
      source: e.source,
      sessionId: e.session_id,
      model: e.model,
      transcriptPath: e.transcript_path,
      // A resumed session: Claude Code's own word on its cache (the Cold Resume Guard's facts).
      secondsSince: e.seconds_since_last_response,
      contextTokens: e.context_tokens,
      isCacheExpired: e.prompt_cache_likely_expired,
      usd: e.estimated_cache_write_usd,
    })
    return next(e)
  }).catch(($, e, next) => next(e))

  on('classic.UserPromptSubmit', ($, e, next) => {
    if (rt.isStandby) return next(e)
    if (e.permission_mode !== undefined) rt.permissionMode = e.permission_mode
    return next(e)
  }).catch(($, e, next) => next(e))

  on('session.attach', async ($, e, next) => {
    if (rt.isStandby) return next(e)
    const answer = await next(e)
    if (!rt.surfaces.includes(e.surface)) rt.surfaces = [...rt.surfaces, e.surface]
    rt.publisher.mark('pane')
    return answer
  })

  on('session.measure', ($, e, next) => {
    if (rt.isStandby) return next(e)
    rt.onMeasure(e)
    return next(e)
  })

  on('session.compact', async ($, e, next) => {
    if (rt.isStandby) return next(e)
    const answer = await next(e)
    if (e.agentId === undefined) rt.onCompacted(e.trigger, answer)
    // A subagent compacting its own context (natively, in its own window): noted on its row.
    else if (answer.skip === undefined) rt.ops.noteAgentCompaction(e.agentId, answer.tokensAfter)
    return answer
  }).catch(($, e, next) => next(e))

  // Claude Code's own word that a subagent started and stopped: more evidence for the Agents section (a row for
  // an agent whose spawn this runtime never saw; an end its turn.complete did not report).
  on('classic.SubagentStart', ($, e, next) => {
    if (!rt.isStandby && e.agent_id !== '') rt.ops.noteSubagentStart(e.agent_id, e.agent_type)
    return next(e)
  }).catch(($, e, next) => next(e))

  on('classic.SubagentStop', async ($, e, next) => {
    const answer = await next(e)
    if (!rt.isStandby && e.agent_id !== '' && answer.block === undefined && answer.preventContinuation !== true) rt.ops.noteSubagentStop(e.agent_id, e.agent_type, e.last_assistant_message ?? '')
    return answer
  }).catch(($, e, next) => next(e))

  // -------------------------------------------------------------------------
  // Prompts and the system prompt

  on('prompt.submit', async ($, e, next) => {
    if (rt.isStandby) return next(e)
    if (rt.host === null) rt.bind(hostOf($))
    await rt.ensureLoaded()
    // Security, when it is on, before anything else keeps or passes on the words: a credential in them is masked or asked about.
    const looked = await rt.lookedAtPrompt(e)
    if (looked !== null && 'drop' in looked) return looked
    if (looked !== null) e = { ...e, text: looked.text }
    // A handoff under way first: an instruction about it ("handoff now") is acted on and never sent, and
    // other words are not let into a context about to be cleared unasked. Then the Cold Resume Guard:
    // before a message re-reads a large context whose cache has surely lapsed, ask (nothing is sent
    // yet). The Run Budget asks once at a limit set to Ask. Any of them may keep the message.
    const held = (await rt.handoffGuard(e)) ?? (await rt.ops.coldGuard(e)) ?? (await rt.ops.budgetGuard(e))
    if (held !== null) return held
    // The origin tells a background task's notification (and the turn it starts) from the person's prompt;
    // its end is timed by the engine's clock, as the handoff's other steps are.
    const origin: { kind: string } | undefined = e.origin
    const now = origin?.kind === 'task-notification' ? await $.clock.now() : undefined
    const extra = rt.onPromptSubmit(e.text, e.origin, e.turnId, now)
    return next(extra.length === 0 ? e : { ...e, context: [...(e.context ?? []), ...extra] })
  }).catch(($, e, next) => next(e))

  // The fresh context after Control Room's own handoff: its first message carries the notes as one
  // more context block, once (the run, the notes file's path, the milestones, the objective).
  on('prompt.context', ($, e, next) => {
    if (rt.isStandby) return next(e)
    const notes = rt.takeFreshContext()
    return next(notes === null ? e : { ...e, blocks: [...e.blocks, { name: 'contextAutopilot', text: notes }] })
  }).catch(($, e, next) => next(e))

  // The system prompt's own section. The settings are loaded first, whichever hook is the session's
  // first: a request is never composed from defaults while the person's settings are still loading.
  on('prompt.compose', async ($, e, next) => {
    if (rt.isStandby) return next(e)
    if (rt.host === null) rt.bind(hostOf($))
    await rt.ensureLoaded()
    const answer = await next(e)
    const section = rt.measured(() => rt.composeSection(e.outputStyle, e.traits))
    if (section === null) return answer
    return { sections: [...answer.sections.filter(s => s.id !== POLICY_SECTION_ID), section] }
  }).catch(($, e, next) => next(e))

  // -------------------------------------------------------------------------
  // Turns

  on('turn.start', async ($, e, next) => {
    if (rt.isStandby) return next(e)
    await rt.onTurnStart({ turnId: e.turnId, text: e.text })
    return next(e)
  })

  on('turn.step', async function* ($, e, next) {
    if (rt.isStandby) return yield* next(e)
    if (rt.host === null) rt.bind(hostOf($))
    await rt.ensureLoaded()
    rt.measured(() => rt.stepRequest(e))
    // The request goes on exactly as Claude Code made it.
    const answer = yield* next(e)
    rt.measured(() => rt.stepResponse(e, answer))
    return answer
  })

  on('turn.complete', async ($, e, next) => {
    if (rt.isStandby) return next(e)
    const answer = await next(e)
    await rt.onTurnComplete({ agentId: e.agentId, reason: e.reason, answer: e.answer })
    return answer
  })

  // Model switches: the engine reports the cache's state and lifetime. With a large
  // warm cache, a switch the person makes is confirmed first (Cache Guardian).
  on('classic.PreModelSwitch', async ($, e, next) => {
    if (rt.isStandby) return next(e)
    const answer = await next(e)
    if (answer.permissionDecision === 'deny' || answer.permissionDecision === 'ask') return answer
    const reason = rt.onPreModelSwitch(e)
    return reason === null ? answer : { ...answer, permissionDecision: 'ask' as const, permissionDecisionReason: reason }
  }).catch(($, e, next) => next(e))

  on('classic.PostModelSwitch', ($, e, next) => {
    if (rt.isStandby) return next(e)
    rt.onPostModelSwitch(e)
    return next(e)
  }).catch(($, e, next) => next(e))

  // Notes for Claude while it works (a setting changed, the machine is busy, the handoff is coming)
  // go with the next batch of tool results, as Claude Code's own hook context: filed with that batch,
  // so every later request reads the conversation exactly as this one did (app/notes.ts). Main
  // conversation only: a subagent's batch carries its `agent_id`.
  on('classic.PostToolBatch', async ($, e, next) => {
    const answer = await next(e)
    if (rt.isStandby) return answer
    // An agent's batch carries only what Security has to say about what that agent just read.
    const own = e.agent_id === undefined ? null : rt.security.takeAgentNote(e.agent_id)
    const notes = e.agent_id === undefined ? rt.notesForBatch() : own === null ? [] : [own]
    return notes.length === 0 ? answer : { ...answer, additionalContext: [...(answer.additionalContext ?? []), ...notes] }
  }).catch(($, e, next) => next(e))

  // Claude Code's record that the API found the conversation's earlier part changed and dropped the
  // thinking made over it (`thinking_drop`): proof of why the next request rebuilds the cache. Only
  // the row's kind is read; the row is passed on unchanged.
  on('session.append', { door: 'attachment' }, async ($, e, next) => {
    if (!rt.isStandby && e.agentId === undefined && e.message.name === 'thinking_drop') rt.cache.noteHistoryChanged(rt.clock())
    return next(e)
  }).catch(($, e, next) => next(e))

  on('classic.Stop', async ($, e, next) => {
    if (rt.isStandby) return next(e)
    const answer = await next(e)
    if (answer.block !== undefined || answer.preventContinuation === true) return answer
    const block = await rt.onStop({
      stopHookActive: e.stop_hook_active,
      lastMessage: e.last_assistant_message ?? '',
      background: e.background_tasks ?? [],
      wakeups: e.session_crons ?? [],
      permissionMode: e.permission_mode,
    })
    return block === null ? answer : { ...answer, block }
  }).catch(($, e, next) => next(e))

  // A turn Claude Code ended on an API error: a rate limit is the plan's limit reached (the status bar's 5H reads it).
  on('classic.StopFailure', ($, e, next) => {
    if (!rt.isStandby) rt.onStopFailure(e.error)
    return next(e)
  }).catch(($, e, next) => next(e))

  // -------------------------------------------------------------------------
  // Tools: permissions, resources, activity

  // Control Room's own milestones tool, offered only where Claude Code has no task list.
  // Registered before the general hook, so it answers the call itself.
  on('tool.call', { tool: /^mcp__project-sentinel__milestones$/ }, async ($, e, next) => {
    if (rt.isStandby) return next(e)
    if (rt.host === null) rt.bind(hostOf($))
    await rt.ensureLoaded()
    return { result: rt.recordMilestones(isRecord(e) ? { ...e } : {}, e.agentId) }
  })

  // The Decision Inbox's tool (Run → Operations): the question waits for the person; Claude is told what to do meanwhile.
  on('tool.call', { tool: /^mcp__project-sentinel__decision_request$/ }, async ($, e, next) => {
    if (rt.isStandby) return next(e)
    if (rt.host === null) rt.bind(hostOf($))
    await rt.ensureLoaded()
    return { result: rt.ops.decisionTool(isRecord(e) ? { ...e } : {}, e.agentId) }
  })

  on('tool.call', async ($, e, next) => {
    if (rt.isStandby) return next(e)
    if (rt.host === null) rt.bind(hostOf($))
    const tool = String(e.tool)
    const input: Record<string, unknown> = isRecord(e) ? { ...e } : {}
    const refusal = await rt.beforeTool(tool, input, e.tool_use_id, e.agentId)
    if (refusal !== null) return { deny: refusal }
    let answer: Awaited<ReturnType<typeof next>> | undefined
    try {
      answer = await next(e)
      return ((rt.lookedAt(tool, input, answer, e.agentId) ?? answer) as typeof answer)
    } finally {
      rt.measured(() => rt.afterTool(tool, input, e.tool_use_id, answer, e.agentId))
    }
  }).catch(($, e, next) => {
    // Fail safe: a crash in the full classifier still never lets an obvious catastrophe through.
    const raw = (e as unknown as Record<string, unknown>).command
    const command = isShellTool(String(e.tool)) && typeof raw === 'string' ? raw : ''
    if (!next.called && command !== '' && isObviouslyDangerous(command)) {
      return { deny: 'Control Room Permission Policy: refused a dangerous command (safety fallback).' }
    }
    return next(e)
  })

  // -------------------------------------------------------------------------
  // Subagents

  on('agent.offer', async ($, e, next) => {
    if (rt.isStandby) return next(e)
    if (rt.host === null) rt.bind(hostOf($))
    await rt.ensureLoaded()
    return rt.isAgentOffered(e) ? next(e) : { isOffered: false }
  }).catch(($, e, next) => (rt.settings.subagents.mode === 'block' ? { isOffered: false } : next(e)))

  on('agent.spawn', async ($, e, next) => {
    if (rt.isStandby) return next(e)
    if (rt.host === null) rt.bind(hostOf($))
    const decision = await rt.onAgentSpawn(e)
    if (decision.deny !== undefined) return { deny: decision.deny }
    // The agent shows from its spawn (its id, model, background, fork, parent, a workflow run's place);
    // its slot is released whatever the start's outcome.
    let answer: Awaited<ReturnType<typeof next>> | undefined
    rt.agents.inFlight += 1
    try {
      answer = await next(decision.model === undefined ? e : { ...e, model: decision.model })
      return answer
    } finally {
      rt.agents.inFlight = Math.max(0, rt.agents.inFlight - 1)
      rt.onAgentSpawned(e, answer, decision.isReserved === true, decision.model)
    }
  }).catch(($, e, next) =>
    rt.settings.subagents.mode === 'block' && !next.called ? { deny: 'Control Room: subagents are disabled in this session.' } : next(e),
  )

  // -------------------------------------------------------------------------
  // Extensions: what Claude is offered in this project. Each answer only narrows; with no choice made, every question
  // is passed on as it came.

  // The list of skills a context is given, at its start and after a compaction: this project's choices carried out in it.
  on('prompt.attachment', { type: 'skill_listing' }, async ($, e, next) => {
    if (rt.isStandby) return next(e)
    await rt.extensions.ready(rt.host ?? hostOf($))
    const text = rt.extensions.listing(e.text, e.agentId !== undefined)
    return next(text === e.text ? e : { ...e, text })
  }).catch(($, e, next) => next(e))

  // The settings as Claude Code merges them (2.1.304): a skill turned off in this project joins `skillOverrides`, only ever
  // stricter than the files say. A read of one source alone is left as it is, so what the person's files hold can still be seen.
  on('settings.read', async ($, e, next) => {
    const answer = await next(e)
    if (rt.isStandby || (e as { source?: unknown }).source !== undefined || !isRecord(answer) || !isRecord(answer.value)) return answer
    await rt.extensions.ready(rt.host ?? hostOf($))
    const value = rt.extensions.overlay(answer.value, next.origin.plugin === 'engine')
    return value === answer.value ? answer : ({ ...answer, value } as typeof answer)
  }).catch(($, e, next) => next(e))

  // A server at the session's start (2.1.323): one the person holds in this project is not dialled. /mcp says who holds it.
  on('mcp.connect', async ($, e, next) => {
    // Only Claude Code's own dial at the session's start: another mod's call, or the person's Connect now, is theirs.
    if (rt.isStandby || next.origin.plugin !== 'engine') return next(e)
    await rt.extensions.ready(rt.host ?? hostOf($))
    if (rt.extensions.mayConnect(e.server)) return next(e)
    return { value: { isConnected: false as const, reason: 'disabled' as const, message: 'Held by Project Sentinel in this project, as you chose: Extensions → Servers.' } }
  }).catch(($, e, next) => next(e))

  // Each tool, to the main conversation or an agent (`tool.offer`, 2.1.331). The namespace with `for` is that event and no
  // other, so a Claude Code from before it loads this module too, and never asks.
  // Its shapes are newer than the declarations this module is checked against, so they are read as plain records.
  on('tool.*', { for: ['list', 'call'] } as never, (async ($: EngineInterface, e: unknown, next: (e: never) => Promise<unknown>) => {
    if (rt.isStandby || !isRecord(e) || typeof e.tool !== 'string') return next(e as never)
    await rt.extensions.ready(rt.host ?? hostOf($))
    const agent = typeof e.agentId === 'string' ? { id: e.agentId, type: typeof e.subagentType === 'string' ? e.subagentType : '' } : null
    const own = rt.extensions.offer(e.tool, e.for === 'call' ? 'call' : 'list', agent)
    if (own === null) return next(e as never)
    if ('isOffered' in own) return own
    return { ...((await next(e as never)) as object), ...own }
  }) as never)

  // -------------------------------------------------------------------------
  // Commands

  // The person ran /advisor themself: what it set is read back (the panel shows the setting, never a guess).
  on('command.run', { command: 'advisor' }, async ($, e, next) => {
    const answer = await next(e)
    if (!rt.isStandby && rt.host !== null) void rt.refreshAdvisor()
    return answer
  }).catch(($, e, next) => next(e))

  on('command.run', { command: ['control-room', 'cr'] }, async ($, e, next) => {
    if (rt.isStandby) return next(e)
    if (rt.host === null) rt.bind(hostOf($))
    if (!rt.isOwnCommand(e.command)) return next(e)
    await rt.ensureLoaded()
    return rt.runCommand(e.args)
  }).catch(($, e, next) =>
    next.called ? next(e) : { text: 'Control Room could not complete that command (details in the debug log: claude --debug).' },
  )

  // Kit's module reports that it could not draw: leave it out from now on, so the status bar draws without it.
  on('ui.message', async ($, e, next) => {
    if (rt.isStandby) return next(e)
    const answer = await next(e)
    if (e.element === 'kit' && isRecord(e.data) && typeof e.data.fault === 'string') {
      rt.companionFault = e.data.fault.slice(0, 160)
      rt.publisher.mark('hud')
    }
    return answer
  }).catch(($, e, next) => next(e))

  on('ui.close', { id: PANE_ID }, async ($, e, next) => {
    if (rt.isStandby) return next(e)
    const answer = await next(e)
    if (answer.deny === undefined) {
      rt.ui.isPaneOpen = false
      rt.publisher.mark('hud')
    }
    return answer
  }).catch(($, e, next) => next(e))

  // -------------------------------------------------------------------------
  // Drawing

  const barCards = new CardNumbers()
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (rt.isStandby) return next(e)
    if (e.props.hasSurvey || e.surface === 'mobile') return next(e)
    const hud = await read($, hudAtom)
    if (!hud.isVisible) return next(e)
    const below = await next(e)
    // Kit, the companion, on a lane of its own: its surface module plays it on the surface's own clock.
    let stage: RenderElement | null = null
    if (hud.companion !== null && (e.surface === 'terminal' || e.surface === 'desktop')) {
      const ui = $.ui.resolve(e)
      const kitProps = { ...hud.companion, surface: e.surface }
      // Five rows in the terminal; on Desktop the lane is as tall as the image the module draws.
      stage =
        e.surface === 'terminal' ? (
          <ui.Client key="kit" module="./kit.client.tsx" props={kitProps} height={5} flexGrow={1} />
        ) : (
          <ui.Client key="kit" module="./kit.client.tsx" props={kitProps} flexGrow={1} />
        )
    }
    const kit = kitOf($.ui.resolve(e), e.props.bodyColumns, e.surface, undefined, hud.finish ?? DEFAULT_FINISH)
    const own = isGlass(kit)
      ? barCards.apart(kit, glassHud(kit, hud, stage, e.props.maxRows), JSON.stringify([hud, e.props.bodyColumns, e.props.maxRows]))
      : hudView(kit, hud, stage, e.props.maxRows)
    if (below.type === 'engine') return own
    const { Box } = $.ui.resolve(e)
    return (
      <Box flexDirection="column">
        {own}
        {below}
      </Box>
    )
  })

  on('ui.render', { component: 'Pane', requestId: PANE_ID }, async ($, e, next) => {
    if (rt.isStandby) return next(e)
    const pane = await read($, paneAtom)
    const placement = placementOf((e.props as { placement?: unknown }).placement)
    // Only what this view draws from: the page is drawn again when one of these changes, and not otherwise.
    const needs = placement === 'widget' ? ['glance'] : viewOf(pane.tab, pane.view).needs
    const data = {
      pane,
      glance: needs.includes('glance') ? await read($, glanceAtom) : undefined,
      live: needs.includes('live') ? await read($, liveAtom) : undefined,
      resources: needs.includes('resources') ? await read($, resourcesAtom) : undefined,
      runtime: needs.includes('runtime') ? await read($, runtimeAtom) : undefined,
      extensions: needs.includes('extensions') ? await read($, extensionsAtom) : undefined,
      chain: needs.includes('chain') ? await read($, chainAtom) : undefined,
      activity: needs.includes('activity') ? await read($, activityAtom) : undefined,
      permissions: needs.includes('permissions') ? await read($, permissionsAtom) : undefined,
      security: needs.includes('security') ? await read($, securityAtom) : undefined,
      ops: needs.includes('ops') ? await read($, opsAtom) : undefined,
      history: needs.includes('history') ? await read($, historyAtom) : undefined,
    }
    const scroll = (e.props as { scroll?: { offset?: unknown; bodyRows?: unknown } }).scroll
    const rows = scroll?.bodyRows
    if (e.surface === 'desktop' && placement !== 'widget') rt.scrollTrace.note(rt.clock(), scroll?.offset, rows, `${pane.tab}/${pane.view}`)
    return paneView({ ...kitOf($.ui.resolve(e), e.props.bodyColumns, e.surface, placement, pane.settings.ui.desktopTheme), rows: typeof rows === 'number' && rows > 0 ? rows : undefined, top: typeof scroll?.offset === 'number' && scroll.offset > 0 ? scroll.offset : 0 }, data)
  })

  on('ui.render', { component: 'ToolUse' }, async ($, e, next) => {
    if (rt.isStandby) return next(e)
    const focus = await read($, focusAtom)
    if (!focus.isOn) return next(e)
    const kit = kitOf($.ui.resolve(e), e.viewport?.columns ?? 100, e.surface)
    if (focus.expanded.includes(e.props.tool_use_id)) {
      const { Box } = kit.ui
      return (
        <Box flexDirection="column">
          {collapseBar(kit, e.props.tool_use_id)}
          {await next(e)}
        </Box>
      )
    }
    if (focus.tools === 'hidden') return hiddenRow(kit)
    return compactToolRow(kit, e.props)
  })

  on('ui.render', { component: 'ToolResult' }, async ($, e, next) => {
    if (rt.isStandby) return next(e)
    const focus = await read($, focusAtom)
    if (!focus.isOn || focus.expanded.includes(e.props.tool_use_id)) return next(e)
    const isDiff = isEditTool(e.props.tool)
    const isShown = isDiff ? focus.diffs : focus.results
    if (isShown || e.props.isErrored) return next(e)
    return hiddenRow(kitOf($.ui.resolve(e), 40, e.surface))
  })

  on('ui.render', { component: 'ToolGroup' }, async ($, e, next) => {
    if (rt.isStandby) return next(e)
    const focus = await read($, focusAtom)
    if (!focus.isOn || focus.tools !== 'hidden' || e.props.isExpanded) return next(e)
    return hiddenRow(kitOf($.ui.resolve(e), 40, e.surface))
  })

  on('ui.render', { component: 'Spinner' }, async ($, e, next) => {
    if (rt.isStandby) return next(e)
    const spinner = await read($, spinnerAtom)
    if (spinner.line === null) return next(e)
    return next({ ...e, props: { ...e.props, message: spinner.line } })
  })

  on('ui.render', { component: 'SessionMode' }, async ($, e, next) => {
    if (rt.isStandby) return next(e)
    const hud = await read($, hudAtom)
    const label = hud.frontier.isOn && hud.profile.id !== 'frontier' ? 'Frontier Max' : hud.profile.id === 'normal' ? null : hud.profile.name
    if (label === null) return next(e)
    return next({ ...e, props: { ...e.props, modes: [...e.props.modes, `◆ ${label}`] } })
  })

}
