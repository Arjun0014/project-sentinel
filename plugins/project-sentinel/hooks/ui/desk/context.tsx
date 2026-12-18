/**
 * Context on Claude Desktop. Now: the dial, what it means and how the context grew. Cache: a ring that runs out, Keep warm with
 * its time drawn as a line, the protections, the rebuilds. Autopilot: the handoff as three stages, the one under way lit, what
 * holds it and the ways out, its settings. Analytics: the scope on one bar, the figures across the page, then what happened.
 *
 * The facts, the words and the actions are the plain look's (ui/pane/context.tsx, cache.tsx, analytics.tsx); nothing here
 * touches how Keep warm or the Cache Guardian work.
 */

import type { RenderElement } from 'claude-code'

import type { AutopilotView, CacheView, GlanceModel, HistoryView, IncidentView, LiveModel, OpsView, PaneShell } from '../../../types'
import * as fmt from '../../core/format'
import { gapWords } from '../../features/incidents'
import type { Kit } from '../kit'
import { SCOPES, FILTERS, LEVEL_WORD, SCOPE_WORDS, causesCard, figuresCard, incidentLook, keepCard, listsCard, mixCard, observationsCard, overheadCard, shapeCard, whereOf } from '../pane/analytics'
import { DERIVED, cacheRows, cacheState, coldResumeCard, healthCard, keepWarmProof, keepWarmTimingLines, lifetimeWords, nativeLine, pausedWords } from '../pane/cache'
import { WAIT_NOTE, autopilotButtons, autopilotFacts, autopilotRows, backgroundRows, clampWords, fillCard, growthCard, planCard, supervisorLine } from '../pane/context'
import { buttons, card, clip, emptyState, listItem, metrics, note, opener, pair, row, segmented, spaced, textRuns, twoUp } from '../primitives'
import { G } from '../theme'
import { glassUi } from './elements'
import * as figures from './figures'
import * as draw from './ink'
import type { Hue } from './ink'
import { type PathStop, contextDial, lead, path, ringOf, stopWords } from './lead'
import { more, pill, span } from './parts'
import { alone, arranged, bead, feet, kept, marks, sunk } from './shared'

type Child = RenderElement | null | false | undefined

// ---------------------------------------------------------------------------
// How full it is: what Now and Autopilot begin with

const leadHue = (g: GlanceModel): Hue => (g.ctx.tone === 'bad' ? 'red' : g.ctx.tone === 'warn' ? 'amber' : 'sky')

/** The dial and what stands on it. */
function dialOf(kit: Kit, a: AutopilotView, g: GlanceModel, isOn: boolean, px: number): Child {
  const about = g.ctx.isProvisional ? '~' : ''
  const share = a.tokens !== null && a.window !== null && a.window > 0 ? a.tokens / a.window : 0
  const mark = isOn && a.threshold !== null && a.window !== null && a.window > 0 ? a.threshold / a.window : 0
  return contextDial(kit, {
    share,
    mark,
    value: g.ctx.pct === null ? G.none : `${about}${g.ctx.pct}%`,
    sub: a.tokens === null ? 'no reading yet' : `${about}${fmt.tokens(a.tokens)}${a.window === null ? '' : ` of ${fmt.tokens(a.window)}`}`,
    tone: g.ctx.tone,
    px,
  })
}

/** How far it is from the handoff point, in words. */
function roomWords(a: AutopilotView, isOn: boolean): string | null {
  if (a.tokens === null) return 'Waiting for the first response.'
  if (!isOn) return 'Nothing hands off by itself.'
  // A handoff under way is past counting: its stages say where it stands.
  if (a.state !== 'armed') return null
  if (a.threshold === null) return `${fmt.tokens(a.tokens)} tokens used.`
  return a.tokens >= a.threshold ? `Past its handoff point of ${fmt.tokens(a.threshold)}.` : `${fmt.tokens(a.threshold - a.tokens)} tokens to go until it hands off at ${fmt.tokens(a.threshold)}.`
}

/** What cannot wait behind a mark: an earlier handoff point than was set, and the last thing that went wrong. */
function sizeNotes(k: Kit, pane: PaneShell, a: AutopilotView): Child[] {
  return [a.isClamped && a.autoCompactAt !== null ? note(k, clampWords(pane.settings.autopilot, a.autoCompactAt), 'ap-clamped') : null, a.lastError === null ? null : note(k, a.lastError, 'ap-error', 'warn')]
}

// ---------------------------------------------------------------------------
// Now

export function glassContextNow(kit: Kit, pane: PaneShell, live: LiveModel | undefined, g: GlanceModel | undefined, hist: HistoryView | undefined): RenderElement {
  if (live === undefined || g === undefined || hist === undefined) return note(kit, 'Loading…', 'context-loading')
  const { Box } = glassUi(kit)
  const a = live.autopilot
  const isOn = pane.settings.autopilot.enabled
  const extra = sizeNotes(kit, pane, a)
  const px = kit.columns >= 84 ? 176 : 148
  const growth = (k: Kit) => growthCard(k, hist, isOn ? a.threshold : null)
  const notes = (k: Kit) =>
    hist.nowObservations.length === 0
      ? null
      : card(k, { key: 'context-notes', title: 'Worth a look', rows: r => hist.nowObservations.map(o => listItem(r, { key: `note-${o.id}`, glyph: G.warn, tone: 'warn', text: o.text, detail: o.advice, isWrapped: true })) })
  return (
    <Box key="context-now" flexDirection="column" gap="sm">
      {lead(kit, {
        key: 'state',
        section: 'context',
        hue: leadHue(g),
        figure: { element: dialOf(kit, a, g, isOn, px), px },
        head: k => [pill(k, isOn ? 'Autopilot on' : 'Autopilot off', isOn ? 'mint' : 'steel', { isOn, isPulsing: false }), more(k, { key: 'now-autopilot', label: 'Autopilot', onPress: () => k.actions.setTab('context', 'autopilot') })],
        title: isOn ? a.note : 'Autopilot is off',
        text: roomWords(a, isOn),
        ...(extra.some(Boolean) ? { rows: () => extra } : {}),
      })}
      {twoUp(
        kit,
        'context-now-cards',
        k => [growth(k), planCard(k, g)],
        k => [notes(k), fillCard(k, hist)],
        k => [notes(k), growth(k), fillCard(k, hist), planCard(k, g)],
      )}
    </Box>
  )
}

// ---------------------------------------------------------------------------
// Cache

function cacheLead(kit: Kit, cache: CacheView): RenderElement {
  const state = cacheState(cache, kit.now)
  const isWarm = cache.warmth === 'warm'
  const left = isWarm && cache.expiresAt !== null ? Math.max(0, cache.expiresAt - kit.now) : null
  const isShort = left !== null && state.fraction !== null && state.fraction < 0.15
  const hue: Hue = !isWarm ? 'steel' : isShort ? 'amber' : 'mint'
  const px = kit.columns >= 84 ? 150 : 128
  // "Warm · lapses in about 41 min": the state, then what is to be known of it.
  const [word = state.text, ...after] = state.text.split(/ · |: /)
  // While it is warm: until when, and whether it is refreshed before; how long that is stands in the ring.
  const next = cache.keepWarm.nextAt
  const until = isWarm && cache.expiresAt !== null ? `Until ${fmt.clock(cache.expiresAt)}${next !== null && next < cache.expiresAt ? `; Keep warm refreshes it at ${fmt.clock(next)}` : ', if no request reads it before'}` : null
  const told = until ?? after.join(' · ')
  const native = cache.native
  return lead(kit, {
    key: 'cache',
    section: 'context',
    hue,
    figure: {
      element: ringOf(kit, {
        share: isWarm ? (state.fraction ?? 1) : 0,
        value: left !== null ? fmt.countdown(left) : isWarm ? 'Warm' : G.none,
        sub: left !== null ? 'left' : cache.warmth === 'cold' ? 'lapsed' : cache.warmth === 'none' ? 'nothing yet' : isWarm ? '' : 'not known',
        hue,
        to: isWarm && !isShort ? 'sky' : hue,
        px,
        alt: state.text,
      }),
      px,
    },
    title: cache.warmth === 'none' ? 'Nothing cached yet' : word,
    text: cache.warmth === 'none' ? 'It begins with the first request.' : told === '' ? null : `${told.charAt(0).toUpperCase()}${told.slice(1)}`,
    meta: cache.warmth === 'none' ? null : lifetimeWords(cache),
    help: cache.warmth === 'none' ? undefined : { about: 'these figures', text: DERIVED },
    ...(cache.warmth === 'none'
      ? {}
      : {
          side: {
            width: 46,
            rows: k => [
              metrics(k, 'cache-figures', [
                { key: 'cached', label: 'Cached', value: fmt.tokens(cache.cachedTokens), sub: 'tokens' },
                cache.hitRatio === null ? null : { key: 'hit', label: 'From the cache', value: `${Math.round(cache.hitRatio * 100)}%`, sub: 'of what was sent' },
                { key: 'sent', label: 'Requests', value: String(cache.requests), sub: 'this context' },
              ]),
            ],
          },
        }),
    ...(native === null ? {} : { rows: k => [note(k, nativeLine(native, kit.now), 'cache-native', native.agrees === false ? 'warn' : 'muted')] }),
  })
}

/** Keep warm: its switch and what it does now; while one is away its time as a line; what its refreshes proved. */
function keepWarmCard(kit: Kit, cache: CacheView, settings: PaneShell['settings']['cache']): RenderElement {
  const t = cache.keepWarm.timing
  const isAway = t.phase === 'idle' && t.idleSince !== null && t.stopsAt !== null && t.stopsAt > t.idleSince
  return card(kit, {
    key: 'keep-warm',
    title: 'Keep warm',
    aside: !settings.keepWarm ? 'Off' : isAway && t.leftMs !== null ? `${fmt.countdown(t.leftMs)} left` : undefined,
    rows: k => {
      const { Box } = glassUi(k)
      const r = cacheRows(k, cache, settings)
      if (!settings.keepWarm) return [r.keep]
      const from = t.idleSince ?? 0
      const long = Math.max(1, (t.stopsAt ?? 0) - from)
      const at = (ms: number | null): number => (ms === null ? -1 : (ms - from) / long)
      const proof = keepWarmProof(cache)
      const pause = pausedWords(cache)
      return [
        r.keep,
        pause === null ? null : note(k, pause.text, 'kw-paused', pause.isPaused ? 'warn' : 'muted'),
        !isAway ? null : (
          <Box key="kw-line" flexDirection="column" gap="xs">
            {span(k, figures.watch(at(k.now), at(t.nextRefreshAt), at(t.expiresAt), 'sky'), 20, `Idle since ${fmt.clock(from)}, stops at ${fmt.clock(t.stopsAt ?? 0)}`)}
            {feet(k, `Idle since ${fmt.clock(from)}`, '', `Stops ${fmt.clock(t.stopsAt ?? 0)}`)}
            {marks(k, 'kw-legend', [
              ...(t.nextRefreshAt === null ? [] : [{ label: 'next refresh', hue: 'mint' as const }]),
              ...(t.expiresAt === null ? [] : [{ label: 'lapses without one', hue: 'amber' as const }]),
            ])}
          </Box>
        ),
        <Box key="kw-words" flexDirection="column" rowGap={0.5}>
          {keepWarmTimingLines(t, k.now)
            .filter(l => l.key !== 'kw-window' || !isAway)
            .map(l => (l.right === undefined ? note(k, l.left, l.key, l.tone ?? 'muted') : pair(k, { key: l.key, left: l.left, right: l.right })))}
          {proof === null
            ? null
            : [
                pair(k, { key: 'kw-count', left: proof.refreshes }),
                proof.fork === null ? null : note(k, proof.fork.text, 'kw-fork', proof.fork.tone),
                textRuns(k, 'kw-main', [{ text: 'Main cache: ', tone: 'muted' }, { text: proof.main.text, tone: proof.main.tone, isBold: proof.main.tone === 'good' || proof.main.tone === 'bad' }]),
              ].filter((x): x is RenderElement => x !== null)}
        </Box>,
        r.idle,
      ]
    },
  })
}

export function glassContextCache(kit: Kit, pane: PaneShell, live: LiveModel | undefined, ops: OpsView | undefined): RenderElement {
  if (live === undefined) return note(kit, 'Loading…', 'cache-loading')
  const { Box } = glassUi(kit)
  const cache = live.cache
  const settings = pane.settings.cache
  const keep = (k: Kit) => keepWarmCard(k, cache, settings)
  const guards = (k: Kit) =>
    card(k, {
      key: 'cache-guards',
      title: 'Protections',
      rows: r => {
        const rows = cacheRows(r, cache, settings)
        return [rows.guard, rows.stable]
      },
    })
  const cold = (k: Kit) => (ops === undefined ? null : coldResumeCard(k, ops.cold, cache, settings))
  const health = (k: Kit) => healthCard(k, cache)
  return (
    <Box key="context-cache" flexDirection="column" gap="sm">
      {cacheLead(kit, cache)}
      {twoUp(
        kit,
        'context-cache-cards',
        k => [keep(k), health(k)],
        k => [guards(k), cold(k)],
        k => [keep(k), health(k), guards(k), cold(k)],
      )}
    </Box>
  )
}

// ---------------------------------------------------------------------------
// Autopilot

/** Which of the three stages is under way: -1 while it only watches. */
const STAGE: Record<string, number> = { pending: 0, requested: 1, handoff: 1, verifying: 1, 'waiting-background': 2, clearing: 2, compacting: 2, resuming: 2, awaiting: 2 }

type Stage = { key: string; title: string; text: string }

function stagesOf(s: PaneShell['settings']['autopilot']): Stage[] {
  return [
    { key: 'finish', title: 'Finish the step', text: 'No new large tasks' },
    { key: 'write', title: 'Write the notes', text: s.handoffFile },
    s.continuation === 'compact'
      ? { key: 'go', title: 'Compact', text: 'Claude carries on with your settings' }
      : s.continuation === 'manual'
        ? { key: 'go', title: 'Wait for you', text: 'You start the fresh context' }
        : { key: 'go', title: 'Start fresh', text: s.autoContinue ? 'Claude carries on by itself' : 'With your settings' },
  ]
}

/** The handoff as three stages: beside each other where they fit, else one under another. */
function stages(k: Kit, list: readonly Stage[], now: number, isOn: boolean): RenderElement {
  const { Box, Text } = glassUi(k)
  const glyph = (i: number): string => (i < now ? G.ok : String(i + 1))
  if (k.columns < 66) {
    return path(
      k,
      'ap-stages',
      list.map((x, i): PathStop => ({ key: x.key, glyph: glyph(i), tone: i < now ? 'good' : i === now ? 'info' : 'muted', isLit: i === now, isPast: i < now, isQuiet: i > now, content: stopWords(k, { text: x.title, detail: x.text, isBold: i === now, isDim: !isOn }) })),
    )
  }
  return (
    <Box key="ap-stages" flexDirection="row" alignItems="stretch" gap="xs">
      {list.flatMap((x, i) => {
        const hue: Hue = i < now ? 'mint' : i === now ? 'sky' : 'steel'
        const step = (
          <Box key={`ap-stage-${x.key}`} width="0%" flexGrow={1} flexDirection="row" alignItems="center" columnGap={1.2} borderStyle="round" paddingX="md" paddingY="sm" borderColor={draw.flat(hue, i === now ? 0.6 : 0.24)} backgroundColor={draw.flat(hue, i === now ? 0.2 : 0.07)} {...clip(k)}>
            {bead(k, glyph(i), i < now ? 'good' : i === now ? 'info' : 'muted')}
            <Box flexDirection="column" flexGrow={1} flexShrink={1} {...clip(k)}>
              <Text weight={i === now ? 'semibold' : 'medium'} dimColor={isOn ? undefined : true} wrap="truncate-end">
                {x.title}
              </Text>
              <Text size="footnote" dimColor wrap="truncate-end">
                {x.text}
              </Text>
            </Box>
          </Box>
        )
        return i === 0
          ? [step]
          : [
              <Box key={`ap-next-${x.key}`} flexShrink={0} flexDirection="column" justifyContent="center">
                <Text dimColor>{G.chevron}</Text>
              </Box>,
              step,
            ]
      })}
    </Box>
  )
}

export function glassAutopilot(kit: Kit, pane: PaneShell, live: LiveModel | undefined, g: GlanceModel | undefined): RenderElement {
  if (live === undefined || g === undefined) return note(kit, 'Loading…', 'autopilot-loading')
  const { Box } = glassUi(kit)
  const a = live.autopilot
  const s = pane.settings.autopilot
  const f = autopilotFacts(pane, a)
  const now = s.enabled ? (STAGE[a.state] ?? -1) : -1
  const px = kit.columns >= 84 ? 150 : 132
  return (
    <Box key="context-autopilot" flexDirection="column" gap="sm">
      {lead(kit, {
        key: 'ap-how',
        section: 'context',
        hue: f.isWaiting ? 'amber' : leadHue(g),
        figure: { element: dialOf(kit, a, g, s.enabled, px), px },
        head: k => [pill(k, !s.enabled ? 'Off' : f.isWaiting ? 'Waiting' : f.isUnderWay ? 'Handing off' : 'Watching', !s.enabled ? 'steel' : f.isWaiting ? 'amber' : f.isUnderWay ? 'violet' : 'mint', { isOn: s.enabled, isPulsing: f.isUnderWay && !pane.settings.ui.reducedMotion })],
        title: s.enabled ? a.note : 'Autopilot is off',
        text: roomWords(a, s.enabled),
        rows: k => [
          ...sizeNotes(k, pane, a),
          stages(k, stagesOf(s), now, s.enabled),
          // What holds a handoff under way, and since when; each task it waits for, with its Stop.
          supervisorLine(k, a),
          ...arranged(k, 'ap-background', backgroundRows(k, a)),
          autopilotButtons(k, pane, a),
          f.isWaiting ? note(k, WAIT_NOTE, 'ap-wait-note') : null,
        ],
      })}
      {s.enabled
        ? twoUp(
            kit,
            'context-autopilot-cards',
            k => [
              card(k, {
                key: 'ap-settings',
                title: 'When it hands off',
                rows: r => {
                  const rows = autopilotRows(r, pane, a)
                  return [...rows.when, ...rows.last]
                },
              }),
            ],
            k => [card(k, { key: 'ap-after', title: 'What follows', rows: r => autopilotRows(r, pane, a).after })],
          )
        : card(kit, { key: 'ap-settings', title: 'When it hands off', rows: r => autopilotRows(r, pane, a).when })}
    </Box>
  )
}

// ---------------------------------------------------------------------------
// Analytics

/** The evidence of an incident, opened in place: what is known, suspected, ruled out and not to be seen from here. */
function evidence(k: Kit, i: IncidentView): RenderElement {
  const { Box, Text } = glassUi(k)
  const inner: Kit = { ...k, columns: Math.max(16, k.columns - 4) }
  const c = i.cache
  const v = i.verdict
  const group = (key: string, title: string, items: readonly string[], glyph: string, tone: 'good' | 'warn' | 'muted'): Child =>
    items.length === 0 ? null : (
      <Box key={key} flexDirection="column" gap="xs">
        <Text size="footnote" weight="semibold" dimColor>
          {title}
        </Text>
        {arranged(
          inner,
          key,
          items.map((text, n) => listItem(inner, { key: `${key}-${n}`, glyph, tone, text, isWrapped: true })),
        )}
      </Box>
    )
  return sunk(inner, `incident-${i.id}-evidence`, [
    c === null ? null : (
      <Box key="facts" flexDirection="column">
        <Text weight="medium" wrap="wrap">{`Cached ${fmt.tokens(c.prefix)}, read ${fmt.tokens(c.read)}, wrote ${fmt.tokens(c.rebuilt)} again${c.usd === null ? '' : `: about ${fmt.cost(c.usd)} at Claude Code’s own price`}.`}</Text>
        {note(inner, [c.model, c.effort === null ? null : `${c.effort} effort`, c.ttl === null ? null : c.ttl === '1h' ? '1-hour cache' : '5-minute cache', gapWords(c, fmt.duration)].filter(Boolean).join(' · '), 'facts-more')}
      </Box>
    ),
    i.detail === null ? null : <Text wrap="wrap">{i.detail}</Text>,
    ...(v === null
      ? []
      : [
          group('confirmed', 'Confirmed', v.causes.filter(x => x.level === 'confirmed').map(x => `${x.text} (${x.source})`), G.ok, 'good'),
          group('suspected', 'Suspected', v.causes.filter(x => x.level === 'suspected').map(x => `${x.text} (${x.source})`), G.warn, 'warn'),
          group('ruled-out', 'Ruled out', v.ruledOut, G.minus, 'muted'),
          group('unknown', 'Not observable from here', v.unknown, G.ring, 'muted'),
          v.advice === null ? null : <Text wrap="wrap">{v.advice}</Text>,
        ]),
    i.timeline.length === 0 ? null : (
      <Box key="around" flexDirection="column" gap="xs">
        <Text size="footnote" weight="semibold" dimColor>
          Around it
        </Text>
        <Box flexDirection="column" rowGap={0.3}>
          {i.timeline.map((t, n) => (
            <Box key={`around-${n}`} flexDirection="row" columnGap={2}>
              <Box flexShrink={0}>
                <Text size="footnote" dimColor tabular>
                  {fmt.clockSeconds(t.at)}
                </Text>
              </Box>
              <Box flexShrink={1} minWidth={0}>
                <Text size="footnote" wrap="wrap">
                  {t.text}
                </Text>
              </Box>
            </Box>
          ))}
        </Box>
      </Box>
    ),
    i.status === 'open' ? buttons(inner, [{ key: `incident-${i.id}-seen`, label: 'Mark as seen', onPress: () => k.actions.ackIncident(i.id), isPrimary: true }], `incident-${i.id}-acts`) : null,
  ])
}

function incidentBlock(k: Kit, i: IncidentView, isOpen: boolean, isAll: boolean): RenderElement {
  const { Box, Text } = glassUi(k)
  const look = incidentLook(i)
  return kept(
    'row',
    <Box key={`incident-${i.id}`} flexDirection="column" paddingY="xs" gap="xs">
      <Box flexDirection="row" columnGap={1.2} alignItems="flex-start">
        {bead(k, look.glyph, look.tone)}
        <Box flexDirection="column" flexGrow={1} flexShrink={1} {...clip(k)}>
          <Box flexDirection="row" alignItems="center" columnGap={2}>
            <Box flexGrow={1} flexShrink={1} {...clip(k)}>
              {opener(k, { key: `incident-${i.id}-open`, label: i.title, isOpen, isDim: i.status !== 'open', onPress: () => k.actions.openIncident(isOpen ? null : i.id) })}
            </Box>
            <Box flexShrink={0}>
              <Text size="footnote" dimColor tabular>
                {fmt.when(i.at, k.now)}
              </Text>
            </Box>
          </Box>
          <Text size="footnote" dimColor wrap={isOpen ? 'wrap' : 'truncate-end'}>
            {spaced(k, [i.verdict === null ? null : LEVEL_WORD[i.verdict.level], i.verdict?.headline ?? i.detail, whereOf(i, isAll)])}
          </Text>
        </Box>
      </Box>
      {isOpen ? evidence(k, i) : null}
    </Box>,
  )
}

function incidentsCard(kit: Kit, hist: HistoryView): RenderElement {
  const list = hist.incidents.shown
  const selected = hist.selected
  // One opened from elsewhere may be outside the scope or the filter: it leads the list.
  const shown = selected !== null && !list.some(i => i.id === selected.id) ? [selected, ...list] : list
  const { open, total } = hist.incidents
  return card(kit, {
    key: 'incidents',
    title: 'Incidents',
    hue: open > 0 ? 'amber' : 'steel',
    aside: total === 0 ? undefined : open > 0 ? `${open} not seen of ${total}` : `${total}, all seen`,
    asideTone: open > 0 ? 'warn' : 'muted',
    footer: 'Costly cache rebuilds, failed handoffs and loops stay here across contexts and restarts, whether Analytics is on or off.',
    rows: k => [
      // A choice of kinds helps only once there are several to look through.
      total < 4 && hist.filter === 'all' ? null : alone(k, segmented(k, { key: 'incident-filter', value: hist.filter, options: FILTERS, onSelect: v => k.actions.historyFilter(FILTERS.find(f => f.value === v)?.value ?? 'all') })),
      ...shown.slice(0, 12).map(i => incidentBlock(k, i, selected?.id === i.id, hist.scope === 'all')),
      shown.length === 0 ? emptyState(k, total === 0 ? `None recorded for ${SCOPE_WORDS[hist.scope]}.` : 'None of this kind.', 'incidents-none') : null,
      shown.length > 12 ? note(k, `${shown.length - 12} older ones: /cr incidents lists them.`, 'incidents-more') : null,
      open > 1 ? buttons(k, [{ key: 'incidents-seen', label: 'Mark all as seen', onPress: () => k.actions.ackIncident('all') }], 'incidents-acts') : null,
    ],
  })
}

export function glassAnalytics(kit: Kit, hist: HistoryView | undefined): RenderElement {
  if (hist === undefined) return note(kit, 'Loading…', 'analytics-loading')
  const { Box } = glassUi(kit)
  const isByDay = hist.scope === 'project' || hist.scope === 'all'
  const incidents = (k: Kit) => incidentsCard(k, hist)
  const shape = (k: Kit) => shapeCard(k, hist, hist.handoffAt)
  return (
    <Box key="analytics-page" flexDirection="column" gap="sm">
      {/* What all of it is about: one bar, above it all. */}
      <Box key="analytics-filters" flexDirection="row" flexWrap="wrap" alignItems="center" justifyContent="space-between" gap="xs">
        {segmented(kit, { key: 'an-scope', value: hist.scope, options: SCOPES, onSelect: v => kit.actions.historyScope(SCOPES.find(s => s.value === v)?.value ?? 'run') }).element}
        {isByDay ? segmented(kit, { key: 'an-days', value: String(hist.days), options: [7, 30, 90].map(n => ({ value: String(n), label: `${n} days` })), onSelect: v => kit.actions.historyDays(v === '7' ? 7 : v === '90' ? 90 : 30) }).element : null}
      </Box>
      {hist.totals === null
        ? twoUp(
            kit,
            'analytics-none',
            k => [
              card(k, {
                key: 'nothing',
                title: 'Nothing recorded yet',
                rows: r => [
                  row(r, { key: 'nothing-words', label: hist.isOn ? `Counting begins with the next response in ${SCOPE_WORDS[hist.scope]}.` : 'Analytics is off.' }),
                  note(r, 'What happened before recording began is not available, and is never guessed.', 'nothing-note'),
                ],
              }),
              incidents(k),
            ],
            k => [keepCard(k, hist)],
          )
        : [
            figuresCard(kit, hist),
            twoUp(
              kit,
              'analytics-cards',
              k => [incidents(k), shape(k), overheadCard(k, hist)],
              k => [observationsCard(k, hist), causesCard(k, hist), listsCard(k, hist), mixCard(k, hist), keepCard(k, hist)],
              // One under another: what happened, its shape, then why, then the lists.
              k => [incidents(k), shape(k), observationsCard(k, hist), causesCard(k, hist), listsCard(k, hist), mixCard(k, hist), overheadCard(k, hist), keepCard(k, hist)],
            ),
          ]}
    </Box>
  )
}
