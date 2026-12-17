/**
 * The Dashboard on Claude Desktop: what needs the person; the run across the top, with its context as a dial and what one
 * would do next; the cache, the plan and the machine as tiles; then what is open beside what is switched on; last, the run's
 * contexts as bars, each telling its own facts while the pointer is on it.
 *
 * The words and the facts are the terminal's (ui/pane/dashboard.tsx); only the drawing is its own.
 */

import type { RenderElement } from 'claude-code'

import type { ChainView, GlanceModel, HudState, PaneShell } from '../../../types'
import * as fmt from '../../core/format'
import { planDetail, planWords } from '../hud'
import type { Kit } from '../kit'
import { FIRST_RUN_NOTE, type OpenItem, alertNotice, cacheReading, doNow, firstKey, firstRunLines, incidentNotice, openItems, planReading, systemLines } from '../pane/dashboard'
import { clip, spaced } from '../primitives'
import { contextsLead } from './contexts'
import { glassUi } from './elements'
import * as draw from './ink'
import type { Icon } from './ink'
import { type Action, type Tile, actions, allClear, art, calm, cards, layer, leadRow, lift, more, notice, panel, pill, ruled, span, tiles } from './parts'

/** A state in one word, for its pill; the words beside it say the rest. */
export const STATE_WORD: Record<HudState, string> = {
  ready: 'Ready',
  idle: 'Idle',
  thinking: 'Thinking',
  working: 'Working',
  validating: 'Checking',
  waitingUser: 'Needs you',
  waitingExternal: 'Waiting',
  blocked: 'Blocked',
  handoff: 'Handing off',
  done: 'Done',
  complete: 'Complete',
  failing: 'Failing',
  sleeping: 'Sleeping',
}

/** Nothing happens in these: the run's own name leads, and what the last turn did comes under it. */
const CALM: readonly HudState[] = ['ready', 'idle', 'thinking', 'done', 'complete']

const DO_ICON: Record<string, Icon> = { 'do-handoff': 'handoff', 'do-fresh': 'bolt', 'do-queue': 'plus', 'do-watch': 'clock', 'do-budget': 'gauge' }

/** What one may want to do now, the likeliest first and loud, unless something above asks for the person already. */
function nextSteps(kit: Kit, g: GlanceModel, pane: PaneShell): Action[] {
  const list = doNow(kit, g, pane).filter(a => a.isHidden !== true)
  const first = list.find(a => a.isPrimary === true) ?? list.find(a => a.key === 'do-queue')
  const isAsked = pane.change.asking !== null || g.alert !== null || g.incident !== null
  return [...list.filter(a => a === first), ...list.filter(a => a !== first)].map(a => ({ key: a.key, label: a.label, icon: DO_ICON[a.key], onPress: a.onPress, kind: a === first && !isAsked ? ('primary' as const) : ('glass' as const) }))
}

function hero(kit: Kit, g: GlanceModel, pane: PaneShell): RenderElement {
  const { Box, Text, Button } = glassUi(kit)
  const s = g.session
  const line = g.headline
  const look = draw.STATE_HUE[line.state]
  const isCalm = CALM.includes(line.state)
  const name = s.run === null ? 'No run yet' : `Run ${s.run}`
  const cost = g.cost.runUsd ?? g.cost.usd
  const work = g.work
  const ctx = g.ctx
  const about = ctx.isProvisional ? '~' : ''
  const share = ctx.tokens !== null && ctx.window !== null && ctx.window > 0 ? ctx.tokens / ctx.window : 0
  const mark = g.autopilot.isOn && ctx.threshold !== null && ctx.window !== null && ctx.window > 0 ? ctx.threshold / ctx.window : 0
  const size = kit.columns >= 84 ? 176 : 148
  const hasDial = kit.columns >= 50
  // Wide, the words keep to the left half: the light crosses the card between them and the dial.
  const isSpread = kit.columns >= 100
  const said = [line.text, line.detail].filter(Boolean).join(' · ')
  const used = ctx.tokens === null ? 'no reading yet' : `${about}${fmt.tokens(ctx.tokens)}${ctx.window === null ? '' : ` of ${fmt.tokens(ctx.window)}`}`
  const share100 = ctx.pct === null ? '—' : `${about}${ctx.pct}%`
  const isLive = look.isLive && g.isAnimated
  const openContext = (): void => kit.actions.setTab('context', 'now')
  const told = `Context ${ctx.pct === null ? 'not read yet' : `${share100} used, ${used}`}${mark > 0 ? `; hands off at ${Math.round(mark * 100)}%` : ''}`
  const meta = spaced(kit, [
    isCalm ? null : name,
    s.run === null ? null : `Session ${s.index}`,
    cost === null ? null : `${fmt.cost(cost)}${g.cost.isRunPartial ? '+' : ''}`,
    s.handoffs === 0 ? null : fmt.plural(s.handoffs, 'handoff'),
    g.autopilot.isOn ? g.autopilot.text : 'Autopilot is off',
  ])
  return (
    <Box key="card-mission" flexDirection="column">
      {layer(kit, draw.heroArt(look.hue, isSpread ? 0.46 : hasDial ? Math.round((1 - (size + 44) / (kit.columns * 7.6)) * 50) / 50 : 0.7))}
      <Box flexDirection="column" paddingX="xl" paddingY="lg" gap="sm">
        {lift(kit)}
        <Box flexDirection="row" alignItems="center" gap="md">
          <Box flexDirection="column" flexGrow={isSpread ? 0 : 1} flexShrink={1} minWidth={0} gap="sm" {...(isSpread ? { width: '56%' } : {})}>
            <Box flexDirection="row" alignItems="center" columnGap={1}>
              {pill(kit, STATE_WORD[line.state], look.hue, { isOn: true, isPulsing: isLive })}
              {more(kit, { key: 'mission-link', label: 'Run', onPress: () => kit.actions.setTab('run', 'mission') })}
            </Box>
            <Box flexDirection="column">
              <Text size="title" weight="bold" maxLines={2}>
                {isCalm ? name : line.text}
              </Text>
              {isCalm ? said === STATE_WORD[line.state] ? null : <Text maxLines={2}>{said}</Text> : line.detail === null || line.detail === '' ? null : <Text maxLines={2}>{line.detail}</Text>}
              <Text dimColor size="footnote" maxLines={2}>
                {meta}
              </Text>
              {g.objective === null || g.objective === line.text ? null : (
                <Text dimColor size="footnote" maxLines={2}>
                  {g.objective}
                </Text>
              )}
            </Box>
            {work === null ? null : (
              <Box key="work-track" flexDirection="column" gap="xs">
                {span(kit, draw.milestones(work.track.join(','), isLive), 8, `${work.done} of ${work.total} milestones done`)}
                <Box flexDirection="row" justifyContent="space-between" columnGap={2}>
                  <Box flexShrink={0}>
                    <Text size="footnote" weight="medium">
                      {work.done === work.total ? 'All milestones done' : `${work.done} of ${fmt.plural(work.total, 'milestone')}`}
                    </Text>
                  </Box>
                  {g.next === null ? null : (
                    <Box flexShrink={1} {...clip(kit)}>
                      <Text size="footnote" dimColor wrap="truncate-end">
                        {`Next: ${g.next}`}
                      </Text>
                    </Box>
                  )}
                </Box>
                {work.current === null || work.current === line.text ? null : (
                  <Text size="footnote" maxLines={1}>
                    {`Now: ${work.current}`}
                  </Text>
                )}
              </Box>
            )}
          </Box>
          {isSpread ? <Box flexGrow={1} /> : null}
          {hasDial ? (
            <Box key="dial" flexShrink={0}>
              <Button key="vitals-link" label={told} plain onPress={openContext}>
                <Box>{art(kit, draw.dial(share, mark, share100, used, ctx.tone, size), size, size)}</Box>
              </Button>
            </Box>
          ) : null}
        </Box>
        {hasDial ? null : (
          <Box flexDirection="column" gap="xs">
            <Box flexDirection="row" alignItems="center" justifyContent="space-between" columnGap={2}>
              <Text>{`${share100} · ${used}`}</Text>
              {more(kit, { key: 'vitals-link', label: 'Context', onPress: openContext })}
            </Box>
            {span(kit, draw.bar(share, mark, ctx.tone === 'bad' ? 'red' : ctx.tone === 'warn' ? 'amber' : 'sky', 12), 12, 'Context used')}
          </Box>
        )}
        {actions(kit, 'do-actions', nextSteps(kit, g, pane))}
      </Box>
    </Box>
  )
}

const toneHue = (tone: string, calmHue: draw.Hue): draw.Hue => (tone === 'bad' ? 'red' : tone === 'warn' ? 'amber' : calmHue)

function figures(kit: Kit, g: GlanceModel): Tile[] {
  const cache = cacheReading(g.cache)
  const plan = planReading(g.plan.five)
  const five = g.plan.five
  const seven = g.plan.windows.find(w => w.key === 'seven_day')
  const cost = g.cost.runUsd ?? g.cost.usd
  const load = g.load
  const isWarm = g.cache?.warmth === 'warm'
  const machine = (key: 'cpu' | 'ram', label: string, icon: Icon, hue: draw.Hue): Tile => {
    const value = load?.[key] ?? null
    const tone = load === null ? 'muted' : key === 'cpu' ? load.cpuTone : load.ramTone
    return {
      key,
      label,
      icon,
      hue,
      value: fmt.percent(value),
      tone: tone === 'warn' || tone === 'bad' ? tone : 'normal',
      sub: value === null ? 'no reading yet' : tone === 'bad' ? 'at its ceiling' : tone === 'warn' ? 'near its ceiling' : 'this machine',
      meter: { fraction: (value ?? 0) / 100, hue: toneHue(tone, hue), alt: `${label} ${fmt.percent(value)}` },
      about: `${label} of the whole machine, other programs included. Amber near the ceiling the Resource Governor keeps, red at it.`,
      onPress: () => kit.actions.setTab('runtime', 'machine'),
    }
  }
  return [
    {
      key: 'cache',
      label: 'Prompt cache',
      icon: 'cache',
      hue: 'mint',
      value: cache.value,
      tone: cache.tone === 'normal' && isWarm ? 'good' : cache.tone,
      sub: cache.sub,
      meter: { fraction: !isWarm ? 0 : g.cache?.isInUse === true ? 1 : (g.cache?.fraction ?? 0), hue: toneHue(cache.tone, 'mint'), alt: isWarm ? 'The cache’s time left' : 'No cache' },
      about: 'What is kept of this conversation, so a request need not pay for all of it again. Its time left is worked out from the last request.',
      onPress: () => kit.actions.setTab('context', 'cache'),
    },
    plan === null
      ? {
          key: 'cost',
          label: 'Run cost',
          icon: 'cost',
          hue: 'purple',
          value: cost === null ? '—' : `${fmt.cost(cost)}${g.cost.isRunPartial ? '+' : ''}`,
          sub: 'Claude Code’s own estimate',
          about: 'What this run cost so far, over all its sessions, as Claude Code reports it.',
          onPress: () => kit.actions.setTab('run', 'handoffs'),
        }
      : {
          key: 'plan',
          label: '5-hour usage',
          icon: 'clock',
          hue: 'purple',
          value: plan.value,
          tone: plan.tone,
          sub: spaced(kit, [plan.sub, seven?.percent != null && seven.percent >= 60 ? `7-day ${fmt.percent(seven.percent)}` : null]),
          meter: { fraction: five.kind === 'reading' ? five.percent / 100 : five.kind === 'limited' ? 1 : 0, hue: toneHue(plan.tone, 'purple'), alt: `5-hour usage ${plan.value}` },
          about: planDetail(g.plan, kit.now),
          onPress: () => kit.actions.setTab('context', 'now'),
        },
    machine('cpu', 'Processor', 'chip', 'sky'),
    machine('ram', 'Memory', 'memory', 'amber'),
  ]
}

const ITEM_ICON: Record<OpenItem['key'], Icon> = { 'now-attention': 'alert', 'ops-review': 'decision', 'ops-watcher': 'clock', 'ops-queued': 'queue', 'ops-agents': 'agents', 'ops-budget': 'gauge' }

/** Where an open item is seen to. */
const ITEM_CARD: Partial<Record<OpenItem['key'], string>> = { 'ops-review': 'ops-review', 'ops-watcher': 'ops-watchers', 'ops-queued': 'ops-queue', 'ops-budget': 'ops-budget' }

function openCard(kit: Kit, g: GlanceModel, width: string | undefined): RenderElement {
  const items = openItems(kit, g)
  return panel(kit, {
    key: 'operations',
    title: 'Open now',
    icon: 'bolt',
    hue: 'coral',
    width,
    link: { key: 'operations-link', label: 'Operations', onPress: () => kit.actions.openOps() },
    rows: k => [
      g.plan.five.kind === 'limited'
        ? leadRow(k, { key: 'plan-limit', label: planWords(g.plan.five, true) ?? '', value: '', detail: planDetail(g.plan, k.now), icon: { name: 'alert', hue: 'red' }, onPress: () => k.actions.setTab('context', 'now') })
        : null,
      items.length === 0
        ? width === undefined
          ? calm(k, 'open-none', 'Nothing waits for you')
          : allClear(k, 'open-none', 'All clear', 'Nothing waits for you')
        : ruled(
            k,
            'open-items',
            items.map(i =>
              leadRow(k, {
                key: i.go?.key ?? `open-${i.key}`,
                label: i.text,
                value: i.right ?? '',
                detail: i.detail,
                icon: { name: ITEM_ICON[i.key], hue: draw.TONE_HUE[i.tone] },
                onPress: i.go?.onPress ?? (() => k.actions.openOps(ITEM_CARD[i.key])),
              }),
            ),
          ),
    ],
  })
}

function systemsCard(kit: Kit, pane: PaneShell, group: 'automation' | 'access', width: string | undefined): RenderElement {
  const isAuto = group === 'automation'
  const hue: draw.Hue = isAuto ? 'violet' : 'mint'
  return panel(kit, {
    key: isAuto ? 'systems' : 'access',
    title: isAuto ? 'Automation' : 'Access',
    icon: isAuto ? 'run' : 'security',
    hue,
    width,
    rows: k => [
      ruled(
        k,
        `systems-${group}`,
        systemLines(pane)
          .filter(l => l.group === group)
          .map(l => leadRow(k, { key: l.key, label: l.label, value: l.words, lamp: { hue, isOn: l.isOn }, onPress: () => k.actions.setTab(l.tab, l.view) })),
      ),
    ],
  })
}

function firstRun(kit: Kit, f: NonNullable<PaneShell['firstRun']>): RenderElement {
  return panel(kit, {
    key: 'first-run',
    title: 'Sentinel is on',
    icon: 'security',
    hue: 'mint',
    help: { about: 'the defaults', text: FIRST_RUN_NOTE },
    rows: k => [
      ruled(
        k,
        'first-lines',
        firstRunLines(f).map(l => leadRow(k, { key: firstKey(l), label: l.label, value: l.go, detail: l.subtitle, onPress: () => k.actions.setTab(l.tab, l.view) })),
      ),
      actions(k, 'first-actions', [{ key: 'first-dismiss', label: 'Got it', icon: 'check', onPress: k.actions.dismissOnboarding }]),
    ],
  })
}

export function glassDashboard(kit: Kit, pane: PaneShell, g: GlanceModel, chain: ChainView | undefined): RenderElement {
  const { Box } = glassUi(kit)
  const alert = alertNotice(kit, g.alert)
  const incident = incidentNotice(kit, g)
  // The Cache Change Guard's question stands above the page: then it is the one loud thing.
  const isAsking = pane.change.asking !== null
  const automation = (k: Kit, w: string | undefined) => systemsCard(k, pane, 'automation', w)
  const access = (k: Kit, w: string | undefined) => systemsCard(k, pane, 'access', w)
  return (
    <Box key="dashboard" flexDirection="column" gap="sm">
      {alert === null ? null : notice(kit, alert, !isAsking)}
      {incident === null ? null : notice(kit, incident, !isAsking && alert === null)}
      {pane.firstRun === null ? null : firstRun(kit, pane.firstRun)}
      {hero(kit, g, pane)}
      {tiles(kit, 'vitals', figures(kit, g))}
      {kit.columns >= 108
        ? cards(kit, 'dashboard-cards', 3, [(k, w) => openCard(k, g, w), automation, access])
        : [openCard(kit, g, undefined), cards(kit, 'dashboard-cards', kit.columns >= 66 ? 2 : 1, [automation, access])]}
      {chain === undefined || chain.current === null
        ? null
        : contextsLead(kit, {
            run: chain.current,
            chain,
            g,
            ready: g.isResumeReady ? { word: 'Ready to resume', hue: 'mint' } : { word: 'This run', hue: 'steel' },
            link: { key: 'run-sessions-link', label: 'Handoffs', onPress: () => kit.actions.setTab('run', 'handoffs') },
          })}
    </Box>
  )
}
