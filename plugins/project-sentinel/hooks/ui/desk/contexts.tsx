/**
 * The contexts of a run on Claude Desktop, each a bar as tall as it got, the point it hands off at as a dashed line across them:
 * what Run → Handoffs begins with and the Dashboard ends with. The pointer on a bar opens what is known of that context; the
 * same facts stand in lines on Run → Handoffs, and on the surfaces that have no pointer.
 */

import type { RenderElement } from 'claude-code'

import type { ChainRunView, ChainView, GlanceModel } from '../../../types'
import * as fmt from '../../core/format'
import type { Kit } from '../kit'
import { isSessionActive, milestonesAt, sessionFacts, sessionShares } from '../pane/run'
import { spaced } from '../primitives'
import { glassUi } from './elements'
import * as figures from './figures'
import * as draw from './ink'
import { lead } from './lead'
import { layer, lift, lines, more, pill } from './parts'
import { hueOf } from './shared'
import { hang } from './tips'

/** The chart's height in pixels, and what of it a bar may fill: its place has a line of one pixel around it. */
const TALL = 96
const INNER = TALL - 2
/** Bars keep to the left while there are few: a run that has handed off twice is not two slabs. */
const FEWEST = 10
/** The height of a line of text: what is in a place has to be as tall. */
const TEXT_PX = 20

/**
 * The bars, one drawing under as many places as there are contexts, each place as high as the chart: its label opens over the
 * bar's own head, so it stands beside what it tells about however short that is.
 */
function bars(kit: Kit, input: { run: ChainRunView; chain: ChainView | undefined; g: GlanceModel; mark: number | null }): RenderElement {
  const { Box, Text } = glassUi(kit)
  const { run, g } = input
  const shares = sessionShares(run, g.ctx.window)
  const blank = Math.max(0, FEWEST - shares.length)
  const active = run.sessions.findIndex((_, i) => isSessionActive(run, i))
  const drawing = figures.uprights([...shares.map(v => draw.n(v)), ...Array.from({ length: blank }, () => '')].join(','), input.mark ?? 0, active, hueOf(kit), 40)
  return (
    <Box key="run-columns" flexDirection="column">
      {layer(kit, drawing, false, `How full each of the run's ${fmt.plural(shares.length, 'context')} got`)}
      <Box flexDirection="row" alignItems="stretch">
        {lift(kit)}
        {run.sessions.map((s, i) => {
          const isActive = i === active
          const facts = sessionFacts(s, { isActive, window: g.ctx.window, milestones: milestonesAt(input.chain, s.index, g.work, isActive), now: kit.now })
          const tall = Math.round(Math.max(0, Math.min(1, shares[i]!)) * INNER)
          const head = `session-bar-${i}`
          const tip = hang(kit, { at: head, title: facts.title, text: facts.lines.join('\n'), side: 'left', isName: false })
          // Something has to be in it, in whichever of its two parts has the room for a line.
          const held = (
            <Text color="#00000000" wrap="truncate-end">
              ·
            </Text>
          )
          return (
            <Box key={`session-at-${i}`} flexDirection="column" width="0%" flexGrow={1} minWidth={0} borderStyle="round" borderColor="#00000000" paddingX={0} paddingY={0} {...tip.props} hover={{ ...tip.props.hover, backgroundColor: draw.flat('steel', 0.16) }}>
              <Box flexDirection="column" height={lines(INNER - tall)}>
                {INNER - tall >= TEXT_PX ? held : null}
              </Box>
              <Box key={head} flexDirection="column" height={lines(tall)}>
                {INNER - tall >= TEXT_PX ? null : held}
              </Box>
              {tip.element}
            </Box>
          )
        })}
        {blank === 0 ? null : <Box key="session-blank" width="0%" flexGrow={blank} minWidth={0} minHeight={lines(TALL)} />}
      </Box>
    </Box>
  )
}

/** The run, what it came to and whether a fresh context could take it on, with the bars beside the words or under them. */
export function contextsLead(
  kit: Kit,
  input: { run: ChainRunView | null; chain: ChainView | undefined; g: GlanceModel; ready: { word: string; hue: draw.Hue } | null; link?: { key: string; label: string; onPress: () => void } },
): RenderElement {
  const { run, g, ready, link } = input
  const threshold = g.autopilot.isOn ? g.ctx.threshold : null
  const window = g.ctx.window
  const mark = threshold !== null && window !== null && window > 0 ? threshold / window : null
  return lead(kit, {
    key: 'run-sessions',
    section: 'run',
    hue: 'coral',
    head: k => [ready === null ? null : pill(k, ready.word, ready.hue), link === undefined ? null : more(k, link)],
    title: run === null ? 'No run yet' : `Run ${run.number}`,
    text: run === null ? 'The run starts with the first response.' : spaced(kit, [fmt.plural(run.sessions.length, 'context'), run.handoffs > 0 ? fmt.plural(run.handoffs, 'handoff') : 'no handoff yet', `${fmt.cost(run.costUsd)}${run.isCostPartial ? '+' : ''}`]),
    meta: run === null || mark === null ? null : `Hands off at ${Math.round(mark * 100)}% of the context`,
    help: run === null ? undefined : { about: 'what a run costs', text: 'Each column is one context of the run, as full as it got; the dashed line is where it hands off. Rest the pointer on one for its time, turns and cost. Costs are Claude Code’s own estimate.' },
    ...(run === null || run.sessions.length === 0 ? {} : { side: { width: 52, rows: k => [bars(k, { run, chain: input.chain, g, mark })] } }),
  })
}
