/**
 * The status bar and the minimized panel on Claude Desktop, in Sentinel Glass (docs/DESIGN.md "Desktop: Sentinel Glass").
 *
 *   ╭──────────────────────────────────────────────────────────────────────────────────────────╮
 *   │ [▸] Running the regression tests · step 3 of 10        ✗ Lint failing   [⛨ Control Room]   │
 *   │ Work        2 of 10  (◠) Context      (◔) Cache          CPU ▬▬─── 34%   (5h) 5-hour usage │
 *   │ ▰▰▰▱▱▱▱▱▱▱▱▱▱            24%              warm · 345k     RAM ▬▬▬▬─ 85%        36% · 1h44m │
 *   ╰──────────────────────────────────────────────────────────────────────────────────────────╯
 *
 * The same facts, words, actions and keys as the plain bar (ui/hud.tsx), which every other surface and every older engine
 * draws. The app gives the bar a gray card with a margin; this glass covers it to its edges, lit in the hue of what the run does.
 * Each reading has a shape of its own, leads to its place, and says the rest on a card while the pointer or the focus is on it:
 * in this one place the app lifts such a card above everything. The bar is drawn again many times in a turn, so it holds few
 * pictures, and only the sign of what is under way moves.
 */

import type { RenderElement } from 'claude-code'

import type { GlanceModel, HudAlert, HudChip, HudModel, Tone } from '../../../types'
import * as fmt from '../../core/format'
import { ALERT_MARK, CELL_PLACE, CHECK_MARK, type Cell, type CellTier, type HudPart, type Span, agentWords, alertActions, cellTierOf, chipMark, fallbackTrack, hudCells, isStarting, laneRow, openChip, partsLeftOut, planAlt, sleepingWatcher } from '../hud'
import type { Kit } from '../kit'
import { clip } from '../primitives'
import { G, STATE_MARK, scaleTrack, toneProps } from '../theme'
import { glassUi, hostUi } from './elements'
import * as gauges from './gauges'
import * as draw from './ink'
import type { Hue, Icon } from './ink'
import { actions, art, face, iconOf, lamp, layer, lift, span } from './parts'
import { thinBar } from './shared'

/** The app's card around the bar, in the bar's own units: 8 pixels at the sides, 10 above and below, its corners 10. */
const EDGE = { across: 0.95, down: 0.5, radius: 10 } as const

/** The round gauges' size, in pixels: two lines of words stand beside one. */
const GAUGE = 34

/** Below this the work takes a row of its own, and the other readings stand under it. */
const ONE_ROW = 62

/** A line of text, in pixels: what Claude Desktop's limit of rows counts. */
const LINE = 20

/** The bar's glass, over the app's own card to its edges. Where another plugin's bar stands beside it, it ends inside the space the app leaves between two. */
function ground(kit: Kit, hue: Hue): RenderElement {
  const { Box, Svg } = glassUi(kit)
  return (
    <Box position="absolute" top={-EDGE.down} bottom={-EDGE.down} left={-EDGE.across} right={-EDGE.across} flexDirection="row" alignItems="stretch" overflow="hidden">
      {Svg === undefined ? null : <Svg source={gauges.barGlass(hue, EDGE.radius)} alt="" width={4096} />}
    </Box>
  )
}

const wordsOf = (list: readonly Span[]): string => list.map(p => p.text).join('')

/** Words in their tones. */
function toned(kit: Kit, key: string, list: readonly Span[]): RenderElement[] {
  const { Text } = glassUi(kit)
  return list.map((p, i) => (
    <Text key={`${key}-${i}`} {...(p.tone === undefined ? {} : toneProps(p.tone))} {...(p.isDim === true ? { dimColor: true } : {})} {...(p.isBold === true ? { weight: 'semibold' as const } : {})}>
      {p.text}
    </Text>
  ))
}

/**
 * What a reading says beyond its figure, on the card the app lifts above everything here, on a ground of the app's own: in the
 * app's own text colors, whatever the finish (`hostUi`).
 */
function aboutCard(kit: Kit, title: string, lines: readonly (string | null)[]): RenderElement {
  const { Box, Text } = hostUi(kit)
  return (
    <Box position="absolute" display="none" hover={{ display: 'flex' }} bottom={1} left={0} flexDirection="column">
      <Box flexDirection="column" width={40} rowGap={0.4}>
        <Text size="footnote" weight="semibold">
          {title}
        </Text>
        {lines
          .filter((l): l is string => l !== null)
          .map((l, i) => (
            <Text key={`about-${i}`} size="footnote" dimColor wrap="wrap">
              {l}
            </Text>
          ))}
      </Box>
    </Box>
  )
}

/** So many drawings back a card's number is not used again: the app may leave one out, and two windows may show one bar. */
const REMEMBERED = 3

/**
 * Cards that go when the pointer goes. The app closes one 150 ms after the pointer has left, and at each new drawing opens
 * again what it finds open: not the same reading's card, but the one whose keyed Box has the same number, counted from the top
 * of the drawing, wherever the pointer is by then. Drawn again within those 150 ms, as the bar is all the time while Claude
 * works, a card stood open with no pointer on it that could leave it (the owner's app, 17 December 2026). So a drawing that
 * differs from the one before begins with a few empty keyed Boxes, and no card has a number one had lately: the app then asks
 * whether the pointer is on the reading, which is the question. The same drawing asked for again stays the same.
 */
export class CardNumbers {
  private key: string | null = null
  private blanks = 0
  private readonly lately: number[][] = []

  /** The drawing, its cards under numbers of their own; `key`: all it was made from. */
  apart(kit: Kit, tree: RenderElement, key: string): RenderElement {
    const { Box } = glassUi(kit)
    if (key !== this.key) {
      this.key = key
      const numbers = cardNumbers(tree)
      const taken = new Set(this.lately.flat())
      for (this.blanks = 0; numbers.some(n => taken.has(n + this.blanks)); ) this.blanks += 1
      this.lately.push(numbers.map(n => n + this.blanks))
      if (this.lately.length > REMEMBERED) this.lately.shift()
    }
    if (this.blanks === 0) return tree
    // A drawing is plain data, and frozen.
    const t = tree as unknown as { children?: readonly unknown[] }
    const blanks = Array.from({ length: this.blanks }, (_, i) => <Box key={`blank-${i}`} position="absolute" />)
    return { ...(tree as object), children: [...blanks, ...(t.children ?? [])] } as unknown as RenderElement
  }
}

/** The numbers of the keyed Boxes that have a card, as the app counts them: every keyed Box, in the order they are drawn. */
export function cardNumbers(tree: RenderElement): number[] {
  const out: number[] = []
  let count = 0
  const visit = (n: unknown, holder: number | null): void => {
    if (typeof n !== 'object' || n === null) return
    if (Array.isArray(n)) return n.forEach(c => visit(c, holder))
    const { type, props = {}, children } = n as { type?: unknown; props?: Record<string, unknown>; children?: readonly unknown[] }
    const own = type === 'Box' && typeof props.key === 'string' && props.key !== '' ? count++ : holder
    if (own !== null && props.position === 'absolute' && props.display === 'none') out.push(own)
    children?.forEach(c => visit(c, own))
  }
  visit(tree, null)
  return out
}

// ---------------------------------------------------------------------------
// The headline

/** The panel's button: its sign and its name, in the panel's own coral, brighter while the panel is open. */
function panelButton(kit: Kit, hud: HudModel): RenderElement {
  const { Box, Text, Button } = glassUi(kit)
  const isNamed = kit.columns >= 64
  return (
    <Button key="open" label={`${hud.isPaneOpen ? 'Close' : 'Open'} the Control Room`} plain onPress={kit.actions.togglePane}>
      <Box flexDirection="row" alignItems="center" columnGap={0.8} paddingX="md" paddingY={0.4} {...face('coral', hud.isPaneOpen ? 0.34 : 0.2, hud.isPaneOpen ? 0.85 : 0.55)}>
        {art(kit, draw.shield(16), 16, 16)}
        <Text weight="semibold">{isNamed ? 'Control Room' : hud.isPaneOpen ? 'Close' : 'Open'}</Text>
      </Box>
    </Button>
  )
}

/** How wide a chip stands, in columns: its mark, its words in the smaller size, its margins. */
const chipColumns = (chip: HudChip): number => Math.ceil(chip.text.length * 0.8) + 5

/** Told elsewhere on the bar: the machine in its reading, the agents in their lines (with a limit set, only the chip says how many may run). */
const isToldElsewhere = (hud: HudModel, c: HudChip, hasAgents: boolean): boolean => c.key === 'cpu' || c.key === 'ram' || (c.key === 'agents' && hasAgents && hud.agents.limit === null)

/** The chips that fit in `room`, the most pressing first. */
function chipsFor(hud: HudModel, room: number, hasAgents: boolean): HudChip[] {
  const out: HudChip[] = []
  let used = 0
  for (const c of hud.chips) {
    if (isToldElsewhere(hud, c, hasAgents)) continue
    used += chipColumns(c) + 1
    if (used > room) break
    out.push(c)
  }
  return out
}

function chipEl(kit: Kit, chip: HudChip): RenderElement {
  const { Box, Text, Button } = glassUi(kit)
  const body = (
    <Box key={`chip-${chip.key}-face`} flexDirection="row" alignItems="center" columnGap={0.7} paddingX="sm" paddingY={0.1} {...face(draw.TONE_HUE[chip.tone], 0.16, 0.45)}>
      <Text size="footnote" {...toneProps(chip.tone)}>
        {chipMark(chip)}
      </Text>
      <Text size="footnote" weight="medium">
        {chip.text}
      </Text>
    </Box>
  )
  return (
    <Box key={`chip-${chip.key}-box`} flexShrink={0}>
      {chip.opens === undefined ? (
        body
      ) : (
        <Button key={`chip-${chip.key}`} label={chip.text} plain onPress={() => openChip(kit, chip)}>
          {body}
        </Button>
      )}
    </Box>
  )
}

/** The compact bar's two readings: the work's count, and the context on its dial. */
function compactFigures(kit: Kit, hud: HudModel): RenderElement {
  const { Box, Text } = glassUi(kit)
  const ctx = hud.ctx
  const dial = dialOf(hud, 22)
  return (
    <Box key="hud-figures" flexDirection="row" alignItems="center" columnGap={1.5} flexShrink={0}>
      {hud.work === null || kit.columns < 56 ? null : (
        <Text key="hud-figure-work" tabular>
          {`${hud.work.done}/${hud.work.total}`}
        </Text>
      )}
      <Box flexDirection="row" alignItems="center" columnGap={0.6}>
        {dial === null ? null : art(kit, dial, 22, 22)}
        <Text key="hud-figure-ctx" weight="semibold" tabular {...toneProps(ctx.tone === 'warn' || ctx.tone === 'bad' ? ctx.tone : 'normal')}>
          {ctx.pct === null ? G.none : `${ctx.isProvisional ? '~' : ''}${ctx.pct}%`}
        </Text>
      </Box>
    </Box>
  )
}

function headline(kit: Kit, hud: HudModel, hasAgents: boolean): RenderElement {
  const { Box, Text } = glassUi(kit)
  const line = hud.headline
  const look = draw.STATE_HUE[line.state]
  const button = kit.columns >= 64 ? 20 : 12
  const chips = chipsFor(hud, Math.floor((kit.columns - button) * 0.5), hasAgents)
  return (
    <Box key="hud-head" flexDirection="row" alignItems="center" columnGap={1.2}>
      {art(kit, gauges.stateSign(line.state, look.hue, look.isLive && hud.isAnimated, 28), 28, 28, line.state)}
      <Box flexGrow={1} flexShrink={1} {...clip(kit)}>
        <Text wrap="truncate-end">
          <Text weight="semibold">{line.text}</Text>
          {line.detail === null || line.detail === '' ? null : <Text dimColor>{` · ${line.detail}`}</Text>}
        </Text>
      </Box>
      {hud.size === 'compact' ? compactFigures(kit, hud) : null}
      {chips.length === 0 ? null : (
        <Box key="hud-chips" flexDirection="row" columnGap={0.8} flexShrink={0} alignItems="center">
          {chips.map(c => chipEl(kit, c))}
        </Box>
      )}
      <Box flexShrink={0}>{panelButton(kit, hud)}</Box>
    </Box>
  )
}

// ---------------------------------------------------------------------------
// The readings

/** Shares are drawn to the hundredth: a picture whose source stays the same is kept. */
const share = (v: number): number => Math.round(v * 100) / 100

/** The context's small dial; null before a reading. */
function dialOf(of: Pick<HudModel, 'ctx' | 'autopilot'>, size: number): string | null {
  const { tokens, window, threshold, tone } = of.ctx
  if (tokens === null || window === null || window <= 0) return null
  return gauges.smallDial(share(tokens / window), of.autopilot.isOn && threshold !== null ? share(threshold / window) : 0, tone, size)
}

function gaugeOf(kit: Kit, hud: HudModel, key: string): RenderElement | null {
  switch (key) {
    case 'ctx':
      return art(kit, dialOf(hud, GAUGE) ?? gauges.smallRing(-1, 'sky', 'context', GAUGE), GAUGE, GAUGE)
    case 'cache': {
      const c = hud.cache
      if (c === null || c.warmth === 'none') return art(kit, gauges.smallRing(-1, 'steel', 'cache', GAUGE), GAUGE, GAUGE)
      const hue: Hue = c.tone === 'warn' ? 'amber' : c.tone === 'bad' ? 'red' : c.warmth === 'warm' ? 'mint' : 'steel'
      // While a turn runs, its requests keep the cache warm: the ring is whole, as the word beside it says.
      const left = c.warmth !== 'warm' ? 0 : c.isInUse || c.fraction === null ? 1 : share(c.fraction)
      return art(kit, gauges.smallRing(left, hue, 'cache', GAUGE), GAUGE, GAUGE)
    }
    case 'machine':
      // Read, it is two bars and no gauge (`levels`).
      return art(kit, sleepingWatcher(hud) === null ? gauges.smallRing(-1, 'steel', 'chip', GAUGE) : gauges.stateSign('sleeping', 'violet', false, GAUGE), GAUGE, GAUGE)
    case 'plan': {
      const five = hud.plan.five
      const [at, hue]: [number, Hue] = five.kind === 'reading' ? [share(five.percent / 100), five.isHigh ? 'amber' : 'violet'] : five.kind === 'limited' ? [1, 'red'] : five.kind === 'reset' ? [0, 'violet'] : [-1, 'steel']
      return art(kit, gauges.smallRing(at, hue, five.kind === 'limited' && five.window === 'seven_day' ? '7d' : '5h', GAUGE), GAUGE, GAUGE)
    }
    default:
      return null
  }
}

const loadWords = (amount: number | null, tone: Tone): string => (amount === null ? 'not read yet' : `${Math.round(amount)}%${tone === 'bad' ? ', at its limit' : tone === 'warn' ? ', near its limit' : ''}`)

const hasLoad = (hud: HudModel): boolean => hud.load !== null && (hud.load.cpu !== null || hud.load.ram !== null)

/** What each reading's card says: its name, then what its figure leaves out. */
function aboutOf(hud: HudModel, key: string): { title: string; lines: (string | null)[] } {
  switch (key) {
    case 'work': {
      const w = hud.work
      if (w === null || w.total === 0) return { title: 'Work', lines: ['Claude has listed no milestones in this run yet.'] }
      const verifying = w.track.filter(s => s === 'verify').length
      const held = w.track.filter(s => s === 'held').length
      return {
        title: 'Work',
        lines: [
          `${w.done} of ${fmt.plural(w.total, 'milestone')} done${verifying === 0 ? '' : `, ${verifying} being verified`}${held === 0 ? '' : `, ${held} waiting`}. They carry over a handoff.`,
          w.current === null ? null : `Now: ${w.current}`,
          hud.next === null ? null : `Next: ${hud.next}`,
        ],
      }
    }
    case 'ctx': {
      const c = hud.ctx
      const point = c.threshold === null || c.window === null || c.window <= 0 ? null : `${fmt.tokens(c.threshold)} (${Math.round((c.threshold / c.window) * 100)}%)`
      return {
        title: 'Context',
        lines: [
          c.tokens === null ? 'No reading yet: it comes with the first response.' : `${c.isProvisional ? 'About ' : ''}${fmt.tokens(c.tokens)}${c.window === null ? '' : ` of ${fmt.tokens(c.window)}`} tokens used.${c.isProvisional ? ' No request of this context has proven it yet.' : ''}`,
          !hud.autopilot.isOn ? 'Autopilot is off: nothing hands off by itself.' : point === null ? `${hud.autopilot.text}.` : `Autopilot hands off at ${point}.`,
          hud.session.index > 1 ? `Context ${hud.session.index} of this run.` : null,
        ],
      }
    }
    case 'cache': {
      const c = hud.cache
      if (c === null || c.warmth === 'none') return { title: 'Prompt cache', lines: ['Nothing is cached in this context yet.'] }
      return {
        title: 'Prompt cache',
        lines: [
          c.recentMiss === null ? null : `${c.recentMiss.label}: ${fmt.tokens(c.recentMiss.recached)} tokens written again.`,
          c.warmth === 'warm' ? `${c.cachedTokens > 0 ? `${fmt.tokens(c.cachedTokens)} tokens are` : 'The context is'} held, and read again at a small part of their price.` : 'It may have lapsed: the next message would then write the context again.',
          c.warmth !== 'warm' ? null : c.parked !== undefined ? `While the run sleeps: ${c.parked.text}.` : c.isInUse ? 'Each request of this turn keeps it warm.' : c.leftMs === null ? null : `Lapses in about ${fmt.countdown(c.leftMs)}${c.keepWarm ? '; Keep warm is on' : ''}.`,
        ],
      }
    }
    case 'machine': {
      const w = sleepingWatcher(hud)
      if (w !== null) return { title: `Watcher ${w.id}`, lines: [w.event === null ? `Wakes the run at ${w.at}, in ${w.left}.` : `Wakes the run when ${w.event}, at ${w.at} at the latest.`, `Waits for: ${w.label}`] }
      if (!hasLoad(hud)) return { title: 'Machine', lines: ['Not read: Live CPU and memory is off, or its first reading is on the way.'] }
      return { title: 'Machine', lines: [`Processor ${loadWords(hud.load?.cpu ?? null, hud.load?.cpuTone ?? 'normal')}.`, `Memory ${loadWords(hud.load?.ram ?? null, hud.load?.ramTone ?? 'normal')}.`, 'The whole machine, whatever uses it.'] }
    }
    default: {
      const rows = hud.plan.windows.map(w => (w.isReset ? `${w.name}: a new window, not read yet.` : `${w.name}: ${fmt.percent(w.percent)} used${w.leftMs === null ? '' : `, resets in ${fmt.countdown(w.leftMs)}`}.`))
      return { title: 'Plan usage', lines: [...(rows.length === 0 ? [`${planAlt(hud.plan.five)}.`] : rows), 'As Claude Code reports it.'] }
    }
  }
}

/** The processor and the memory, one over the other, each a slim bar between its name and its figure. */
function levels(kit: Kit, hud: HudModel, hasBars: boolean): RenderElement {
  const { Box, Text } = glassUi(kit)
  const level = (name: string, value: number | null, tone: Tone) => (
    <Box key={`level-${name}`} flexDirection="row" alignItems="center" columnGap={0.8}>
      <Box width={3.6} flexShrink={0}>
        <Text size="caption" dimColor>
          {name}
        </Text>
      </Box>
      {hasBars ? (
        <Box flexGrow={1} flexShrink={1} minWidth={0} flexDirection="column">
          {thinBar(kit, `level-${name}-bar`, value === null ? 0 : value / 100, tone === 'warn' ? 'amber' : tone === 'bad' ? 'red' : 'sky', 0.2)}
        </Box>
      ) : null}
      <Box flexShrink={0} width={4} flexDirection="row" justifyContent="flex-end">
        <Text size="caption" weight="semibold" tabular {...(tone === 'warn' || tone === 'bad' ? toneProps(tone) : {})}>
          {value === null ? G.none : `${Math.round(value)}%`}
        </Text>
      </Box>
    </Box>
  )
  return (
    <Box key="levels" flexDirection="column" flexGrow={1} flexShrink={1} minWidth={0}>
      {level('CPU', hud.load?.cpu ?? null, hud.load?.cpuTone ?? 'normal')}
      {level('RAM', hud.load?.ram ?? null, hud.load?.ramTone ?? 'normal')}
    </Box>
  )
}

/**
 * How the readings share the row at each width: the work takes the most, for its bar is as long as its place, the cache enough for
 * "rebuilt 412k" (two short words, one over the other, in the narrowest); the plan's use stands at the end, as wide as it is.
 */
const SHARE: Record<CellTier, Record<string, number>> = {
  compact: { work: 4, ctx: 3, cache: 3, machine: 2.8 },
  medium: { work: 4, ctx: 2.6, cache: 3.4, machine: 3 },
  wide: { work: 4, ctx: 3, cache: 2.7, machine: 3 },
}

/** From this wide the context says where it hands off and what it holds; narrower, its card does. */
const SAYS_MORE = 128

/** A reading's two lines: what it is, its figure. */
function linesOf(hud: HudModel, cell: Cell, columns: number): { caption: Span[]; value: Span[] } {
  const value = cell.parts.flatMap(p => p.value)
  if (cell.key === 'ctx') {
    // A step of Autopilot's under way is said at every width; the point it waits for only where there is room.
    if (columns < SAYS_MORE) return { caption: cell.caption.filter((p, i) => i === 0 || p.tone !== undefined), value }
    return { caption: cell.caption, value: hud.ctx.tokens === null ? value : [...value, { text: ` · ${fmt.tokens(hud.ctx.tokens)}`, isDim: true }] }
  }
  const miss = cell.key === 'cache' && cellTierOf(columns) === 'compact' ? (hud.cache?.recentMiss ?? null) : null
  return miss === null || hud.cache?.parked !== undefined ? { caption: cell.caption, value } : { caption: [{ text: 'Rebuilt', isDim: true }], value: [{ text: fmt.tokens(miss.recached), tone: miss.severity === 'warn' ? 'warn' : undefined }] }
}

/**
 * The key of a reading's button: another one after each press. The app opens a card for the focus as well as for the pointer, and a
 * pressed button keeps the focus, which the app hands at every drawing to the button of the same key: the card of a reading one
 * had pressed came back each time, the pointer long gone. Under a new key there is nobody to hand it to.
 */
export const readingKey = (hud: Pick<HudModel, 'pressed'>, cell: string): string => `cell-${cell}-open${hud.pressed.includes(cell) ? '-b' : ''}`

function cellEl(kit: Kit, hud: HudModel, cell: Cell, isLone: boolean): RenderElement {
  const { Box, Text, Button } = glassUi(kit)
  const place = CELL_PLACE[cell.key]
  const tier = cellTierOf(kit.columns)
  const said = linesOf(hud, cell, kit.columns)
  const help = aboutOf(hud, cell.key)
  const hasLevels = cell.key === 'machine' && sleepingWatcher(hud) === null && hasLoad(hud)
  const work = cell.key === 'work' ? hud.work : null
  const caption = (
    <Text size="caption" wrap="truncate-end">
      {toned(kit, `cell-${cell.key}-caption`, said.caption)}
    </Text>
  )
  const figure = (
    <Text tabular wrap="truncate-end">
      {toned(kit, `cell-${cell.key}-value`, said.value)}
    </Text>
  )
  const inside = hasLevels ? (
    levels(kit, hud, tier !== 'compact')
  ) : work !== null && work.total > 0 ? (
    <Box flexDirection="column" flexGrow={1} flexShrink={1} minWidth={0} rowGap={0.6}>
      <Box flexDirection="row" alignItems="center" justifyContent="space-between" columnGap={1}>
        <Box flexShrink={1} {...clip(kit)}>
          {caption}
        </Box>
        <Box flexShrink={0}>{figure}</Box>
      </Box>
      {span(kit, draw.milestones(scaleTrack(work.track.length === work.total ? work.track : fallbackTrack(work.done, work.total, work.current !== null), 24).join(','), false), 8, '')}
    </Box>
  ) : (
    <Box flexDirection="row" alignItems="center" columnGap={0.8} flexGrow={1} flexShrink={1} minWidth={0}>
      {gaugeOf(kit, hud, cell.key)}
      <Box flexDirection="column" flexShrink={1} {...clip(kit)}>
        {caption}
        {figure}
      </Box>
    </Box>
  )
  const grow = SHARE[tier][cell.key] ?? 0
  const read = hasLevels ? `processor ${loadWords(hud.load?.cpu ?? null, 'normal')}, memory ${loadWords(hud.load?.ram ?? null, 'normal')}` : wordsOf(said.value)
  return (
    <Box key={`cell-${cell.key}`} flexDirection="column" justifyContent="center" {...(isLone || grow > 0 ? { width: isLone ? '100%' : '0%', flexGrow: grow, flexShrink: 1, minWidth: 0 } : { flexShrink: 0 })}>
      <Button key={readingKey(hud, cell.key)} label={`${help.title}: ${read}. ${place?.label ?? ''}`} plain onPress={() => kit.actions.openAt(place?.tab ?? 'dashboard', place?.view, cell.key)}>
        <Box flexDirection="row" alignItems="center" flexGrow={1}>
          {inside}
        </Box>
      </Button>
      {aboutCard(kit, help.title, help.lines)}
    </Box>
  )
}

function readings(kit: Kit, hud: HudModel): RenderElement {
  const { Box } = glassUi(kit)
  const cells = hudCells(hud, kit.columns)
  const row = (key: string, list: readonly Cell[], isLone: boolean) => (
    <Box key={key} flexDirection="row" alignItems="center" columnGap={kit.columns < ONE_ROW ? 1.4 : kit.columns < 80 ? 2 : 3}>
      {list.map(c => cellEl(kit, hud, c, isLone))}
    </Box>
  )
  if (kit.columns >= ONE_ROW) return row('hud-cells', cells, false)
  return (
    <Box key="hud-cells" flexDirection="column" gap="xs">
      {row('hud-cells-work', cells.filter(c => c.key === 'work'), true)}
      {row('hud-cells-rest', cells.filter(c => c.key !== 'work'), false)}
    </Box>
  )
}

// ---------------------------------------------------------------------------
// What needs the person, the agents, what comes next

const ALERT_ICON: Record<HudAlert['kind'], Icon> = { pending: 'handoff', awaiting: 'handoff', waiting: 'clock', stuck: 'alert', load: 'chip', watcher: 'clock', held: 'pause', budget: 'cost', suggest: 'clock', loop: 'alert', window: 'alert', change: 'cache' }

/** How wide a button stands, in columns: its words and its margins. */
const buttonColumns = (label: string): number => Math.ceil(label.length * 0.95) + 4

/**
 * How an alert lies at a width: on one line with its buttons where both fit, else its words over them, on as many lines as they take
 * (three at most: what it costs is said in full). `px`: how tall that is.
 */
function alertShape(columns: number, text: string, labels: readonly string[]): { isFlat: boolean; lines: number; px: number } {
  if (text.length * 0.9 + 8 + labels.reduce((sum, l) => sum + buttonColumns(l) + 1, 0) <= columns) return { isFlat: true, lines: 1, px: 40 }
  const lines = Math.min(3, Math.max(1, Math.ceil((text.length * 0.92) / Math.max(10, columns - 8))))
  return { isFlat: false, lines, px: 14 + lines * LINE + (labels.length === 0 ? 0 : 34) }
}

function alertBox(kit: Kit, alert: HudAlert): RenderElement {
  const { Box, Text } = glassUi(kit)
  const hue = draw.TONE_HUE[alert.tone]
  const offers = alertActions(kit, alert)
  const { isFlat, lines } = alertShape(kit.columns, alert.text, offers.map(o => o.label))
  return (
    <Box key="hud-alert" flexDirection={isFlat ? 'row' : 'column'} {...(isFlat ? { alignItems: 'center' as const } : {})} columnGap={2} rowGap={0.6} paddingX="md" paddingY={0.6} {...face(hue, 0.16, 0.5)}>
      <Box flexDirection="row" alignItems="center" columnGap={1} flexGrow={1} flexShrink={1} minWidth={0}>
        {iconOf(kit, ALERT_ICON[alert.kind], hue, 18)}
        <Box flexShrink={1} minWidth={0}>
          <Text weight="semibold" maxLines={Math.max(2, lines)}>
            {alert.text}
          </Text>
        </Box>
      </Box>
      {actions(
        kit,
        'hud-alert-acts',
        offers.map(o => ({ key: o.key, label: o.label, onPress: o.onPress, kind: o.isPrimary === true ? ('primary' as const) : ('glass' as const), size: 'small' as const })),
      )}
    </Box>
  )
}

/** The agents at work: one line each, or one for all of them past three; each opens Agents. */
function agentsBox(kit: Kit, band: NonNullable<HudModel['agentBand']>): RenderElement {
  const { Box, Text, Button } = glassUi(kit)
  const line = (key: string, label: string, isHollow: boolean, body: RenderElement) => (
    <Button key={`band-${key}-open`} label={label} plain onPress={kit.actions.openAgents}>
      <Box flexDirection="row" alignItems="center" columnGap={1}>
        {lamp(kit, 'purple', !isHollow)}
        {body}
        <Text size="footnote" dimColor>
          {G.chevron}
        </Text>
      </Box>
    </Button>
  )
  return (
    <Box key="hud-agents" flexDirection="column" paddingX="md" paddingY={0.4} {...face('purple', 0.12, 0.34)}>
      {band.summary !== null
        ? line(
            'all',
            band.summary,
            false,
            <Box flexGrow={1} flexShrink={1} {...clip(kit)}>
              <Text wrap="truncate-end">{band.summary}</Text>
            </Box>,
          )
        : band.lines.map(l =>
            line(
              l.id,
              agentWords(l),
              isStarting(l),
              <Box flexDirection="row" alignItems="center" columnGap={1} flexGrow={1} flexShrink={1} minWidth={0}>
                <Box flexShrink={0}>
                  <Text weight="medium">{l.name}</Text>
                </Box>
                {l.model === null || kit.columns < 72 ? null : (
                  <Box flexShrink={0}>
                    <Text size="footnote" dimColor>
                      {l.model}
                    </Text>
                  </Box>
                )}
                <Box flexGrow={1} flexShrink={1} {...clip(kit)}>
                  <Text size="footnote" dimColor wrap="truncate-end">
                    {l.doing}
                  </Text>
                </Box>
                <Box flexShrink={0}>
                  <Text size="footnote" tabular>
                    {[l.plan === null ? null : `plan ${l.plan}`, l.elapsedMs === null ? null : fmt.duration(l.elapsedMs)].filter(Boolean).join(' · ')}
                  </Text>
                </Box>
              </Box>,
            ),
          )}
    </Box>
  )
}

/** The expanded bar's last line: the milestone after this one, how the checks stand, what is queued. */
function moreLine(kit: Kit, hud: HudModel): RenderElement {
  const { Box, Text } = glassUi(kit)
  const checks = hud.checks.slice(0, 4)
  const queued = hud.ops?.queued ?? 0
  return (
    <Box key="hud-more" flexDirection="column" rowGap={0.8}>
      <Box height={0.05} backgroundColor={draw.flat('steel', 0.22)} />
      <Box flexDirection="row" alignItems="center" columnGap={2}>
        <Box flexGrow={1} flexShrink={1} {...clip(kit)}>
          <Text size="footnote" wrap="truncate-end">
            <Text dimColor>{'Next '}</Text>
            <Text {...(hud.next === null ? { dimColor: true } : {})}>{hud.next ?? 'nothing listed'}</Text>
          </Text>
        </Box>
        <Box flexDirection="row" alignItems="center" columnGap={1.6} flexShrink={0}>
          {checks.length === 0 ? (
            <Text size="footnote" dimColor>
              No checks yet
            </Text>
          ) : null}
          {checks.map(c => {
            const mark = CHECK_MARK[c.status] ?? { glyph: G.ring, tone: 'muted' as Tone }
            return (
              <Text key={`hud-check-${c.label}`} size="footnote">
                <Text {...toneProps(mark.tone)}>{mark.glyph}</Text>
                {` ${c.label}`}
              </Text>
            )
          })}
          {queued === 0 ? null : <Text key="hud-queued" size="footnote" dimColor>{`${queued} queued`}</Text>}
        </Box>
      </Box>
    </Box>
  )
}

/**
 * The status bar. `maxRows`: the lines the app shows (12); it scrolls a taller bar, so Kit goes first, then the last line, and never
 * what needs the person.
 */
export function glassHud(kit: Kit, hud: HudModel, stage: RenderElement | null, maxRows?: number): RenderElement {
  const { Box } = glassUi(kit)
  const inner: Kit = { ...kit, columns: Math.max(20, kit.columns - 2) }
  const band = hud.agentBand
  const alert = hud.alert
  const between = 8
  const alertPx = alert === null ? 0 : alertShape(inner.columns, alert.text, alertActions(inner, alert).map(o => o.label)).px + between
  const rows: Partial<Record<HudPart, number>> = {
    lane: hud.companion === null ? 0 : 84 / LINE,
    more: hud.size === 'expanded' ? (26 + between) / LINE : 0,
    agents: band === null ? 0 : ((band.summary !== null ? 1 : band.lines.length) * 20 + 10 + between) / LINE,
    instruments: hud.size === 'compact' ? 0 : ((inner.columns >= ONE_ROW ? 37 : 78) + between) / LINE,
  }
  const out = partsLeftOut(rows, (32 + alertPx) / LINE, maxRows)
  const has = (part: HudPart): boolean => (rows[part] ?? 0) > 0 && !out.has(part)
  return (
    <Box key="hud-glass" flexDirection="column">
      {ground(kit, draw.STATE_HUE[hud.headline.state].hue)}
      <Box flexDirection="column" gap="xs" paddingX={0.7}>
        {lift(kit)}
        {band !== null && has('agents') ? agentsBox(inner, band) : null}
        {alert === null ? null : alertBox(inner, alert)}
        {/* Kit stands on the headline, with nothing between them. */}
        <Box key="hud-stage" flexDirection="column">
          {has('lane') ? laneRow(inner, hud, stage) : null}
          {headline(inner, hud, band !== null && has('agents'))}
        </Box>
        {has('instruments') ? readings(inner, hud) : null}
        {has('more') ? moreLine(inner, hud) : null}
      </Box>
    </Box>
  )
}

// ---------------------------------------------------------------------------
// The minimized panel

/**
 * The panel's small form: a glance, with no controls, for a click may not reach it. What needs the person first, what the run
 * does, then the context on its dial and the work on its bar.
 */
export function glassGlance(kit: Kit, g: GlanceModel | undefined): RenderElement {
  const { Box, Text } = glassUi(kit)
  const state = g?.headline.state ?? 'ready'
  const said = g === undefined ? null : g.alert !== null ? { text: g.alert.text, tone: g.alert.tone, mark: ALERT_MARK[g.alert.kind] } : g.incident !== null ? { text: g.incident.title, tone: 'warn' as Tone, mark: G.warn } : null
  const ctx = g?.ctx
  const dial = g === undefined ? null : dialOf(g, 48)
  const used = ctx === undefined ? '' : `${ctx.isProvisional ? '~' : ''}${ctx.pct !== null ? `${ctx.pct}%` : ctx.tokens === null ? 'new' : fmt.tokens(ctx.tokens)}`
  return (
    <Box key="widget" flexDirection="column">
      {layer(kit, gauges.barGlass(draw.STATE_HUE[state].hue, 12))}
      <Box flexDirection="column" paddingX="lg" paddingY="md" gap="xs">
        {lift(kit)}
        <Box flexDirection="row" alignItems="center" columnGap={1}>
          {art(kit, draw.shield(18), 18, 18)}
          <Text key="w-title" weight="semibold">
            Sentinel
          </Text>
        </Box>
        {said === null ? null : (
          <Text key="w-alert" maxLines={2} {...toneProps(said.tone === 'bad' ? 'bad' : 'warn')}>
            {`${said.mark} ${said.text}`}
          </Text>
        )}
        {g === undefined ? null : (
          <Box flexDirection="row" alignItems="center" columnGap={1.4}>
            <Box flexDirection="column" flexGrow={1} flexShrink={1} minWidth={0}>
              <Text key="w-now" weight="medium" maxLines={2}>
                {`${STATE_MARK[state].glyph} ${g.headline.text}`}
              </Text>
              <Text key="w-ctx" size="footnote" dimColor maxLines={2}>
                {`Context ${used}${g.autopilot.isOn ? ` · ${g.autopilot.text}` : ''}`}
              </Text>
            </Box>
            {dial === null || kit.columns < 26 ? null : art(kit, dial, 48, 48)}
          </Box>
        )}
        {g === undefined || g.work === null || g.work.total === 0 ? null : (
          <Box key="w-work" flexDirection="column" rowGap={0.5}>
            {span(kit, draw.milestones(g.work.track.join(','), false), 8, '')}
            <Text size="footnote" dimColor wrap="truncate-end">
              {`${g.work.done} of ${fmt.plural(g.work.total, 'milestone')}${g.work.current === null || g.work.current === g.headline.text ? '' : ` · ${g.work.current}`}`}
            </Text>
          </Box>
        )}
        {g === undefined || g.agents.running === 0 ? null : (
          <Text key="w-agents" size="footnote" dimColor>
            {`${fmt.plural(g.agents.running, 'agent')} running`}
          </Text>
        )}
      </Box>
    </Box>
  )
}
