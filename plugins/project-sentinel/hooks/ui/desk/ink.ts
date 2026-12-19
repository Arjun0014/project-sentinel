/**
 * Claude Desktop's own look, Sentinel Glass (docs/DESIGN.md): its colors and its drawings, as SVG source.
 *
 * The app gives each `Svg` the text's color as `color`. Every color here is worked out from it: `l` is near 1 under a
 * dark theme's light text and near 0 under a light theme's dark text, so one source is night glass in the one and frosted
 * glass in the other, and nothing has to ask which theme is on.
 *
 * A drawing that fills a place (`fill`) has no viewBox: its units are CSS pixels, its shapes take percentages, and what
 * belongs at the right edge sits in a nested svg at `x="100%"`. Sources are short and worked out once each.
 */

import type { HudState, TabId, Tone, TrackStop } from '../../../types'
import { type Palette, finishId, palette } from './finish'

/**
 * `accent` and `quiet` are the chrome's own (the place one is at, and the rest of the navigation): under Sentinel Glass the
 * chrome takes each section's hue (`chrome`), so they are drawn only under another finish.
 */
export type Hue = 'violet' | 'coral' | 'sky' | 'purple' | 'amber' | 'mint' | 'pink' | 'steel' | 'red' | 'accent' | 'quiet'

/** Lightness by day (dark text) and by night (light text), chroma, hue angle. Day values keep 3:1 and more on white. */
const HUES: Record<Hue, { day: number; night: number; c: number; h: number }> = {
  violet: { day: 0.54, night: 0.75, c: 0.145, h: 290 },
  coral: { day: 0.6, night: 0.785, c: 0.13, h: 37 },
  sky: { day: 0.56, night: 0.81, c: 0.12, h: 232 },
  purple: { day: 0.55, night: 0.77, c: 0.16, h: 306 },
  amber: { day: 0.62, night: 0.845, c: 0.13, h: 73 },
  mint: { day: 0.56, night: 0.85, c: 0.13, h: 168 },
  pink: { day: 0.58, night: 0.79, c: 0.145, h: 349 },
  steel: { day: 0.5, night: 0.84, c: 0.045, h: 269 },
  red: { day: 0.55, night: 0.72, c: 0.18, h: 18 },
  accent: { day: 0.6, night: 0.785, c: 0.13, h: 37 },
  quiet: { day: 0.5, night: 0.84, c: 0.045, h: 269 },
}

/** A color at an opacity (0 to 1), as `#rrggbbaa`; one that has an opacity of its own keeps it, multiplied. */
export function alpha(color: string, opacity: number): string {
  const a = Math.min(1, Math.max(0, Number.isFinite(opacity) ? opacity : 0))
  const base = color.slice(0, 7)
  const own = color.length === 9 ? Number.parseInt(color.slice(7), 16) / 255 : 1
  const v = Math.round(a * own * 255)
  return v === 255 ? base : `${base}${v.toString(16).padStart(2, '0')}`
}

/** The opacity a finish draws at: its day value on a light finish, its night value on a dark one. */
const by = (p: Palette, day: number, night: number): number => (p.isLight ? day : night)

/**
 * The chrome's hue: under Sentinel Glass the section's own (its icon, its light, the place one is at); under another finish
 * the finish's accent for the place one is at and a quiet one for the rest, as the studies draw them.
 */
export const chrome = (hue: Hue, isPlace = false): Hue => (palette() === null ? hue : isPlace ? 'accent' : 'quiet')

/** A number in as few characters as it takes: a page is sent again at each row scrolled. */
export const n = (v: number): string => String(Number(v.toFixed(3))).replace(/^(-?)0\./, '$1.')
const between = (day: number, night: number): string => (day === night ? n(day) : `calc(${n(day)} + ${n(night - day)}*l)`)

/** A hue in the ink's light, `alpha` by day and by night. */
export function ink(hue: Hue, day = 1, night = day): string {
  const p = palette()
  if (p !== null) return alpha(p.hues[hue], by(p, day, night))
  const { day: d, night: k, c, h } = HUES[hue]
  return `oklch(from currentColor ${between(d, k)} ${n(c)} ${h}${day === 1 && night === 1 ? '' : `/${between(day, night)}`})`
}

/** A neutral of the panel: near the ground's blue, from `day` to `night` lightness. */
export const shade = (day: number, night: number, c = 0.03, alphaDay = 1, alphaNight = alphaDay): string => {
  const p = palette()
  return p !== null ? alpha(p.surface, by(p, alphaDay, alphaNight)) : `oklch(from currentColor ${between(day, night)} ${n(c)} 276/${between(alphaDay, alphaNight)})`
}

/** The text's own color, thinned: hairlines, tracks, quiet words. */
export const line = (day: number, night = day): string => {
  const p = palette()
  return p !== null ? alpha(p.ink, by(p, day, night)) : `oklch(from currentColor l c h/${between(day, night)})`
}

/** The same hues as plain colors between day and night, for a `Box`: see-through, they suit either ground. */
const FLAT: Record<Hue, string> = { violet: '#9a88f0', coral: '#f0805c', sky: '#45aee6', purple: '#b57cf0', amber: '#e09a3a', mint: '#3fcf9f', pink: '#ee74b4', steel: '#94a3cc', red: '#ee5f72', accent: '#f0805c', quiet: '#94a3cc' }

/**
 * A hue at an opacity (0 to 1), as `#rrggbbaa`. Under another finish than Sentinel Glass, a quiet face or rim (steel, below
 * half strength) is made of the finish's own neutral, as strong as its studies draw one; a mark (half strength and more) and
 * every other hue take the finish's color.
 */
export const flat = (hue: Hue, opacity: number): string => {
  const p = palette()
  if (p === null) return `${FLAT[hue]}${Math.round(opacity * 255).toString(16).padStart(2, '0')}`
  const isFace = (hue === 'steel' || hue === 'quiet') && opacity < 0.5
  return isFace ? alpha(p.neutral, opacity * p.neutralGain) : alpha(p.hues[hue], opacity)
}

/** The words on the one loud button. */
export const onPrimary = (): string => palette()?.onPrimary ?? '#2b1512'

/** Where one is, as a color. */
export const SECTION_HUE: Record<TabId, Hue> = {
  dashboard: 'violet',
  run: 'coral',
  context: 'sky',
  agents: 'purple',
  runtime: 'amber',
  security: 'mint',
  extensions: 'pink',
  settings: 'steel',
}

export const TONE_HUE: Record<Tone, Hue> = { normal: 'sky', muted: 'steel', good: 'mint', warn: 'amber', bad: 'red', accent: 'coral', info: 'sky' }

// ---------------------------------------------------------------------------
// Documents

const XMLNS = 'xmlns="http://www.w3.org/2000/svg"'

/** A drawing that fills its place, whatever its size. */
export const fill = (body: string): string => `<svg ${XMLNS} width="100%" height="100%">${body}</svg>`

/** A drawing of a fixed size, in pixels. */
export const doc = (w: number, h: number, body: string): string => `<svg ${XMLNS} width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body}</svg>`

/** A rounded rectangle on the edges of its place, its line inside them. */
export const edge = (rx: number, paint: string, inset = 0.5): string => `<rect style="x:${inset}px;y:${inset}px;width:calc(100% - ${2 * inset}px);height:calc(100% - ${2 * inset}px)" rx="${rx}" ${paint}/>`

export const stop = (color: string, at?: number): string => `<stop${at === undefined ? '' : ` offset="${at}"`} stop-color="${color}"/>`

/** Worked out once for each set of arguments: the app finds a drawing again by its source. */
export function once<A extends readonly (string | number | boolean | undefined)[]>(draw: (...args: A) => string): (...args: A) => string {
  const kept = new Map<string, string>()
  return (...args) => {
    // Each finish draws its own: the same arguments are another drawing under another one.
    const key = `${finishId()}|${args.join('|')}`
    const was = kept.get(key)
    if (was !== undefined) return was
    const made = draw(...args)
    // Drawings of live figures are few, but not bounded by themselves.
    if (kept.size > 200) kept.clear()
    kept.set(key, made)
    return made
  }
}

// ---------------------------------------------------------------------------
// Another finish's surfaces (finish.ts): the same places and sizes, its own light

export const stops = (list: readonly [string, number][]): string => list.map(([color, at]) => stop(color, at)).join('')

/** The ground under a page: the finish's gradient, its lights and its streaks, inside the panel's rounded edge. */
function finishGround(p: Palette): string {
  const g = p.ground
  const glows = g.glows.map((l, i) => `<radialGradient id="l${i}">${stop(l.color)}${stop(alpha(l.color, 0), 1)}</radialGradient>`).join('')
  const bands = (g.bands ?? []).flatMap((b): [string, number][] => [[alpha(b.color, 0), b.at - b.width], [b.color, b.at], [alpha(b.color, 0), b.at + b.width]])
  return fill(
    `<defs><linearGradient id="b" x2="1" y2="1">${stop(g.from)}${g.mid === undefined ? '' : stop(g.mid, 0.55)}${stop(g.to, 1)}</linearGradient>${glows}` +
      (bands.length === 0 ? '' : `<linearGradient id="s" x1=".24" y1=".07" x2=".76" y2=".93">${stops(bands)}</linearGradient>`) +
      `<clipPath id="k">${edge(16, '', 0)}</clipPath></defs><g clip-path="url(#k)"><rect width="100%" height="100%" fill="url(#b)"/>` +
      g.glows.map((l, i) => `<ellipse cx="${n(l.x * 100)}%" cy="${n(l.y * 100)}%" rx="${n(l.rx * 100)}%" ry="${n(l.ry * 100)}%" fill="url(#l${i})"/>`).join('') +
      (bands.length === 0 ? '' : '<rect width="100%" height="100%" fill="url(#s)"/>') +
      `</g>${edge(16, `fill="none" stroke="${p.card.rim}"`)}`,
  )
}

/** The edge that catches the light: brightest at the upper left and at the lower right (Dark Frosted Glass's reflections). */
export const SHINE = `<linearGradient id="h" x2="1" y2="1">${stops([['#eefeffcd', 0], ['#eefeff00', 0.18], ['#d8edff14', 0.53], ['#d8edff00', 0.82], ['#b5dfff91', 1]])}</linearGradient>`

/** A card's glass under another finish: its body, the light across it, a rim brighter along its top, and its reflections. */
function finishCard(p: Palette, rx: number): string {
  const c = p.card
  return fill(
    `<defs>${c.sheen.length === 0 ? '' : `<linearGradient id="t" x2="1" y2=".7">${stops(c.sheen)}</linearGradient>`}` +
      `<linearGradient id="e" x2="0" y2="1">${stop(c.top)}${stop(c.rim, 0.1)}${stop(c.rim, 1)}</linearGradient>${c.shine > 0 ? SHINE : ''}</defs>` +
      edge(rx, `fill="${c.body}"`) +
      (c.sheen.length === 0 ? '' : edge(rx, 'fill="url(#t)"')) +
      edge(rx, 'fill="none" stroke="url(#e)"') +
      (c.shine > 0 ? edge(rx, `fill="none" stroke="url(#h)" stroke-opacity="${n(c.shine)}" stroke-width="1.2"`) : ''),
  )
}

// ---------------------------------------------------------------------------
// Surfaces

/** The panel's ground: deep blue by night, near white by day, lit from two sides, the upper light in the section's hue. */
export const ground = once((hue: Hue) => {
  const p = palette()
  if (p !== null) return finishGround(p)
  return fill(
    `<defs>` +
      `<linearGradient id="b" x2=".35" y2="1">${stop(shade(0.985, 0.175, 0.036))}${stop(shade(0.965, 0.135, 0.03), 1)}</linearGradient>` +
      `<radialGradient id="a" gradientUnits="userSpaceOnUse" cx="0" cy="0" r="620">${stop(ink(hue, 0.16, 0.3))}${stop(ink(hue, 0.05, 0.09), 0.5)}${stop(ink(hue, 0), 1)}</radialGradient>` +
      `<radialGradient id="c" gradientUnits="userSpaceOnUse" cx="0" cy="0" r="560">${stop(ink('violet', 0.12, 0.24))}${stop(ink('violet', 0), 1)}</radialGradient>` +
      `<radialGradient id="d" gradientUnits="userSpaceOnUse" cx="0" cy="0" r="640">${stop(ink('sky', 0.1, 0.16))}${stop(ink('sky', 0), 1)}</radialGradient>` +
      `<pattern id="p" width="26" height="26" patternUnits="userSpaceOnUse"><circle cx="1.2" cy="1.2" r=".8" fill="${line(0.12, 0.13)}"/></pattern>` +
      `<linearGradient id="f" x2="0" y2="1"><stop stop-color="#fff"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>` +
      `<mask id="m"><rect width="100%" height="420" fill="url(#f)"/></mask>` +
      `<clipPath id="k">${edge(16, '', 0)}</clipPath>` +
      `</defs><g clip-path="url(#k)"><rect width="100%" height="100%" fill="url(#b)"/>` +
      `<svg x="100%" overflow="visible"><g transform="translate(-120 -60)"><circle r="620" fill="url(#a)"/></g></svg>` +
      `<g transform="translate(40 460)"><circle r="560" fill="url(#c)"/></g>` +
      `<svg x="72%" y="100%" overflow="visible"><circle r="640" fill="url(#d)"/></svg>` +
      `<rect width="100%" height="420" fill="url(#p)" mask="url(#m)"/></g>` +
      edge(16, `fill="none" stroke="${line(0.08, 0.1)}"`),
  )
})

/** A card's glass: a see-through fill, a tint and a glow in its hue from the upper left, an edge that catches the light. */
export const cardGlass = once((hue: Hue, strength: number = 1) => {
  const p = palette()
  if (p !== null) return finishCard(p, p.card.radius)
  return fill(
    `<defs>` +
      `<linearGradient id="t" x2="1" y2="1">${stop(ink(hue, 0.1 * strength, 0.15 * strength))}${stop(ink(hue, 0.02, 0.025), 0.62)}</linearGradient>` +
      `<linearGradient id="e" x2="1" y2="1">${stop(ink(hue, 0.5, 0.62))}${stop(line(0.1, 0.14), 0.38)}${stop(line(0.08, 0.07), 1)}</linearGradient>` +
      `</defs>` +
      edge(18, `fill="${shade(1, 0.225, 0.034, 0.74, 0.62)}"`) +
      edge(18, `fill="url(#t)" stroke="url(#e)"`),
  )
})

/** The same, lit up: laid over a card while the pointer is on it. */
export const cardGlow = once((hue: Hue) => {
  const p = palette()
  return p !== null
    ? fill(edge(p.card.radius, `fill="${alpha(p.accent, p.isLight ? 0.06 : 0.05)}" stroke="${alpha(p.accent, p.isLight ? 0.55 : 0.45)}"`))
    : fill(edge(18, `fill="${ink(hue, 0.06, 0.09)}" stroke="${ink(hue, 0.55, 0.6)}"`))
})

/** What needs the person: the glass of its tone, with a bright bar down its left side. */
export const noticeGlass = once((hue: Hue) =>
  fill(
    `<defs><linearGradient id="t" x2="1">${stop(ink(hue, 0.2, 0.26))}${stop(ink(hue, 0.04, 0.05), 0.8)}</linearGradient></defs>` +
      edge(16, `fill="${shade(1, 0.225, 0.034, 0.74, 0.62)}"`) +
      edge(16, `fill="url(#t)" stroke="${ink(hue, 0.5, 0.5)}"`) +
      `<rect x="7" y="14" width="3" rx="1.5" style="height:calc(100% - 28px)" fill="${ink(hue)}"/>`,
  ),
)

/** A well sunk into a card: a form, a list. */
export const well = once(() => fill(edge(12, `fill="${shade(0.97, 0.11, 0.025, 0.7, 0.42)}" stroke="${line(0.07, 0.08)}"`)))

/** The corners of the app's own fields (its stylesheet's 8 pixels). */
export const CONTROL_RADIUS = 8
/**
 * How far a field's ground reaches past the field's own form, in pixels, on every side: the form ends at the field's button,
 * whose corners would stand at the ground's own; a little room round both makes one rounded well of them.
 */
export const CONTROL_OUTSET = 3

/**
 * The ground under one of the app's own text fields under another finish than Sentinel Glass. The app draws a field in its own
 * theme, its words in its own color on a faint fill that lets this through; so this one drawing of another finish works its
 * colors out from the app's words (`currentColor`), as Sentinel Glass does (`Palette.field`). Under the app theme the finish was
 * made for, nothing: the field stands on the glass as under Sentinel Glass. Under the other, a well round the field and its
 * button, as near solid as their words need, in the finish's hue, with a hairline. Under Sentinel Glass nothing is drawn.
 */
export const controlGround = once(() => {
  const p = palette()
  if (p === null) return ''
  const f = p.field
  const body = `oklch(from currentColor ${between(f.day[0], f.night[0])} ${n(f.c)} ${f.h}/${between(f.day[1], f.night[1])})`
  const rim = `oklch(from currentColor l c h/${between(f.day[1] > 0 ? 0.16 : 0, f.night[1] > 0 ? 0.15 : 0)})`
  return fill(edge(CONTROL_RADIUS + CONTROL_OUTSET, `fill="${body}" stroke="${rim}"`))
})

/** The face of the one loud button. */
export const loudFace = once(() => {
  const p = palette()
  if (p !== null) {
    const lit = p.id === 'darkFrost' ? edge(p.card.small, 'fill="none" stroke="#ffffff" stroke-opacity=".55"', 1) : ''
    return fill(`<defs><linearGradient id="g" x2="1" y2=".35">${stop(p.primary[0])}${stop(p.primary[1], 1)}</linearGradient></defs>${edge(p.card.small, 'fill="url(#g)"', 0)}${lit}`)
  }
  return fill(`<defs><linearGradient id="g" x2="1" y2="1"><stop stop-color="#ffb59c"/><stop offset="1" stop-color="#ff8d6c"/></linearGradient></defs>${edge(11, `fill="url(#g)" stroke="#ffd0bf" stroke-opacity=".7"`)}`)
})

/** The place one is at, in the navigation. */
export const placeFace = once((hue: Hue) => {
  const p = palette()
  if (p !== null) {
    const lit = p.card.shine > 0 ? edge(p.card.small, `fill="none" stroke="#eefeff" stroke-opacity="${n(p.card.shine * 0.5)}"`) : ''
    return fill(`<defs><linearGradient id="g" x2="1" y2="1">${stop(p.chip.from)}${stop(p.chip.to, 1)}</linearGradient></defs>${edge(p.card.small, `fill="url(#g)" stroke="${p.chip.rim}"`)}${lit}`)
  }
  return fill(`<defs><linearGradient id="g" x2="1" y2="1">${stop(ink(hue, 0.24, 0.34))}${stop(ink(hue, 0.1, 0.13), 1)}</linearGradient></defs>${edge(11, `fill="url(#g)" stroke="${ink(hue, 0.5, 0.5)}"`)}`)
})

/** The group a section's views sit in. */
export const segmentsFace = once(() => fill(edge(13, `fill="${shade(0.94, 0.12, 0.025, 0.7, 0.5)}" stroke="${line(0.08, 0.09)}"`)))

// ---------------------------------------------------------------------------
// The run across the top

/**
 * Two sheets of light crossing to the right edge, over a lit slope in the hue of what the run does. They are gone before
 * the words begin: `clear` is the share of the card, from its left, that is left to them.
 */
export const heroArt = once((hue: Hue, clear: number) => {
  const p = palette()
  if (p !== null) return finishLead(p, clear)
  const lines = (count: number, at: (i: number) => [number, number, number, number], paint: string, from: number) =>
    Array.from({ length: count }, (_, i) => {
      const [a, b, c, d] = at(i).map(v => Math.round(v))
      return `<path d="M${from} ${a}C${from + 230} ${b} ${from + 400} ${c} 900 ${d}" opacity="${n(0.75 - (i / count) * 0.6)}" stroke="url(#${paint})"/>`
    }).join('')
  return fill(
    `<defs>` +
      `<linearGradient id="t" x2="1" y2=".5">${stop(ink(hue, 0.16, 0.24))}${stop(ink('violet', 0.1, 0.2), 0.45)}${stop(ink('sky', 0.16, 0.26), 1)}</linearGradient>` +
      `<linearGradient id="e" x2="1" y2="1">${stop(ink(hue, 0.6, 0.75))}${stop(line(0.12, 0.16), 0.4)}${stop(ink('sky', 0.4, 0.45), 1)}</linearGradient>` +
      `<linearGradient id="w" gradientUnits="userSpaceOnUse" x1="240" x2="900">${stop(ink('violet', 0))}${stop(ink('purple', 0.5, 0.85), 0.35)}${stop(ink('violet', 0.5, 0.8), 0.62)}${stop(ink('sky', 0.7, 0.95), 1)}</linearGradient>` +
      `<linearGradient id="v" gradientUnits="userSpaceOnUse" x1="330" x2="900">${stop(ink(hue, 0))}${stop(ink(hue, 0.45, 0.6), 0.5)}${stop(ink('pink', 0.3, 0.4), 1)}</linearGradient>` +
      `<filter id="s" x="-20%" y="-80%" width="140%" height="260%"><feGaussianBlur stdDeviation="22"/></filter>` +
      `<clipPath id="k">${edge(20, '', 1)}</clipPath>` +
      `<linearGradient id="q"><stop offset="${n(clear)}" stop-color="#fff" stop-opacity="0"/><stop offset="${n(Math.min(1, clear + 0.22))}" stop-color="#fff"/></linearGradient>` +
      `<mask id="o"><rect width="100%" height="100%" fill="url(#q)"/></mask>` +
      `</defs>` +
      edge(20, `fill="${shade(1, 0.2, 0.045, 0.8, 0.7)}"`) +
      edge(20, `fill="url(#t)"`) +
      `<g clip-path="url(#k)"><g mask="url(#o)"><svg x="100%" overflow="visible"><g transform="translate(-900 0)" fill="none" stroke-width=".9">` +
      `<path d="M300 170C520 -60 690 260 900 40" stroke="url(#w)" stroke-width="54" opacity=".5" filter="url(#s)"/>` +
      lines(18, i => [168 + i * 3, -70 + i * 6.8, 300 - i * 6.8, 20 + i * 5.4], 'w', 250) +
      lines(9, i => [236 - i * 4, 250 - i * 12, 20 + i * 12, 196 - i * 6.5], 'v', 340) +
      `</g></svg></g></g>` +
      edge(20, `fill="none" stroke="url(#e)"`),
  )
})

/**
 * The card that leads a page under another finish: its body and light, a warm light at its right where the finish has one,
 * and the studies' wave, twenty-six lines from the right edge, in the finish's light, gone before the words begin (`clear`).
 */
function finishLead(p: Palette, clear: number): string {
  const l = p.lead
  const waves = Array.from({ length: 26 }, (_, i) => `<path d="M-460 ${110 + i * 4}C-310 ${4 + i * 6} -292 ${265 - i * 3} 20 ${28 + i * 3}"/>`).join('')
  return fill(
    `<defs>${l.sheen.length === 0 ? '' : `<linearGradient id="t" x2="1" y2=".4">${stops(l.sheen)}</linearGradient>`}` +
      (l.glow === null ? '' : `<radialGradient id="r">${stop(l.glow)}${stop(alpha(l.glow, 0), 1)}</radialGradient>`) +
      `<linearGradient id="w" gradientUnits="userSpaceOnUse" x1="-460" x2="20">${stop(alpha(p.crest, 0))}${stop(p.crest, 0.55)}${stop(p.accent, 1)}</linearGradient>` +
      `<linearGradient id="e" x2="0" y2="1">${stop(p.card.top)}${stop(p.card.rim, 0.1)}${stop(p.card.rim, 1)}</linearGradient>${p.card.shine > 0 ? SHINE : ''}` +
      `<clipPath id="k">${edge(20, '', 1)}</clipPath>` +
      `<linearGradient id="q"><stop offset="${n(clear)}" stop-color="#fff" stop-opacity="0"/><stop offset="${n(Math.min(1, clear + 0.22))}" stop-color="#fff"/></linearGradient>` +
      `<mask id="o"><rect width="100%" height="100%" fill="url(#q)"/></mask></defs>` +
      edge(20, `fill="${l.body}"`) +
      (l.sheen.length === 0 ? '' : edge(20, 'fill="url(#t)"')) +
      (l.glow === null ? '' : '<ellipse cx="84%" cy="50%" rx="44%" ry="90%" fill="url(#r)"/>') +
      `<g clip-path="url(#k)"><g mask="url(#o)"><svg x="100%" overflow="visible"><g fill="none" stroke="url(#w)" stroke-width=".85" opacity="${n(l.wave)}">${waves}</g></svg></g></g>` +
      edge(20, 'fill="none" stroke="url(#e)"') +
      (p.card.shine > 0 ? edge(20, `fill="none" stroke="url(#h)" stroke-opacity="${n(p.card.shine)}" stroke-width="1.2"`) : ''),
  )
}

// ---------------------------------------------------------------------------
// Figures

export const clamp = (v: number): number => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0)
export const escape = (s: string): string => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')

/**
 * The context as a dial: three quarters of a ring, filled as far as the context is, the handoff point a coral mark across
 * it, the figure in the middle. The part past the handoff point is drawn as a faint coral stretch: the fill must not reach it.
 */
export const dial = once((fraction: number, marker: number, value: string, sub: string, tone: Tone, size: number) => {
  const c = size / 2
  const r = c - 13
  const point = (f: number, radius: number): string => {
    const a = ((135 + 270 * clamp(f)) * Math.PI) / 180
    return `${n(c + radius * Math.cos(a))} ${n(c + radius * Math.sin(a))}`
  }
  const arc = (from: number, to: number, radius = r): string => `M${point(from, radius)}A${n(radius)} ${n(radius)} 0 ${(to - from) * 270 > 180 ? 1 : 0} 1 ${point(to, radius)}`
  const f = clamp(fraction)
  const hues: [Hue, Hue] = tone === 'bad' ? ['red', 'coral'] : tone === 'warn' ? ['amber', 'coral'] : ['sky', 'violet']
  const hasMark = marker > 0 && marker <= 1
  const ticks = Array.from({ length: 31 }, (_, i) => `M${point(i / 30, r - 12)}L${point(i / 30, r - (i % 5 === 0 ? 18 : 15))}`).join('')
  // Under another finish: its own face and light, the fill in its own light while all is well, and its own text.
  const p = palette()
  const lit: [string, string] = p !== null && tone !== 'bad' && tone !== 'warn' ? [p.accent, p.crest] : [ink(hues[0]), ink(hues[1])]
  const face = p === null ? `fill="${shade(1, 0.17, 0.035, 0.72, 0.62)}" stroke="${line(0.06, 0.08)}"` : `fill="${p.gauge.face}" stroke="${p.card.rim}"`
  const halo = p === null || p.gauge.glow === null ? '' : `<circle cx="${c}" cy="${c}" r="${c - 4}" fill="none" stroke="${p.gauge.glow}" stroke-width="6" filter="url(#s)"/>`
  return doc(
    size,
    size,
    `<defs><linearGradient id="g" x1="0" y1="1" x2="1" y2="0">${stop(lit[0])}${stop(lit[1], 1)}</linearGradient>` +
      `<filter id="s" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="6"/></filter></defs>` +
      halo +
      // Its own dark glass: the figure is read against this, not against the light behind the card.
      `<circle cx="${c}" cy="${c}" r="${c - 3}" ${face}/>` +
      `<g fill="none" stroke-linecap="round">` +
      `<path d="${arc(0, 1)}" stroke="${line(0.1, 0.12)}" stroke-width="10"/>` +
      (hasMark && marker < 0.995 ? `<path d="${arc(marker, 1)}" stroke="${ink('coral', 0.25, 0.26)}" stroke-width="10"/>` : '') +
      `<path d="${ticks}" stroke="${line(0.22, 0.24)}" stroke-width="1"/>` +
      (f > 0.004 ? `<path d="${arc(0, f)}" stroke="url(#g)" stroke-width="10" opacity=".6" filter="url(#s)"/><path d="${arc(0, f)}" stroke="url(#g)" stroke-width="10"/>` : '') +
      (hasMark ? `<path d="M${point(marker, r - 9)}L${point(marker, r + 9)}" stroke="${ink('coral')}" stroke-width="3.5"/>` : '') +
      `</g><g text-anchor="middle" fill="${p === null ? 'currentColor' : p.ink}">` +
      `<text x="${c}" y="${n(c + size * 0.045)}" font-size="${n(size * 0.215)}" font-weight="600" letter-spacing="-1">${escape(value)}</text>` +
      `<text x="${c}" y="${n(c + size * 0.165)}" font-size="${size < 140 ? 11 : 12}" fill-opacity=".68">${escape(sub)}</text>` +
      `<text x="${c}" y="${n(size - 8)}" font-size="${size < 140 ? 11 : 12}" font-weight="500" fill-opacity=".8">Context</text></g>`,
  )
})

/** A share of something as a slim bar across its place, its limit marked, lit from its own end. */
export const bar = once((fraction: number, marker: number, hue: Hue, height: number) => {
  const f = clamp(fraction)
  const t = Math.max(4, height - 6)
  const y = (height - t) / 2
  return fill(
    `<defs><linearGradient id="g">${stop(ink(hue, 0.65, 0.6))}${stop(ink(hue), 1)}</linearGradient></defs>` +
      `<rect y="${y}" width="100%" height="${t}" rx="${t / 2}" fill="${line(0.1, 0.13)}"/>` +
      (f > 0 ? `<rect y="${y}" height="${t}" rx="${t / 2}" style="width:max(${t}px,${n(f * 100)}%)" fill="url(#g)"/>` : '') +
      (marker > 0 && marker <= 1 ? `<svg x="${n(marker * 100)}%" overflow="visible"><rect x="-1.5" width="3" height="${height}" rx="1.5" fill="${ink('coral')}"/></svg>` : ''),
  )
})

/** A ring around an icon, as full as the share it tells: the cache's time left. */
export const ring = once((fraction: number, hue: Hue, size: number) => {
  const r = size / 2 - 3
  const round = 2 * Math.PI * r
  const c = size / 2
  return doc(
    size,
    size,
    `<g fill="none" stroke-width="3.5"><circle cx="${c}" cy="${c}" r="${r}" stroke="${line(0.1, 0.14)}"/>` +
      `<circle cx="${c}" cy="${c}" r="${r}" stroke="${ink(hue)}" stroke-linecap="round" stroke-dasharray="${n(round * clamp(fraction))} ${n(round)}" transform="rotate(-90 ${c} ${c})"/></g>`,
  )
})

/**
 * The run's milestones as stretches of one bar, as wide as its place: done lit, the one under way brighter at its end
 * (and breathing while the run works), being verified half lit, held in amber, the rest a quiet track.
 */
export const milestones = once((track: string, isAnimated: boolean) => {
  const stops = track.split(',') as TrackStop[]
  const each = 100 / Math.max(1, stops.length)
  const gap = stops.length > 24 ? 1 : 2
  const paint: Record<TrackStop, string> = {
    done: ink('mint', 0.95, 0.95),
    now: ink('sky'),
    verify: ink('mint', 0.5, 0.5),
    held: ink('amber'),
    open: line(0.1, 0.14),
  }
  return fill(
    stops
      .map((s, i) => {
        const pulse = s === 'now' && isAnimated ? `<animate attributeName="opacity" values=".45;1;.45" dur="2.2s" repeatCount="indefinite"/>` : ''
        return `<rect y="1" height="6" rx="3" style="x:calc(${n(i * each)}% + ${i === 0 ? 0 : gap}px);width:calc(${n(each)}% - ${i === 0 ? gap : 2 * gap}px)" fill="${paint[s] ?? paint.open}">${pulse}</rect>`
      })
      .join(''),
  )
})

/** On or off, as a switch. */
export const toggle = once((isOn: boolean, hue: Hue) =>
  doc(
    36,
    20,
    `<rect x=".5" y=".5" width="35" height="19" rx="9.5" fill="${isOn ? ink(hue, 0.95, 0.9) : line(0.1, 0.13)}" stroke="${isOn ? ink(hue) : line(0.22, 0.24)}"/>` +
      `<circle cx="${isOn ? 26 : 10}" cy="10" r="7" fill="${isOn ? '#fff' : line(0.45, 0.6)}"/>`,
  ),
)

/** A state's light that breathes while the state lasts. One that holds still needs no drawing (`lamp` in parts.tsx). */
export const breath = once((hue: Hue) =>
  doc(12, 20, `<circle cx="6" cy="10" r="5.5" fill="${ink(hue, 0.22, 0.25)}"><animate attributeName="opacity" values=".2;1;.2" dur="1.8s" repeatCount="indefinite"/></circle><circle cx="6" cy="10" r="3" fill="${ink(hue)}"/>`),
)

// ---------------------------------------------------------------------------
// Icons: 24 units, one weight, round ends

export const ICONS = {
  dashboard: '<rect x="3" y="3" width="7.5" height="9" rx="2"/><rect x="13.5" y="3" width="7.5" height="5.5" rx="2"/><rect x="3" y="15" width="7.5" height="6" rx="2"/><rect x="13.5" y="11.5" width="7.5" height="9.5" rx="2"/>',
  run: '<path d="M7 4.2v15.6a1 1 0 0 0 1.5.9l12.2-7.8a1 1 0 0 0 0-1.8L8.5 3.3A1 1 0 0 0 7 4.2z"/>',
  context: '<path d="M12 3 2.5 8 12 13l9.5-5z"/><path d="m3.5 12.5 8.5 4.5 8.5-4.5M3.5 16.8 12 21.3l8.5-4.5"/>',
  agents: '<circle cx="9" cy="8" r="3.6"/><path d="M2.5 20c.4-3.8 3-6 6.5-6s6.1 2.2 6.5 6M16 4.7a3.6 3.6 0 0 1 0 6.6M18 14.6c2.1.8 3.3 2.7 3.5 5.4"/>',
  runtime: '<path d="M2.5 12h4.2L10 4l4.3 16 3-8h4.2"/>',
  security: '<path d="M12 2.8 4 6v5.6c0 4.9 3.3 8.1 8 9.6 4.7-1.5 8-4.7 8-9.6V6z"/><path d="m8.5 11.8 2.5 2.5 4.6-5"/>',
  breach: '<path d="M12 2.8 4 6v5.6c0 4.9 3.3 8.1 8 9.6 4.7-1.5 8-4.7 8-9.6V6z"/><path d="M12 8v4.6M12 15.6v.1"/>',
  extensions: '<path d="M9.5 4.5a2.3 2.3 0 0 1 4.6 0V6H18a1.5 1.5 0 0 1 1.5 1.5v3.3H18a2.4 2.4 0 0 0 0 4.8h1.5v3.4A1.5 1.5 0 0 1 18 20.5H5.5A1.5 1.5 0 0 1 4 19V7.5A1.5 1.5 0 0 1 5.5 6h4z"/>',
  settings: '<path d="M3 7h9M18 7h3M3 17h3M12 17h9"/><circle cx="15" cy="7" r="2.8"/><circle cx="9" cy="17" r="2.8"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  handoff: '<path d="M4 8h15l-4-4M20 16H5l4 4"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/>',
  gauge: '<path d="M4.3 18a9.2 9.2 0 1 1 15.4 0M12 14l4-5"/>',
  cache: '<path d="M12 2.8c.6 3.7 5.8 5.4 5.8 11a5.8 5.8 0 0 1-11.6 0c0-2.2 1-3.6 2-4.7.3 1.5 1 2.3 1.9 2.6-.5-3.6.4-6.6 1.9-8.9z"/>',
  chip: '<rect x="6" y="6" width="12" height="12" rx="2.5"/><path d="M9.5 2.5V6M14.5 2.5V6M9.5 18v3.5M14.5 18v3.5M2.5 9.5H6M2.5 14.5H6M18 9.5h3.5M18 14.5h3.5"/>',
  memory: '<rect x="2.5" y="7" width="19" height="9.5" rx="2"/><path d="M6.5 20v-3.5M12 20v-3.5M17.5 20v-3.5M7 10.5v2.5M12 10.5v2.5M17 10.5v2.5"/>',
  queue: '<path d="M4 6h11M4 12h8M4 18h6M18 11v8M14 15h8"/>',
  decision: '<path d="M4 5.5A1.5 1.5 0 0 1 5.5 4h13A1.5 1.5 0 0 1 20 5.5v9a1.5 1.5 0 0 1-1.5 1.5H11l-4.5 4v-4h-1A1.5 1.5 0 0 1 4 14.5z"/><path d="M9.8 8.2a2.3 2.3 0 1 1 3 2.2c-.6.2-.8.6-.8 1.2M12 13.4v.1"/>',
  check: '<circle cx="12" cy="12" r="9"/><path d="m8 12.2 2.8 2.8L16 9.5"/>',
  alert: '<path d="M12 3.5 2.5 20h19zM12 10v4.5M12 17.3v.1"/>',
  bolt: '<path d="M13 2.5 5 13.5h6l-1 8 8-11h-6z"/>',
  cost: '<circle cx="12" cy="12" r="9"/><path d="M14.8 9c-.4-1-1.4-1.5-2.8-1.5-1.6 0-2.7.8-2.7 2.1 0 3.1 5.7 1.5 5.7 4.7 0 1.4-1.2 2.2-3 2.2-1.5 0-2.6-.6-3-1.7M12 6v12"/>',
  history: '<path d="M3.5 12a8.5 8.5 0 1 0 2.7-6.2L3.5 8.3M3.5 3.8v4.5H8M12 7.5V12l3 2"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4.5 20.5c.5-4 3.4-6.5 7.5-6.5s7 2.5 7.5 6.5"/>',
  top: '<path d="M12 19V5M6 11l6-6 6 6"/>',
  up: '<path d="m6 14.5 6-6 6 6"/>',
  down: '<path d="m6 9.5 6 6 6-6"/>',
  edit: '<path d="M4 20h4L19 9a2.1 2.1 0 0 0-3-3L5 17zM14.5 7.5l3 3"/>',
  send: '<path d="M20.5 3.5 10 14M20.5 3.5 14 20.5 10 14 3.5 10z"/>',
  trash: '<path d="M4 6.5h16M9.5 6.5V4h5v2.5M6.5 6.5 7.5 20h9l1-13.5M10 10.5V16M14 10.5V16"/>',
  pause: '<path d="M8.5 5v14M15.5 5v14"/>',
  minus: '<path d="M5 12h14"/>',
  eye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.8"/>',
  star: '<path d="m12 3.2 2.7 5.6 6.1.8-4.5 4.2 1.1 6.1L12 17l-5.4 2.9 1.1-6.1-4.5-4.2 6.1-.8z"/>',
  bell: '<path d="M6 10a6 6 0 0 1 12 0c0 5.5 2 6.3 2 7.5H4c0-1.2 2-2 2-7.5zM10 20.8h4"/>',
  file: '<path d="M6 3h8l4.5 4.5V21H6zM14 3v4.5h4.5M9 13h6M9 16.5h6"/>',
  terminal: '<rect x="2.5" y="4" width="19" height="16" rx="2.5"/><path d="m7 9 3 3-3 3M13 15h4"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c5 5 5 13 0 18M12 3c-5 5-5 13 0 18"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/>',
  book: '<path d="M5 19.5V4.5A1.5 1.5 0 0 1 6.5 3H19v15H6.5a1.5 1.5 0 0 0 0 3H19M9 7.5h6"/>',
  pack: '<path d="M12 2.8 20.5 7v10L12 21.2 3.5 17V7zM3.5 7l8.5 4.2L20.5 7M12 11.2v10"/>',
  branch: '<circle cx="6.5" cy="5.5" r="2.3"/><circle cx="6.5" cy="18.5" r="2.3"/><circle cx="17.5" cy="8" r="2.3"/><path d="M6.5 7.8v8.4M17.5 10.3c0 4.2-5.5 3.6-10.2 6.2"/>',
  folder: '<path d="M3 6.5A1.5 1.5 0 0 1 4.5 5H9l2.3 2.5h8.2A1.5 1.5 0 0 1 21 9v9a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 18z"/>',
  chat: '<path d="M4 5.5A1.5 1.5 0 0 1 5.5 4h13A1.5 1.5 0 0 1 20 5.5v9a1.5 1.5 0 0 1-1.5 1.5H11l-4.5 4v-4h-1A1.5 1.5 0 0 1 4 14.5zM8 8.5h8M8 11.5h5"/>',
  chart: '<path d="M4 4v16h16M8.5 16v-4M13 16V8M17.5 16v-6"/>',
  trend: '<path d="M3.5 17 9 11l4 4 7.5-8.5M15.5 6.5h5v5"/>',
  flag: '<path d="M5.5 21V4M5.5 4.5h12.5l-2.7 4 2.7 4H5.5"/>',
  key: '<circle cx="8" cy="15.5" r="4.2"/><path d="m11 12.4 8.5-8.4M16 7.3l2.8 2.8M13.3 10l2 2"/>',
  wrench: '<path d="M20.2 7.2a4.8 4.8 0 0 1-6.6 5.7L7.4 19a2 2 0 0 1-2.9-2.9l6.2-6.2a4.8 4.8 0 0 1 5.8-6.5l-2.8 2.9.5 2.9 2.9.6z"/>',
  spark: '<path d="M11 3.5 12.8 9l5.7 2-5.7 2L11 18.5 9.2 13l-5.7-2 5.7-2zM18.5 16v5M16 18.5h5"/>',
  server: '<rect x="3.5" y="4" width="17" height="6.5" rx="1.8"/><rect x="3.5" y="13.5" width="17" height="6.5" rx="1.8"/><path d="M7 7.2v.1M7 16.7v.1M11 7.2h6M11 16.7h6"/>',
  plug: '<path d="M9 2.8V8M15 2.8V8M6.5 8h11v3.5a5.5 5.5 0 0 1-11 0zM12 17v4.2"/>',
  scan: '<path d="M4 8V5.5A1.5 1.5 0 0 1 5.5 4H8M16 4h2.5A1.5 1.5 0 0 1 20 5.5V8M20 16v2.5a1.5 1.5 0 0 1-1.5 1.5H16M8 20H5.5A1.5 1.5 0 0 1 4 18.5V16M4 12h16"/>',
  screen: '<rect x="2.5" y="4" width="19" height="13" rx="2"/><path d="M8.5 21h7M12 17v4"/>',
  moon: '<path d="M20.5 14.2A8.6 8.6 0 0 1 9.8 3.5a8.6 8.6 0 1 0 10.7 10.7z"/>',
  snow: '<path d="M12 3v18M4.2 7.5l15.6 9M19.8 7.5l-15.6 9M9.5 4.6 12 7l2.5-2.4M9.5 19.4 12 17l2.5 2.4"/>',
  lock: '<rect x="5" y="10.5" width="14" height="10" rx="2"/><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3M12 14.5v2"/>',
  link: '<path d="M10 14a4 4 0 0 0 6 .4l3-3a4 4 0 0 0-5.7-5.7l-1.5 1.5M14 10a4 4 0 0 0-6-.4l-3 3a4 4 0 0 0 5.7 5.7l1.5-1.5"/>',
} as const

export type Icon = keyof typeof ICONS

/** An icon in a hue, or in the text's own color. */
export const icon = once((name: Icon, hue: Hue | 'text' | 'onPrimary', size: number) =>
  doc(
    size,
    size,
    `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="${hue === 'text' ? (palette()?.ink ?? 'currentColor') : hue === 'onPrimary' ? onPrimary() : ink(hue)}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${ICONS[name]}</svg>`,
  ),
)

/** One icon of a drawing that holds several, its middle at `x`, `y` of it. */
const placed = (name: Icon, paint: string, size: number, x: string, y: string): string =>
  `<svg x="${x}" y="${y}" overflow="visible"><svg x="${-size / 2}" y="${-size / 2}" width="${size}" height="${size}" viewBox="0 0 24 24" stroke="${paint}">${ICONS[name]}</svg></svg>`

const percent = (v: number): string => `${Math.round(v * 10_000) / 100}%`

/**
 * Icons side by side in equal parts, as one drawing under the buttons they belong to: the app reads every picture again at
 * each redraw, whatever its size, so a row of five is one and not five. `icons`: `up:steel,down:steel`.
 */
export const strip = once((icons: string) => {
  const list = icons.split(',').map(i => i.split(':') as [Icon, Hue])
  return fill(`<g fill="none" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${list.map(([name, hue], i) => placed(name, ink(hue), 16, percent((i + 0.5) / list.length), '50%')).join('')}</g>`)
})

/**
 * The sections' icons as one drawing under their buttons: beside the page one below another, above it in equal columns,
 * over their names. `sections`: in their order, an empty place for one that draws its own (the current one, whose face would
 * lie over it, and one with a count beside it). The shares are of the buttons' own measures (a line and its padding, a gap
 * between two), so they hold where the app's spacing changes.
 */
export const sectionIcons = once((isWide: boolean, perRow: number, sections: string) => {
  const ids = sections.split(',') as (TabId | '')[]
  const rows = Math.ceil(ids.length / perRow)
  const at = (i: number): [string, string] => (isWide ? ['21', percent((16 + 40 * i) / (40 * ids.length - 8))] : [percent(((i % perRow) + 0.5) / perRow), percent((Math.floor(i / perRow) + 0.32) / rows)])
  return fill(`<g fill="none" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${ids.map((id, i) => (id === '' ? '' : placed(id, ink(chrome(SECTION_HUE[id])), 18, ...at(i)))).join('')}</g>`)
})

/** An icon on a tile of its hue: a card's sign. */
export const emblem = once((name: Icon, hue: Hue, size: number) => {
  const p = palette()
  if (p !== null && hue !== 'amber' && hue !== 'red') {
    return doc(
      size,
      size,
      `<rect x=".5" y=".5" width="${size - 1}" height="${size - 1}" rx="${n(Math.min(p.card.small, size * 0.3))}" fill="${p.low.fill}" stroke="${p.low.rim}"/>` +
        `<svg x="${size * 0.22}" y="${size * 0.22}" width="${size * 0.56}" height="${size * 0.56}" viewBox="0 0 24 24" fill="none" stroke="${p.low.icon}" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${ICONS[name]}</svg>`,
    )
  }
  return doc(
    size,
    size,
    `<defs><linearGradient id="g" x2="1" y2="1">${stop(ink(hue, 0.24, 0.36))}${stop(ink(hue, 0.1, 0.12), 1)}</linearGradient></defs>` +
      `<rect x=".5" y=".5" width="${size - 1}" height="${size - 1}" rx="${n(size * 0.3)}" fill="url(#g)" stroke="${ink(hue, 0.4, 0.4)}"/>` +
      `<svg x="${size * 0.22}" y="${size * 0.22}" width="${size * 0.56}" height="${size * 0.56}" viewBox="0 0 24 24" fill="none" stroke="${ink(hue)}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ICONS[name]}</svg>`,
  )
})

/** All is clear: a sign (a shield with a check), its light around it. For a card that would otherwise stand empty. */
export const clearSign = once((hue: Hue, sign: Icon) =>
  doc(
    96,
    76,
    `<defs><radialGradient id="g">${stop(ink(hue, 0.3, 0.42))}${stop(ink(hue, 0), 1)}</radialGradient></defs><ellipse cx="48" cy="38" rx="48" ry="38" fill="url(#g)"/>` +
      `<circle cx="48" cy="38" r="26" fill="none" stroke="${ink(hue, 0.35, 0.35)}" stroke-dasharray="2 5" stroke-linecap="round"/>` +
      `<svg x="32" y="22" width="32" height="32" viewBox="0 0 24 24" fill="${ink(hue, 0.12, 0.16)}" stroke="${ink(hue)}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${ICONS[sign]}</svg>`,
  ),
)

/** The sign's colors: Sentinel Glass's own, or the finish's. */
const BRAND = (): readonly [string, string, string] => palette()?.brand ?? ['#ffb08f', '#f0693f', '#ffc9b0']

/** Project Sentinel's sign: a shield with a light in it. */
export const shield = once((size: number) =>
  doc(
    size,
    size,
    `<svg viewBox="0 0 32 34" width="${size}" height="${size}"><defs><linearGradient id="g" x2="1" y2="1"><stop stop-color="${BRAND()[0]}"/><stop offset="1" stop-color="${BRAND()[1]}"/></linearGradient></defs>` +
      `<path fill="url(#g)" fill-rule="evenodd" d="M16 1 30 7.5 27 22 16 33 5 22 2 7.5zM16 6 6.7 10.3 9 20.3l7 7 7-7 2.3-10z"/><path fill="${BRAND()[2]}" d="m16 11 4.5 5-4.5 7.5-4.5-7.5z"/></svg>`,
  ),
)

/** What a state looks like on the run's card: its hue, and whether its light breathes while it lasts. */
export const STATE_HUE: Record<HudState, { hue: Hue; isLive: boolean }> = {
  ready: { hue: 'steel', isLive: false },
  idle: { hue: 'mint', isLive: false },
  thinking: { hue: 'violet', isLive: true },
  working: { hue: 'sky', isLive: true },
  validating: { hue: 'sky', isLive: true },
  waitingUser: { hue: 'amber', isLive: false },
  waitingExternal: { hue: 'sky', isLive: false },
  blocked: { hue: 'red', isLive: false },
  handoff: { hue: 'violet', isLive: true },
  done: { hue: 'mint', isLive: false },
  complete: { hue: 'mint', isLive: false },
  failing: { hue: 'red', isLive: false },
  sleeping: { hue: 'violet', isLive: false },
}
