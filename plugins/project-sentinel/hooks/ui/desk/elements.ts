/**
 * The element table as Claude Code 2.1.337 and later take it, for the parts only such an engine draws (`isGlass`).
 *
 * The declarations laid beside the plugin may be an older engine's, which know no named spacing, text sizes or fields of
 * several lines. These name what is used here and nothing else; the engine itself refuses a drawing with a prop it does
 * not know, and the tests draw every page on it.
 */

import type { BoxProps, ElementConstructor, InputProps, RenderElement, TextProps } from 'claude-code'

import type { Kit, Ui } from '../kit'
import type { Palette } from './finish'
import * as draw from './ink'
import type { Hue } from './ink'

type Space = number | 'xs' | 'sm' | 'md' | 'lg' | 'xl'
type Spacing = 'gap' | 'columnGap' | 'rowGap' | 'marginTop' | 'marginBottom' | 'marginLeft' | 'marginRight' | 'paddingX' | 'paddingY' | 'paddingTop' | 'paddingBottom' | 'paddingLeft' | 'paddingRight'

export type GlassBoxProps = Omit<BoxProps, Spacing> & { [K in Spacing]?: Space }
export type GlassTextProps = TextProps & { size?: 'caption' | 'footnote' | 'body' | 'heading' | 'title'; weight?: 'regular' | 'medium' | 'semibold' | 'bold'; tabular?: boolean; maxLines?: number }
export type GlassInputProps = InputProps & { rows?: number }

export type GlassUi = Omit<Ui, 'Box' | 'Text' | 'Input'> & {
  Box: ElementConstructor<GlassBoxProps>
  Text: ElementConstructor<GlassTextProps>
  Input?: ElementConstructor<GlassInputProps>
}

export const glassUi = (kit: Kit): GlassUi => kit.ui as unknown as GlassUi

/** Each finished table's own: the app's (finishUi). */
const hosts = new WeakMap<object, Ui>()

/**
 * The element table as the app has it, whatever the finish: for what the app sets on a ground of its own, in its own theme (the
 * status bar's cards), where the finish's ink could be dark on the app's dark ground. Under Sentinel Glass, the table itself.
 */
export const hostUi = (kit: Kit): GlassUi => (hosts.get(kit.ui) ?? kit.ui) as unknown as GlassUi

// ---------------------------------------------------------------------------
// Another finish's text and fills (finish.ts)

/** What a theme key a text names is under another finish: its ink, its secondary ink, or one of its hues. */
const TEXT_KEY: Record<string, 'ink' | 'sub' | Hue> = {
  text: 'ink',
  subtle: 'sub',
  inactive: 'sub',
  promptBorder: 'sub',
  success: 'mint',
  diffAdded: 'mint',
  diffAddedDimmed: 'mint',
  diffAddedWord: 'mint',
  warning: 'amber',
  error: 'red',
  diffRemoved: 'red',
  diffRemovedDimmed: 'red',
  diffRemovedWord: 'red',
  claude: 'coral',
  suggestion: 'sky',
  permission: 'sky',
  ide: 'sky',
  planMode: 'mint',
  autoAccept: 'purple',
  remember: 'purple',
  merged: 'purple',
  bashBorder: 'coral',
}

/** A color the drawing gave itself (a hex, an rgb, an oklch): kept as it is. */
const isRaw = (c: string): boolean => /^(#|rgb|hsl|oklch|oklab|lab|lch|color\(|transparent)/i.test(c)

const textColor = (p: Palette, color: unknown, isDim: boolean): string => {
  if (typeof color !== 'string' || color === '') return isDim ? p.sub : p.ink
  if (isRaw(color)) return color
  const k = TEXT_KEY[color] ?? 'ink'
  return k === 'ink' ? p.ink : k === 'sub' ? p.sub : p.hues[k]
}

/** A fill or a border a Box names by a theme key: a raised surface (a hover label's ground), or its rim. */
const boxColor = (p: Palette, color: unknown, kind: 'fill' | 'border'): unknown => {
  if (typeof color !== 'string' || color === '' || isRaw(color)) return color
  if (TEXT_KEY[color] !== undefined) return textColor(p, color, false)
  return kind === 'fill' ? p.tip.ground : p.tip.rim
}

type Props = Record<string, unknown> & { children?: unknown }

/** A native control: a picker (the app's button), a field of one line, or one of several (which takes the whole row). */
type Native = 'select' | 'line' | 'lines'

/** How a native control's place shrinks: a picker keeps its width, a field gives way to what shares its row. */
const shrinkOf = (kind: Native): Props => (kind === 'select' ? { flexShrink: 0 } : { flexShrink: 1, minWidth: 0 })

/**
 * The Box a native control stands in under another finish, placed as the app places the control itself, so nothing moves: in a
 * row the app centers a form or a button across it whatever the row says, and the ground does. In a column a field of several
 * lines grows across it, and the ground with it; a field of one line keeps its own width, then its button, so the ground is as
 * wide as those two (in a column that does not place its children itself) and never runs on empty to the column's edge. A
 * picker keeps its own width. It holds the ground's drawing (ink.ts controlGround), laid a little past its four edges
 * (`CONTROL_OUTSET`), and the control raised over it; no border (it would make it two pixels larger).
 */
export function groundOf(kind: Native, key: string, isRow: boolean, alignItems: unknown): Props {
  const across = isRow ? { alignSelf: 'center' } : kind !== 'lines' && alignItems === undefined ? { alignSelf: 'flex-start' } : {}
  return { key: `${key}-ground`, flexDirection: 'column', ...shrinkOf(kind), ...across }
}

/** CONTROL_OUTSET in the units a Box is placed in: lines of 20 pixels down, columns of 8.4 across (parts.tsx lines, cells). */
const OUTSET_DOWN = draw.CONTROL_OUTSET / 20
const OUTSET_ACROSS = draw.CONTROL_OUTSET / 8.4

/**
 * The element table under another finish than Sentinel Glass: the same elements, their colors resolved to the finish's own,
 * so a page drawn for the session's theme reads the same on a ground of the finish's. A text that names no color takes the
 * finish's ink (`dimColor` its secondary ink), except inside a text that names one, whose color it keeps, as it would
 * have; a theme key becomes the finish's color for it; a color the drawing made itself (ink.ts) is kept. A hover label's
 * ground (`userMessageBackgroundHover`) is the finish's raised surface. Sentinel Glass keeps the table as it is.
 *
 * A native control (a picker, a field) is the app's, drawn in the app's theme whatever the finish, with a face that lets what is
 * under it through, so under the app's light theme a dark finish would have its dark words on dark glass. The Box that holds
 * one sets it on a ground of its own (`groundOf`, ink.ts `controlGround`): the finish's sunken glass, rounded as the control is,
 * dark or light against the app's words. Its one addition to the tree, which changes no place or size.
 */
export function finishUi(ui: Ui, p: Palette): Ui {
  const rawText = ui.Text as unknown as (props: Props) => RenderElement
  const rawBox = ui.Box as unknown as (props: Props) => RenderElement
  const rawSvg = ui.Svg as unknown as ((props: Props) => RenderElement) | undefined
  // The native controls made in this drawing, and what each is; the Box that holds one grounds it.
  const natives = new WeakMap<object, { kind: Native; key: string }>()
  const native = (raw: unknown, kind: (props: Props) => Native) =>
    raw === undefined
      ? undefined
      : (props: Props): RenderElement => {
          const made = (raw as (props: Props) => RenderElement)(props)
          if (typeof made === 'object' && made !== null) natives.set(made, { kind: kind(props), key: String(props.key ?? 'control') })
          return made
        }
  const grounded = (child: unknown, isRow: boolean, alignItems: unknown): unknown => {
    if (Array.isArray(child)) return child.map(c => grounded(c, isRow, alignItems))
    const n = typeof child === 'object' && child !== null ? natives.get(child) : undefined
    if (n === undefined) return child
    // The drawing on the ground's four edges, then the control raised over it (an absolute Box first: parts.tsx layer, lift).
    const drawing =
      rawSvg === undefined
        ? null
        : rawBox({ position: 'absolute', top: -OUTSET_DOWN, left: -OUTSET_ACROSS, right: -OUTSET_ACROSS, bottom: -OUTSET_DOWN, flexDirection: 'row', alignItems: 'stretch', overflow: 'hidden', children: rawSvg({ source: draw.controlGround(), alt: '', width: 4096 }) })
    const raised = rawBox({ flexDirection: 'column', ...shrinkOf(n.kind), children: [rawBox({ position: 'absolute' }), child] })
    return rawBox({ ...groundOf(n.kind, n.key, isRow, alignItems), children: drawing === null ? [raised] : [drawing, raised] })
  }
  // Texts given the finish's ink only because they named nothing: inside a text with a color of its own they inherit it.
  const defaulted = new WeakMap<object, Props>()
  const inherit = (child: unknown): unknown => {
    if (Array.isArray(child)) return child.map(inherit)
    const own = typeof child === 'object' && child !== null ? defaulted.get(child) : undefined
    if (own === undefined) return child
    const { color: _color, ...rest } = own
    return rawText({ ...rest, children: inherit(rest.children) })
  }
  const Text = (props: Props): RenderElement => {
    const isDim = props.dimColor === true
    const isNamed = typeof props.color === 'string' && props.color !== ''
    const { dimColor: _dim, ...rest } = props
    const hover = props.hover as Props | undefined
    const next: Props = {
      ...rest,
      color: textColor(p, props.color, isDim),
      ...(typeof props.backgroundColor === 'string' ? { backgroundColor: boxColor(p, props.backgroundColor, 'fill') } : {}),
      ...(hover !== undefined && typeof hover === 'object' ? { hover: { ...hover, ...(hover.color === undefined ? {} : { color: textColor(p, hover.color, false) }) } } : {}),
      ...(isNamed || isDim ? { children: inherit(props.children) } : {}),
    }
    const made = rawText(next)
    if (!isNamed && !isDim && typeof made === 'object' && made !== null) defaulted.set(made, rest)
    return made
  }
  const Box = (props: Props): RenderElement => {
    const isTip = props.backgroundColor === 'userMessageBackgroundHover'
    const hover = props.hover as Props | undefined
    return rawBox({
      ...props,
      ...(props.children === undefined ? {} : { children: grounded(props.children, (props.flexDirection ?? 'row') === 'row', props.alignItems) }),
      ...(props.backgroundColor === undefined ? {} : { backgroundColor: boxColor(p, props.backgroundColor, 'fill') }),
      ...(props.borderColor === undefined ? {} : { borderColor: isTip ? p.tip.rim : boxColor(p, props.borderColor, 'border') }),
      ...(hover !== undefined && typeof hover === 'object'
        ? { hover: { ...hover, ...(hover.backgroundColor === undefined ? {} : { backgroundColor: boxColor(p, hover.backgroundColor, 'fill') }), ...(hover.borderColor === undefined ? {} : { borderColor: boxColor(p, hover.borderColor, 'border') }) } }
        : {}),
    })
  }
  const Select = native(ui.Select, () => 'select')
  const Input = native(ui.Input, props => (typeof props.rows === 'number' && props.rows >= 2 ? 'lines' : 'line'))
  const finished: Ui = {
    ...ui,
    Text: Text as unknown as Ui['Text'],
    Box: Box as unknown as Ui['Box'],
    ...(Select === undefined ? {} : { Select: Select as unknown as Ui['Select'] }),
    ...(Input === undefined ? {} : { Input: Input as unknown as Ui['Input'] }),
  }
  hosts.set(finished, ui)
  return finished
}
