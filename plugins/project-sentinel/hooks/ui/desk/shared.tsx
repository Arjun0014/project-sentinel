/**
 * The parts every page is made of (ui/primitives.tsx, ui/charts.tsx), as Claude Desktop's own look draws them (docs/DESIGN.md
 * "Desktop: Sentinel Glass"). `Kit.glass` carries them, set by the frame where that look stands (desk/shell.tsx): each part of
 * ui/primitives.tsx hands itself over when it is there, so a page is written once, and keeps its keys and its actions.
 *
 * Few pictures: a card's glass and its sign, a chart, a bar with a limit marked. A switch, a choice, a list's mark, a plain
 * bar are Boxes and text.
 */

import type { RenderElement } from 'claude-code'

import type { Tone, TrackStop } from '../../../types'
import { type GrowthLine, growthScale, stretches } from '../charts'
import type * as charts from '../charts'
import type { Kit } from '../kit'
import { type Control, type Metric, clip } from '../primitives'
import type * as plain from '../primitives'
import { G, SERIES, SVG_COLOR, diffCells, toneProps, trackStops } from '../theme'
import { CARDS, iconFor } from './cards'
import { glassUi } from './elements'
import { palette } from './finish'
import * as figures from './figures'
import * as draw from './ink'
import type { Hue } from './ink'
import { actions, face, finishPicker, helpMark, helpText, layer, lift, more, notice, panel, ruled, span, split } from './parts'

type Shared =
  | 'card' | 'row' | 'twoUp' | 'metrics' | 'opener' | 'field' | 'pair' | 'callout' | 'buttons' | 'note' | 'emptyState' | 'listItem' | 'workTrack' | 'steps' | 'footnote'
  | 'switchControl' | 'segmented' | 'picker' | 'withButton' | 'stepper' | 'link' | 'meterBar' | 'timelineStrip' | 'legend' | 'columns' | 'diffSquares'
type Charts = 'barList' | 'dayChart' | 'growthChart'

/**
 * The shared parts in glass, and the hue of the place they are drawn in (`hue`): the section's, or the card's own. `home`: the
 * section's own hue, where another finish draws the page in its accent (shell.tsx).
 */
export type GlassParts = { hue: Hue; home?: Hue } & Pick<typeof plain, Shared> & Pick<typeof charts, Charts>

type Child = RenderElement | null | false | undefined
const present = (list: readonly Child[]): RenderElement[] => list.filter((c): c is RenderElement => c !== null && c !== false && c !== undefined)

export const hueOf = (kit: Kit): Hue => kit.glass?.hue ?? 'sky'
/** The same parts in another hue: what a card of its own color holds. */
export const inHue = (kit: Kit, hue: Hue): Kit => (kit.glass === undefined ? kit : { ...kit, glass: { ...kit.glass, hue } })

export const NONE = '#00000000'
/** Round, and only as large as what it holds: the app pads a Box with a border unless it is told not to. */
export const ROUND = { borderStyle: 'round', paddingX: 0, paddingY: 0 } as const

// ---------------------------------------------------------------------------
// Cards

/** What neighbors share: rows get a hairline between them, list lines stand close together. */
const KIND = new WeakMap<object, 'row' | 'line'>()
export function kept(kind: 'row' | 'line', element: RenderElement): RenderElement {
  if (typeof element === 'object' && element !== null) KIND.set(element as object, kind)
  return element
}
const kindOf = (c: RenderElement | undefined): string | undefined => (typeof c === 'object' && c !== null ? KIND.get(c as object) : undefined)

/** A card's contents, neighbors of one kind set together. */
export function arranged(kit: Kit, key: string, list: readonly Child[]): RenderElement[] {
  const { Box } = glassUi(kit)
  const shown = present(list)
  const out: RenderElement[] = []
  for (let i = 0; i < shown.length; ) {
    const kind = kindOf(shown[i])
    let end = i + 1
    if (kind !== undefined) while (end < shown.length && kindOf(shown[end]) === kind) end += 1
    const group = shown.slice(i, end)
    if (group.length === 1) out.push(group[0]!)
    else if (kind === 'row') out.push(ruled(kit, `${key}-rows-${i}`, group))
    else
      out.push(
        <Box key={`${key}-lines-${i}`} flexDirection="column" rowGap={0.7}>
          {group}
        </Box>,
      )
    i = end
  }
  return out
}

/** A card's or a row's name inside a sentence. */
const lowered = (title: string): string => (title === '' ? 'this card' : /^[A-Z][a-z]/.test(title) ? title.charAt(0).toLowerCase() + title.slice(1) : title)

const card: GlassParts['card'] = (kit, input) => {
  const look = CARDS[input.key]
  // Under another finish a card's own color (cards.ts) says only which card it is, and the finish has one light, its accent; a
  // card whose sign is an alert keeps its tone, as a hue given for a state does. Its sign is still chosen by the section's hue.
  const isGlass = palette() === null
  const lookHue = look === undefined ? undefined : isGlass || look.icon === 'alert' ? look.hue : 'accent'
  const own = input.hue ?? lookHue
  const hue = own ?? hueOf(kit)
  const title = input.title ?? ''
  const footer = input.footer === undefined || input.footer === '' ? null : input.footer
  const isFooterShown = footer !== null && input.isFooterShown === true
  return panel(inHue(kit, hue), {
    key: input.key,
    title,
    icon: input.icon ?? look?.icon ?? iconFor(own ?? (isGlass ? hue : (kit.glass?.home ?? hue))),
    hue,
    aside: input.aside,
    asideTone: input.asideTone,
    width: input.width,
    link: input.link === undefined ? undefined : { key: `${input.key}-link`, label: input.link.label, onPress: input.link.onPress },
    help: footer === null || isFooterShown ? undefined : { about: lowered(title), text: footer },
    rows: k => arranged(k, input.key, [...input.rows(k), isFooterShown ? note(k, footer, `card-${input.key}-foot`) : null]),
  })
}

// ---------------------------------------------------------------------------
// Rows and controls

const NARROW_CONTROL = 20

/** A settings row: its name, what it is set to in words under it, its control at the right; a guide waits behind the mark. */
const row: GlassParts['row'] = (kit, input) => {
  const { Box, Text } = glassUi(kit)
  const control = input.control
  const said = input.subtitle === undefined || input.subtitle === '' ? null : input.subtitle
  const guide = input.guide ?? (input.isGuide === true ? said : null)
  const under = input.isGuide === true ? null : said
  // Under a name the words may take two lines; the name keeps to one where it can.
  const words = Math.max(input.label.length + (guide === null ? 0 : 3), Math.min(30, under?.length ?? 0))
  const isStacked = control !== undefined && (control.stack === true || (control.width > 12 && (control.width > Math.floor(kit.columns * 0.62) || (control.width > NARROW_CONTROL && kit.columns - control.width - 2 < words))))
  const right =
    control !== undefined ? (
      (control.labeled?.(input.label) ?? control.element)
    ) : input.value === undefined ? null : (
      <Text key={`${input.key}-value`} {...toneProps(input.valueTone ?? 'normal')} wrap="truncate-end">
        {input.value}
      </Text>
    )
  const isShrinking = control === undefined && (input.value?.length ?? 0) > 20
  return kept(
    'row',
    <Box key={`row-${input.key}`} flexDirection="column" paddingY="xs" gap="xs">
      <Box flexDirection="row" alignItems="center" columnGap={2}>
        <Box flexDirection="column" flexGrow={1} flexShrink={1} minWidth={0}>
          <Box flexDirection="row" alignItems="center" columnGap={1}>
            <Box flexShrink={1} minWidth={0}>
              <Text dimColor={input.isDim === true ? true : undefined} wrap="wrap">
                {input.label}
              </Text>
            </Box>
            {guide === null ? null : helpMark(kit, input.key, lowered(input.label), guide, 'left')}
          </Box>
          {under === null ? null : (
            <Text key={`${input.key}-sub`} size="footnote" {...toneProps(input.subtitleTone ?? 'muted')} wrap="wrap">
              {under}
            </Text>
          )}
        </Box>
        {isStacked || right === null ? null : (
          <Box key={`${input.key}-right`} flexShrink={isShrinking ? 1 : 0} {...(isShrinking ? clip(kit) : {})}>
            {right}
          </Box>
        )}
      </Box>
      {guide === null ? null : helpText(kit, input.key, guide)}
      {isStacked ? (
        <Box key={`${input.key}-stacked`} flexDirection="row">
          {right}
        </Box>
      ) : null}
      {control?.below ?? null}
    </Box>,
  )
}

/** On or off: a track and a knob. Two Boxes: a page has dozens, and a picture each would cost the app a reading at every redraw. */
export function knob(kit: Kit, input: { key: string; label: string; isOn: boolean; onPress: () => void; hue?: Hue }): RenderElement {
  const { Box, Text, Button } = glassUi(kit)
  // In a card that has no color of its own a switch that is on still looks it.
  const own = input.hue ?? hueOf(kit)
  const hue = own === 'steel' ? 'sky' : own
  // Something to show must be in it, or the app puts the button's name there.
  const dot = (
    <Text key="dot" size="caption" color={NONE}>
      ·
    </Text>
  )
  const paint = input.isOn ? '#ffffff' : draw.flat('steel', 0.95)
  const round = <Box key="knob" width={1.66} height={0.7} flexShrink={0} {...ROUND} borderColor={paint} backgroundColor={paint} />
  return (
    <Button key={input.key} label={`${input.label}: ${input.isOn ? 'on' : 'off'}`} plain onPress={input.onPress}>
      <Box width={4.3} height={1} flexDirection="row" alignItems="center" justifyContent={input.isOn ? 'flex-end' : 'flex-start'} borderStyle="round" paddingX={0.25} paddingY={0} borderColor={input.isOn ? draw.flat(hue, 1) : draw.flat('steel', 0.4)} backgroundColor={input.isOn ? draw.flat(hue, 0.9) : draw.flat('steel', 0.2)}>
        {input.isOn ? [dot, round] : [round, dot]}
      </Box>
    </Button>
  )
}

const switchControl: GlassParts['switchControl'] = (kit, input) => {
  const labeled = (label: string): RenderElement => knob(kit, { ...input, label })
  return { element: labeled('Switch'), width: 6, labeled }
}

/** The ground of controls that stand together as one: worked out at each drawing, in the finish it is made in. */
const group = () => ({ ...ROUND, borderColor: draw.flat('steel', 0.24), backgroundColor: draw.flat('steel', 0.1) }) as const

/** One of a few, side by side in a group, the chosen one lit. */
const segmented: GlassParts['segmented'] = (kit, input) => {
  const { Box, Text, Button } = glassUi(kit)
  const hue = hueOf(kit)
  return {
    element: (
      <Box key={input.key} flexDirection="row" flexWrap="wrap" {...group()}>
        {input.options.map(o => {
          const isChosen = o.value === input.value
          return (
            <Button key={`${input.key}:${o.value}`} label={isChosen ? `${o.label}, chosen` : o.label} plain onPress={() => input.onSelect(o.value)}>
              <Box paddingX="md" borderStyle="round" paddingY={0.4} borderColor={isChosen ? draw.flat(hue, 0.65) : NONE} backgroundColor={isChosen ? draw.flat(hue, 0.28) : NONE}>
                <Text size="footnote" weight={isChosen ? 'semibold' : 'regular'} dimColor={isChosen ? undefined : true}>
                  {o.label}
                </Text>
              </Box>
            </Button>
          )
        })}
      </Box>
    ),
    width: input.options.reduce((n, o) => n + o.label.length + 4, 1),
  }
}

/**
 * One of many: in Sentinel Glass the app's own popup, as everywhere on Desktop; under another finish the finish's own picker
 * (parts.tsx finishPicker), whose options open under its row.
 */
const picker: GlassParts['picker'] = (kit, input) => {
  if (palette() !== null) return finishPicker(kit, input)
  const { Select, Text } = glassUi(kit)
  const shown = input.options.find(o => o.value === input.value)?.label ?? input.value
  return {
    element: Select === undefined ? <Text>{shown}</Text> : <Select key={input.key} options={input.options.map(o => ({ value: o.value, label: o.label }))} value={input.value} onSelect={value => input.onSelect(value)} />,
    width: Math.min(18, shown.length + 4),
  }
}

/** A group of choices by itself on its line, no wider than it is. */
export function alone(kit: Kit, control: Control): RenderElement {
  const { Box } = glassUi(kit)
  return (
    <Box flexDirection="row">
      {control.element}
    </Box>
  )
}

/** A figure with a step down and a step up, in one face. */
const stepper: GlassParts['stepper'] = (kit, input) => {
  const { Box, Text, Button } = glassUi(kit)
  const step = (end: 'dec' | 'inc', glyph: string, name: string, onPress: (() => void) | undefined): RenderElement => (
    <Button key={`${input.key}-${end}`} label={name} plain onPress={onPress ?? (() => undefined)}>
      <Box width={3.6} flexDirection="column" alignItems="center" paddingY={0.4}>
        <Text weight="medium" {...(onPress === undefined ? { color: draw.flat('steel', 0.45) } : {})}>
          {glyph}
        </Text>
      </Box>
    </Button>
  )
  const labeled = (label: string): RenderElement => (
    <Box key={input.key} flexDirection="row" alignItems="center" {...group()}>
      {step('dec', G.minus, `${label}: less`, input.onDecrease)}
      <Box minWidth={input.display.length + 1.5} flexDirection="column" alignItems="center">
        <Text weight="semibold" tabular>
          {input.display}
        </Text>
      </Box>
      {step('inc', G.plus, `${label}: more`, input.onIncrease)}
    </Box>
  )
  return { element: labeled('Value'), width: input.display.length + 10, labeled }
}

const withButton: GlassParts['withButton'] = (kit, control, button) => {
  const { Box } = glassUi(kit)
  const labeled = (label: string): RenderElement => (
    <Box key={`${button.key}-with`} flexDirection="row" alignItems="center" columnGap={1}>
      {actions(kit, `${button.key}-wrap`, [{ ...button, size: 'small' }])}
      {control.labeled?.(label) ?? control.element}
    </Box>
  )
  return { element: labeled(''), labeled, width: control.width + button.label.length + 5, below: control.below }
}

const link: GlassParts['link'] = (kit, input) => ({ element: more(kit, input), width: input.label.length + 2 })

/** The likely one is lit in the card's hue, but never in red: that is what deletes. */
const buttons: GlassParts['buttons'] = (kit, list, key = 'actions', isInline = false) =>
  actions(
    kit,
    key,
    list.map(b => ({
      key: b.key,
      label: b.label,
      onPress: b.onPress,
      isHidden: b.isHidden,
      ...(isInline ? { size: 'small' as const } : {}),
      ...(b.isPrimary === true ? { kind: 'chosen' as const, hue: hueOf(kit) === 'red' ? ('sky' as const) : hueOf(kit) } : b.isDanger === true ? { kind: 'chosen' as const, hue: 'red' as const } : {}),
    })),
  )

const callout: GlassParts['callout'] = (kit, input) => notice(kit, input)

const footnote: GlassParts['footnote'] = (kit, input) => {
  const { Box } = glassUi(kit)
  return (
    <Box key={`foot-${input.key}`} flexDirection="column" gap="sm" paddingX="sm">
      {input.actions === undefined ? null : buttons(kit, input.actions, `${input.key}-actions`)}
      {note(kit, input.text, `foot-${input.key}-text`)}
    </Box>
  )
}

// ---------------------------------------------------------------------------
// Words

const note: GlassParts['note'] = (kit, text, key = 'note', tone = 'muted') => {
  const { Box, Text } = glassUi(kit)
  return (
    <Box key={key}>
      <Text size="footnote" {...toneProps(tone)} wrap="wrap">
        {text}
      </Text>
    </Box>
  )
}

const emptyState: GlassParts['emptyState'] = (kit, text, key = 'empty') => {
  const { Box, Text } = glassUi(kit)
  return (
    <Box key={key} paddingY="xs">
      <Text dimColor wrap="wrap">
        {text}
      </Text>
    </Box>
  )
}

/** A list's mark: its glyph in a small round place of its tone's hue. Never a picture: a list runs to sixty lines. */
export function bead(kit: Kit, glyph: string, tone: Tone, isQuiet = false): RenderElement {
  const { Box, Text } = glassUi(kit)
  const hue = draw.TONE_HUE[tone]
  const isPlain = isQuiet || tone === 'muted'
  return (
    <Box flexShrink={0} width={2.4} height={1} flexDirection="row" alignItems="center" justifyContent="center" {...ROUND} borderColor={draw.flat(hue, isPlain ? 0.28 : 0.5)} backgroundColor={draw.flat(hue, isPlain ? 0.08 : 0.2)}>
      <Text size="caption" weight="semibold" {...toneProps(tone)}>
        {glyph}
      </Text>
    </Box>
  )
}

const listItem: GlassParts['listItem'] = (kit, input) => {
  const { Box, Text } = glassUi(kit)
  const wrap = input.isWrapped === true ? ('wrap' as const) : ('truncate-end' as const)
  return kept(
    'line',
    <Box key={input.key} flexDirection="row" columnGap={1.2} alignItems="flex-start">
      {bead(kit, input.glyph, input.tone, input.isDim)}
      <Box flexGrow={1} flexShrink={1} flexDirection="column" {...clip(kit)}>
        <Text dimColor={input.isDim === true ? true : undefined} weight={input.isBold === true ? 'semibold' : undefined} wrap={wrap}>
          {input.text}
        </Text>
        {input.detail === undefined || input.detail === null || input.detail === '' ? null : (
          <Text key={`${input.key}-detail`} size="footnote" dimColor wrap={wrap}>
            {input.detail}
          </Text>
        )}
      </Box>
      {input.right === undefined || input.right === '' ? null : (
        <Box flexShrink={0} paddingTop={0.15}>
          <Text size="footnote" tabular {...toneProps(input.rightTone ?? 'muted')}>
            {input.right}
          </Text>
        </Box>
      )}
    </Box>,
  )
}

const opener: GlassParts['opener'] = (kit, input) => {
  const { Box, Text, Button } = glassUi(kit)
  return (
    <Button key={input.key} label={`${input.label}, ${input.isOpen ? 'open' : 'closed'}`} plain onPress={input.onPress}>
      <Box flexDirection="row" alignItems="center" columnGap={1}>
        <Text size="footnote" color={draw.flat(hueOf(kit), 1)}>
          {input.isOpen ? G.down : G.arrow}
        </Text>
        <Text weight={input.isOpen ? 'semibold' : undefined} dimColor={input.isDim === true && !input.isOpen ? true : undefined} wrap="truncate-end">
          {input.label}
        </Text>
      </Box>
    </Button>
  )
}

const field: GlassParts['field'] = (kit, input) => {
  const { Box, Text } = glassUi(kit)
  return kept(
    'line',
    <Box key={`field-${input.key}`} flexDirection="row" columnGap={1} alignItems="flex-start">
      <Box width={11} flexShrink={0} paddingTop={0.15}>
        <Text size="footnote" dimColor>
          {input.label}
        </Text>
      </Box>
      <Box flexGrow={1} flexShrink={1} flexDirection="column" {...clip(kit)}>
        {input.content}
        {input.under === undefined || input.under === '' ? null : (
          <Text size="footnote" dimColor wrap="truncate-end">
            {input.under}
          </Text>
        )}
      </Box>
    </Box>,
  )
}

const pair: GlassParts['pair'] = (kit, input) => {
  const { Box, Text } = glassUi(kit)
  return (
    <Box key={`pair-${input.key}`} flexDirection="row" justifyContent="space-between" columnGap={2}>
      <Box flexShrink={1} {...clip(kit)}>
        <Text size="footnote" dimColor wrap="truncate-end">
          {input.left}
        </Text>
      </Box>
      {input.right === undefined ? null : (
        <Box flexShrink={0}>
          <Text size="footnote" tabular {...toneProps(input.rightTone ?? 'muted')}>
            {input.right}
          </Text>
        </Box>
      )}
    </Box>
  )
}

/** What happens, in order: each step a number in the section's light. */
const steps: GlassParts['steps'] = (kit, key, list) => {
  const { Box, Text } = glassUi(kit)
  const hue = hueOf(kit)
  return (
    <Box key={key} flexDirection="column" gap="xs">
      {list.map((text, i) => (
        <Box key={`${key}-${i}`} flexDirection="row" columnGap={1.2} alignItems="flex-start">
          <Box flexShrink={0} width={2.4} height={1} flexDirection="row" alignItems="center" justifyContent="center" {...ROUND} borderColor={draw.flat(hue, 0.5)} backgroundColor={draw.flat(hue, 0.2)}>
            <Text size="caption" weight="semibold">
              {String(i + 1)}
            </Text>
          </Box>
          <Box flexShrink={1} {...clip(kit)}>
            <Text wrap="wrap">{text}</Text>
          </Box>
        </Box>
      ))}
    </Box>
  )
}

// ---------------------------------------------------------------------------
// Figures

/** The narrowest a figure's tile gets. */
const TILE = 17

/** Figures side by side, each on a tile sunk in its card: what it is, the figure, a few words of it. */
const metrics: GlassParts['metrics'] = (kit, key, list) => {
  const { Box, Text } = glassUi(kit)
  const shown = list.filter((m): m is Metric => m !== null)
  const most = Math.max(1, Math.min(shown.length, Math.floor((kit.columns + 1) / TILE)))
  // Rows of even length where that can be: eight where five fit read as two rows of four.
  const perRow = Math.max(1, Math.ceil(shown.length / Math.max(1, Math.ceil(shown.length / most))))
  const rows: (Metric | null)[][] = []
  for (let i = 0; i < shown.length; i += perRow) rows.push([...shown.slice(i, i + perRow), ...Array.from({ length: Math.max(0, i + perRow - shown.length) }, () => null)])
  return (
    <Box key={key} flexDirection="column" gap="xs">
      {rows.map((r, i) => (
        <Box key={`${key}-row-${i}`} flexDirection="row" alignItems="stretch" gap="xs">
          {r.map((m, n) =>
            m === null ? (
              // As wide as a tile: it keeps its border and its padding.
              <Box key={`${key}-gap-${n}`} width="0%" flexGrow={1} borderStyle="round" borderColor={NONE} paddingX="md" paddingY={0} minWidth={0} />
            ) : (
              <Box key={`metric-${m.key}`} width="0%" flexGrow={1} flexDirection="column" {...face(m.tone === 'warn' ? 'amber' : m.tone === 'bad' ? 'red' : 'steel', 0.09, 0.18)} paddingX="md" paddingY="sm" {...clip(kit)}>
                <Text size="footnote" dimColor wrap="truncate-end">
                  {m.label}
                </Text>
                <Text size="title" weight="semibold" tabular {...toneProps(m.tone ?? 'normal')} wrap="truncate-end">
                  {m.value}
                </Text>
                {m.sub === undefined || m.sub === '' ? null : (
                  <Text size="footnote" dimColor wrap="truncate-end">
                    {m.sub}
                  </Text>
                )}
              </Box>
            ),
          )}
        </Box>
      ))}
    </Box>
  )
}

const percent = (share: number): string => `${Math.max(0, Math.min(100, Math.round(share * 100)))}%`

/** A share as a slim bar of two Boxes: where nothing is marked on it, it needs no picture. */
export function thinBar(kit: Kit, key: string, share: number, hue: Hue, height = 0.3): RenderElement {
  const { Box } = glassUi(kit)
  const f = Number.isFinite(share) ? Math.min(1, Math.max(0, share)) : 0
  return (
    <Box key={key} height={height} flexDirection="row" {...ROUND} borderColor={NONE} backgroundColor={draw.flat('steel', 0.22)} overflow="hidden">
      {f === 0 ? null : <Box width={percent(Math.max(0.01, f))} height={height} flexShrink={0} {...ROUND} borderColor={NONE} backgroundColor={draw.flat(hue, 0.95)} />}
    </Box>
  )
}

/** A state's hue, the place's own while all is well. */
export const toneHue = (kit: Kit, tone: Tone): Hue => (tone === 'bad' ? 'red' : tone === 'warn' ? 'amber' : tone === 'good' ? 'mint' : tone === 'accent' ? 'coral' : tone === 'muted' ? 'steel' : hueOf(kit))

const meterBar: GlassParts['meterBar'] = (kit, input) => {
  const hue = toneHue(kit, input.tone)
  if (input.marker === undefined || input.marker === null) return thinBar(kit, input.key, input.fraction, hue)
  const { Box } = glassUi(kit)
  return (
    <Box key={input.key} flexDirection="column">
      {span(kit, draw.bar(input.fraction, input.marker, hue, 12), 12, input.alt)}
    </Box>
  )
}

const workTrack: GlassParts['workTrack'] = (kit, input) => {
  const { Box, Text } = glassUi(kit)
  const track: readonly TrackStop[] = trackStops(input.done, input.total, 40, input.hasCurrent)
  return (
    <Box key={input.key} flexDirection="column" gap="xs">
      {span(kit, draw.milestones(track.join(','), input.isAnimated === true), 8, `${input.done} of ${input.total} done`)}
      <Text size="footnote" dimColor wrap="truncate-end">
        {input.caption ?? `${input.done} of ${input.total}`}
      </Text>
    </Box>
  )
}

const timelineStrip: GlassParts['timelineStrip'] = (kit, input) => {
  const { Box } = glassUi(kit)
  const long = Math.max(1, input.to - input.from)
  const calls = input.spans.map(s => [s.kind, draw.n((s.start - input.from) / long), draw.n((s.end - s.start) / long), s.isFailed ? 1 : 0].join(',')).join(';')
  return (
    <Box key={input.key} flexDirection="column">
      {span(kit, figures.turn(calls), 30, `${input.spans.length} tool calls over the turn`)}
    </Box>
  )
}

/** The plain look's three colors of things told apart, as the hues this one draws them in. */
const SAME: Record<string, Hue> = { [SERIES.one]: 'sky', [SERIES.two]: 'coral', [SERIES.three]: 'mint', [SERIES.rest]: 'steel', [SVG_COLOR.bad]: 'red', [SVG_COLOR.warn]: 'amber' }

/** Colored marks and their words. */
export function marks(kit: Kit, key: string, items: readonly { label: string; hue: Hue }[]): RenderElement {
  const { Box, Text } = glassUi(kit)
  return (
    <Box key={key} flexDirection="row" flexWrap="wrap" columnGap={2} rowGap={0}>
      {items.map(item => (
        <Box key={`${key}-${item.label}`} flexDirection="row" alignItems="center" columnGap={0.7}>
          <Text size="caption" color={draw.flat(item.hue, 1)}>
            {G.square}
          </Text>
          <Text size="footnote" dimColor>
            {item.label}
          </Text>
        </Box>
      ))}
    </Box>
  )
}

const legend: GlassParts['legend'] = (kit, key, items) => marks(kit, key, items.map(item => ({ label: item.label, hue: SAME[item.svg ?? ''] ?? 'steel' })))

/** Upright bars keep to the left while there are few: a run that has handed off twice is not two slabs. */
const FEWEST = 10

const columns: GlassParts['columns'] = (kit, input) => {
  const { Box } = glassUi(kit)
  const values = [...input.values.map(v => draw.n(v)), ...Array.from({ length: Math.max(0, FEWEST - input.values.length) }, () => '')]
  return (
    <Box key={input.key} flexDirection="column">
      {span(kit, figures.uprights(values.join(','), input.marker ?? 0, input.current ?? -1, hueOf(kit), 40), 96, input.alt)}
    </Box>
  )
}

const diffSquares: GlassParts['diffSquares'] = (kit, input) => {
  const { Box, Text } = glassUi(kit)
  const c = diffCells(input.added, input.removed)
  const part = (key: string, n: number, look: object): RenderElement | null =>
    n === 0 ? null : (
      <Text key={key} size="caption" {...look}>
        {G.square.repeat(n)}
      </Text>
    )
  return (
    <Box key={input.key} flexDirection="row" flexShrink={0}>
      {part('added', c.added, { color: 'success' })}
      {part('removed', c.removed, { color: 'error' })}
      {part('empty', c.empty, { color: draw.flat('steel', 0.45) })}
    </Box>
  )
}

/** Names, bars on one baseline, their figures. A bar worth a look has its tone's hue, the others the card's. */
const barList: GlassParts['barList'] = (kit, input) => {
  const { Box, Text } = glassUi(kit)
  const max = input.bars.reduce((m, b) => Math.max(m, b.value), 0)
  const names = Math.min(input.label ?? 26, Math.max(10, input.bars.reduce((m, b) => Math.max(m, b.label.length), 0) + 1))
  return (
    <Box key={`bars-${input.key}`} flexDirection="column" rowGap={0.7}>
      {input.bars.map(b => (
        <Box key={`bar-${input.key}-${b.key}`} flexDirection="row" alignItems="center" columnGap={1.5}>
          <Box width={names} flexShrink={0} {...clip(kit)}>
            <Text size="footnote" wrap="truncate-end">
              {b.label}
            </Text>
          </Box>
          <Box flexGrow={1} flexShrink={1} minWidth={4} flexDirection="column">
            {thinBar(kit, `bar-${input.key}-${b.key}-track`, max > 0 ? b.value / max : 0, b.tone === undefined ? hueOf(kit) : draw.TONE_HUE[b.tone], 0.4)}
          </Box>
          <Box flexShrink={0}>
            <Text size="footnote" dimColor tabular>
              {b.words}
            </Text>
          </Box>
        </Box>
      ))}
    </Box>
  )
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const dayWords = (day: string): string => {
  const [, m, d] = day.split('-').map(Number)
  return m === undefined || d === undefined ? day : `${MONTHS[m - 1] ?? ''} ${d}`
}

/** What stands under a chart: its two ends, and between them what it says. */
export function feet(kit: Kit, left: string, middle: string, right: string): RenderElement {
  const { Box, Text } = glassUi(kit)
  const end = (key: string, text: string): RenderElement => (
    <Box key={key} flexShrink={0}>
      <Text size="caption" dimColor tabular>
        {text}
      </Text>
    </Box>
  )
  return (
    <Box flexDirection="row" justifyContent="space-between" columnGap={2}>
      {end('from', left)}
      <Box flexShrink={1} {...clip(kit)}>
        <Text size="caption" dimColor wrap="truncate-end">
          {middle}
        </Text>
      </Box>
      {end('to', right)}
    </Box>
  )
}

const dayChart: GlassParts['dayChart'] = (kit, input) => {
  const { Box, Text } = glassUi(kit)
  const known = input.series.filter((d): d is { day: string; value: number } => d.value !== null)
  const max = known.reduce((m, d) => Math.max(m, d.value), 0)
  const top = known.find(d => d.value === max && max > 0)
  const missing = input.series.length - known.length
  const first = input.series[0]
  const last = input.series.at(-1)
  const hue: Hue = SAME[input.color ?? ''] === 'amber' ? 'amber' : hueOf(kit)
  const told = `${input.title}, ${input.series.length} days: ${known.filter(d => d.value > 0).map(d => `${dayWords(d.day)} ${input.words(d.value)}`).join(', ')}`
  return (
    <Box key={`chart-${input.key}`} flexDirection="column" gap="xs">
      <Box flexDirection="row" justifyContent="space-between" alignItems="center" columnGap={2}>
        <Text dimColor>{input.title}</Text>
        <Text size="heading" weight="semibold" tabular>
          {input.total}
        </Text>
      </Box>
      {max === 0 ? (
        <Text size="footnote" dimColor>
          {input.empty}
        </Text>
      ) : (
        span(kit, figures.uprights(input.series.map(d => (d.value === null ? '' : draw.n(d.value / max))).join(','), 0, -1, hue, 22), 64, told)
      )}
      {max === 0 || first === undefined || last === undefined ? null : feet(kit, dayWords(first.day), [top === undefined ? '' : `highest ${input.words(top.value)} on ${dayWords(top.day)}`, missing > 0 ? `${missing} days before recording began` : ''].filter(Boolean).join(' · '), dayWords(last.day))}
    </Box>
  )
}

/** Each context's course as shares of the chart: its stretch of the width, then its points. */
function coursesOf(lines: readonly GrowthLine[], top: number): string {
  // A hair short of the edge: the mark at its end is round.
  return stretches(lines, lines.some(l => l.isCurrent) ? 0.985 : 1, lines.length > 1 ? Math.min(0.012, 0.3 / lines.length) : 0)
    .map(({ line, x, width }) => {
      const from = line.points[0]![0]
      const long = Math.max(1, line.points.at(-1)![0] - from)
      return `${draw.n(x)},${draw.n(width)};${line.points.map(([m, k]) => `${draw.n((m - from) / long)}:${draw.n(k / top)}`).join(',')}`
    })
    .join('|')
}

const growthChart: GlassParts['growthChart'] = (kit, input) => {
  const { Box } = glassUi(kit)
  const lines = input.lines.filter(l => l.points.length > 0)
  if (lines.length === 0 || (lines.length === 1 && lines[0]!.points.length < 2)) return null
  const { top, marker } = growthScale(lines, input.threshold === null ? null : input.threshold / 1000)
  const peak = lines.reduce((m, l) => l.points.reduce((n, p) => Math.max(n, p[1]), m), 0)
  return (
    <Box key={`chart-${input.key}`} flexDirection="column" gap="xs">
      {span(kit, figures.courses(coursesOf(lines, top), marker === null ? 0 : marker / top, hueOf(kit), lines.some(l => l.isCurrent)), 120, `${input.caption}: ${lines.length === 1 ? 'one context' : `${lines.length} contexts`}, at most ${Math.round(peak)} thousand tokens`)}
      {feet(kit, input.left, input.caption, input.right)}
    </Box>
  )
}

const twoUp: GlassParts['twoUp'] = (kit, key, left, right, stacked) => split(kit, key, left, right, stacked ?? (k => [...left(k), ...right(k)]))

/** A sunk place in a card: a form, what was opened in place. */
export function sunk(kit: Kit, key: string, children: readonly Child[]): RenderElement {
  const { Box } = glassUi(kit)
  return (
    <Box key={key} flexDirection="column">
      {layer(kit, draw.well())}
      <Box flexDirection="column" paddingX="md" paddingY="md" gap="sm">
        {lift(kit)}
        {arranged(kit, key, children)}
      </Box>
    </Box>
  )
}

const PARTS: Omit<GlassParts, 'hue'> = {
  card,
  row,
  twoUp,
  metrics,
  opener,
  field,
  pair,
  callout,
  buttons,
  note,
  emptyState,
  listItem,
  workTrack,
  steps,
  footnote,
  switchControl,
  segmented,
  picker,
  withButton,
  stepper,
  link,
  meterBar,
  timelineStrip,
  legend,
  columns,
  diffSquares,
  barList,
  dayChart,
  growthChart,
}

export const glassParts = (hue: Hue, home?: Hue): GlassParts => ({ hue, ...(home === undefined ? {} : { home }), ...PARTS })
