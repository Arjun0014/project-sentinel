/**
 * Hover labels on Claude Desktop, each where it can be read: over what it tells about where there is room, under it where
 * there is not, and always inside both edges of the panel.
 *
 * Two rules of the app make that more than an offset. The pane cuts off what leaves it, so a label has to know which lines
 * are in view (the app says) and where its mark stands (it does not: desk/measure.ts works it out). And what comes later in a
 * drawing paints over what came before: a label beside its mark is covered by the next card it reaches, below it or at its
 * side. So all of them lie in one layer drawn after the whole page, over everything, each opened with its mark by a hover group.
 *
 * A label never takes room: it is out of the flow, and it never reaches past the page's end, which would make the page longer.
 */

import type { RenderElement } from 'claude-code'

import type { Kit } from '../kit'
import { glassUi } from './elements'
import * as draw from './ink'
import { CELL, LINE, type Rect, measure, textAt } from './measure'

/** One label: the keyed Box it tells about, its words, the side it lines up with. `isName`: one short line, as under an icon. `title`: a line over the words, for a thing with facts of its own. */
export type Tip = { at: string; title?: string; text: string; side: 'left' | 'right'; isName: boolean }
/** Where a label goes, in pixels on the page; `lines`, where only so many fit. */
export type TipPlace = { isBelow: boolean; left: number; top: number; width: number; height: number; lines: number | null }
/** The labels a page asked for while it was drawn, by the keyed Box each tells about. */
export type TipBook = Map<string, Tip>

/** Clear of the window's edges: the app counts its place in whole lines, so it may stand half a line off. */
const EDGE = 12
/** Clear of the panel's sides. */
const SIDE = 8
/** Between a label and what it tells about. */
const APART = 8
const WIDEST = 42 * CELL
const PAD = { words: { across: 24 + 2, down: 16 + 2 }, name: { across: 16 + 2, down: 2 } }

/**
 * The ground of a text over the page: the app's own raised surface, which nothing shows through and which follows its theme.
 * A page holds dozens of these, none of them showing: a picture each would cost the app a reading of it at every redraw.
 */
const GROUND = { borderStyle: 'round', borderColor: draw.flat('steel', 0.45), backgroundColor: 'userMessageBackgroundHover' } as const

const up = (px: number, unit: number): number => Math.round((px / unit) * 100) / 100
const groupOf = (at: string): string => `tip-${at}`.slice(0, 64)
/** A mark's part in its group: the app leaves out a member that a hover would not change at all, so it gets a ground nobody sees. */
const member = (at: string): { scope: string; backgroundColor: string } => ({ scope: groupOf(at), backgroundColor: '#00000000' })

const titleLines = (tip: Tip): number => (tip.title === undefined ? 0 : 1)

/** A label's size at a width it may take. */
function sizeAt(tip: Tip, widest: number): { width: number; height: number; lines: number } {
  const pad = tip.isName ? PAD.name : PAD.words
  const text = textAt(tip.text, 'footnote', widest - pad.across)
  // A hair wider than its words, whose widths are worked out; a title's are bolder.
  const title = tip.title === undefined ? 0 : textAt(tip.title, 'footnote', 4000).widest * 1.024
  const width = Math.min(widest, Math.ceil(Math.max(text.widest, title) * 1.02) + pad.across + 2)
  return { width, height: ((tip.isName ? 1 : text.lines) + titleLines(tip)) * 17 + pad.down, lines: text.lines }
}

/**
 * Where a label goes: over its mark if it fits there, else under it, else on the roomier side, as wide as the panel lets it and
 * cut to the lines there are (a press on a mark opens the whole text in the page). `window`: what of the page is in view.
 */
export function placeOf(tip: Tip, mark: Rect, window: { top: number; bottom: number }, page: { width: number; height: number }): TipPlace {
  const over = mark.y - APART - (window.top + EDGE)
  const under = Math.min(window.bottom - EDGE, page.height - 2) - (mark.y + mark.height + APART)
  const room = page.width - 2 * SIDE
  let size = sizeAt(tip, Math.min(WIDEST, room))
  let isBelow = size.height > over && size.height <= under
  let lines: number | null = null
  if (size.height > over && size.height > under) {
    isBelow = under > over
    const most = Math.max(over, under)
    size = sizeAt(tip, room)
    if (size.height > most) {
      lines = Math.max(1, Math.floor((most - PAD.words.down) / 17) - titleLines(tip))
      size = { ...size, height: (lines + titleLines(tip)) * 17 + PAD.words.down }
    }
  }
  const wanted = tip.side === 'right' ? mark.x + mark.width - size.width : mark.x
  const left = Math.max(SIDE, Math.min(page.width - SIDE - size.width, wanted))
  return { isBelow, left, top: isBelow ? mark.y + mark.height + APART : mark.y - APART - size.height, width: size.width, height: size.height, lines }
}

/** A label's face, wherever it lies. */
function body(kit: Kit, tip: Tip, lines: number | null): RenderElement {
  const { Box, Text } = glassUi(kit)
  const words = (
    <Text size="footnote" wrap={tip.isName ? 'truncate-end' : 'wrap'} {...(lines === null ? {} : { maxLines: lines })}>
      {tip.text}
    </Text>
  )
  return tip.title === undefined ? (
    words
  ) : (
    <Box flexDirection="column" flexGrow={1} minWidth={0}>
      <Text size="footnote" weight="semibold" wrap="truncate-end">
        {tip.title}
      </Text>
      {words}
    </Box>
  )
}
const paddings = (tip: Tip): object => (tip.isName ? { paddingX: 'sm', paddingY: 0 } : { paddingX: 'md', paddingY: 'sm' })

/**
 * A label for the keyed Box `tip.at`: `props` go on that Box, `element` is its last child. On a page the Box only joins the group
 * that opens it, and the label is in the page's last layer; elsewhere (the minimized panel) it hangs over its Box.
 */
export function hang(kit: Kit, tip: Tip): { props: { hover?: ReturnType<typeof member> }; element: RenderElement } {
  const { Box } = glassUi(kit)
  if (kit.tips !== undefined) {
    kit.tips.set(tip.at, tip)
    // Empty and out of the flow: the app positions a Box that holds one, so an icon's button stays over the picture under it.
    return { props: { hover: member(tip.at) }, element: <Box position="absolute" /> }
  }
  return {
    props: {},
    element: (
      <Box position="absolute" display="none" hover={{ display: 'flex' }} bottom={1} {...(tip.side === 'right' ? { right: 0 } : { left: 0 })} {...(tip.isName ? {} : { width: Math.min(42, Math.max(24, kit.columns - 6)) })} marginBottom="xs" {...paddings(tip)} {...GROUND}>
        {body(kit, tip, null)}
      </Box>
    ),
  }
}

/**
 * A page with its hover labels in view. `draw` makes the page for a Kit, and its labels ask for themselves meanwhile (`hang`);
 * where they go is worked out from what it made, for the lines in view now: the app asks for the page again at each row scrolled.
 */
export function withTips(kit: Kit, input: { top: number; rows: number; draw: (kit: Kit) => RenderElement }): RenderElement {
  const { Box } = glassUi(kit)
  const asked: TipBook = new Map()
  const tree = input.draw({ ...kit, tips: asked })
  if (asked.size === 0) return tree
  const width = (kit.columns + 0.4) * CELL
  const page = measure(tree, width)
  const window = input.rows > 0 ? { top: input.top * LINE, bottom: (input.top + input.rows) * LINE } : { top: 0, bottom: page.height }
  const size = { width, height: Math.max(page.height, window.bottom) }
  const labels = [...asked.values()].flatMap(tip => {
    const mark = page.rects.get(tip.at)
    if (mark === undefined) return []
    const place = placeOf(tip, mark, window, size)
    return [
      <Box
        key={`tip-${tip.at}`}
        position="absolute"
        display="none"
        hover={{ display: 'flex', scope: groupOf(tip.at) }}
        top={up(place.top, LINE)}
        {...(tip.side === 'right' ? { right: up(width - place.left - place.width, CELL) } : { left: up(place.left, CELL) })}
        width={up(place.width, CELL)}
        {...paddings(tip)}
        {...GROUND}
      >
        {body(kit, tip, place.lines)}
      </Box>,
    ]
  })
  return appended(
    tree,
    <Box key="tips" position="absolute" top={0} left={0} right={0}>
      {labels}
    </Box>,
  )
}

/** The page with one more child at its end. A drawing is plain data, and frozen. */
const appended = (tree: RenderElement, child: RenderElement): RenderElement => {
  const t = tree as unknown as { children?: readonly unknown[] }
  return { ...(tree as object), children: [...(t.children ?? []), child] } as unknown as RenderElement
}
