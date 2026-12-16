/**
 * The Runtime Manager's eyes: Claude's background tasks across contexts, what each one's output says, and the ports its
 * servers listen on (features/services.ts judges whose a port is).
 *
 * It looks at the machine only at a moment that calls for it: a few seconds after a server started, before a fresh
 * context is told what runs, when a command failed on a port already taken, and when the person opens Services (or asks
 * again). No timer repeats. With Services & Ports off it never looks; the list of tasks is Claude Code's own and stays.
 *
 * It stops nothing but Claude Code's own tasks, through Claude Code (Runtime.stopBackgroundTask). A program outside them
 * is shown, never touched.
 */

import { maskSecrets } from '../core/mask'
import * as fmt from '../core/format'
import { clean, cleanBlock } from '../core/text'
import * as Background from '../features/background'
import { runningOf } from '../features/dependencies'
import * as Services from '../features/services'
import type { RuntimeView, TaskRowView } from '../../types'
import type { Runtime } from './runtime'

/** A server needs a moment to take its port; one that installs or compiles first is looked for once more. */
const AFTER_START_MS = 4_000
const AFTER_START_AGAIN_MS = 20_000
/** Opening the page reads again what is older than this. */
const FRESH_MS = 10_000
/** A handoff waits for a look at most this long. */
const HANDOFF_PATIENCE_MS = 3_000
/** How much of the end of a task's output is read: for its port, and when the person opens it. */
const TAIL_BYTES = 12 * 1024
const TAIL_LINES = 40
/** Tasks kept after they ended. */
const ENDED_KEPT = 6

type Task = {
  id: string
  type: string
  description: string
  command: string | null
  class: Background.TaskClass
  why: string | null
  since: number | null
  outputPath: string | null
  output: string
  endedAt: number | null
  status: string | null
}

/** Claude Code's own sentence for a command sent to the background names the file its output goes to. */
export const outputPathIn = (text: string): string | null => /Output is being written to: (.+?\.output)\b/.exec(text)?.[1] ?? null

export class ServiceWatch {
  private readonly tasks = new Map<string, Task>()
  private services: Services.Service[] = []
  private doubles: { what: string; ports: number[] }[] = []
  private others = 0
  /** Every port something listened on at the last look, whoever's it is. */
  private listening = new Set<number>()
  private at: number | null = null
  private error: string | null = null
  private looking: Promise<void> | null = null
  /** Ports Claude's commands and pages named in this session. */
  private readonly used = new Set<number>()
  /** A port a program could not take, and what held it when looked at. */
  private conflict: { port: number; what: string; at: number; holder: string | null } | null = null
  private known = new Set<string>()

  constructor(private readonly rt: Runtime) {}

  isOn(): boolean {
    return this.rt.settings.runtime.services
  }

  // -------------------------------------------------------------------------
  // What Claude Code says of its tasks

  /** A command went to the background: its id, its words, and where its output goes. */
  started(input: { id: string; command: string; description: string; text: string }): void {
    const verdict = Background.classifyTask({ id: input.id, type: 'shell', description: input.description, command: input.command })
    const was = this.tasks.get(input.id)
    this.tasks.set(input.id, {
      id: input.id,
      type: 'shell',
      description: clean(input.description || input.command, 100),
      command: clean(input.command, 400),
      class: verdict.class,
      why: verdict.why,
      since: was?.since ?? Date.now(),
      outputPath: outputPathIn(input.text) ?? was?.outputPath ?? null,
      output: was?.output ?? '',
      endedAt: null,
      status: null,
    })
    this.trim()
    if (verdict.class !== 'finite') this.lookAfter(AFTER_START_MS, 'a background command started', input.id)
    this.mark()
  }

  /** The tasks in flight as a turn stopped: Claude Code's own list, with each one's class. */
  listed(list: readonly { id: string; type: string; description: string; command?: string | undefined; class: Background.TaskClass; why: string | null }[]): void {
    const now = Date.now()
    const running = new Set(list.map(t => t.id))
    for (const t of list) {
      const was = this.tasks.get(t.id)
      this.tasks.set(t.id, { outputPath: null, output: '', since: null, ...was, id: t.id, type: t.type, description: clean(t.description || t.command || `a ${t.type} task`, 100), command: t.command === undefined ? (was?.command ?? null) : clean(t.command, 400), class: t.class, why: t.why, endedAt: null, status: null })
    }
    // Not in the list any more and no end was reported: over, how is not known.
    for (const t of this.tasks.values()) if (t.endedAt === null && !running.has(t.id)) this.tasks.set(t.id, { ...t, endedAt: now, status: null })
    this.trim()
    this.mark()
  }

  /** A task ended, as Claude Code reports it. False when it was already known to be over. */
  ended(id: string, status: string | null): boolean {
    const t = this.tasks.get(id)
    if (t === undefined) return true
    const isNews = t.endedAt === null || t.status === null
    this.tasks.set(id, { ...t, endedAt: t.endedAt ?? Date.now(), status: status ?? t.status })
    if (isNews && this.services.some(s => s.taskId === id)) this.services = this.services.filter(s => s.taskId !== id)
    this.trim()
    this.mark()
    return isNews
  }

  /** A command or an address Claude used: the local ports it names are the work's to know about. */
  named(text: string): void {
    if (!this.isOn() || text.length > 20_000) return
    for (const p of Services.portsIn(text)) if (this.used.size < 64) this.used.add(p)
  }

  /** A command failed: when its words say a port was taken, what holds it is looked up once. */
  failed(text: string, what: string): void {
    const port = this.isOn() ? Services.conflictIn(text.slice(0, 20_000)) : null
    if (port === null) return
    this.conflict = { port, what: clean(what, 80), at: Date.now(), holder: null }
    void this.look('a port was already taken')
  }

  /** Why the last look gave no list; null: it did. */
  failure(): string | null {
    return this.error
  }

  isListening(port: number): boolean {
    return this.listening.has(port)
  }

  /** The running task a person means by its id or by words of its description; or why none is meant. */
  runningTask(words: string): { id: string; description: string } | { error: string } {
    const running = this.taskRows().filter(t => t.endedAt === null)
    const want = words.toLowerCase()
    const found = running.filter(t => t.id.toLowerCase() === want)
    const named = found.length > 0 ? found : running.filter(t => t.description.toLowerCase().includes(want))
    if (named.length === 1) return { id: named[0]!.id, description: named[0]!.description }
    const list = (named.length > 1 ? named : running).slice(0, 6).map(t => `${t.id} (${t.description})`).join(', ')
    return { error: running.length === 0 ? 'No background task is running.' : named.length > 1 ? `Which one? ${list}.` : `No running task is called “${clean(words, 60)}”. Running: ${list}.` }
  }

  /** Over as far as Claude Code's own list says: it was seen running, and is not any more. */
  isOver(id: string): boolean {
    return (this.tasks.get(id)?.endedAt ?? null) !== null
  }

  describe(id: string): string | null {
    return this.tasks.get(id)?.description ?? null
  }

  private trim(): void {
    const over = [...this.tasks.values()].filter(t => t.endedAt !== null).sort((a, b) => b.endedAt! - a.endedAt!)
    for (const t of over.slice(ENDED_KEPT)) this.tasks.delete(t.id)
  }

  private mark(): void {
    this.rt.publisher.mark('runtime')
  }

  // -------------------------------------------------------------------------
  // Looking

  private lookAfter(ms: number, why: string, taskId: string): void {
    const host = this.rt.host
    if (host === null || !this.isOn()) return
    host.after(ms, () => {
      const t = this.tasks.get(taskId)
      if (t === undefined || t.endedAt !== null) return
      void this.look(why).then(() => {
        // Still compiling, perhaps: one more look, for a server with no port yet.
        if (ms === AFTER_START_MS && t.class === 'persistent' && !this.services.some(s => s.taskId === taskId)) this.lookAfter(AFTER_START_AGAIN_MS, 'the server had no port yet', taskId)
      })
    })
  }

  /** The person opened the page: read again unless it was just read. */
  opened(isForced = false): void {
    if (!this.isOn() || (!isForced && this.at !== null && Date.now() - this.at < FRESH_MS)) return
    void this.look(isForced ? 'asked for' : 'the page was opened')
  }

  /** One look at a time; a second request while it runs waits for the same one. */
  look(why: string): Promise<void> {
    if (!this.isOn() || this.rt.host === null) return Promise.resolve()
    this.looking ??= this.read(why)
      .catch(error => {
        this.error = error instanceof Error ? clean(error.message, 140) : String(error)
        this.rt.trace(`services: not read (${why}): ${this.error}`)
      })
      .finally(() => {
        this.looking = null
        this.mark()
      })
    this.mark()
    return this.looking
  }

  /** Before a fresh context is told what runs: a look, but the handoff never hangs on it. */
  async beforeHandoff(): Promise<void> {
    const host = this.rt.host
    if (host === null || !this.isOn() || !this.hasServers()) return
    await Promise.race([this.look('before the fresh context'), new Promise<void>(resolve => host.after(HANDOFF_PATIENCE_MS, resolve))])
  }

  private hasServers(): boolean {
    return this.services.length > 0 || [...this.tasks.values()].some(t => t.endedAt === null && t.class === 'persistent') || runningOf(this.rt.run?.dependencies ?? []).some(d => d.class === 'persistent')
  }

  private async read(why: string): Promise<void> {
    const rt = this.rt
    const host = rt.host!
    const platform = await rt.monitor.detectPlatform(host, rt.cwd || rt.root)
    if (platform === 'unknown') {
      this.error = 'ports can be read on Windows, macOS and Linux'
      return
    }
    const from = Date.now()
    const ports = await host.listPorts(platform)
    if (ports.exitCode !== 0 && ports.stdout.trim() === '') {
      // `lsof` answers 1 when nothing listens at all.
      if (platform !== 'macos' || ports.stderr.trim() !== '') throw new Error(clean(ports.stderr, 140) || `the port list ended with ${ports.exitCode}`)
    }
    let table: Services.PortTable
    if (platform === 'windows') table = Services.parseWindows(ports.stdout)
    else {
      const listeners = platform === 'macos' ? Services.parseLsof(ports.stdout) : Services.parseSs(ports.stdout)
      const ps = Services.parsePs((await host.listProcesses()).stdout)
      const wanted = [...new Set(listeners.flatMap(l => Services.chainOf(l.pid, ps.procs).filter(p => p.pid !== ps.self).map(p => p.pid)))].slice(0, 200)
      const args = wanted.length === 0 ? '' : (await host.processArgs(wanted)).stdout
      table = { listeners, procs: Services.withArgs(ps.procs, args), self: ps.self }
    }
    await this.readOutputs()
    const tasks = this.serviceTasks()
    const { services, others } = Services.correlate({ table, tasks, root: rt.root, used: this.used })
    this.services = services
    this.others = others
    this.listening = new Set(table.listeners.map(l => l.port))
    this.doubles = Services.duplicates(services, tasks)
    this.at = Date.now()
    this.error = null
    this.nameHolder(table)
    this.tellNew()
    rt.trace(`services: ${services.length} of the work's, ${others} other programs listening (${why}; ${Date.now() - from} ms)`)
  }

  private serviceTasks(): Services.ServiceTask[] {
    return [...this.tasks.values()].filter(t => t.endedAt === null).map(t => ({ id: t.id, description: t.description, command: t.command, isServer: t.class === 'persistent', since: t.since, output: t.output }))
  }

  /** The end of each running server's output: the line that names its address. */
  private async readOutputs(): Promise<void> {
    await Promise.all(
      [...this.tasks.values()]
        .filter(t => t.endedAt === null && t.outputPath !== null && t.class !== 'agent')
        .map(async t => {
          const text = await this.tail(t.outputPath!)
          const now = this.tasks.get(t.id)
          // The address is printed once, early: an output that went on keeps what it had said.
          if (text !== null && now !== undefined) this.tasks.set(t.id, { ...now, output: Services.portsIn(text).length > 0 || now.output === '' ? text : now.output })
        }),
    )
  }

  private async tail(path: string): Promise<string | null> {
    const host = this.rt.host
    if (host === null) return null
    const stat = await host.stat(path, false).catch(() => null)
    if (stat === null || stat.kind !== 'file') return null
    const length = Math.min(TAIL_BYTES, stat.size)
    if (length === 0) return ''
    const text = await host.readRange(path, stat.size - length, length).catch(() => null)
    return text === null ? null : text.slice(-TAIL_BYTES)
  }

  /** What holds the port a program could not take: by name only when it is the work's own. */
  private nameHolder(table: Services.PortTable): void {
    const c = this.conflict
    if (c === null || c.holder !== null) return
    const own = this.services.find(s => s.port === c.port)
    const l = table.listeners.find(x => x.port === c.port)
    const proc = l === undefined ? undefined : table.procs.find(p => p.pid === l.pid)
    this.conflict = { ...c, holder: own !== undefined ? `${own.name}, which this project runs: use ${own.url} instead of starting another` : l === undefined ? 'nothing any more' : `${clean(proc?.name ?? `process ${l.pid}`, 40)} (process ${l.pid}), which Claude did not start` }
    this.rt.journal.add({ type: 'problem', outcome: 'warn', title: `Port ${c.port} was taken`, detail: `${c.what}: held by ${this.conflict.holder}` })
  }

  private tellNew(): void {
    for (const s of this.services) {
      if (s.owner !== 'task' || this.known.has(s.key)) continue
      this.known.add(s.key)
      this.rt.journal.add({ type: 'service', title: `Server up at ${s.url}`, detail: this.describe(s.taskId ?? '') ?? s.name })
    }
  }

  // -------------------------------------------------------------------------
  // What a fresh context is told

  /** A task's address, when one is known to be up. */
  urlOf(taskId: string): string | null {
    return this.isOn() ? (this.services.find(s => s.taskId === taskId)?.url ?? null) : null
  }

  /** The work's servers no task stands for: started by this session or from the project's folder, and listening now. */
  looseServices(): string[] {
    if (!this.isOn()) return []
    return this.services.filter(s => s.taskId === null && (s.owner === 'session' || s.owner === 'project')).slice(0, 4).map(s => Services.serviceWords(s, fmt.clock))
  }

  // -------------------------------------------------------------------------
  // The person's side

  /** A task's output, its last lines, masked: read when it is opened, and again on each press of the same control. */
  async openLog(id: string | null): Promise<void> {
    const ui = this.rt.ui.runtime
    if (id === null || (ui.log?.id === id && ui.log.text !== null)) {
      ui.log = null
      this.mark()
      return
    }
    ui.log = { id, text: null, at: Date.now(), error: null }
    this.mark()
    const t = this.tasks.get(id)
    const text = t?.outputPath == null ? null : await this.tail(t.outputPath)
    if (this.rt.ui.runtime.log?.id !== id) return
    this.rt.ui.runtime.log =
      text === null
        ? { id, text: null, at: Date.now(), error: t?.outputPath == null ? 'Claude Code did not say where this task writes' : 'its output could not be read' }
        : { id, text: lastLines(maskSecrets(cleanBlock(text.replace(/\x1b\[[0-9;?]*[A-Za-z]/g, ''), TAIL_BYTES)), TAIL_LINES), at: Date.now(), error: null }
    this.mark()
  }

  /** Everything in flight, and the last few that ended: Claude Code's tasks, and what earlier contexts left running. */
  taskRows(): TaskRowView[] {
    const rt = this.rt
    const deps = runningOf(rt.run?.dependencies ?? [])
    const waits = rt.settings.autopilot.enabled ? rt.settings.autopilot.waitMinutes : 0
    const row = (t: Task): TaskRowView => {
      const dep = deps.find(d => d.id === t.id)
      const service = this.services.find(s => s.taskId === t.id)
      return {
        id: t.id,
        description: t.description,
        command: t.command === null || t.command === t.description ? null : clean(maskSecrets(t.command), 160),
        kind: t.type === 'shell' ? 'command' : t.type === 'subagent' || t.type === 'agent' || t.type === 'teammate' ? 'agent' : t.type,
        class: t.class,
        why: t.why,
        since: t.since,
        fromSession: dep?.fromSession ?? null,
        handoff: !rt.settings.autopilot.enabled ? null : t.class === 'persistent' || dep !== undefined ? 'keeps running across a handoff' : waits === 0 ? 'left running at a handoff' : `a handoff waits up to ${fmt.minutes(waits)} for it`,
        url: service?.url ?? null,
        memory: service?.rss ?? null,
        hasLog: t.outputPath !== null,
        endedAt: t.endedAt,
        status: t.status,
      }
    }
    const own = [...this.tasks.values()].map(row)
    // Left running by an earlier context this runtime never saw (a restart): known from the run alone.
    const carried = deps
      .filter(d => !this.tasks.has(d.id))
      .map((d): TaskRowView => ({ id: d.id, description: d.description, command: null, kind: d.class === 'agent' ? 'agent' : 'command', class: d.class, why: null, since: d.leftAt, fromSession: d.fromSession, handoff: 'keeps running across a handoff', url: null, memory: null, hasLog: false, endedAt: null, status: null }))
    const order = (a: TaskRowView, b: TaskRowView) => (a.endedAt === null ? 0 : 1) - (b.endedAt === null ? 0 : 1) || (b.endedAt ?? b.since ?? 0) - (a.endedAt ?? a.since ?? 0)
    return [...own, ...carried].sort(order)
  }

  servicesView(): RuntimeView['services'] {
    return {
      isOn: this.isOn(),
      at: this.at,
      isLooking: this.looking !== null,
      error: this.error,
      others: this.others,
      rows: this.services.map(s => ({ key: s.key, port: s.port, url: s.url, name: s.name, command: s.command, pid: s.pid, startedAt: s.startedAt, memory: s.rss, owner: s.owner, confidence: s.confidence, why: s.why, isLocalOnly: s.isLocalOnly, task: s.taskId === null ? null : { id: s.taskId, description: this.describe(s.taskId) ?? s.taskId } })),
      duplicates: this.doubles,
      conflict: this.conflict === null ? null : { port: this.conflict.port, what: this.conflict.what, at: this.conflict.at, holder: this.conflict.holder },
    }
  }
}

const lastLines = (text: string, n: number): string => text.replace(/\r\n?/g, '\n').replace(/\n+$/, '').split('\n').slice(-n).join('\n')
