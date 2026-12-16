/**
 * Claude Desktop's own parts, Sentinel Glass (docs/DESIGN.md "Desktop: Sentinel Glass"): the panel's pilot pages are made
 * of these, from the same models, words and actions the terminal's are.
 *
 * Drawn only where `isGlass` says so (Desktop, Claude Code 2.1.337 and later). Controls keep the keys they have
 * everywhere else: a command, the focus and a test find them by key.
 */

import type { RenderElement } from 'claude-code'

import type { Tone } from '../../../types'
import type { Kit } from '../kit'
import { cardKey, clip } from '../primitives'
import { toneProps } from '../theme'
import * as draw from './ink'
import type { Hue, Icon } from './ink'
import { glassUi } from './elements'

/** Whether this surface draws the glass: an engine that does not know a prop refuses the whole drawing, so never a guess. */
export const isGlass = (kit: Kit): boolean => kit.surface === 'desktop' && kit.caps?.card === true && kit.ui.Svg !== undefined

type Child = RenderElement | null | false | undefined
const present = (list: readonly Child[]): RenderElement[] => list.filter((c): c is RenderElement => c !== null && c !== false && c !== undefined)

// ---------------------------------------------------------------------------
// Layers

/**
 * A drawing on all four edges of the `Box` it is put in, whatever that one's size: a row stretches an image's height, and
 * the app limits its width to its box's. It comes first in its Box; what is to be read sits beside it, `raised`.
 */
export function layer(kit: Kit, source: string, isHoverOnly = false): RenderElement {
  const { Box, Svg } = glassUi(kit)
  return (
    <Box
      position="absolute"
      top={0}
      left={0}
      right={0}
      bottom={0}
      flexDirection="row"
      alignItems="stretch"
      overflow="hidden"
      {...(isHoverOnly ? { display: 'none' as const, hover: { display: 'flex' as const } } : {})}
    >
      {Svg === undefined ? null : <Svg source={source} alt="" width={4096} />}
    </Box>
  )
}

/** An empty absolute Box: the app positions the Box that holds one, and what is positioned paints above a layer before it. */
export function lift(kit: Kit): RenderElement {
  const { Box } = glassUi(kit)
  return <Box position="absolute" />
}

/** A drawing of a fixed size in the flow. */
export function art(kit: Kit, source: string, width: number, height: number, alt = ''): RenderElement | null {
  const { Box, Svg } = glassUi(kit)
  return Svg === undefined ? null : (
    <Box flexShrink={0}>
      <Svg source={source} alt={alt} width={width} height={height} />
    </Box>
  )
}

/** A drawing as wide as its place and `height` pixels tall. */
export function span(kit: Kit, source: string, height: number, alt: string): RenderElement | null {
  const { Box, Svg } = glassUi(kit)
  return Svg === undefined ? null : (
    <Box flexDirection="column">
      <Svg source={source} alt={alt} height={height} />
    </Box>
  )
}

export const iconOf = (kit: Kit, name: Icon, hue: Hue | 'text' | 'onPrimary', size = 18): RenderElement | null => art(kit, draw.icon(name, hue, size), size, size)

// ---------------------------------------------------------------------------
// Help: behind a mark, on hover and by a press

const helpId = (key: string): string => `help:${key}`
export const isHelpOpen = (kit: Kit, key: string): boolean => kit.openPicker === helpId(key)

/** A text over the page while the pointer is on the keyed Box it sits in. It opens upward, inside its card's width. */
function tip(kit: Kit, text: string, side: 'left' | 'right'): RenderElement {
  const { Box, Text } = glassUi(kit)
  return (
    <Box position="absolute" display="none" hover={{ display: 'flex' }} bottom={1} {...(side === 'right' ? { right: 0 } : { left: 0 })} width={Math.min(42, Math.max(24, kit.columns - 6))} marginBottom="xs">
      {layer(kit, draw.tipGlass())}
      <Box paddingX="md" paddingY="sm">
        {lift(kit)}
        <Text size="footnote" wrap="wrap">
          {text}
        </Text>
      </Box>
    </Box>
  )
}

/** The mark: its text shows while the pointer rests on it, and a press opens it in place (`helpText`). */
export function helpMark(kit: Kit, key: string, about: string, text: string, side: 'left' | 'right' = 'right'): RenderElement {
  const { Box, Button } = glassUi(kit)
  const isOpen = isHelpOpen(kit, key)
  return (
    <Box key={`help-at-${key}`} flexShrink={0}>
      <Button key={`help-${key}`} label={`${isOpen ? 'Close the help on' : 'About'} ${about}`} plain onPress={() => kit.actions.togglePicker(helpId(key))}>
        <Box>{art(kit, draw.infoMark(isOpen), 18, 18)}</Box>
      </Button>
      {isOpen ? null : tip(kit, text, side)}
    </Box>
  )
}

/** The text a press on the mark opened, in the page, where the keyboard and a screen reader find it; null while closed. */
export function helpText(kit: Kit, key: string, text: string): RenderElement | null {
  if (!isHelpOpen(kit, key)) return null
  const { Box, Text } = glassUi(kit)
  return (
    <Box key={`help-text-${key}`} flexDirection="column">
      {layer(kit, draw.well())}
      <Box paddingX="md" paddingY="sm">
        {lift(kit)}
        <Text dimColor size="footnote" wrap="wrap">
          {text}
        </Text>
      </Box>
    </Box>
  )
}

// ---------------------------------------------------------------------------
// Cards

export type Help = { about: string; text: string }

/**
 * A card: its sign, its name, what it counts at the right, its help behind a mark, then what it holds. `place` is how it
 * shares its row with its neighbors; a stretched one is filled to its foot.
 */
export function panel(
  kit: Kit,
  input: {
    key: string
    title: string
    icon: Icon
    hue: Hue
    aside?: string
    asideTone?: Tone
    link?: { key: string; label: string; onPress: () => void }
    help?: Help
    width?: string
    rows: (inner: Kit) => readonly Child[]
  },
): RenderElement {
  const { Box, Text } = glassUi(kit)
  const inner: Kit = { ...kit, columns: Math.max(16, kit.columns - 5) }
  const tone = input.asideTone ?? 'muted'
  return (
    <Box key={cardKey(input.key)} flexDirection="column" {...(input.width === undefined ? {} : { width: input.width, flexShrink: 1, minWidth: 0 })}>
      {layer(kit, draw.cardGlass(input.hue))}
      <Box flexDirection="column" flexGrow={1} paddingX="lg" paddingY="md" gap="sm">
        {lift(kit)}
        <Box key={`card-${input.key}-head`} flexDirection="row" alignItems="center" columnGap={1}>
          {art(kit, draw.emblem(input.icon, input.hue, 28), 28, 28)}
          <Box flexGrow={1} flexShrink={1} {...clip(kit)}>
            <Text size="heading" weight="semibold" wrap="truncate-end">
              {input.title}
            </Text>
          </Box>
          {input.aside === undefined || input.aside === '' ? null : (
            <Box flexShrink={0}>
              <Text size="footnote" {...toneProps(tone)}>
                {input.aside}
              </Text>
            </Box>
          )}
          {input.link === undefined ? null : more(kit, input.link)}
          {input.help === undefined ? null : helpMark(inner, input.key, input.help.about, input.help.text)}
        </Box>
        {input.help === undefined ? null : helpText(inner, input.key, input.help.text)}
        {present(input.rows(inner))}
      </Box>
    </Box>
  )
}

/** Cards side by side, each as tall as the tallest, or one under another where `columns` is 1. */
export function cards(kit: Kit, key: string, columns: number, list: readonly ((k: Kit, width: string | undefined) => Child)[]): RenderElement {
  const { Box } = glassUi(kit)
  if (columns <= 1) {
    return (
      <Box key={key} flexDirection="column" gap="sm">
        {present(list.map(card => card(kit, undefined)))}
      </Box>
    )
  }
  const each: Kit = { ...kit, columns: Math.floor((kit.columns - 2 * (columns - 1)) / columns) }
  return (
    <Box key={key} flexDirection="row" alignItems="stretch" gap="sm">
      {present(list.map(card => card(each, `${Math.floor(100 / columns)}%`)))}
    </Box>
  )
}

/** Something that needs the person, in its tone's glass: what it is, the facts, the ways on (the first one loud). */
export function notice(
  kit: Kit,
  input: { key: string; tone: Tone; title: string; text?: string; icon?: Icon; actions?: readonly { key: string; label: string; onPress: () => void; isPrimary?: boolean }[] },
): RenderElement {
  const { Box, Text } = glassUi(kit)
  const hue = draw.TONE_HUE[input.tone]
  return (
    <Box key={`callout-${input.key}`} flexDirection="column">
      {layer(kit, draw.noticeGlass(hue))}
      <Box flexDirection="row" alignItems="flex-start" paddingX="xl" paddingY="md" gap="sm">
        {lift(kit)}
        {iconOf(kit, input.icon ?? (input.tone === 'info' ? 'clock' : 'alert'), hue, 20)}
        <Box flexDirection="column" flexGrow={1} flexShrink={1} minWidth={0} gap="xs">
          <Text weight="semibold">{input.title}</Text>
          {input.text === undefined ? null : <Text wrap="wrap">{input.text}</Text>}
          {input.actions === undefined || input.actions.length === 0 ? null : actions(kit, `callout-${input.key}-acts`, input.actions.map(a => ({ ...a, kind: a.isPrimary === true ? ('primary' as const) : ('glass' as const) })))}
        </Box>
      </Box>
    </Box>
  )
}

// ---------------------------------------------------------------------------
// Pressing

export type Action = { key: string; label: string; icon?: Icon; onPress: () => void; kind?: 'primary' | 'glass' | 'chosen'; hue?: Hue; isHidden?: boolean }

/** A button with a face of its own: coral for the one loud action, quiet glass, or a hue where it is the one chosen. */
export function action(kit: Kit, a: Action): RenderElement {
  const { Box, Text, Button } = glassUi(kit)
  const kind = a.kind ?? 'glass'
  return (
    <Box key={`act-${a.key}`} flexShrink={0} flexDirection="column">
      {layer(kit, draw.buttonFace(kind, a.hue ?? 'steel'))}
      <Box flexDirection="column">
        {lift(kit)}
        <Button key={a.key} label={a.label} plain onPress={a.onPress}>
          <Box flexDirection="row" alignItems="center" columnGap={1} paddingX="md" paddingY="xs">
            {a.icon === undefined ? null : iconOf(kit, a.icon, kind === 'primary' ? 'onPrimary' : (a.hue ?? 'text'), 16)}
            <Text weight="medium" wrap="truncate-end" {...(kind === 'primary' ? { color: '#2b1512' } : {})}>
              {a.label}
            </Text>
          </Box>
        </Button>
      </Box>
    </Box>
  )
}

export function actions(kit: Kit, key: string, list: readonly Action[]): RenderElement | null {
  const { Box } = glassUi(kit)
  const shown = list.filter(a => a.isHidden !== true)
  return shown.length === 0 ? null : (
    <Box key={key} flexDirection="row" flexWrap="wrap" alignItems="center" gap="xs">
      {shown.map(a => action(kit, a))}
    </Box>
  )
}

/** "Open ›" at a card's right. */
export function more(kit: Kit, input: { key: string; label: string; onPress: () => void }): RenderElement {
  const { Box, Text, Button } = glassUi(kit)
  return (
    <Box flexShrink={0}>
      <Button key={input.key} label={input.label} plain onPress={input.onPress}>
        <Box flexDirection="row" alignItems="center">
          <Text size="footnote" dimColor>
            {input.label}
          </Text>
          {art(kit, draw.chevron(), 12, 20)}
        </Box>
      </Button>
    </Box>
  )
}

/** A line of a card that leads somewhere: the whole of it is the control. `lamp`: lit while what it names is on. */
export function leadRow(kit: Kit, input: { key: string; label: string; value: string; tone?: Tone; lamp?: { hue: Hue; isOn: boolean }; icon?: { name: Icon; hue: Hue }; detail?: string; onPress: () => void }): RenderElement {
  const { Box, Text, Button } = glassUi(kit)
  return (
    <Box key={`row-${input.key}`} flexDirection="column">
      <Button key={input.key} label={`${input.label}: ${input.value}${input.detail === undefined ? '' : `. ${input.detail}`}`} plain onPress={input.onPress}>
        <Box flexDirection="row" alignItems="center" columnGap={1} paddingY="xs">
          {input.lamp === undefined ? null : art(kit, draw.lamp(input.lamp.hue, input.lamp.isOn, false), 12, 20)}
          {input.icon === undefined ? null : iconOf(kit, input.icon.name, input.icon.hue)}
          <Box flexDirection="column" flexGrow={1} flexShrink={1} {...clip(kit)}>
            <Text wrap="truncate-end">{input.label}</Text>
            {input.detail === undefined ? null : (
              <Text size="footnote" dimColor wrap="truncate-end">
                {input.detail}
              </Text>
            )}
          </Box>
          <Box flexShrink={input.value.length > 24 ? 1 : 0} {...(input.value.length > 24 ? clip(kit) : {})}>
            <Text {...toneProps(input.tone ?? 'muted')} wrap="truncate-end">
              {input.value}
            </Text>
          </Box>
          {art(kit, draw.chevron(), 12, 20)}
        </Box>
      </Button>
    </Box>
  )
}

/** Rows with a hairline between them. */
export function ruled(kit: Kit, key: string, list: readonly Child[]): RenderElement {
  const { Box } = glassUi(kit)
  const shown = present(list)
  return (
    <Box key={key} flexDirection="column">
      {shown.flatMap((r, i) => (i === 0 ? [r] : [span(kit, draw.hairline(), 1, '') as RenderElement, r]))}
    </Box>
  )
}

/** A switch, its name beside it, the name and the state told to a reader. */
export function switchRow(kit: Kit, input: { key: string; label: string; isOn: boolean; hue: Hue; help?: Help; onPress: () => void }): RenderElement {
  const { Box, Text, Button } = glassUi(kit)
  return (
    <Box key={`row-${input.key}`} flexDirection="column" gap="xs">
      <Box flexDirection="row" alignItems="center" columnGap={1}>
        <Box flexGrow={1} flexShrink={1} flexDirection="row" alignItems="center" columnGap={1} minWidth={0}>
          <Text wrap="wrap">{input.label}</Text>
          {input.help === undefined ? null : helpMark(kit, input.key, input.help.about, input.help.text, 'left')}
        </Box>
        <Button key={input.key} label={`${input.label}: ${input.isOn ? 'on' : 'off'}`} plain onPress={input.onPress}>
          <Box>{art(kit, draw.toggle(input.isOn, input.hue), 36, 20)}</Box>
        </Button>
      </Box>
      {input.help === undefined ? null : helpText(kit, input.key, input.help.text)}
    </Box>
  )
}

/** A choice with its name before it, as the app's own popup, its help behind a mark. */
export function choice(kit: Kit, input: { key: string; label: string; value: string; options: readonly { value: string; label: string }[]; help?: Help; onSelect: (value: string) => void }): RenderElement {
  const { Box, Text, Select } = glassUi(kit)
  return (
    <Box key={`row-${input.key}`} flexDirection="column" gap="xs">
      <Box flexDirection="row" alignItems="center" columnGap={1}>
        <Box flexGrow={1} flexShrink={1} flexDirection="row" alignItems="center" columnGap={1} minWidth={0}>
          <Text wrap="wrap">{input.label}</Text>
          {input.help === undefined ? null : helpMark(kit, input.key, input.help.about, input.help.text, 'left')}
        </Box>
        {Select === undefined ? <Text>{input.options.find(o => o.value === input.value)?.label ?? input.value}</Text> : <Select key={input.key} options={input.options.map(o => ({ value: o.value, label: o.label }))} value={input.value} onSelect={value => input.onSelect(value)} />}
      </Box>
      {input.help === undefined ? null : helpText(kit, input.key, input.help.text)}
    </Box>
  )
}

// ---------------------------------------------------------------------------
// Figures

/** A state in a pill: its light, and its word. */
export function pill(kit: Kit, text: string, hue: Hue, lamp?: { isOn: boolean; isPulsing: boolean }): RenderElement {
  const { Box, Text } = glassUi(kit)
  return (
    <Box flexShrink={0} flexDirection="column">
      {layer(kit, draw.pillFace(hue))}
      <Box flexDirection="row" alignItems="center" columnGap={1} paddingX="sm">
        {lift(kit)}
        {lamp === undefined ? null : art(kit, draw.lamp(hue, lamp.isOn, lamp.isPulsing), 12, 20)}
        <Text size="footnote" weight="medium">
          {text}
        </Text>
      </Box>
    </Box>
  )
}

export type Tile = {
  key: string
  label: string
  icon: Icon
  hue: Hue
  value: string
  tone?: Tone
  sub: string
  /** A bar under the figure: the share, its limit. */
  meter?: { fraction: number; marker?: number; hue: Hue; alt: string }
  /** The same as a ring around the icon, for time that runs out. */
  about: string
  onPress: () => void
}

/** One figure in its own glass; the whole of it leads to where it is told in full, and says what it is on hover. */
export function tile(kit: Kit, t: Tile, width: string): RenderElement {
  const { Box, Text, Button } = glassUi(kit)
  return (
    <Box key={`tile-${t.key}`} flexDirection="column" width={width} flexShrink={1} minWidth={0}>
      {layer(kit, draw.cardGlass(t.hue, 1.35))}
      {layer(kit, draw.cardGlow(t.hue), true)}
      <Box flexDirection="column" flexGrow={1}>
        {lift(kit)}
        <Button key={`tile-${t.key}-open`} label={`${t.label}: ${t.value}. ${t.sub}`} plain onPress={t.onPress}>
          <Box flexDirection="column" paddingX="lg" paddingY="md" rowGap="xs">
            <Box flexDirection="row" alignItems="center" columnGap={1}>
              {iconOf(kit, t.icon, t.hue)}
              <Box flexShrink={1} {...clip(kit)}>
                <Text dimColor wrap="truncate-end">
                  {t.label}
                </Text>
              </Box>
            </Box>
            <Text size="title" weight="semibold" tabular {...toneProps(t.tone ?? 'normal')} wrap="truncate-end">
              {t.value}
            </Text>
            <Text size="footnote" dimColor wrap="truncate-end">
              {t.sub}
            </Text>
            {t.meter === undefined ? null : span(kit, draw.bar(t.meter.fraction, t.meter.marker ?? 0, t.meter.hue, 12), 12, t.meter.alt)}
          </Box>
        </Button>
      </Box>
      {tip(kit, t.about, 'left')}
    </Box>
  )
}

/** Tiles in rows of as many as fit. */
export function tiles(kit: Kit, key: string, list: readonly Tile[]): RenderElement {
  const { Box } = glassUi(kit)
  const perRow = kit.columns >= 84 ? list.length : 2
  const rows: Tile[][] = []
  for (let i = 0; i < list.length; i += perRow) rows.push(list.slice(i, i + perRow))
  const each: Kit = { ...kit, columns: Math.floor(kit.columns / perRow) }
  return (
    <Box key={key} flexDirection="column" gap="sm">
      {rows.map((r, i) => (
        <Box key={`${key}-${i}`} flexDirection="row" alignItems="stretch" gap="sm">
          {r.map(t => tile(each, t, `${Math.floor(100 / perRow)}%`))}
        </Box>
      ))}
    </Box>
  )
}

/** A quiet line for a card that holds nothing: what that means, with its sign. */
export function calm(kit: Kit, key: string, text: string, name: Icon = 'check', hue: Hue = 'mint'): RenderElement {
  const { Box, Text } = glassUi(kit)
  return (
    <Box key={key} flexDirection="row" alignItems="center" columnGap={1}>
      {iconOf(kit, name, hue)}
      <Text dimColor wrap="wrap">
        {text}
      </Text>
    </Box>
  )
}
