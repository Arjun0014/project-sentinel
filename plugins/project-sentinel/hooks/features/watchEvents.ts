/**
 * What a watcher may wait for besides a time: a file that is there, a port something listens on, a background task that ends,
 * the plan's usage window starting anew. Each has a latest time as well, so a run is never parked for good by something that
 * does not happen.
 *
 *   when file dist/app.zip            there, or changed since the watcher was armed, and no longer growing
 *   when port 3000                    a program on this machine listens on it
 *   when task b7 ends                 Claude Code says so itself, and hands Claude the result: the watcher then has nothing to do
 *   when usage resets                 the five-hour window (`when weekly usage resets`: the week's)
 *   ... within 3h | by 18:00          the latest time (four hours when none is given), then what it waits for, in words
 *
 * A file is asked for its size and time, never read. A port is looked for in the machine's own list of listeners, never
 * called. CI and other services are not asked: that needs the network, and this plugin does not use it. Claude can watch
 * those with a background command of its own, whose end Claude Code reports.
 *
 * Pure: the Runtime looks, at the intervals given here, and only while the run is parked.
 */

import { MAX_AHEAD_MS, MIN_AHEAD_MS, parseDuration, parseWhen } from './when'

export type FileSeen = { size: number; mtimeMs: number }

export type WatchEvent =
  /** `had`: the file as it stood when the watcher was armed; null: it was not there. */
  | { kind: 'file'; path: string; had: FileSeen | null }
  | { kind: 'port'; port: number }
  | { kind: 'task'; taskId: string; what: string }
  | { kind: 'usage'; window: 'five_hour' | 'seven_day' }

/** With no latest time given. */
export const DEFAULT_PATIENCE_MS = 4 * 60 * 60_000

export type EventRequest =
  | { kind: 'file'; path: string }
  | { kind: 'port'; port: number }
  | { kind: 'task'; task: string }
  | { kind: 'usage'; window: 'five_hour' | 'seven_day' }

export type ParsedEvent = { ok: true; event: EventRequest; /** The latest time; null: none was said. */ by: number | null; label: string } | { ok: false; error: string }

export const isEventText = (text: string): boolean => /^(?:when|once)\s/i.test(text.trim())

const USE = 'A watcher can wait for a file, a port, a task or the usage window: "when file dist/app.zip", "when port 3000", "when task b7 ends", "when usage resets", each with "within 3h" or "by 18:00" after it.'

/** Reads the words after `/cr watch` (or in the form) that name an event. Strict: what is not one of these forms is refused. */
export function parseEvent(text: string, now: number): ParsedEvent {
  let rest = text.trim().replace(/^(?:when|once)\s+/i, '').replace(/^the\s+/i, '')
  const take = (re: RegExp): RegExpExecArray | null => {
    const m = re.exec(rest)
    if (m !== null) rest = rest.slice(m[0].length).trim()
    return m
  }
  let event: EventRequest | null = null
  const file = take(/^file\s+(?:"([^"]+)"|'([^']+)'|(\S+))/i)
  if (file !== null) {
    const path = (file[1] ?? file[2] ?? file[3] ?? '').trim()
    if (/[*?]/.test(path)) return { ok: false, error: 'Name one file: a pattern is not looked for.' }
    if (path.length > 400) return { ok: false, error: 'That path is too long.' }
    event = { kind: 'file', path }
    take(/^(?:is\s+(?:there|ready|written)|exists|appears|changes)(?=\s|$)/i)
  } else {
    const port = take(/^(?:port\s+|localhost:|127\.0\.0\.1:)(\d{1,5})(?=\s|$)/i)
    if (port !== null) {
      const n = Number(port[1])
      if (n < 1 || n > 65_535) return { ok: false, error: `${port[1]} is not a port.` }
      event = { kind: 'port', port: n }
      take(/^(?:is\s+(?:up|open|ready)|listens|answers|opens)(?=\s|$)/i)
    } else {
      const usage = take(/^(?:(weekly|week|5h|five-hour|plan)\s+)?(?:usage|limit|window)(?:\s+(?:window|limit))?\s+resets?(?=\s|$)/i) ?? take(/^(week)\s+resets?(?=\s|$)/i)
      if (usage !== null) event = { kind: 'usage', window: /^week/i.test(usage[1] ?? '') ? 'seven_day' : 'five_hour' }
      else {
        const task = take(/^task\s+(?:"([^"]+)"|(\S+))/i)
        if (task !== null) {
          event = { kind: 'task', task: (task[1] ?? task[2] ?? '').trim() }
          take(/^(?:ends|finishes|completes|is\s+(?:done|over|finished))(?=\s|$)/i)
        }
      }
    }
  }
  if (event === null) return { ok: false, error: USE }
  let by: number | null = null
  const within = take(/^(?:,\s*)?(?:or\s+)?(?:within|for\s+at\s+most|after\s+at\s+most)\s+(\d+(?:\.\d+)?\s*[a-z]+(?:\s*\d+\s*[a-z]+)?)(?=\s|$)/i)
  if (within !== null) {
    const ms = parseDuration(within[1]!)
    if (ms === null) return { ok: false, error: `"${within[1]}" is not a duration: try "within 3h".` }
    by = now + ms
  } else {
    const clock = take(/^(?:,\s*)?(?:or\s+)?(?:by|at)\s+((?:tomorrow\s+(?:at\s+)?)?(?:noon|midnight|\d{1,2}(?:[:.]\d{2})?\s*(?:am|pm)?))(?=\s|$)/i)
    if (clock !== null) {
      const when = parseWhen(clock[1]!, now)
      if (when.kind === 'ambiguous') return { ok: false, error: `"${clock[1]}" could be ${when.options.map(o => o.label).join(' or ')}: say am or pm, or use the 24-hour clock.` }
      if (when.kind === 'error') return { ok: false, error: when.message }
      by = when.at
    }
  }
  if (by !== null && by - now < MIN_AHEAD_MS) return { ok: false, error: 'The latest time is at least a minute from now.' }
  if (by !== null && by - now > MAX_AHEAD_MS) return { ok: false, error: 'The latest time is within a week.' }
  return { ok: true, event, by, label: rest.replace(/^(?:,\s*)?(?:for|to check)\s+/i, '').trim() }
}

const nameOf = (path: string): string => path.split(/[\\/]/).filter(Boolean).pop() ?? path

/** What it waits for, after "wakes": "when port 3000 is up". */
export function eventWords(e: WatchEvent): string {
  switch (e.kind) {
    case 'file':
      return e.had === null ? `when ${nameOf(e.path)} is there` : `when ${nameOf(e.path)} changes`
    case 'port':
      return `when port ${e.port} is up`
    case 'task':
      return `when “${e.what}” ends`
    case 'usage':
      return e.window === 'five_hour' ? 'when the 5-hour usage window resets' : 'when the weekly usage window resets'
  }
}

/** The watcher's name when the person gave it none. */
export function eventLabel(e: WatchEvent): string {
  switch (e.kind) {
    case 'file':
      return nameOf(e.path)
    case 'port':
      return `port ${e.port}`
    case 'task':
      return e.what
    case 'usage':
      return 'the usage window'
  }
}

/** What became of it, for Claude: what was seen, or that it had not happened by the latest time. */
export function metWords(e: WatchEvent, isMet: boolean): string {
  switch (e.kind) {
    case 'file':
      return isMet ? `The file ${e.path} is ${e.had === null ? 'there' : 'changed'} and no longer growing.` : `The file ${e.path} ${e.had === null ? 'is not there' : 'has not changed'} yet.`
    case 'port':
      return isMet ? `Something on this machine listens on port ${e.port} now.` : `Nothing on this machine listens on port ${e.port} yet.`
    case 'task':
      return isMet ? `The background task “${e.what}” is over.` : `The background task “${e.what}” is still running.`
    case 'usage':
      return isMet ? 'The usage window has started anew.' : 'The usage window was due to start anew.'
  }
}

/** A file is ready when it is there (or other than it was) and stands as it stood at the look before. */
export function isFileReady(had: FileSeen | null, last: FileSeen | null, seen: FileSeen | null): boolean {
  if (seen === null || last === null) return false
  if (had !== null && had.size === seen.size && had.mtimeMs === seen.mtimeMs) return false
  return last.size === seen.size && last.mtimeMs === seen.mtimeMs
}

/**
 * The time to the next look, from how many went before: close together at first, then a minute and more apart. A port costs a
 * system program (about a second on Windows), so it is looked for less often; twice as far apart on a machine under load.
 */
export function nextLookMs(looks: number, hasPort: boolean, isBusy: boolean): number {
  const base = hasPort ? (looks < 6 ? 20_000 : looks < 20 ? 60_000 : 120_000) : looks < 10 ? 15_000 : looks < 40 ? 30_000 : 60_000
  return isBusy ? base * 2 : base
}
/** A file seen for the first time is looked at again this soon, to tell whether it still grows. */
export const SETTLE_MS = 5_000

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

/** The event a stored watcher holds; null for a plain time, or for one this version does not know. */
export function eventOf(raw: unknown): WatchEvent | null {
  if (!isRecord(raw)) return null
  if (raw.kind === 'file' && typeof raw.path === 'string' && raw.path !== '') {
    const h = raw.had
    return { kind: 'file', path: raw.path.slice(0, 400), had: isRecord(h) && typeof h.size === 'number' && typeof h.mtimeMs === 'number' ? { size: h.size, mtimeMs: h.mtimeMs } : null }
  }
  if (raw.kind === 'port' && typeof raw.port === 'number' && raw.port >= 1 && raw.port <= 65_535) return { kind: 'port', port: Math.floor(raw.port) }
  if (raw.kind === 'task' && typeof raw.taskId === 'string' && raw.taskId !== '') return { kind: 'task', taskId: raw.taskId.slice(0, 80), what: typeof raw.what === 'string' ? raw.what.slice(0, 120) : raw.taskId.slice(0, 80) }
  if (raw.kind === 'usage') return { kind: 'usage', window: raw.window === 'seven_day' ? 'seven_day' : 'five_hour' }
  return null
}
