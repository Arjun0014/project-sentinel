/**
 * Where the panel stood on Claude Desktop, for its wheel that at times pulls back. The app names the place with each drawing
 * it asks for, and it asks at each row scrolled: so this costs no hook and no timer. The last places, and the few stretches in
 * which the page turned round more often than a person's wheel does: those are kept until the session ends, for the fault comes
 * seldom and a person does not stop to type a command. In memory only; both are in /cr diagnostics.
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
/** A page opened while the last one stood lower than this one is long falls back to its end by itself, this soon after. */
const SETTLES_WITHIN_MS = 500
/** A rest this long ends one stretch of scrolling. */
const REST_MS = 3_000
const STRETCHES = 4
/** So many turns in so short a time are kept by themselves. */
const CAUGHT_TURNS = 3
const CAUGHT_WITHIN_MS = 3_000
const CAUGHT = 3

export class ScrollTrace {
  readonly places: Place[] = []
  /** The stretches kept for their turns, the latest last. */
  readonly caught: Place[][] = []
  /** How often the open page was moved by somebody else than Project Sentinel: a move of ours that still waits is then too late. */
  movedByPerson = 0
  private ownAt: number | null = null
  /** When the page now open was first drawn. */
  private pageAt = 0

  /** Project Sentinel is about to move the panel itself. */
  moving(at: number): void {
    this.ownAt = at
  }

  /** The move it was about to make was refused: the next one is not its own. */
  stayed(): void {
    this.ownAt = null
  }

  note(at: number, row: unknown, rows: unknown, page: string): void {
    if (typeof row !== 'number' || typeof rows !== 'number') return
    const last = this.places.at(-1)
    if (last !== undefined && last.row === row && last.page === page) return
    const isOurs = this.ownAt !== null && at - this.ownAt <= OWN_WITHIN_MS
    this.ownAt = null
    if (last?.page !== page) this.pageAt = at
    else if (!isOurs && !(row < last.row && at - this.pageAt <= SETTLES_WITHIN_MS)) this.movedByPerson += 1
    const place: Place = { at, row, rows, page, isOurs }
    this.places.push(place)
    if (this.places.length > KEEP) this.places.shift()
    this.keep(place)
  }

  /** Keeps the stretch this place belongs to when it turned round too often; one that is kept already goes on with it. */
  private keep(place: Place): void {
    const open = this.caught.at(-1)
    const before = open?.at(-1)
    if (open !== undefined && before !== undefined && before.page === place.page && place.at - before.at <= REST_MS) {
      open.push(place)
      if (open.length > KEEP) open.shift()
      return
    }
    const recent = this.places.filter(p => p.page === place.page && place.at - p.at <= CAUGHT_WITHIN_MS)
    if (turns(recent) < CAUGHT_TURNS) return
    this.caught.push(parted(this.places).at(-1)!.slice())
    if (this.caught.length > CAUGHT) this.caught.shift()
  }
}

/** Places as stretches of scrolling: another page and a rest each begin anew. */
function parted(places: readonly Place[]): Place[][] {
  const out: Place[][] = []
  for (const p of places) {
    const last = out.at(-1)
    const before = last?.at(-1)
    if (last === undefined || before === undefined || before.page !== p.page || p.at - before.at > REST_MS) out.push([p])
    else last.push(p)
  }
  return out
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
  return parted(places)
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
