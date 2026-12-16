/**
 * The panel's charts: how a context grew, what each day held, what made up a total. Each is one drawing with one
 * scale, its values also in words beside it; the geometry is pure, so the terminal's glyphs and Desktop's SVG show the
 * same thing.
 *
 * A day or a stretch nobody recorded is left empty and said to be, never drawn as zero. Text stays text: an SVG
 * carries marks only, so every word follows the surface's own font, color and size.
 */

import type { RenderElement } from 'claude-code'

import type { Tone } from '../../types'
import type { Kit } from './kit'
import { clip, isNative } from './primitives'
import { G, SERIES, SVG_COLOR, svgSpan, toneProps } from './theme'

/** CSS pixels per column, on the low side of Desktop's text: a drawing sized by it always fits its place. */
const PX = 7.5

/** Eighths of a cell, from the bottom: what a column chart in the terminal is built from. */
const EIGHTHS = ['', '▁', '▂', '▃', '▄', '▅', '▆', '▇', '█'] as const

/** Rows of block glyphs for fractions 0–1, top row first; null leaves its column empty. */
export function blockRows(values: readonly (number | null)[], height: number): string[] {
  const rows: string[] = []
  for (let row = height - 1; row >= 0; row--) {
    rows.push(
      values
        .map(v => {
          if (v === null || v <= 0) return ' '
          // Anything above nothing shows at least its lowest mark.
          const eighths = Math.max(1, Math.round(Math.min(1, v) * height * 8)) - row * 8
          return eighths <= 0 ? ' ' : (EIGHTHS[Math.min(8, eighths)] ?? ' ')
        })
        .join(''),
    )
  }
  return rows
}

/** What stands under an end of a chart: never wrapped or cut, whatever the words between the two ends need. */
function edge(kit: Kit, key: string, text: string): RenderElement {
  const { Box, Text } = kit.ui
  return (
    <Box key={`edge-${key}`} flexShrink={0}>
      <Text dimColor>{text}</Text>
    </Box>
  )
}

// ---------------------------------------------------------------------------
// Days

export type DayValue = { day: string; value: number | null }

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** "2026-12-16" as "Dec 16". */
export const dayWords = (day: string): string => {
  const [, m, d] = day.split('-').map(Number)
  return m === undefined || d === undefined ? day : `${MONTHS[m - 1] ?? ''} ${d}`
}

/** One column per day on a baseline: at most 24 pixels wide, two apart, rounded at its data end only. */
export function svgDays(values: readonly (number | null)[], input: { width: number; height: number; color: string }): string {
  const w = Math.max(60, Math.round(input.width))
  const tall = input.height
  const n = Math.max(1, values.length)
  const slot = w / n
  const bar = Math.max(2, Math.min(24, slot - 2))
  const floor = tall - 1
  const bars = values
    .map((v, i) => {
      if (v === null || v <= 0) return ''
      const top = Math.min(floor - 2, floor - Math.min(1, v) * (floor - 2))
      const x = i * slot + (slot - bar) / 2
      const r = Math.min(4, bar / 2, floor - top)
      return `<path d="M${x.toFixed(1)} ${floor} V${(top + r).toFixed(1)} Q${x.toFixed(1)} ${top.toFixed(1)} ${(x + r).toFixed(1)} ${top.toFixed(1)} H${(x + bar - r).toFixed(1)} Q${(x + bar).toFixed(1)} ${top.toFixed(1)} ${(x + bar).toFixed(1)} ${(top + r).toFixed(1)} V${floor} Z" fill="${input.color}"/>`
    })
    .join('')
  return svgSpan(w, tall, `<rect x="0" y="${floor}" width="${w}" height="1" fill="#8E8E93" fill-opacity="0.35"/>${bars}`)
}

/**
 * A figure per day: its title and total on one line, the columns, the first and the last day under them, and the
 * highest day named. One color, because it is one series.
 */
export function dayChart(
  kit: Kit,
  input: { key: string; title: string; total: string; series: readonly DayValue[]; color?: string; tone?: string; words: (n: number) => string; empty: string },
): RenderElement {
  if (kit.glass !== undefined) return kit.glass.dayChart(kit, input)
  const { Box, Text, Svg } = kit.ui
  const known = input.series.filter((d): d is { day: string; value: number } => d.value !== null)
  const max = known.reduce((m, d) => Math.max(m, d.value), 0)
  const top = known.find(d => d.value === max && max > 0)
  const unrecorded = input.series.length - known.length
  const first = input.series[0]
  const last = input.series.at(-1)
  const scaled = input.series.map(d => (d.value === null ? null : max > 0 ? d.value / max : 0))
  const cells = Math.max(1, Math.floor(kit.columns / Math.max(1, scaled.length)))
  const bar = cells >= 3 ? cells - 1 : cells
  const spread = scaled.flatMap(v => [...Array.from({ length: bar }, () => v), ...Array.from({ length: cells - bar }, () => null)])
  return (
    <Box key={`chart-${input.key}`} flexDirection="column">
      <Box flexDirection="row" justifyContent="space-between" columnGap={2}>
        <Text>{input.title}</Text>
        <Text bold>{input.total}</Text>
      </Box>
      {max === 0 ? (
        <Text dimColor>{input.empty}</Text>
      ) : Svg !== undefined ? (
        <Svg key={`chart-${input.key}-svg`} source={svgDays(scaled, { width: kit.columns * PX, height: 56, color: input.color ?? SERIES.one })} alt={`${input.title}, ${input.series.length} days: ${known.filter(d => d.value > 0).map(d => `${dayWords(d.day)} ${input.words(d.value)}`).join(', ')}`} height={56} />
      ) : (
        <Box key={`chart-${input.key}-rows`} flexDirection="column">
          {blockRows(spread, 4).map((r, i) => (
            <Text key={`chart-${input.key}-${i}`} color={input.tone ?? 'ide'} wrap="truncate-end">
              {r}
            </Text>
          ))}
        </Box>
      )}
      {max === 0 || first === undefined || last === undefined ? null : (
        <Box flexDirection="row" justifyContent="space-between" columnGap={2}>
          {edge(kit, 'from', dayWords(first.day))}
          <Box flexShrink={1} {...clip(kit)}>
            <Text dimColor wrap="truncate-end">
              {[top === undefined ? '' : `highest ${input.words(top.value)} on ${dayWords(top.day)}`, unrecorded > 0 ? `${unrecorded} days before recording began` : ''].filter(Boolean).join(' · ')}
            </Text>
          </Box>
          {edge(kit, 'to', dayWords(last.day))}
        </Box>
      )}
    </Box>
  )
}

// ---------------------------------------------------------------------------
// A context's size over time

export type GrowthLine = { id: string; points: readonly (readonly [minute: number, kTokens: number])[]; isCurrent: boolean }

/** Each context's stretch of the drawing, by how long it lasted, none thinner than a twentieth of the whole. */
export function stretches(lines: readonly GrowthLine[], width: number, gap: number): { line: GrowthLine; x: number; width: number }[] {
  const shown = lines.filter(l => l.points.length > 0)
  if (shown.length === 0) return []
  const room = Math.max(shown.length, width - gap * (shown.length - 1))
  const spans = shown.map(l => Math.max(1, (l.points.at(-1)?.[0] ?? 0) - (l.points[0]?.[0] ?? 0)))
  const whole = spans.reduce((a, b) => a + b, 0)
  const weights = spans.map(s => Math.max(s / whole, 0.05))
  const sum = weights.reduce((a, b) => a + b, 0)
  let x = 0
  return shown.map((line, i) => {
    const w = (weights[i]! / sum) * room
    const at = { line, x, width: w }
    x += w + gap
    return at
  })
}

/** A line's value at each of `n` places across its time: the larger reading where two share one. */
export function sampled(points: GrowthLine['points'], n: number): number[] {
  const from = points[0]?.[0] ?? 0
  const span = Math.max(1, (points.at(-1)?.[0] ?? 0) - from)
  const out: number[] = []
  let last = points[0]?.[1] ?? 0
  let i = 0
  for (let c = 0; c < n; c++) {
    const end = from + (span * (c + 1)) / n
    let top: number | null = null
    while (i < points.length && (points[i]![0] <= end || c === n - 1)) {
      top = Math.max(top ?? 0, points[i]![1])
      last = points[i]![1]
      i += 1
    }
    out.push(top ?? last)
  }
  return out
}

/** The scale's top, in thousands of tokens, and whether the handoff point is inside it. */
export function growthScale(lines: readonly GrowthLine[], thresholdK: number | null): { top: number; marker: number | null } {
  const peak = lines.reduce((m, l) => l.points.reduce((n, p) => Math.max(n, p[1]), m), 0)
  // A context far below its handoff point would be a flat line under it: the point is then named in words only.
  if (thresholdK !== null && peak >= thresholdK * 0.2) return { top: Math.max(peak, thresholdK) * 1.06, marker: thresholdK }
  return { top: Math.max(1, peak * 1.15), marker: null }
}

export function svgGrowth(lines: readonly GrowthLine[], input: { width: number; height: number; thresholdK: number | null }): string {
  const w = Math.max(80, Math.round(input.width))
  const tall = input.height
  const { top, marker } = growthScale(lines, input.thresholdK)
  const yOf = (k: number) => tall - 2 - (Math.min(top, Math.max(0, k)) / top) * (tall - 6)
  const color = SERIES.one
  const drawn = stretches(lines, w - 8, 6)
    .map(({ line, x, width }) => {
      const from = line.points[0]![0]
      const span = Math.max(1, line.points.at(-1)![0] - from)
      const at = line.points.map(([m, k]) => `${(x + 2 + ((m - from) / span) * Math.max(1, width - 4)).toFixed(1)},${yOf(k).toFixed(1)}`)
      const end = at.at(-1)!
      const path = at.length === 1 ? `<circle cx="${end.split(',')[0]}" cy="${end.split(',')[1]}" r="2" fill="${color}"/>` : `<polyline points="${at.join(' ')}" fill="none" stroke="${color}" stroke-opacity="${line.isCurrent ? 1 : 0.6}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`
      const fill = at.length === 1 ? '' : `<polygon points="${at[0]!.split(',')[0]},${tall - 1} ${at.join(' ')} ${end.split(',')[0]},${tall - 1}" fill="${color}" fill-opacity="0.1"/>`
      const dot = line.isCurrent ? `<circle cx="${end.split(',')[0]}" cy="${end.split(',')[1]}" r="4" fill="${color}"/>` : ''
      return `${fill}${path}${dot}`
    })
    .join('')
  const line = marker === null ? '' : `<line x1="0" x2="${w}" y1="${yOf(marker).toFixed(1)}" y2="${yOf(marker).toFixed(1)}" stroke="${SVG_COLOR.accent}" stroke-width="1.5" stroke-dasharray="6 4"/>`
  return svgSpan(w, tall, `<rect x="0" y="${tall - 1}" width="${w}" height="1" fill="#8E8E93" fill-opacity="0.35"/>${line}${drawn}`)
}

/** Fractions per cell for the terminal, null between two contexts. */
export function growthCells(lines: readonly GrowthLine[], width: number, thresholdK: number | null): { values: (number | null)[]; top: number; marker: number | null } {
  const { top, marker } = growthScale(lines, thresholdK)
  const shown = lines.filter(l => l.points.length > 0)
  const gap = shown.length > 1 ? 1 : 0
  const values: (number | null)[] = []
  stretches(lines, width, gap).forEach(({ line, width: w }, i) => {
    if (i > 0) values.push(null)
    const cells = Math.max(1, Math.round(w))
    values.push(...sampled(line.points, cells).map(k => k / top))
  })
  return { values: values.slice(0, width), top, marker }
}

/**
 * The size of each context over its time, one after another: a saw that climbs to the handoff point and starts over;
 * null while there is nothing to draw a course from (a size is kept once a minute).
 * The handoff point is a dashed line where it is in reach of the scale, and always in the words under the drawing.
 */
export function growthChart(kit: Kit, input: { key: string; lines: readonly GrowthLine[]; threshold: number | null; left: string; right: string; caption: string }): RenderElement | null {
  if (kit.glass !== undefined) return kit.glass.growthChart(kit, input)
  const { Box, Text, Svg } = kit.ui
  const lines = input.lines.filter(l => l.points.length > 0)
  // One reading of one context is a figure, not a course: drawn, it would be a full block that says nothing.
  if (lines.length === 0 || (lines.length === 1 && lines[0]!.points.length < 2)) return null
  const thresholdK = input.threshold === null ? null : input.threshold / 1000
  const peak = lines.reduce((m, l) => l.points.reduce((n, p) => Math.max(n, p[1]), m), 0)
  const alt = `${input.caption}: ${lines.length === 1 ? 'one context' : `${lines.length} contexts`}, at most ${Math.round(peak)} thousand tokens`
  const cells = Svg === undefined ? growthCells(lines, Math.max(8, kit.columns), thresholdK) : null
  return (
    <Box key={`chart-${input.key}`} flexDirection="column">
      {Svg !== undefined ? (
        <Svg key={`chart-${input.key}-svg`} source={svgGrowth(lines, { width: kit.columns * PX, height: 72, thresholdK })} alt={alt} height={72} />
      ) : (
        <Box key={`chart-${input.key}-rows`} flexDirection="column">
          {blockRows(cells!.values, 5).map((r, i) => (
            <Text key={`chart-${input.key}-${i}`} color={cells!.marker !== null && (5 - i) / 5 > cells!.marker / cells!.top ? 'warning' : 'ide'} wrap="truncate-end">
              {r}
            </Text>
          ))}
        </Box>
      )}
      <Box flexDirection="row" justifyContent="space-between" columnGap={2}>
        {edge(kit, 'from', input.left)}
        <Box flexShrink={1} {...clip(kit)}>
          <Text dimColor wrap="truncate-end">
            {input.caption}
          </Text>
        </Box>
        {edge(kit, 'to', input.right)}
      </Box>
    </Box>
  )
}

// ---------------------------------------------------------------------------
// Parts of a total, largest first

export type Bar = { key: string; label: string; value: number; words: string; tone?: Tone }

/** Names, bars on one baseline and their figures, largest first. A tone marks a bar worth a look; the rest share one color. */
export function barList(kit: Kit, input: { key: string; bars: readonly Bar[]; label?: number }): RenderElement {
  if (kit.glass !== undefined) return kit.glass.barList(kit, input)
  const { Box, Text, Svg } = kit.ui
  const max = input.bars.reduce((m, b) => Math.max(m, b.value), 0)
  const figures = input.bars.reduce((m, b) => Math.max(m, b.words.length), 0)
  const names = Math.min(input.label ?? 26, Math.max(10, input.bars.reduce((m, b) => Math.max(m, b.label.length), 0) + 1))
  const room = Math.max(6, kit.columns - names - figures - 3)
  return (
    <Box key={`bars-${input.key}`} flexDirection="column" rowGap={isNative(kit) ? 0.5 : 0}>
      {input.bars.map(b => {
        const share = max > 0 ? b.value / max : 0
        return (
          <Box key={`bar-${input.key}-${b.key}`} flexDirection="row" alignItems="center" columnGap={1}>
            <Box width={names} flexShrink={0} {...clip(kit)}>
              <Text wrap="truncate-end">{b.label}</Text>
            </Box>
            <Box flexGrow={1} flexShrink={1} {...clip(kit)}>
              {Svg !== undefined ? (
                <Svg key={`bar-${input.key}-${b.key}-svg`} source={svgBarRow(share, { width: room * PX, color: b.tone === undefined ? SERIES.one : SVG_COLOR[b.tone] })} alt={`${b.label}: ${b.words}`} height={12} />
              ) : (
                <Text {...(b.tone === undefined ? { color: 'ide' } : toneProps(b.tone))} wrap="truncate-end">
                  {b.value > 0 ? G.square.repeat(Math.max(1, Math.round(share * room))) : ''}
                </Text>
              )}
            </Box>
            <Box flexShrink={0}>
              <Text dimColor>{b.words}</Text>
            </Box>
          </Box>
        )
      })}
    </Box>
  )
}

/** A horizontal bar, square at its baseline and rounded at its data end. */
export function svgBarRow(share: number, input: { width: number; color: string }): string {
  const w = Math.max(24, Math.round(input.width))
  const bar = share > 0 ? Math.max(3, Math.min(1, share) * w) : 0
  const r = Math.min(4, bar / 2)
  return svgSpan(w, 12, bar === 0 ? '' : `<path d="M0 1 H${(bar - r).toFixed(1)} Q${bar.toFixed(1)} 1 ${bar.toFixed(1)} ${1 + r} V${11 - r} Q${bar.toFixed(1)} 11 ${(bar - r).toFixed(1)} 11 H0 Z" fill="${input.color}"/>`)
}
