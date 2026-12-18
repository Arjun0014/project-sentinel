/**
 * Sentinel Glass, the figures of the pages (docs/DESIGN.md "Desktop: Sentinel Glass"): what leads a section, and its charts,
 * as SVG source in the ink of ink.ts, under the same rules.
 */

import type { TabId, TimelineKind } from '../../../types'
import { type Palette, palette } from './finish'
import { type Hue, ICONS, type Icon, SHINE, alpha, clamp, doc, edge, escape, fill, ink, line, n, once, shade, stop, stops } from './ink'

// ---------------------------------------------------------------------------
// What leads a page

/**
 * Each section's own sign, drawn in lines of light at the right of the card that leads its pages, some 420 by 240 pixels
 * from the top right corner (x runs from -420 to 0). It is gone before the words begin, as the run's light is.
 */
const MOTIF: Record<Exclude<TabId, 'dashboard'>, (hue: Hue) => string> = {
  // A path that climbs from stop to stop.
  run: hue =>
    [0, 1, 2, 3, 4, 5].map(i => `<path d="M-420 ${214 - i * 9}C-320 ${216 - i * 9} -300 ${150 - i * 8} -210 ${146 - i * 8}S-110 ${64 - i * 7} 10 ${44 - i * 7}" stroke="url(#w)" opacity="${n(0.75 - i * 0.12)}"/>`).join('') +
    [[-318, 188], [-210, 146], [-112, 88], [-34, 52]].map(([x, y], i) => `<circle cx="${x}" cy="${y}" r="${i === 3 ? 7 : 5}" fill="${i === 3 ? ink(hue, 0.3, 0.4) : ink(hue, 0.9, 0.9)}" stroke="${ink(hue)}" stroke-width="1.5"/>`).join(''),
  // Layers, one over another.
  context: () => [0, 1, 2, 3, 4, 5, 6].map(i => `<path d="M-276 ${70 + i * 20}l124 -54 124 54 -124 54z" stroke="url(#w)" opacity="${n(0.85 - i * 0.1)}"/>`).join(''),
  // Some who know of each other.
  agents: hue => {
    const at = [[-60, 60], [-170, 38], [-150, 136], [-270, 92], [-70, 176], [-330, 170], [-232, 196]] as const
    const ties = [[0, 1], [0, 2], [1, 2], [1, 3], [2, 4], [2, 6], [3, 5], [0, 4], [3, 6]] as const
    return ties.map(([a, b]) => `<path d="M${at[a]![0]} ${at[a]![1]}L${at[b]![0]} ${at[b]![1]}" stroke="url(#w)" opacity=".7"/>`).join('') + at.map(([x, y], i) => `<circle cx="${x}" cy="${y}" r="${i === 0 ? 11 : 5 + (i % 3)}" fill="${ink(hue, 0.18, 0.28)}" stroke="${ink(hue, 0.8, 0.9)}"/>`).join('')
  },
  // A pulse.
  runtime: () => [0, 1, 2, 3].map(i => `<path d="M-420 ${86 + i * 5}H-268l16 ${-(26 - i * 4)} 20 ${52 - i * 8} 26 ${-(88 - i * 13)} 26 ${84 - i * 12} 18 ${-(22 - i * 3)}H-78l12 ${-(16 - i * 2)} 14 ${30 - i * 4} 12 ${-(14 - i * 2)}H10" stroke="url(#w)" opacity="${n(0.95 - i * 0.24)}" stroke-linejoin="round"/>`).join(''),
  // A shield, its light in rings.
  security: hue =>
    [1, 1.45, 1.95, 2.5, 3.1].map((k, i) => `<path transform="translate(-112 116) scale(${k})" d="M0-52 44-36v30C44 24 26 43 0 54-26 43-44 24-44-6v-30z" fill="${i === 0 ? ink(hue, 0.1, 0.14) : 'none'}" stroke="${ink(hue, 0.9 - i * 0.17, 0.9 - i * 0.17)}" stroke-width="${n(1.4 / k)}"/>`).join('') + `<path d="m-130 116 13 14 24 -28" stroke="${ink(hue)}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>`,
  // Pieces that fit.
  extensions: hue =>
    [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]
      .map(i => [-76 - (i % 4) * 92, 10 + Math.floor(i / 4) * 78, i] as const)
      .map(([x, y, i]) => `<rect x="${x}" y="${y}" width="66" height="56" rx="13" fill="${i % 5 === 0 ? ink(hue, 0.14, 0.2) : 'none'}" stroke="url(#w)" opacity="${n(0.9 - (i % 4) * 0.17)}"/>`)
      .join(''),
  // What can be set.
  settings: hue => [0, 1, 2, 3, 4, 5].map(i => `<path d="M-400 ${34 + i * 34}H10" stroke="url(#w)" opacity=".75"/><circle cx="${[-96, -210, -140, -60, -260, -170][i]}" cy="${34 + i * 34}" r="8" fill="${ink(hue, 0.2, 0.3)}" stroke="${ink(hue, 0.9, 0.95)}"/>`).join(''),
}

/**
 * The card that leads a page: lit in its hue, its section's sign at the right. `clear`: the share, from its left, that is left to
 * the words; `low`: the share of its height the sign is gone at, where something runs across the card under it (0: no sign, where a
 * chart has its place).
 */
export const leadGlass = once((section: Exclude<TabId, 'dashboard'>, hue: Hue, clear: number, low: number) => {
  const p = palette()
  if (p !== null) return finishLeadGlass(p, section, hue, clear, low)
  return fill(
    `<defs>` +
      `<linearGradient id="t" x2="1" y2=".6">${stop(ink(hue, 0.18, 0.28))}${stop(ink(hue, 0.05, 0.08), 0.6)}${stop(ink('violet', 0.1, 0.18), 1)}</linearGradient>` +
      `<linearGradient id="e" x2="1" y2="1">${stop(ink(hue, 0.6, 0.75))}${stop(line(0.12, 0.16), 0.4)}${stop(ink('violet', 0.3, 0.35), 1)}</linearGradient>` +
      `<linearGradient id="w" gradientUnits="userSpaceOnUse" x1="-420" x2="0">${stop(ink('violet', 0.2, 0.3))}${stop(ink(hue, 0.75, 0.85), 1)}</linearGradient>` +
      `<radialGradient id="g" gradientUnits="userSpaceOnUse" cx="-90" cy="90" r="300">${stop(ink(hue, 0.16, 0.26))}${stop(ink(hue, 0), 1)}</radialGradient>` +
      `<linearGradient id="q"><stop offset="${n(clear)}" stop-color="#fff" stop-opacity="0"/><stop offset="${n(Math.min(1, clear + 0.28))}" stop-color="#fff"/></linearGradient>` +
      `<mask id="o"><rect width="100%" height="100%" fill="url(#q)"/></mask><linearGradient id="r" x2="0" y2="1"><stop offset="${n(low * 0.5)}" stop-color="#fff"/><stop offset="${n(low)}" stop-color="#fff" stop-opacity="0"/></linearGradient><mask id="u"><rect width="100%" height="100%" fill="url(#r)"/></mask><clipPath id="k">${edge(20, '', 1)}</clipPath>` +
      `</defs>` +
      edge(20, `fill="${shade(1, 0.2, 0.045, 0.8, 0.68)}"`) +
      edge(20, `fill="url(#t)"`) +
      `<g clip-path="url(#k)"><svg x="100%" overflow="visible"><rect x="-420" width="420" height="390" fill="url(#g)"/></svg>${low === 0 ? '' : `<g mask="url(#o)"><g${low < 1 ? ' mask="url(#u)"' : ''}><svg x="100%" overflow="visible"><g fill="none" stroke-width="1">${MOTIF[section](hue)}</g></svg></g></g>`}</g>` +
      edge(20, `fill="none" stroke="url(#e)"`),
  )
})

/**
 * The same under another finish (finish.ts): the finish's own lead glass, as the Dashboard's (ink.ts heroArt), and the section's
 * sign in the finish's light, at the strength of its wave. A warm light lies behind the sign where the finish has one; a card with
 * a chart in its place (no sign) is plain glass, as the studies draw it. A lead in amber or red keeps a trace of that tone, as
 * its tile keeps it (ink.ts emblem): the words say it, the glass only follows.
 */
function finishLeadGlass(p: Palette, section: Exclude<TabId, 'dashboard'>, hue: Hue, clear: number, low: number): string {
  const l = p.lead
  const tone = hue === 'amber' || hue === 'red' ? p.hues[hue] : null
  const isLit = low > 0 && l.glow !== null
  const sign = low === 0 ? '' : `<g mask="url(#o)"><g${low < 1 ? ' mask="url(#u)"' : ''}><svg x="100%" overflow="visible"><g fill="none" stroke-width="1" opacity="${n(Math.min(1, l.wave * 1.8))}">${MOTIF[section]('accent')}</g></svg></g></g>`
  return fill(
    `<defs>` +
      (l.sheen.length === 0 ? '' : `<linearGradient id="t" x2="1" y2=".4">${stops(l.sheen)}</linearGradient>`) +
      (tone === null ? '' : `<linearGradient id="c" x2="1" y2=".6">${stop(alpha(tone, p.isLight ? 0.12 : 0.16))}${stop(alpha(tone, 0), 0.6)}</linearGradient>`) +
      (isLit ? `<radialGradient id="g">${stop(l.glow!)}${stop(alpha(l.glow!, 0), 1)}</radialGradient>` : '') +
      `<linearGradient id="w" gradientUnits="userSpaceOnUse" x1="-420" x2="0">${stop(alpha(p.crest, 0.3))}${stop(alpha(p.accent, 0.85), 1)}</linearGradient>` +
      `<linearGradient id="e" x2="0" y2="1">${stop(p.card.top)}${stop(p.card.rim, 0.1)}${stop(p.card.rim, 1)}</linearGradient>${p.card.shine > 0 ? SHINE : ''}` +
      `<linearGradient id="q"><stop offset="${n(clear)}" stop-color="#fff" stop-opacity="0"/><stop offset="${n(Math.min(1, clear + 0.28))}" stop-color="#fff"/></linearGradient>` +
      `<mask id="o"><rect width="100%" height="100%" fill="url(#q)"/></mask><linearGradient id="r" x2="0" y2="1"><stop offset="${n(low * 0.5)}" stop-color="#fff"/><stop offset="${n(low)}" stop-color="#fff" stop-opacity="0"/></linearGradient><mask id="u"><rect width="100%" height="100%" fill="url(#r)"/></mask><clipPath id="k">${edge(20, '', 1)}</clipPath>` +
      `</defs>` +
      edge(20, `fill="${l.body}"`) +
      (l.sheen.length === 0 ? '' : edge(20, 'fill="url(#t)"')) +
      (tone === null ? '' : edge(20, 'fill="url(#c)"')) +
      `<g clip-path="url(#k)">${isLit ? '<ellipse cx="84%" cy="50%" rx="44%" ry="90%" fill="url(#g)"/>' : ''}${sign}</g>` +
      edge(20, 'fill="none" stroke="url(#e)"') +
      (p.card.shine > 0 ? edge(20, `fill="none" stroke="url(#h)" stroke-opacity="${n(p.card.shine)}" stroke-width="1.2"`) : ''),
  )
}

// ---------------------------------------------------------------------------
// Rings

/**
 * A ring as full as the share it tells, its figure and what that is in the middle: time that runs out, a level, a load. With a
 * `mark`, a limit across it in coral.
 */
export const count = once((fraction: number, mark: number, value: string, sub: string, hue: Hue, to: Hue, size: number) => {
  const c = size / 2
  const r = c - 11
  const round = 2 * Math.PI * r
  const f = clamp(fraction)
  const at = clamp(mark) * 2 * Math.PI - Math.PI / 2
  const on = (radius: number): string => `${n(c + radius * Math.cos(at))} ${n(c + radius * Math.sin(at))}`
  return doc(
    size,
    size,
    `<defs><linearGradient id="g" x2="1" y2="1">${stop(ink(hue))}${stop(ink(to), 1)}</linearGradient><filter id="s" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="5"/></filter></defs>` +
      `<circle cx="${c}" cy="${c}" r="${c - 2}" fill="${shade(1, 0.17, 0.035, 0.72, 0.6)}" stroke="${line(0.06, 0.08)}"/>` +
      `<g fill="none" stroke-width="8"><circle cx="${c}" cy="${c}" r="${n(r)}" stroke="${line(0.1, 0.12)}"/>` +
      (f > 0.004 ? [` opacity=".55" filter="url(#s)"`, ''].map(x => `<circle cx="${c}" cy="${c}" r="${n(r)}" stroke="url(#g)" stroke-linecap="round" stroke-dasharray="${n(round * f)} ${n(round + 1)}" transform="rotate(-90 ${c} ${c})"${x}/>`).join('') : '') +
      `</g>` +
      (mark > 0 && mark < 1 ? `<path d="M${on(r - 8)}L${on(r + 8)}" stroke="${ink('coral')}" stroke-width="3" stroke-linecap="round"/>` : '') +
      `<g text-anchor="middle" fill="${palette()?.ink ?? 'currentColor'}"><text x="${c}" y="${n(c + size * (sub === '' ? 0.07 : 0.035))}" font-size="${n(size * (value.length > 5 ? 0.17 : 0.215))}" font-weight="600" letter-spacing="-.5">${escape(value)}</text>` +
      (sub === '' ? '' : `<text x="${c}" y="${n(c + size * 0.175)}" font-size="${size < 110 ? 10.5 : 12}" fill-opacity=".7">${escape(sub)}</text>`) +
      `</g>`,
  )
})

// ---------------------------------------------------------------------------
// Charts: as wide as their place, one scale each; the words beside them say the figures

/** A grid line, in the finish the drawing is made in (worked out each time: a constant would keep the first one's). */
const grid = (): string => `stroke="${line(0.1, 0.12)}"`

/** A limit across a chart, at a share of its height from the foot. */
const limit = (share: number): string => `<line x2="100%" y1="${n((1 - clamp(share)) * 100)}%" y2="${n((1 - clamp(share)) * 100)}%" stroke="${ink('coral')}" stroke-width="1.5" stroke-dasharray="5 4"/>`

/** Upright bars side by side, each as tall as its share (`.4,.7`), past `mark` in amber; the one at `current` bright. An empty place is a figure nobody has. */
export const uprights = once((values: string, mark: number, current: number, hue: Hue, widest: number) => {
  const list = values.split(',')
  const each = 100 / Math.max(1, list.length)
  const bars = list
    .map((v, i) => {
      const f = v === '' ? 0 : clamp(Number(v))
      if (f <= 0) return ''
      const paint = mark > 0 && f >= mark ? 'm' : 'g'
      // As wide as its part of the row leaves it, and never more than `widest`.
      const wide = `min(${widest}px,${n(each)}% - 3px)`
      return `<svg x="${n((i + 0.5) * each)}%" overflow="visible"><rect style="width:${wide};x:calc(${wide}/-2)" y="${n((1 - f) * 100)}%" height="${n(f * 100)}%" rx="${widest > 12 ? 5 : 3}" fill="url(#${paint})" opacity="${current < 0 || i === current ? 1 : 0.62}"/></svg>`
    })
    .join('')
  const paint = (id: string, of: Hue): string => `<linearGradient id="${id}" x2="0" y2="1">${stop(ink(of))}${stop(ink(of, 0.35, 0.3), 1)}</linearGradient>`
  return fill(`<defs>${paint('g', hue)}${paint('m', 'amber')}</defs>${[0.25, 0.5, 0.75].map(y => `<line x2="100%" y1="${y * 100}%" y2="${y * 100}%" ${grid()}/>`).join('')}<line x2="100%" y1="100%" y2="100%" ${grid()} stroke-width="2"/>${bars}${mark > 0 && mark <= 1 ? limit(mark) : ''}`)
})

/**
 * Courses one after another, each a stretch of the width: `from,width;x:y,x:y…|…`, all shares of one. Each is drawn in a
 * box of its own that stretches, so its lines are a hair of even width whatever the place.
 */
export const courses = once((lines: string, mark: number, hue: Hue, last: boolean) => {
  const drawn = lines
    .split('|')
    .filter(Boolean)
    .map((one, i, all) => {
      const [place = '0,1', path = ''] = one.split(';')
      const [from = 0, wide = 1] = place.split(',').map(Number)
      const points = path.split(',').map(p => p.split(':').map(Number) as [number, number])
      const at = points.map(([x, y]) => `${n(clamp(x) * 100)} ${n((1 - clamp(y)) * 100)}`)
      const isLast = last && i === all.length - 1
      const end = points.at(-1) ?? [1, 0]
      const look = `x="${n(from * 100)}%" width="${n(wide * 100)}%" height="100%"`
      return (
        `<svg ${look} viewBox="0 0 100 100" preserveAspectRatio="none" overflow="visible" opacity="${isLast || !last ? 1 : 0.6}"><path d="M${at.join('L')}L${at.at(-1)!.split(' ')[0]} 100L${at[0]!.split(' ')[0]} 100z" fill="url(#g)"/><path d="M${at.join('L')}" fill="none" stroke="url(#l)" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"/></svg>` +
        (isLast ? `<svg ${look} overflow="visible"><circle cx="${n(clamp(end[0]) * 100)}%" cy="${n((1 - clamp(end[1])) * 100)}%" r="8" fill="${ink(hue, 0.25, 0.3)}"/><circle cx="${n(clamp(end[0]) * 100)}%" cy="${n((1 - clamp(end[1])) * 100)}%" r="4" fill="${ink(hue)}"/></svg>` : '')
      )
    })
    .join('')
  return fill(
    `<defs><linearGradient id="g" x2="0" y2="1">${stop(ink(hue, 0.35, 0.42))}${stop(ink(hue, 0), 1)}</linearGradient><linearGradient id="l" gradientUnits="userSpaceOnUse" x2="100">${stop(ink(hue, 0.7, 0.7))}${stop(ink(hue), 1)}</linearGradient></defs>` +
      [0.25, 0.5, 0.75].map(y => `<line x2="100%" y1="${y * 100}%" y2="${y * 100}%" ${grid()}/>`).join('') +
      `<line x2="100%" y1="100%" y2="100%" ${grid()} stroke-width="2"/>${drawn}${mark > 0 && mark <= 1 ? limit(mark) : ''}`,
  )
})

/** The kinds of work in a turn, told apart in the strip and its legend alike: looking, changing, running; the rest is gray. */
export const WORK_HUE: Record<TimelineKind, Hue> = { read: 'sky', web: 'sky', edit: 'coral', run: 'mint', check: 'mint', agent: 'steel', other: 'steel' }

/**
 * A turn's calls along its time: `read,.1,.2,0;…` (kind, from, width, whether it failed). A failed one is red, and taller. One
 * path to a color, on a thousand steps: a turn runs to hundreds of calls, and the app reads the drawing again at each redraw.
 */
export const turn = once((calls: string) => {
  const of = new Map<Hue, [from: number, to: number][]>()
  for (const c of calls.split(';').filter(Boolean)) {
    const [kind = 'other', from = '0', wide = '0', failed = '0'] = c.split(',')
    const hue = failed === '1' ? 'red' : (WORK_HUE[kind as TimelineKind] ?? 'steel')
    const x = Math.round(clamp(Number(from)) * 996)
    const end = Math.min(1000, x + Math.max(4, Math.round(clamp(Number(wide)) * 1000)))
    const list = of.get(hue) ?? []
    const last = list.at(-1)
    // Calls of one color that touch are one stretch.
    if (last !== undefined && x <= last[1] + 1 && x >= last[0]) last[1] = Math.max(last[1], end)
    else list.push([x, end])
    of.set(hue, list)
  }
  const strokes = [...of].map(([hue, list]) => {
    const [y, tall] = hue === 'red' ? [3, 24] : [7, 16]
    return `<path fill="${ink(hue, 0.95, 0.95)}" d="${list.map(([a, b]) => `M${a} ${y}h${b - a}v${tall}h${a - b}z`).join('')}"/>`
  })
  return fill(edge(8, `fill="${shade(0.94, 0.12, 0.025, 0.7, 0.5)}" stroke="${line(0.07, 0.08)}"`) + `<svg width="100%" height="100%" viewBox="0 0 1000 30" preserveAspectRatio="none">${strokes.join('')}</svg>`)
})

/**
 * Keep warm's time while one is away, as a line from when it began to when it stops: the part gone is lit, with marks where it
 * refreshes next and where the cache would lapse without it.
 */
export const watch = once((gone: number, refresh: number, lapse: number, hue: Hue) => {
  const mark = (at: number, of: Hue, isRound: boolean): string =>
    !(at >= 0 && at <= 1) ? '' : `<svg x="${n(at * 100)}%" overflow="visible">${isRound ? `<circle cy="10" r="6" fill="${ink(of, 0.25, 0.3)}" stroke="${ink(of)}" stroke-width="2"/>` : `<rect x="-1.5" y="2" width="3" height="16" rx="1.5" fill="${ink(of)}"/>`}</svg>`
  return fill(
    `<defs><linearGradient id="g">${stop(ink(hue, 0.45, 0.4))}${stop(ink(hue), 1)}</linearGradient></defs><rect y="7" width="100%" height="6" rx="3" fill="${line(0.1, 0.13)}"/>` +
      `<rect y="7" height="6" rx="3" style="width:max(6px,${n(clamp(gone) * 100)}%)" fill="url(#g)"/>${mark(lapse, 'amber', false)}${mark(refresh, 'mint', true)}`,
  )
})

// ---------------------------------------------------------------------------
// Signs

/** A sign with its own light, for what leads a card or stands in the middle of an empty one. */
export const beacon = once((name: Icon, hue: Hue, isOn: boolean, size: number) =>
  doc(
    size,
    size,
    `<defs><radialGradient id="g">${stop(ink(hue, isOn ? 0.34 : 0.1, isOn ? 0.5 : 0.14))}${stop(ink(hue, 0), 1)}</radialGradient></defs><circle cx="${size / 2}" cy="${size / 2}" r="${size / 2}" fill="url(#g)"/>` +
      `<circle cx="${size / 2}" cy="${size / 2}" r="${n(size * 0.36)}" fill="${ink(hue, isOn ? 0.1 : 0.04, isOn ? 0.16 : 0.05)}" stroke="${ink(hue, isOn ? 0.55 : 0.25, isOn ? 0.6 : 0.3)}"${isOn ? '' : ' stroke-dasharray="3 5" stroke-linecap="round"'}/>` +
      `<svg x="${n(size * 0.3)}" y="${n(size * 0.3)}" width="${n(size * 0.4)}" height="${n(size * 0.4)}" viewBox="0 0 24 24" fill="none" stroke="${ink(hue, isOn ? 1 : 0.6, isOn ? 1 : 0.65)}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${ICONS[name]}</svg>`,
  ),
)

/** The status bar at one of its sizes, drawn small: what each shows, for choosing. 132 by 54 pixels. */
export const barSize = once((size: 'compact' | 'standard' | 'expanded', hue: Hue) => {
  const words = (x: number, y: number, w: number, isBright: boolean): string => `<rect x="${x}" y="${y}" width="${w}" height="4" rx="2" fill="${isBright ? line(0.5, 0.65) : line(0.2, 0.28)}"/>`
  const meter = (x: number, y: number, w: number, f: number): string => `<rect x="${x}" y="${y}" width="${w}" height="4" rx="2" fill="${line(0.1, 0.14)}"/><rect x="${x}" y="${y}" width="${n(w * f)}" height="4" rx="2" fill="${ink(hue)}"/>`
  const cells = (y: number): string => [0, 1, 2, 3].map(i => words(10 + i * 29, y, 14, false) + meter(10 + i * 29, y + 7, 22, [0.7, 0.4, 0.55, 0.3][i]!)).join('')
  const tall = size === 'compact' ? 18 : size === 'standard' ? 34 : 50
  const body =
    size === 'compact'
      ? `<circle cx="12" cy="9" r="3" fill="${ink(hue)}"/>${words(20, 7, 46, true)}${meter(86, 7, 36, 0.45)}`
      : `<circle cx="12" cy="9" r="3" fill="${ink(hue)}"/>${words(20, 7, 60, true)}${cells(18)}${size === 'expanded' ? `${words(10, 38, 40, false)}${words(58, 38, 30, false)}${words(96, 38, 24, false)}` : ''}`
  return doc(132, 54, `<g transform="translate(0 ${(54 - tall) / 2})"><rect x=".5" y=".5" width="131" height="${tall - 1}" rx="7" fill="${shade(0.97, 0.13, 0.03, 0.8, 0.6)}" stroke="${ink(hue, 0.4, 0.45)}"/>${body}</g>`)
})
