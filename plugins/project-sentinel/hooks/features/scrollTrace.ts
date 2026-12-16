/**
 * Where the panel stood on Claude Desktop, for its wheel that at times pulls back. The app names the place with each drawing
 * it asks for, and it asks at each row scrolled: so this costs no hook and no timer. The last places only, in memory; a person
 * who saw the fault finds them in /cr diagnostics.
 */

export type Place = {
  at: number
  /** The first row in view, and how many are. */
  row: number
  rows: number
  page: string
  /** Project Sentinel moved it there (another page opened, a card looked for). */
  isOurs: boolean
}

const KEEP = 80
/** An own move shows as the next new place, this soon after it was asked for. */
const OWN_WITHIN_MS = 2_000
/** A rest this long ends one stretch of scrolling. */
const REST_MS = 3_000
const STRETCHES = 4

export class ScrollTrace {
  readonly places: Place[] = []
  private ownAt: number | null = null

  /** Project Sentinel is about to move the panel itself. */
  moving(at: number): void {
    this.ownAt = at
  }

  note(at: number, row: unknown, rows: unknown, page: string): void {
    if (typeof row !== 'number' || typeof rows !== 'number') return
    const last = this.places.at(-1)
    if (last !== undefined && last.row === row && last.page === page) return
    const isOurs = this.ownAt !== null && at - this.ownAt <= OWN_WITHIN_MS
    this.ownAt = null
    this.places.push({ at, row, rows, page, isOurs })
    if (this.places.length > KEEP) this.places.shift()
  }
}

/** How often the page turned round in a stretch, its own moves left out: a person's wheel does it seldom. */
export function turns(stretch: readonly Place[]): number {
  let count = 0
  let way = 0
  for (let i = 1; i < stretch.length; i++) {
    const now = Math.sign(stretch[i]!.row - stretch[i - 1]!.row)
    if (stretch[i]!.isOurs || now === 0) continue
    if (way !== 0 && now !== way) count += 1
    way = now
  }
  return count
}

/** The latest stretches, newest first: the rows in their order, the tenths of a second between them where it waited. */
export function stretches(places: readonly Place[], clock: (at: number) => string): string[] {
  const out: Place[][] = []
  for (const p of places) {
    const last = out.at(-1)
    const before = last?.at(-1)
    if (last === undefined || before === undefined || before.page !== p.page || p.at - before.at > REST_MS) out.push([p])
    else last.push(p)
  }
  return out
    .filter(s => s.length > 1 || s[0]!.isOurs)
    .slice(-STRETCHES)
    .reverse()
    .map(s => {
      const steps = s.map((p, i) => {
        const waited = i === 0 ? 0 : Math.round((p.at - s[i - 1]!.at) / 100) / 10
        return `${waited >= 0.3 ? `(${waited}s) ` : ''}${p.row}${p.isOurs ? ' by itself' : ''}`
      })
      const back = turns(s)
      return `${clock(s[0]!.at)}  ${s[0]!.page} · ${s[0]!.rows} rows in view · row ${steps.join(' › ')}${back === 0 ? '' : ` · turned round ${back === 1 ? 'once' : `${back} times`}`}`
    })
}
