/**
 * What the pages of Claude Desktop's own look are led by (docs/DESIGN.md "Desktop: Sentinel Glass"): one wide card that answers
 * the page's question at a glance, its section's sign in lines of light at its right; and a path, for what happened or will
 * happen in order.
 */

import type { RenderElement } from 'claude-code'

import type { TabId, Tone } from '../../../types'
import type { Kit } from '../kit'
import { cardKey } from '../primitives'
import { toneProps } from '../theme'
import { glassUi } from './elements'
import * as figures from './figures'
import * as draw from './ink'
import type { Hue } from './ink'
import { type Help, art, helpMark, helpText, layer, lift } from './parts'
import { bead, inHue } from './shared'

type Child = RenderElement | null | false | undefined
const present = (list: readonly Child[]): RenderElement[] => list.filter((c): c is RenderElement => c !== null && c !== false && c !== undefined)

/** Pixels to a column, about: what a figure takes from the words beside it. */
const PX = 8.4
/** From this wide the figure stands beside the words; below it, under them or not at all. */
const BESIDE = 48
/** From this wide the words keep to their part, so the section's sign has room at the right. */
const SPREAD = 90

export type Lead = {
  key: string
  section: Exclude<TabId, 'dashboard'>
  hue: Hue
  /** A dial or a ring, `px` pixels across, before the words. */
  figure?: { element: Child; px: number }
  /** The state's pill, and what stands on its line. */
  head?: (k: Kit) => readonly Child[]
  title: string
  /** Its words under the title: what it means, then quiet facts. */
  text?: string | null
  textTone?: Tone
  meta?: string | null
  help?: Help
  /** At the right of the words where there is room (`SPREAD`), under them otherwise: a chart, the choice the page turns on. */
  side?: { width: number; rows: (k: Kit, isBeside: boolean) => readonly Child[] }
  /** Across the card, under all of it. */
  rows?: (k: Kit) => readonly Child[]
}

/** The card a page begins with. */
export function lead(kit: Kit, input: Lead): RenderElement {
  const { Box, Text } = glassUi(kit)
  // Its section's own hue is the finish's accent under another finish, as the page's is (shell.tsx); a state's hue is kept.
  const hue = input.hue === draw.SECTION_HUE[input.section] ? draw.chrome(input.hue, true) : input.hue
  const k: Kit = inHue({ ...kit, columns: Math.max(16, kit.columns - 7) }, hue)
  const isBeside = input.side !== undefined && kit.columns >= SPREAD
  const hasFigure = input.figure !== undefined && input.figure.element !== null && kit.columns >= BESIDE
  const figured = hasFigure ? Math.ceil(input.figure!.px / PX) + 3 : 0
  const worded: Kit = { ...k, columns: Math.max(16, (isBeside ? Math.floor(k.columns * (1 - input.side!.width / 100)) : k.columns) - figured) }
  // The light is gone before the words begin; beside a chart it would cross it, so there it stays at the edge.
  const clear = isBeside ? 0.72 : kit.columns >= SPREAD ? 0.5 : 0.6
  return (
    <Box key={cardKey(input.key)} flexDirection="column">
      {layer(kit, figures.leadGlass(input.section, hue, clear, input.side !== undefined ? 0 : input.rows === undefined ? 1 : 0.72))}
      <Box flexDirection="column" paddingX="xl" paddingY="lg" gap="sm">
        {lift(kit)}
        <Box flexDirection="row" alignItems="center" gap="md">
          {hasFigure ? <Box flexShrink={0}>{input.figure!.element}</Box> : null}
          <Box flexDirection="column" flexGrow={1} flexShrink={1} minWidth={0} gap="xs">
            {input.head === undefined ? null : (
              <Box flexDirection="row" flexWrap="wrap" alignItems="center" columnGap={1.5}>
                {present(input.head(worded))}
              </Box>
            )}
            <Box flexDirection="row" alignItems="center" columnGap={1}>
              <Box flexShrink={1} minWidth={0}>
                <Text size="title" weight="bold" maxLines={2}>
                  {input.title}
                </Text>
              </Box>
              {input.help === undefined ? null : helpMark(worded, input.key, input.help.about, input.help.text, 'left')}
            </Box>
            {input.text === undefined || input.text === null || input.text === '' ? null : (
              <Text {...toneProps(input.textTone ?? 'normal')} wrap="wrap">
                {input.text}
              </Text>
            )}
            {input.meta === undefined || input.meta === null || input.meta === '' ? null : (
              <Text size="footnote" dimColor wrap="wrap">
                {input.meta}
              </Text>
            )}
          </Box>
          {isBeside ? (
            <Box flexDirection="column" width={`${input.side!.width}%`} flexShrink={0} gap="xs">
              {present(input.side!.rows({ ...k, columns: Math.floor((k.columns * input.side!.width) / 100) }, true))}
            </Box>
          ) : null}
        </Box>
        {input.help === undefined ? null : helpText(k, input.key, input.help.text)}
        {input.side === undefined || isBeside ? null : present(input.side.rows(k, false))}
        {input.rows === undefined ? null : present(input.rows(k))}
      </Box>
    </Box>
  )
}

/** The dial of how full the context is, as a figure of a lead. */
export const contextDial = (kit: Kit, input: { share: number; mark: number; value: string; sub: string; tone: Tone; px: number }): Child => art(kit, draw.dial(input.share, input.mark, input.value, input.sub, input.tone, input.px), input.px, input.px, `Context ${input.value}, ${input.sub}`)

/** A ring of what is left, or how far something is. */
export const ringOf = (kit: Kit, input: { share: number; mark?: number; value: string; sub: string; hue: Hue; to?: Hue; px: number; alt: string }): Child => art(kit, figures.count(input.share, input.mark ?? 0, input.value, input.sub, input.hue, input.to ?? input.hue, input.px), input.px, input.px, input.alt)

// ---------------------------------------------------------------------------
// A path

export type PathStop = {
  key: string
  glyph: string
  tone: Tone
  /** Where the work is now: its words stand in a light of their own. */
  isLit?: boolean
  isQuiet?: boolean
  /** Whether the line on to the next one is behind the work. */
  isPast?: boolean
  content: Child | readonly Child[]
}

/** Stops one under another, joined by a line: milestones, checkpoints, what happened. */
export function path(kit: Kit, key: string, stops: readonly PathStop[]): RenderElement {
  const { Box } = glassUi(kit)
  const tie = (isPast: boolean, look: object): RenderElement => <Box width={0.14} {...look} backgroundColor={isPast ? draw.flat('mint', 0.5) : draw.flat('steel', 0.3)} />
  return (
    <Box key={key} flexDirection="column">
      {stops.map((s, i) => {
        const isLast = i === stops.length - 1
        const hue = draw.TONE_HUE[s.tone]
        return (
          <Box key={`${key}-${s.key}`} flexDirection="row" columnGap={1.2} alignItems="stretch">
            <Box width={2.4} flexShrink={0} flexDirection="column" alignItems="center">
              {s.isLit === true ? tie(i > 0 && stops[i - 1]!.isPast === true, i === 0 ? { height: 0.35, backgroundColor: '#00000000' } : { height: 0.35 }) : null}
              {bead(kit, s.glyph, s.tone, s.isQuiet)}
              {isLast ? null : tie(s.isPast === true, { flexGrow: 1, minHeight: 0.4 })}
            </Box>
            <Box flexDirection="column" flexGrow={1} flexShrink={1} minWidth={0} {...(isLast ? {} : { paddingBottom: s.isLit === true ? 'xs' : 0.8 })}>
              {s.isLit === true ? (
                <Box flexDirection="column" borderStyle="round" borderColor={draw.flat(hue, 0.4)} backgroundColor={draw.flat(hue, 0.12)} paddingX="sm" paddingY={0.6}>
                  {Array.isArray(s.content) ? present(s.content) : s.content}
                </Box>
              ) : Array.isArray(s.content) ? (
                present(s.content)
              ) : (
                (s.content as RenderElement)
              )}
            </Box>
          </Box>
        )
      })}
    </Box>
  )
}

/** The words of a stop: what it is, a word or a time at the right, a line under it. */
export function stopWords(kit: Kit, input: { text: string; right?: string; rightTone?: Tone; detail?: string | null; isDim?: boolean; isBold?: boolean; isWrapped?: boolean }): RenderElement {
  const { Box, Text } = glassUi(kit)
  return (
    <Box flexDirection="column">
      <Box flexDirection="row" columnGap={2} alignItems="flex-start">
        <Box flexGrow={1} flexShrink={1} minWidth={0}>
          <Text dimColor={input.isDim === true ? true : undefined} weight={input.isBold === true ? 'semibold' : undefined} maxLines={input.isWrapped === true ? 4 : 2}>
            {input.text}
          </Text>
        </Box>
        {input.right === undefined || input.right === '' ? null : (
          <Box flexShrink={0} paddingTop={0.15}>
            <Text size="footnote" tabular {...toneProps(input.rightTone ?? 'muted')}>
              {input.right}
            </Text>
          </Box>
        )}
      </Box>
      {input.detail === undefined || input.detail === null || input.detail === '' ? null : (
        <Text size="footnote" dimColor wrap="wrap">
          {input.detail}
        </Text>
      )}
    </Box>
  )
}
