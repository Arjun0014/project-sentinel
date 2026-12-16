/**
 * Services and ports: which of the programs listening on this machine belong to the work, so a fresh context goes on
 * with the server that is already there instead of starting another.
 *
 * Read from the system's own list of listening ports (netstat, lsof, ss) and the process behind each. A port is put
 * down to Claude's work only on evidence, and the evidence is said:
 *
 *   task      the port is in a background task's own output and something listens there, or the process runs under the
 *             shell that task started
 *   session   the process runs under this Claude Code, but which task started it cannot be told
 *   project   its command line names this project's folder
 *   used      a command or a page Claude opened named the port
 *
 * Everything else is somebody else's: counted, never listed by name, never offered as anything to stop. Nothing here
 * starts, stops or connects to a program. "This machine" is the one Claude Code runs on, which for a remote session is
 * not the person's own.
 *
 * Pure: parsing and matching. app/services.ts decides when to look.
 */

import { maskSecrets } from '../core/mask'
import { clean } from '../core/text'

export type Listener = { port: number; address: string; pid: number }

export type Proc = {
  pid: number
  ppid: number
  name: string
  startedAt: number | null
  /** Memory in bytes, and processor time in seconds, as the system counts them. */
  rss: number | null
  cpuSec: number | null
  /** Its command line, read only for listeners and what started them; '' when not read. */
  command: string
}

export type PortTable = { listeners: Listener[]; procs: Proc[]; /** The Claude Code process this plugin runs in; null when it cannot be told. */ self: number | null }

// ---------------------------------------------------------------------------
// Reading what each system says

const int = (s: string | undefined): number | null => {
  const n = Number(s)
  return s !== undefined && s !== '' && Number.isFinite(n) ? Math.round(n) : null
}

/**
 * Windows: the lines register.tsx's one fixed script prints. `S` the engine's process; `L` a listener (port, address,
 * process); `P` a process (its parent, name, start in ms, memory, processor time in 100 ns, command line).
 */
export function parseWindows(stdout: string): PortTable {
  const listeners: Listener[] = []
  const procs: Proc[] = []
  let self: number | null = null
  for (const line of stdout.split(/\r?\n/)) {
    const f = line.split('\t')
    if (f[0] === 'S') self = int(f[1])
    else if (f[0] === 'L') {
      const port = int(f[1])
      const pid = int(f[3])
      if (port !== null && pid !== null) listeners.push({ port, address: f[2] ?? '', pid })
    } else if (f[0] === 'P') {
      const pid = int(f[1])
      const cpu = int(f[6])
      if (pid !== null) procs.push({ pid, ppid: int(f[2]) ?? 0, name: f[3] ?? '', startedAt: int(f[4]), rss: int(f[5]), cpuSec: cpu === null ? null : cpu / 10_000_000, command: f.slice(7).join(' ') })
    }
  }
  return { listeners: unique(listeners), procs, self }
}

/** macOS: `lsof -nP -iTCP -sTCP:LISTEN -Fpn`: a `p<pid>` line, then an `n<address>:<port>` line for each socket. */
export function parseLsof(stdout: string): Listener[] {
  const out: Listener[] = []
  let pid: number | null = null
  for (const line of stdout.split(/\r?\n/)) {
    if (line.startsWith('p')) pid = int(line.slice(1))
    else if (line.startsWith('n') && pid !== null) {
      const m = /^n(.*):(\d+)$/.exec(line)
      const port = int(m?.[2])
      if (port !== null) out.push({ port, address: m![1]!.replace(/^\[|\]$/g, ''), pid })
    }
  }
  return unique(out)
}

/** Linux: `ss -H -ltnp`. A socket of another user's program carries no process: it is left out, not guessed. */
export function parseSs(stdout: string): Listener[] {
  const out: Listener[] = []
  for (const line of stdout.split(/\r?\n/)) {
    const local = line.trim().split(/\s+/)[3]
    const m = local === undefined ? null : /^(.*):(\d+)$/.exec(local)
    const port = int(m?.[2])
    if (port === null) continue
    for (const p of line.matchAll(/pid=(\d+)/g)) out.push({ port, address: m![1]!.replace(/^\[|\]$/g, ''), pid: Number(p[1]) })
  }
  return unique(out)
}

const unique = (list: Listener[]): Listener[] => list.filter((l, i) => list.findIndex(x => x.port === l.port && x.pid === l.pid && x.address === l.address) === i)

/** "[[dd-]hh:]mm:ss[.cc]", as `ps` prints processor time. */
export function cpuTime(s: string): number | null {
  const m = /^(?:(\d+)-)?(?:(\d+):)?(\d+):(\d+(?:\.\d+)?)$/.exec(s)
  if (m === null) return null
  return Number(m[1] ?? 0) * 86_400 + Number(m[2] ?? 0) * 3_600 + Number(m[3]) * 60 + Number(m[4])
}

/** macOS and Linux: `ps -axo pid=,ppid=,rss=,time=,lstart=,comm=` (in the C locale). The process whose `ps` this is names the engine. */
export function parsePs(stdout: string): { procs: Proc[]; self: number | null } {
  const procs: Proc[] = []
  let self: number | null = null
  for (const line of stdout.split(/\r?\n/)) {
    const m = /^\s*(\d+)\s+(\d+)\s+(\d+)\s+(\S+)\s+\w{3}\s+(\w{3}\s+\d+)\s+([\d:]+)\s+(\d{4})\s+(.*)$/.exec(line)
    if (m === null) continue
    const name = m[8]!.trim()
    const at = Date.parse(`${m[5]} ${m[7]} ${m[6]}`)
    const p: Proc = { pid: Number(m[1]), ppid: Number(m[2]), name: name.split('/').pop() ?? name, startedAt: Number.isFinite(at) ? at : null, rss: Number(m[3]) * 1024, cpuSec: cpuTime(m[4]!), command: '' }
    procs.push(p)
    if (p.name === 'ps') self = p.ppid
  }
  return { procs, self }
}

/** `ps -o pid=,args= -p <pids>`: the command line of those processes alone. */
export function withArgs(procs: readonly Proc[], stdout: string): Proc[] {
  const args = new Map<number, string>()
  for (const line of stdout.split(/\r?\n/)) {
    const m = /^\s*(\d+)\s+(.*)$/.exec(line)
    if (m !== null) args.set(Number(m[1]), m[2]!)
  }
  return procs.map(p => (args.has(p.pid) ? { ...p, command: args.get(p.pid)! } : p))
}

/**
 * A process and what started it, nearest first. A parent that began after its child is another program that was given
 * the number since: the chain ends there.
 */
export function chainOf(pid: number, procs: readonly Proc[]): Proc[] {
  const out: Proc[] = []
  let at = procs.find(p => p.pid === pid)
  while (at !== undefined && out.length < 16 && !out.includes(at)) {
    out.push(at)
    const child: Proc = at
    const parent: Proc | undefined = child.ppid === 0 || child.ppid === child.pid ? undefined : procs.find(p => p.pid === child.ppid)
    at = parent !== undefined && (parent.startedAt === null || child.startedAt === null || parent.startedAt <= child.startedAt + 1000) ? parent : undefined
  }
  return out
}

// ---------------------------------------------------------------------------
// Ports in words

const LOCAL_PORT = /(?:localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1?\]):(\d{2,5})\b/gi

/** The local ports a command, an address or a program's output names. */
export function portsIn(text: string): number[] {
  const out: number[] = []
  for (const m of text.matchAll(LOCAL_PORT)) {
    const n = Number(m[1])
    if (n > 0 && n <= 65_535 && !out.includes(n)) out.push(n)
    if (out.length >= 12) break
  }
  return out
}

/** The local address a server printed for a port ("http://localhost:5173/app/"), else its plain form. */
export function urlIn(text: string, port: number): string {
  const m = new RegExp(`https?://(?:localhost|127\\.0\\.0\\.1|\\[::1?\\]|0\\.0\\.0\\.0):${port}(?:/[^\\s"'<>)\\]]{0,120})?`, 'i').exec(text)
  const url = (m?.[0] ?? `http://localhost:${port}`).replace('0.0.0.0', 'localhost').replace(/[.,;]+$/, '')
  return clean(url, 200)
}

/** The port a program could not take because something holds it, from its own words; null when they say nothing of one. */
export function conflictIn(text: string): number | null {
  const m =
    /EADDRINUSE[^\n]{0,80}?:(\d{2,5})\b/.exec(text) ??
    /\bport\s+(\d{2,5})\s+(?:is\s+)?(?:already\s+)?(?:in use|taken|occupied|unavailable)/i.exec(text) ??
    /(?:address|port)\s+already\s+in\s+use[^\n]{0,60}?[:\s](\d{2,5})\b/i.exec(text)
  const n = m === null ? null : Number(m[1])
  return n !== null && n > 0 && n <= 65_535 ? n : null
}

/** The command cut to what tells it from another: no quotes, spacing or case. */
export const commandKey = (command: string): string => command.toLowerCase().replace(/["'\\`]/g, '').replace(/\s+/g, ' ').trim().slice(0, 160)

// ---------------------------------------------------------------------------
// Whose is it

export type ServiceOwner = 'task' | 'session' | 'project' | 'used'

export type Service = {
  /** Stable while it runs: the port and the process. */
  key: string
  port: number
  addresses: string[]
  /** Only this machine can reach it. */
  isLocalOnly: boolean
  pid: number
  name: string
  /** Masked and cut. */
  command: string
  startedAt: number | null
  rss: number | null
  owner: ServiceOwner
  taskId: string | null
  confidence: 'confirmed' | 'likely'
  why: string
  url: string
}

/** One of Claude Code's background tasks, with what is known of its output. */
export type ServiceTask = { id: string; description: string; command: string | null; isServer: boolean; /** When it started; null when not known. */ since: number | null; output: string }

export type CorrelateInput = {
  table: PortTable
  tasks: readonly ServiceTask[]
  /** The project's folder. */
  root: string
  /** Ports Claude's commands and pages named, in this session. */
  used: ReadonlySet<number>
}

const LOCAL_ONLY = /^(127\.|::1$|localhost$|\[::1\]$)/

const slashed = (s: string): string => s.toLowerCase().replace(/\\+/g, '/')

/** The listeners that belong to the work, each with the evidence, and how many do not. */
export function correlate(i: CorrelateInput): { services: Service[]; others: number } {
  const { procs, self } = i.table
  const root = slashed(i.root).replace(/\/+$/, '')
  const servers = i.tasks.filter(t => t.isServer)
  const groups = new Map<string, Listener[]>()
  for (const l of i.table.listeners) {
    // Claude Code listening for itself is not the work's.
    if (l.pid === self) continue
    const key = `${l.port}/${l.pid}`
    groups.set(key, [...(groups.get(key) ?? []), l])
  }
  const services: Service[] = []
  let others = 0
  for (const [key, list] of groups) {
    const { port, pid } = list[0]!
    const chain = chainOf(pid, procs)
    const proc = chain[0]
    const isOurs = self !== null && chain.some(p => p.pid === self)
    const commands = chain.filter(p => p.pid !== self).map(p => commandKey(p.command)).filter(c => c !== '')
    // A program that names a port may serve it or only talk to it (a test that reached the database): it is the server
    // when the process is this session's, or began with the task.
    const named = i.tasks.filter(t => portsIn(t.output).includes(port))
    const said = isOurs ? named[0] : undefined
    const began = named.find(t => t.isServer && t.since !== null && proc?.startedAt != null && proc.startedAt >= t.since - 2_000)
    const ran = i.tasks.find(t => t.command !== null && commandKey(t.command).length >= 6 && commands.some(c => c.includes(commandKey(t.command!))))
    let found: Pick<Service, 'owner' | 'taskId' | 'confidence' | 'why'> | null = null
    if (said !== undefined) found = { owner: 'task', taskId: said.id, confidence: 'confirmed', why: 'its own output names this port, and it listens there' }
    else if (ran !== undefined && isOurs) found = { owner: 'task', taskId: ran.id, confidence: 'confirmed', why: 'it runs under the command that task started' }
    else if (began !== undefined) found = { owner: 'task', taskId: began.id, confidence: 'likely', why: 'its output names this port, and the process began with it' }
    else if (isOurs && servers.length === 1) found = { owner: 'task', taskId: servers[0]!.id, confidence: 'likely', why: 'this session started it, and that is its only server' }
    else if (isOurs) found = { owner: 'session', taskId: null, confidence: 'confirmed', why: 'it runs under this Claude Code' }
    else if (root !== '' && chain.slice(0, 3).some(p => namesFolder(slashed(p.command), root))) found = { owner: 'project', taskId: null, confidence: 'likely', why: 'its command line names this project’s folder' }
    else if (i.used.has(port) || named.length > 0) found = { owner: 'used', taskId: null, confidence: 'likely', why: 'Claude used this port in this session' }
    if (found === null) {
      others += 1
      continue
    }
    const addresses = [...new Set(list.map(l => l.address))]
    const task = i.tasks.find(t => t.id === found!.taskId)
    services.push({
      key,
      port,
      addresses,
      isLocalOnly: addresses.every(a => LOCAL_ONLY.test(a)),
      pid,
      name: clean(proc?.name ?? '', 40) || `process ${pid}`,
      command: clean(maskSecrets(proc?.command ?? ''), 200),
      startedAt: proc?.startedAt ?? null,
      rss: proc?.rss ?? null,
      ...found,
      url: urlIn(task?.output ?? '', port),
    })
  }
  const rank: Record<ServiceOwner, number> = { task: 0, session: 1, project: 2, used: 3 }
  return { services: services.sort((a, b) => rank[a.owner] - rank[b.owner] || a.port - b.port), others }
}

/** Whether a command line names the folder itself or something in it, not a longer name that begins alike. */
function namesFolder(command: string, root: string): boolean {
  for (let i = command.indexOf(root); i >= 0; i = command.indexOf(root, i + 1)) if (/^([/"'\s]|$)/.test(command.slice(i + root.length))) return true
  return false
}

/**
 * The same server more than once: tasks whose command is the same, or two processes of the project with one command
 * line. Said so the person or Claude can stop one; nothing is stopped here.
 */
export function duplicates(services: readonly Service[], tasks: readonly ServiceTask[]): { what: string; ports: number[] }[] {
  const out: { what: string; ports: number[] }[] = []
  const seen = new Map<string, ServiceTask[]>()
  for (const t of tasks) {
    if (!t.isServer || t.command === null) continue
    const key = commandKey(t.command)
    seen.set(key, [...(seen.get(key) ?? []), t])
  }
  for (const list of seen.values()) {
    if (list.length < 2) continue
    out.push({ what: clean(list[0]!.description || list[0]!.command || 'a server', 80), ports: services.filter(s => list.some(t => t.id === s.taskId)).map(s => s.port) })
  }
  const loose = new Map<string, Service[]>()
  for (const s of services) {
    if (s.owner !== 'project' && s.owner !== 'session') continue
    const key = commandKey(s.command).replace(/\b\d{2,5}\b/g, '#')
    if (key !== '') loose.set(key, [...(loose.get(key) ?? []), s])
  }
  for (const list of loose.values()) if (new Set(list.map(s => s.pid)).size > 1) out.push({ what: list[0]!.name, ports: list.map(s => s.port) })
  return out
}

/** "http://localhost:5173 (node, since 14:02)": a service as a fresh context is told of it. */
export const serviceWords = (s: Service, clock: (at: number) => string): string => `${s.url} (${s.name}${s.startedAt === null ? '' : `, since ${clock(s.startedAt)}`})`
