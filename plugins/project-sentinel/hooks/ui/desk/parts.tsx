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
import { cardKey, clip, markKey } from '../primitives'
import { G, toneProps } from '../theme'
import * as draw from './ink'
import type { Hue, Icon } from './ink'
import { glassUi } from './elements'
import { palette } from './finish'
import { hang } from './tips'

/** Whether this surface draws the glass: an engine that does not know a prop refuses the whole drawing, so never a guess. */
export const isGlass = (kit: Kit): boolean => kit.surface === 'desktop' && kit.caps?.card === true && kit.ui.Svg !== undefined

type Child = RenderElement | null | false | undefined
const present = (list: readonly Child[]): RenderElement[] => list.filter((c): c is RenderElement => c !== null && c !== false && c !== undefined)

// ---------------------------------------------------------------------------
// Layers

/**
 * A drawing on all four edges of the `Box` it is put in, whatever that one's size: a row stretches an image's height, and
 * the app limits its width to its box's. It comes first in its Box; what is to be read sits beside it, `raised`. `alt`: what a
 * reader is told, for one that says something.
 */
export function layer(kit: Kit, source: string, isHoverOnly = false, alt = ''): RenderElement {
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
      {Svg === undefined ? null : <Svg source={source} alt={alt} width={4096} />}
    </Box>
  )
}

/** An empty absolute Box: the app positions the Box that holds one, and what is positioned paints above a layer before it. */
export function lift(kit: Kit): RenderElement {
  const { Box } = glassUi(kit)
  return <Box position="absolute" />
}

/** A line and a column of the app's text, in pixels: what a Box counts its size in (measured in its own pane). */
const LINE_PX = 20
const CELL_PX = 8.4
/** So many pixels in lines or columns, never a hair short. */
export const lines = (px: number): number => Math.ceil((px / LINE_PX) * 1000) / 1000
const cells = (px: number): number => Math.ceil((px / CELL_PX) * 1000) / 1000

/*
 * Every drawing in the flow sits alone in a Box that is as large without it. At each redraw, so at each row scrolled, the app
 * takes the pictures out of the page on show to use them in the next one, then swaps the two; while a control of the panel has
 * the focus, the swap blurs it, and whatever in the app measures the page at that moment finds it without its pictures. Were it
 * shorter then, the browser would set the scroll back to that shorter page's end: the wheel that pulled back (docs/dev/LEDGER-2.0.md).
 */

/** A drawing of a fixed size in the flow. */
export function art(kit: Kit, source: string, width: number, height: number, alt = ''): RenderElement | null {
  const { Box, Svg } = glassUi(kit)
  return Svg === undefined ? null : (
    <Box flexShrink={0} minWidth={cells(width)} minHeight={lines(height)}>
      <Svg source={source} alt={alt} width={width} height={height} />
    </Box>
  )
}

/** A drawing as wide as its place and `height` pixels tall. */
export function span(kit: Kit, source: string, height: number, alt: string): RenderElement | null {
  const { Box, Svg } = glassUi(kit)
  return Svg === undefined ? null : (
    <Box flexDirection="column" minHeight={lines(height)}>
      <Svg source={source} alt={alt} height={height} />
    </Box>
  )
}

export const iconOf = (kit: Kit, name: Icon, hue: Hue | 'text' | 'onPrimary', size = 18): RenderElement | null => art(kit, draw.icon(name, hue, size), size, size)

/** Round, and no wider than it says: the app pads a Box with a border unless it is told not to. */
const RING = { borderStyle: 'round', paddingX: 0, paddingY: 0 } as const

/** A state's light: lit and haloed while it holds, hollow while it does not; breathing where the state is under way. */
export function lamp(kit: Kit, hue: Hue, isOn: boolean, isPulsing = false): RenderElement | null {
  if (isOn && isPulsing) return art(kit, draw.breath(hue), 12, 20)
  const { Box } = glassUi(kit)
  return isOn ? (
    <Box flexShrink={0} width={1.4} height={0.6} flexDirection="column" alignItems="center" justifyContent="center" {...RING} borderColor="#00000000" backgroundColor={draw.flat(hue, 0.28)}>
      <Box width={0.8} height={0.32} {...RING} borderColor={draw.flat(hue, 1)} backgroundColor={draw.flat(hue, 1)} />
    </Box>
  ) : (
    <Box flexShrink={0} width={1.4} flexDirection="column" alignItems="center">
      <Box width={0.9} height={0.37} {...RING} borderColor={draw.flat('steel', 0.8)} />
    </Box>
  )
}

// ---------------------------------------------------------------------------
// Help: behind a mark, on hover and by a press

const helpId = (key: string): string => `help:${key}`
export const isHelpOpen = (kit: Kit, key: string): boolean => kit.openPicker === helpId(key)

/** The mark: its text shows while the pointer rests on it, wherever there is room for it (desk/tips.tsx), and a press opens it in place (`helpText`). */
export function helpMark(kit: Kit, key: string, about: string, text: string, side: 'left' | 'right' = 'right'): RenderElement {
  const { Box, Text, Button } = glassUi(kit)
  const isOpen = isHelpOpen(kit, key)
  const tip = isOpen ? null : hang(kit, { at: `help-at-${key}`, text, side, isName: false })
  return (
    <Box key={`help-at-${key}`} flexShrink={0} {...tip?.props}>
      <Button key={markKey(key)} label={`${isOpen ? 'Close the help on' : 'About'} ${about}`} plain onPress={() => kit.actions.togglePicker(helpId(key))}>
        <Box>
          <Text size="heading" {...(isOpen ? { color: draw.flat('sky', 1) } : { dimColor: true })}>
            ⓘ
          </Text>
        </Box>
      </Button>
      {tip?.element ?? null}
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

/** Two stacks of cards beside each other, or one in `stacked`'s order where the page is narrow. */
export function split(kit: Kit, key: string, left: (k: Kit) => readonly Child[], right: (k: Kit) => readonly Child[], stacked: (k: Kit) => readonly Child[]): RenderElement {
  const { Box } = glassUi(kit)
  if (kit.columns < 92) {
    return (
      <Box key={key} flexDirection="column" gap="sm">
        {present(stacked(kit))}
      </Box>
    )
  }
  const half: Kit = { ...kit, columns: Math.floor((kit.columns - 2) / 2) }
  return (
    <Box key={key} flexDirection="row" alignItems="flex-start" gap="sm">
      <Box flexDirection="column" width="50%" flexShrink={1} minWidth={0} gap="sm">
        {present(left(half))}
      </Box>
      <Box flexDirection="column" width="50%" flexShrink={1} minWidth={0} gap="sm">
        {present(right(half))}
      </Box>
    </Box>
  )
}

/**
 * Something that needs the person, in its tone's glass: what it is, the facts, the ways on. The likeliest is lit in the
 * notice's own hue, and coral only where `isLoud` (one thing on a page is).
 */
export function notice(
  kit: Kit,
  input: { key: string; tone: Tone; title: string; text?: string; icon?: Icon; actions?: readonly { key: string; label: string; onPress: () => void; isPrimary?: boolean }[] },
  isLoud = false,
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
          {input.actions === undefined || input.actions.length === 0 ? null : actions(kit, `callout-${input.key}-acts`, input.actions.map(a => ({ ...a, kind: a.isPrimary !== true ? ('glass' as const) : isLoud ? ('primary' as const) : ('chosen' as const), hue: a.isPrimary === true && !isLoud ? hue : undefined })))}
        </Box>
      </Box>
    </Box>
  )
}

// ---------------------------------------------------------------------------
// Pressing

export type Action = { key: string; label: string; icon?: Icon; onPress: () => void; kind?: 'primary' | 'glass' | 'chosen'; hue?: Hue; isHidden?: boolean; /** `small`: as low as the app's own pop-up, for the right edge of a row. */ size?: 'small' }

/** The see-through face of a quiet button or a pill: what a `Box` can draw by itself, so it needs no layer. */
export const face = (hue: Hue, fill: number, line: number): { borderStyle: string; borderColor: string; backgroundColor: string } => ({ borderStyle: 'round', borderColor: draw.flat(hue, line), backgroundColor: draw.flat(hue, fill) })

/** A button with a face of its own: coral for the one loud action, quiet glass, or a hue where it is the likely one. */
export function action(kit: Kit, a: Action): RenderElement {
  const { Box, Text, Button } = glassUi(kit)
  const kind = a.kind ?? 'glass'
  const words = (look: object): RenderElement => (
    <Button key={a.key} label={a.label} plain onPress={a.onPress}>
      <Box flexDirection="row" alignItems="center" columnGap={1} paddingX={a.size === 'small' ? 'sm' : 'md'} paddingY={a.size === 'small' ? 0.4 : 'xs'} {...look}>
        {a.icon === undefined ? null : iconOf(kit, a.icon, kind === 'primary' ? 'onPrimary' : (a.hue ?? 'text'), 16)}
        <Text weight="medium" wrap="truncate-end" {...(a.size === 'small' ? { size: 'footnote' as const } : {})} {...(kind === 'primary' ? { color: draw.onPrimary() } : {})}>
          {a.label}
        </Text>
      </Box>
    </Button>
  )
  if (kind !== 'primary') {
    return (
      <Box key={`act-${a.key}`} flexShrink={0}>
        {words(kind === 'chosen' ? face(a.hue ?? 'steel', 0.26, 0.6) : face('steel', 0.14, 0.26))}
      </Box>
    )
  }
  return (
    <Box key={`act-${a.key}`} flexShrink={0} flexDirection="column">
      {layer(kit, draw.loudFace())}
      <Box flexDirection="column">
        {lift(kit)}
        {words({ borderStyle: 'round', borderColor: '#00000000' })}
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

type IconAction = { key: string; label: string; icon: Icon; onPress: () => void; hue?: Hue; isHidden?: boolean }

/** A small button that is its icon alone, the icon under it (`iconActions`): its name shows while the pointer is on it, and a reader is told it. */
function iconAction(kit: Kit, a: IconAction): RenderElement {
  const { Box, Text, Button } = glassUi(kit)
  const tip = hang(kit, { at: `act-${a.key}`, text: a.label, side: 'right', isName: true })
  return (
    <Box key={`act-${a.key}`} flexShrink={0} {...tip.props}>
      <Button key={a.key} label={a.label} plain onPress={a.onPress}>
        {/* Something must be in it, and white space is nothing: a Button that holds nothing shows its label instead. */}
        <Box width={3.4} height={1.4}>
          <Text color="#00000000">·</Text>
        </Box>
      </Button>
      {tip.element}
    </Box>
  )
}

/** Small buttons side by side, their icons one drawing under them all. */
export function iconActions(kit: Kit, key: string, list: readonly IconAction[]): RenderElement | null {
  const { Box } = glassUi(kit)
  const shown = list.filter(a => a.isHidden !== true)
  return shown.length === 0 ? null : (
    <Box key={key} flexDirection="row" alignItems="center" flexShrink={0}>
      {layer(kit, draw.strip(shown.map(a => `${a.icon}:${a.hue ?? 'steel'}`).join(',')))}
      {shown.map(a => iconAction(kit, a))}
    </Box>
  )
}

/** "Open ›" at a card's right. */
export function more(kit: Kit, input: { key: string; label: string; onPress: () => void }): RenderElement {
  const { Box, Text, Button } = glassUi(kit)
  return (
    <Box flexShrink={0}>
      <Button key={input.key} label={input.label} plain onPress={input.onPress}>
        <Box>
          <Text size="footnote" dimColor>
            {`${input.label} ${G.chevron}`}
          </Text>
        </Box>
      </Button>
    </Box>
  )
}

/** Below this a row's arrow leaves its place to the words. */
const ARROW_FROM = 36

/** A line of a card that leads somewhere: the whole of it is the control. `lamp`: lit while what it names is on. */
export function leadRow(kit: Kit, input: { key: string; label: string; value: string; tone?: Tone; lamp?: { hue: Hue; isOn: boolean }; icon?: { name: Icon; hue: Hue }; detail?: string; onPress: () => void }): RenderElement {
  const { Box, Text, Button } = glassUi(kit)
  return (
    <Box key={`row-${input.key}`} flexDirection="column">
      <Button key={input.key} label={`${input.label}: ${input.value}${input.detail === undefined ? '' : `. ${input.detail}`}`} plain onPress={input.onPress}>
        <Box flexDirection="row" alignItems="center" columnGap={1} paddingY="xs">
          {input.lamp === undefined ? null : lamp(kit, input.lamp.hue, input.lamp.isOn)}
          {input.icon === undefined ? null : iconOf(kit, input.icon.name, input.icon.hue)}
          {/* The name stays whole beside a long value; with a line under it, it may be cut as that line is. */}
          <Box flexDirection="column" flexGrow={1} flexShrink={input.detail === undefined && input.label.length <= 20 ? 0 : 1} {...(input.detail === undefined && input.label.length <= 20 ? {} : clip(kit))}>
            <Text wrap="truncate-end">{input.label}</Text>
            {input.detail === undefined ? null : (
              <Text size="footnote" dimColor wrap="truncate-end">
                {input.detail}
              </Text>
            )}
          </Box>
          {input.value === '' ? null : (
            <Box flexShrink={1} {...clip(kit)}>
              <Text {...toneProps(input.tone ?? 'muted')} wrap="truncate-end">
                {input.value}
              </Text>
            </Box>
          )}
          {kit.columns < ARROW_FROM ? null : <Text dimColor>{G.chevron}</Text>}
        </Box>
      </Button>
    </Box>
  )
}

/** One pixel of a line of twenty. */
const HAIRLINE = 0.05

/** Rows with a hairline between them. */
export function ruled(kit: Kit, key: string, list: readonly Child[]): RenderElement {
  const { Box } = glassUi(kit)
  const shown = present(list)
  return (
    <Box key={key} flexDirection="column">
      {shown.flatMap((r, i) => (i === 0 ? [r] : [<Box height={HAIRLINE} backgroundColor={draw.flat('steel', 0.2)} />, r]))}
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

/** A choice with its name before it, as the app's own popup (in Sentinel Glass) or the finish's own picker, its help behind a mark. */
export function choice(kit: Kit, input: { key: string; label: string; value: string; options: readonly { value: string; label: string }[]; help?: Help; onSelect: (value: string) => void }): RenderElement {
  const { Box, Text, Select } = glassUi(kit)
  const own = palette() === null ? null : finishPicker(kit, input)
  return (
    <Box key={`row-${input.key}`} flexDirection="column" gap="xs">
      <Box flexDirection="row" alignItems="center" columnGap={1}>
        <Box flexGrow={1} flexShrink={1} flexDirection="row" alignItems="center" columnGap={1} minWidth={0}>
          <Text wrap="wrap">{input.label}</Text>
          {input.help === undefined ? null : helpMark(kit, input.key, input.help.about, input.help.text, 'left')}
        </Box>
        {own !== null ? own.element : Select === undefined ? <Text>{input.options.find(o => o.value === input.value)?.label ?? input.value}</Text> : <Select key={input.key} options={input.options.map(o => ({ value: o.value, label: o.label }))} value={input.value} onSelect={value => input.onSelect(value)} />}
      </Box>
      {input.help === undefined ? null : helpText(kit, input.key, input.help.text)}
      {own?.below ?? null}
    </Box>
  )
}

/** Where a picker's face is found among the drawing: its Button's own key with this after it (tests/themes.test.ts). */
export const PICKER_FACE = '-picker'

/**
 * A choice of several under another finish than Sentinel Glass. The app draws its own picker in its own theme, whatever the
 * finish, with words of its own color: a dark pill on light glass, or the other way round, which no ground under it can make
 * the finish's. So under the four finishes the picker is drawn here, in the finish's glass: what is chosen and a chevron on a
 * quiet face, as large as the app's (28 pixels); a press opens the options under its row, in place, as the terminal does, and
 * a pick closes them. It keeps the picker's key; each option is `${key}:${value}`. Sentinel Glass keeps the app's own.
 */
export function finishPicker(kit: Kit, input: { key: string; value: string; options: readonly { value: string; label: string; hint?: string }[]; onSelect: (value: string) => void }): { element: RenderElement; width: number; below: RenderElement | null } {
  const { Box, Text, Button } = glassUi(kit)
  const current = input.options.find(o => o.value === input.value) ?? input.options[0]
  const shown = current?.label ?? input.value
  const isOpen = kit.openPicker === input.key
  const element = (
    <Button key={input.key} label={isOpen ? `${shown}: close the choices` : `${shown}: choose`} plain onPress={() => kit.actions.togglePicker(input.key)}>
      <Box key={`${input.key}${PICKER_FACE}`} flexDirection="row" alignItems="center" columnGap={1} paddingX="md" paddingY={0.3} {...(isOpen ? face('accent', 0.22, 0.6) : face('steel', 0.1, 0.26))}>
        <Text wrap="truncate-end">{shown}</Text>
        <Text dimColor>{isOpen ? G.up : G.down}</Text>
      </Box>
    </Button>
  )
  const below = !isOpen ? null : (
    <Box key={`${input.key}-options`} flexDirection="column">
      {layer(kit, draw.well())}
      <Box flexDirection="column" paddingX="sm" paddingY="xs">
        {lift(kit)}
        {input.options.map(o => {
          const isChosen = o.value === input.value
          return (
            <Button
              key={`${input.key}:${o.value}`}
              label={isChosen ? `${o.label}, chosen` : o.label}
              plain
              onPress={() => {
                kit.actions.togglePicker(null)
                if (!isChosen) input.onSelect(o.value)
              }}
            >
              <Box flexDirection="row" alignItems="center" columnGap={1} paddingX="xs" paddingY={0.3}>
                <Text {...(isChosen ? { color: draw.flat('accent', 1) } : { dimColor: true })}>{isChosen ? G.dot : G.ring}</Text>
                <Box flexShrink={0}>
                  <Text weight={isChosen ? 'semibold' : 'regular'}>{o.label}</Text>
                </Box>
                {o.hint === undefined ? null : (
                  <Box flexShrink={1} {...clip(kit)}>
                    <Text size="footnote" dimColor wrap="truncate-end">
                      {o.hint}
                    </Text>
                  </Box>
                )}
              </Box>
            </Button>
          )
        })}
      </Box>
    </Box>
  )
  return { element, width: Math.min(18, shown.length + 4), below }
}

// ---------------------------------------------------------------------------
// Figures

/** A state in a pill: its light, and its word. */
export function pill(kit: Kit, text: string, hue: Hue, light?: { isOn: boolean; isPulsing: boolean }): RenderElement {
  const { Box, Text } = glassUi(kit)
  return (
    <Box flexShrink={0} flexDirection="row" alignItems="center" columnGap={1} paddingX="sm" paddingY={0} {...face(hue, 0.2, 0.5)}>
      {light === undefined ? null : lamp(kit, hue, light.isOn, light.isPulsing)}
      <Text size="footnote" weight="medium">
        {text}
      </Text>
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
  const tip = hang(kit, { at: `tile-${t.key}`, text: t.about, side: 'left', isName: false })
  return (
    <Box key={`tile-${t.key}`} flexDirection="column" width={width} flexShrink={1} minWidth={0} {...tip.props}>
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
      {tip.element}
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

/** A card as tall as its neighbors with nothing in it: that is said in its middle, with a sign, never as a line at its top. */
export function allClear(kit: Kit, key: string, title: string, text: string, sign: Icon = 'security', hue: Hue = 'mint'): RenderElement {
  const { Box, Text } = glassUi(kit)
  return (
    <Box key={key} flexDirection="column" flexGrow={1} alignItems="center" justifyContent="center" paddingY="sm">
      {art(kit, draw.clearSign(hue, sign), 96, 76)}
      <Text weight="semibold">{title}</Text>
      <Text size="footnote" dimColor wrap="wrap">
        {text}
      </Text>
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
