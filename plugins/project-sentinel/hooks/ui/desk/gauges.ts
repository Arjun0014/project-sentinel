/**
 * Sentinel Glass, the status bar's drawings (docs/DESIGN.md "Desktop: Sentinel Glass"): small, short to read, and few, for the bar
 * is drawn again many times in a turn. In the ink of ink.ts, under the same rules.
 */

import type { HudState, Tone } from '../../../types'
import { palette } from './finish'
import { type Hue, ICONS, type Icon, alpha, clamp, doc, edge, escape, fill, ink, line, n, once, shade, stop } from './ink'

/** What the run does, as a sign. */
export const STATE_ICON: Record<HudState, Icon> = {
  ready: 'flag',
  idle: 'check',
  thinking: 'spark',
  working: 'run',
  validating: 'scan',
  waitingUser: 'user',
  waitingExternal: 'clock',
  blocked: 'alert',
  handoff: 'handoff',
  done: 'check',
  complete: 'flag',
  failing: 'alert',
  sleeping: 'moon',
}

/**
 * The bar's own glass, lit from the left in the hue of what the run does. No blur and no pattern: it is on screen all day, and for
 * the same reason red, which may stand for hours, is a glow at the sign and not a red bar.
 */
export const barGlass = once((hue: Hue, radius: number) => {
  const k = hue === 'red' ? 0.6 : 1
  const p = palette()
  if (p !== null) {
    // Another finish: its own ground, its light at the left, and the state's hue as a glow at the sign, never a colored bar.
    const b = p.bar
    return fill(
      `<defs><linearGradient id="t" x2="1" y2=".6">${stop(b.from)}${stop(b.to, 1)}</linearGradient>` +
        `<radialGradient id="l" gradientUnits="userSpaceOnUse" cx="60" cy="0" r="420">${stop(b.glow)}${stop(alpha(b.glow, 0), 1)}</radialGradient>` +
        `<radialGradient id="g" gradientUnits="userSpaceOnUse" cx="24" cy="18" r="150">${stop(ink(hue, 0.14 * k, 0.2 * k))}${stop(ink(hue, 0), 1)}</radialGradient>` +
        `<linearGradient id="e" x2="0" y2="1">${stop(p.card.top)}${stop(p.card.rim, 0.25)}${stop(p.card.rim, 1)}</linearGradient>` +
        (p.card.shine > 0 ? `<linearGradient id="h" x2="1" y2="1"><stop stop-color="#eefeffcd"/><stop offset=".18" stop-color="#eefeff00"/><stop offset=".82" stop-color="#b5dfff00"/><stop offset="1" stop-color="#b5dfff91"/></linearGradient>` : '') +
        `</defs>` +
        edge(radius, 'fill="url(#t)"') +
        edge(radius, 'fill="url(#l)"') +
        edge(radius, 'fill="url(#g)"') +
        (p.id === 'darkFrost' ? edge(radius, `fill="${p.card.body}"`) : '') +
        edge(radius, 'fill="none" stroke="url(#e)"') +
        (p.card.shine > 0 ? edge(radius, `fill="none" stroke="url(#h)" stroke-opacity="${n(p.card.shine)}" stroke-width="1.2"`) : ''),
    )
  }
  return fill(
    `<defs>` +
      `<linearGradient id="t">${stop(ink(hue, 0.15 * k, 0.24 * k))}${stop(ink('violet', 0.06, 0.12), 0.45)}${stop(ink('sky', 0.09, 0.15), 1)}</linearGradient>` +
      `<linearGradient id="e" x2="1" y2="1">${stop(ink(hue, 0.5, 0.62))}${stop(line(0.1, 0.13), 0.35)}${stop(ink('sky', 0.28, 0.3), 1)}</linearGradient>` +
      `<radialGradient id="g" gradientUnits="userSpaceOnUse" cx="24" cy="18" r="190">${stop(ink(hue, 0.16 * k, 0.26 * k))}${stop(ink(hue, 0), 1)}</radialGradient>` +
      `</defs>` +
      edge(radius, `fill="${shade(1, 0.2, 0.04, 0.8, 0.72)}"`) +
      edge(radius, `fill="url(#t)"`) +
      edge(radius, `fill="url(#g)" stroke="url(#e)"`),
  )
})

/** What the run does now, on a tile of its hue; its edge breathes while that is under way. */
export const stateSign = once((state: HudState, hue: Hue, isLive: boolean, size: number) => {
  const r = n(size * 0.32)
  return doc(
    size,
    size,
    `<defs><linearGradient id="g" x2="1" y2="1">${stop(ink(hue, 0.34, 0.5))}${stop(ink(hue, 0.12, 0.16), 1)}</linearGradient></defs>` +
      `<rect x="1" y="1" width="${size - 2}" height="${size - 2}" rx="${r}" fill="url(#g)" stroke="${ink(hue, 0.45, 0.45)}"/>` +
      (isLive ? `<rect x="1" y="1" width="${size - 2}" height="${size - 2}" rx="${r}" fill="none" stroke="${ink(hue)}" stroke-width="2"><animate attributeName="opacity" values="0;1;0" dur="2.2s" repeatCount="indefinite"/></rect>` : '') +
      `<svg x="${n(size * 0.23)}" y="${n(size * 0.23)}" width="${n(size * 0.54)}" height="${n(size * 0.54)}" viewBox="0 0 24 24" fill="none" stroke="${ink(hue)}" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round">${ICONS[STATE_ICON[state]]}</svg>`,
  )
})

/** An icon in the middle of a round gauge. */
const inside = (name: Icon, hue: Hue, size: number): string =>
  `<svg x="${n(size * 0.31)}" y="${n(size * 0.31)}" width="${n(size * 0.38)}" height="${n(size * 0.38)}" viewBox="0 0 24 24" fill="none" stroke="${ink(hue)}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">${ICONS[name]}</svg>`

/** The context's dial as the panel draws it, small: three quarters of a ring, the handoff point a coral mark, its sign in the middle. */
export const smallDial = once((fraction: number, marker: number, tone: Tone, size: number) => {
  const c = size / 2
  const r = c - 3.5
  const point = (f: number, radius: number): string => {
    const a = ((135 + 270 * clamp(f)) * Math.PI) / 180
    return `${n(c + radius * Math.cos(a))} ${n(c + radius * Math.sin(a))}`
  }
  const arc = (from: number, to: number): string => `M${point(from, r)}A${n(r)} ${n(r)} 0 ${(to - from) * 270 > 180 ? 1 : 0} 1 ${point(to, r)}`
  const f = clamp(fraction)
  const hues: [Hue, Hue] = tone === 'bad' ? ['red', 'coral'] : tone === 'warn' ? ['amber', 'coral'] : ['sky', 'violet']
  const hasMark = marker > 0 && marker <= 1
  // Under another finish the fill is in its own light while all is well, as the panel's dial.
  const p = palette()
  const lit: [string, string] = p !== null && tone !== 'bad' && tone !== 'warn' ? [p.accent, p.crest] : [ink(hues[0]), ink(hues[1])]
  return doc(
    size,
    size,
    `<defs><linearGradient id="g" x1="0" y1="1" x2="1" y2="0">${stop(lit[0])}${stop(lit[1], 1)}</linearGradient></defs><g fill="none" stroke-width="4" stroke-linecap="round">` +
      `<path d="${arc(0, 1)}" stroke="${line(0.12, 0.16)}"/>` +
      (hasMark && marker < 0.97 ? `<path d="${arc(marker, 1)}" stroke="${ink('coral', 0.3, 0.32)}"/>` : '') +
      (f > 0.004 ? `<path d="${arc(0, f)}" stroke="url(#g)"/>` : '') +
      (hasMark ? `<path d="M${point(marker, r - 1.7)}L${point(marker, r + 1.7)}" stroke="${ink('coral')}" stroke-width="3.2"/>` : '') +
      `</g>${inside('context', hues[0], size)}`,
  )
})

/** A ring that runs out or fills up, what it tells of in its middle: a sign, or two letters of text (`5h`). `fraction` below 0: not known, a broken ring. */
export const smallRing = once((fraction: number, hue: Hue, sign: string, size: number) => {
  const c = size / 2
  const r = c - 3.5
  const round = 2 * Math.PI * r
  const f = clamp(fraction)
  const isKnown = fraction >= 0
  return doc(
    size,
    size,
    `<g fill="none" stroke-width="4"><circle cx="${c}" cy="${c}" r="${n(r)}" stroke="${line(0.12, 0.16)}"${isKnown ? '' : ' stroke-dasharray="2.5 4"'}/>` +
      (f > 0.004 ? `<circle cx="${c}" cy="${c}" r="${n(r)}" stroke="${ink(hue)}" stroke-linecap="round" stroke-dasharray="${n(round * f)} ${n(round + 1)}" transform="rotate(-90 ${c} ${c})"/>` : '') +
      `</g>` +
      (sign in ICONS ? inside(sign as Icon, isKnown ? hue : 'steel', size) : `<text x="${c}" y="${n(c + size * 0.115)}" text-anchor="middle" font-size="${n(size * 0.32)}" font-weight="600" fill="${ink(isKnown ? hue : 'steel')}">${escape(sign)}</text>`),
  )
})
