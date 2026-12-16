/**
 * Runtime on Claude Desktop. Activity: the turn's calls as a strip across the page, what needs a look, what happened as a path,
 * the files that changed. Processes and Services: a card a thing, its address large. Machine: two rings with their ceilings
 * and the last minutes as curves. Tool log: every call, close together, failures lit.
 *
 * The facts, the words and the actions are the plain look's (ui/pane/activity.tsx, ui/pane/runtime.tsx).
 */

import type { RenderElement } from 'claude-code'

import type { ActivityItemView, ActivityView, FileChangeView, JournalEntryView, PaneShell, ResourcesView, RuntimeView, ServiceRowView, TaskRowView } from '../../../types'
import * as fmt from '../../core/format'
import type { Kit } from '../kit'
import { ABOUT_JOURNAL, CALL_STATUS, LOG_FILTERS, attentionCard, changeNote, entryWords, journalChoices, journalEmpty, openAttention, timelineLegend } from '../pane/activity'
import { END_LOOK, OWNER_WORDS, SERVICES_OFF, limitRows, limitsAbout, logBlock, noReading, sentence, serviceActions, serviceFacts, serviceNotices, servicesAbout, taskActions, taskFacts } from '../pane/runtime'
import { buttons, callout, card, clip, diffSquares, emptyState, listItem, note, opener, segmented, timelineStrip, twoUp } from '../primitives'
import { G, readingTone, toneProps } from '../theme'
import { glassUi } from './elements'
import * as figures from './figures'
import * as draw from './ink'
import type { Hue, Icon } from './ink'
import { lead, path, ringOf, stopWords } from './lead'
import { art, cards, more, panel, pill, span } from './parts'
import { arranged, bead, feet, inHue, kept, knob, sunk } from './shared'

type Child = RenderElement | null | false | undefined

// ---------------------------------------------------------------------------
// Activity

function turnLead(kit: Kit, view: ActivityView): RenderElement {
  const t = view.turnSummary
  const time = t.durationMs === null ? null : fmt.duration(t.durationMs)
  const open = openAttention(view)
  const line = view.timeline
  const [first, ...rest] = t.lines
  const isNone = view.turn === 0
  return lead(kit, {
    key: 'turn',
    section: 'runtime',
    hue: 'amber',
    head: k => {
      const { Text } = glassUi(k)
      return [
        pill(k, isNone ? 'Quiet' : t.isRunning ? 'Running' : open > 0 ? `${open} to look at` : 'Done', isNone ? 'steel' : t.isRunning ? 'sky' : open > 0 ? 'amber' : 'mint', { isOn: !isNone, isPulsing: false }),
        <Text size="footnote" dimColor tabular>
          {[time, isNone ? null : fmt.plural(t.tools, 'tool call')].filter(Boolean).join(' · ')}
        </Text>,
      ]
    },
    title: first ?? (isNone ? 'Nothing yet' : 'No tool calls in this turn'),
    text: rest.length > 0 ? rest.join(' · ') : isNone ? 'Claude’s work shows here as it happens.' : null,
    ...(line === null
      ? {}
      : {
          rows: k => {
            const { Box } = glassUi(k)
            return [
              <Box key="turn-chart" flexDirection="column" gap="xs" paddingTop="xs">
                {timelineStrip(k, { key: 'turn-strip', spans: line.spans, from: line.from, to: line.to, width: k.columns })}
                {timelineLegend(k, line)}
              </Box>,
            ]
          },
        }),
  })
}

function entry(k: Kit, e: JournalEntryView): { key: string; glyph: string; tone: 'good' | 'bad' | 'warn' | 'muted' | 'normal' | 'accent' | 'info'; isQuiet: boolean; content: RenderElement } {
  const w = entryWords(e)
  const isQuiet = e.outcome === 'none' && e.type !== 'work'
  return { key: String(e.id), glyph: w.glyph, tone: w.tone, isQuiet, content: stopWords(k, { text: w.title, detail: w.detail, right: fmt.clock(e.until), isDim: isQuiet }) }
}

function journalCard(kit: Kit, view: RuntimeView): RenderElement {
  const j = view.journal
  return card(kit, {
    key: 'journal',
    title: 'What happened',
    aside: j.total === 0 ? undefined : fmt.plural(j.entries.length + j.more, 'entry', 'entries'),
    footer: ABOUT_JOURNAL,
    rows: k => {
      const { Box, Text } = glassUi(k)
      const choices = journalChoices(k, j)
      const out: Child[] = [
        choices.length === 0 ? null : (
          <Box key="journal-choices" flexDirection="row" flexWrap="wrap" alignItems="center" gap="xs">
            {choices.map(c => (
              <Box key={`${c.key}-at`} flexDirection="row" alignItems="center" columnGap={1} flexShrink={0}>
                <Text size="footnote" dimColor>
                  {c.label}
                </Text>
                {c.control.element}
              </Box>
            ))}
          </Box>
        ),
      ]
      if (j.entries.length === 0) return [...out, ...journalEmpty(k, j)]
      // One path to a context, under its name where there are several.
      const groups: { session: number; entries: JournalEntryView[] }[] = []
      for (const e of j.entries) {
        const last = groups.at(-1)
        if (last !== undefined && last.session === e.session) last.entries.push(e)
        else groups.push({ session: e.session, entries: [e] })
      }
      for (const g of groups) {
        if (j.session > 1)
          out.push(
            <Text key={`session-${g.session}-${g.entries[0]!.id}`} size="footnote" weight="semibold" dimColor>
              {g.session === j.session ? `Session ${g.session}, this context` : `Session ${g.session}`}
            </Text>,
          )
        out.push(path(k, `journal-${g.session}-${g.entries[0]!.id}`, g.entries.map(e => entry(k, e))))
      }
      if (j.more > 0) out.push(note(k, `${j.more} earlier`, 'journal-more'))
      return out
    },
  })
}

/** One changed file: its name, how much of it changed, and its lines in place once pressed. */
function fileRow(k: Kit, f: FileChangeView, view: ActivityView, isDim: boolean): RenderElement {
  const { Box, Code, Text } = glassUi(k)
  const isSelected = view.selectedPath === f.path
  return kept(
    'line',
    <Box key={`file-${f.path}`} flexDirection="column" gap="xs">
      <Box flexDirection="row" alignItems="center" columnGap={1.5}>
        <Box flexGrow={1} flexShrink={1} {...clip(k)}>
          {opener(k, { key: `pick-${f.path}`, label: f.display, isOpen: isSelected, isDim, onPress: () => k.actions.selectFile(isSelected ? null : f.path) })}
        </Box>
        {f.hasDiff && !f.isDeleted ? diffSquares(k, { key: `file-${f.path}-squares`, added: f.added, removed: f.removed }) : null}
        <Box flexShrink={0} flexDirection="row" columnGap={0.8}>
          {changeNote(f).map((p, i) => (
            <Text key={`file-${f.path}-${i}`} size="footnote" tabular {...toneProps(isDim ? 'muted' : p.tone)}>
              {p.text}
            </Text>
          ))}
        </Box>
      </Box>
      {isSelected
        ? sunk(k, `diff-${f.path}`, [view.selectedHunks === '' ? emptyState(k, f.hasDiff ? 'No line-level diff recorded for this change.' : 'No tool reported the lines of this change.', 'diff-empty') : <Code source={view.selectedHunks} format="diff" path={f.path} wrap="truncate-end" />])
        : null}
    </Box>,
  )
}

function changesCard(kit: Kit, view: ActivityView): RenderElement {
  const real = view.groups.filter(g => g.id !== 'generated')
  const generated = view.groups.find(g => g.id === 'generated')
  const files = real.flatMap(g => g.files)
  const counted = files.filter(f => f.hasDiff)
  const added = counted.reduce((n, f) => n + f.added, 0)
  const removed = counted.reduce((n, f) => n + f.removed, 0)
  return card(kit, {
    key: 'files',
    title: 'Changes',
    aside: files.length === 0 ? undefined : `${fmt.plural(files.length, 'file')} · +${added} −${removed}`,
    footer: 'From the edit tools’ own results. A file a command created shows without a diff when Claude Code reports none.',
    rows: k => {
      const { Box, Text } = glassUi(k)
      return [
        files.length === 0 ? emptyState(k, generated === undefined ? 'Claude has not changed any files yet.' : 'No project files changed yet.', 'files-empty') : null,
        ...real.map(g => (
          <Box key={`group-${g.id}`} flexDirection="column" gap="xs">
            <Text size="footnote" weight="semibold" dimColor>{`${g.label} · ${g.files.length}`}</Text>
            {arranged(
              k,
              `group-${g.id}-files`,
              g.files.map(f => fileRow(k, f, view, false)),
            )}
          </Box>
        )),
        generated === undefined ? null : (
          <Box key="group-generated" flexDirection="column" gap="xs">
            {opener(k, { key: 'toggle-generated', label: `${generated.label} · ${generated.files.length}`, isOpen: view.showGenerated, isDim: true, onPress: k.actions.toggleGenerated })}
            {view.showGenerated
              ? arranged(
                  k,
                  'generated-files',
                  generated.files.map(f => fileRow(k, f, view, true)),
                )
              : null}
          </Box>
        ),
        files.length === 0 && generated === undefined ? null : buttons(k, [{ key: 'act-clear', label: 'Clear list', onPress: k.actions.clearChanges }], 'files-actions', true),
      ]
    },
  })
}

export function glassActivity(kit: Kit, view: ActivityView | undefined, runtime: RuntimeView | undefined): RenderElement {
  if (view === undefined || runtime === undefined) return note(kit, 'Loading…', 'activity-loading')
  const { Box } = glassUi(kit)
  return (
    <Box key="activity-page" flexDirection="column" gap="sm">
      {turnLead(kit, view)}
      {twoUp(
        kit,
        'activity-cards',
        k => [journalCard(k, runtime)],
        k => [attentionCard(k, view), changesCard(k, view)],
        k => [attentionCard(k, view), journalCard(k, runtime), changesCard(k, view)],
      )}
    </Box>
  )
}

// ---------------------------------------------------------------------------
// Processes and services

/** One thing that runs, in its own card: its name or address large, whose it is, its facts, what can be done with it. */
function thing(k: Kit, input: { key: string; icon: Icon; hue: Hue; title: string; address?: string | null; lines: readonly (string | null)[]; actions: Parameters<typeof buttons>[1]; below?: Child; width?: string }): RenderElement {
  return panel(inHue(k, input.hue), {
    key: input.key,
    title: input.title,
    icon: input.icon,
    hue: input.hue,
    width: input.width,
    rows: r => {
      const { Box, Text } = glassUi(r)
      return [
        input.address === undefined || input.address === null ? null : (
          <Text size="title" weight="semibold" wrap="truncate-end">
            {input.address}
          </Text>
        ),
        <Box key={`${input.key}-facts`} flexDirection="column">
          {input.lines.filter((x): x is string => x !== null && x !== '').map((x, i) => note(r, x, `${input.key}-fact-${i}`))}
        </Box>,
        buttons(r, input.actions, `${input.key}-actions`, true),
        input.below,
      ]
    },
  })
}

/** Things two to a row where there is room, each row as tall as its tallest. */
function grid<T>(kit: Kit, key: string, list: readonly T[], each: (k: Kit, x: T, width: string | undefined) => RenderElement): RenderElement[] {
  const perRow = kit.columns >= 92 ? 2 : 1
  if (perRow === 1) return list.map(x => each(kit, x, undefined))
  const out: RenderElement[] = []
  for (let i = 0; i < list.length; i += perRow) {
    const part = list.slice(i, i + perRow)
    const { Box } = glassUi(kit)
    out.push(cards(kit, `${key}-${i}`, perRow, [...part.map(x => (k: Kit, w: string | undefined) => each(k, x, w)), ...(part.length < perRow ? [() => <Box width="50%" flexShrink={1} minWidth={0} />] : [])]))
  }
  return out
}

const KIND_ICON: Record<string, Icon> = { command: 'terminal', agent: 'agents', workflow: 'branch', monitor: 'eye' }

const taskCard = (k: Kit, t: TaskRowView, log: RuntimeView['log'], width: string | undefined): RenderElement => {
  const isOpen = log !== null && log.id === t.id
  return thing(k, {
    key: `task-${t.id}`,
    icon: KIND_ICON[t.kind] ?? 'terminal',
    hue: t.class === 'persistent' ? 'mint' : 'amber',
    title: t.description,
    address: t.url,
    lines: [taskFacts(k, t), t.command, t.handoff === null ? null : sentence(t.handoff)],
    actions: taskActions(k, t, isOpen),
    below: isOpen ? logBlock(k, log) : null,
    width,
  })
}

/** What leads a page of things that run: a sign, how many, and the way they are known. */
function head(kit: Kit, input: { key: string; icon: Icon; hue: Hue; isOn: boolean; title: string; text?: string | null; help: string; about: string; head?: (k: Kit) => readonly Child[]; side?: Parameters<typeof lead>[1]['side'] }): RenderElement {
  const px = 92
  return lead(kit, { key: input.key, section: 'runtime', hue: input.hue, figure: { element: art(kit, figures.beacon(input.icon, input.hue, input.isOn, px), px, px), px }, title: input.title, text: input.text, help: { about: input.about, text: input.help }, ...(input.head === undefined ? {} : { head: input.head }), ...(input.side === undefined ? {} : { side: input.side }) })
}

export function glassProcesses(kit: Kit, view: RuntimeView | undefined): RenderElement {
  if (view === undefined) return note(kit, 'Loading…', 'processes-loading')
  const { Box } = glassUi(kit)
  const running = view.tasks.filter(t => t.endedAt === null)
  const ended = view.tasks.filter(t => t.endedAt !== null)
  const stay = running.filter(t => t.class === 'persistent').length
  return (
    <Box key="processes-page" flexDirection="column" gap="sm">
      {head(kit, {
        key: 'processes',
        icon: 'terminal',
        hue: 'amber',
        isOn: running.length > 0,
        title: running.length === 0 ? 'Nothing runs in the background' : `${fmt.plural(running.length, 'task')} in the background`,
        text: running.length === 0 ? null : [stay > 0 ? `${stay} ${stay === 1 ? 'keeps' : 'keep'} running` : null, running.length - stay > 0 ? `${running.length - stay} will end by ${running.length - stay === 1 ? 'itself' : 'themselves'}` : null].filter(Boolean).join(' · '),
        about: 'this list',
        help: 'As Claude Code lists them. Stop is Claude Code’s own, for that task alone. What each subagent is doing, with Message, Stop and Resume, is in Agents.',
        // Agents have a section of their own: the way there, not a second list of them.
        head: k => [more(k, { key: 'agents-hint-link', label: 'Agents', onPress: () => k.actions.openAgents() })],
      })}
      {grid(kit, 'tasks', running, (k, t, w) => taskCard(k, t, view.log, w))}
      {ended.length === 0
        ? null
        : card(kit, {
            key: 'ended',
            title: 'Ended lately',
            rows: r =>
              ended.map(t => {
                const look = END_LOOK[t.status ?? ''] ?? { glyph: G.ring, tone: 'muted' as const, word: 'ended' }
                return listItem(r, { key: `ended-${t.id}`, glyph: look.glyph, tone: look.tone, text: t.description, detail: t.command, right: `${look.word} ${fmt.when(t.endedAt, r.now)}`, rightTone: look.tone === 'bad' ? 'bad' : 'muted', isDim: true })
              }),
          })}
    </Box>
  )
}

const serviceCard = (k: Kit, s: ServiceRowView, width: string | undefined): RenderElement =>
  thing(k, {
    key: `service-${s.key}`,
    icon: s.isLocalOnly ? 'screen' : 'globe',
    hue: s.confidence === 'confirmed' ? 'mint' : 'sky',
    title: `${OWNER_WORDS[s.owner]}${s.task === null ? '' : `: ${s.task.description}`}`,
    address: s.url,
    lines: [serviceFacts(k, s), `${s.confidence === 'confirmed' ? 'Confirmed' : 'Likely'}: ${s.why}`],
    actions: serviceActions(k, s),
    width,
  })

export function glassServices(kit: Kit, view: RuntimeView | undefined): RenderElement {
  if (view === undefined) return note(kit, 'Loading…', 'services-loading')
  const { Box } = glassUi(kit)
  const s = view.services
  const none = s.error !== null ? `The ports could not be read: ${s.error}.` : s.rows.length === 0 ? (s.at === null ? 'Looking…' : null) : null
  return (
    <Box key="services-page" flexDirection="column" gap="sm">
      {serviceNotices(s).map(n => callout(kit, n))}
      {head(kit, {
        key: 'services',
        icon: 'globe',
        hue: s.isOn ? 'mint' : 'steel',
        isOn: s.isOn && s.rows.length > 0,
        title: !s.isOn ? 'Services & Ports is off' : s.rows.length === 0 ? (s.at === null && s.error === null ? 'Looking for servers' : 'No server listens') : `${fmt.plural(s.rows.length, 'server')} ${s.rows.length === 1 ? 'listens' : 'listen'}`,
        text: !s.isOn ? SERVICES_OFF : (none ?? (s.rows.length === 0 ? 'No server of this project listens on a port.' : null)),
        about: 'where this comes from',
        help: s.isOn ? servicesAbout(s) : 'One look at a time, never in the background.',
        head: k => {
          const { Text } = glassUi(k)
          return [
            <Box key="services-switch-at" flexDirection="row" alignItems="center" columnGap={1}>
              {knob(k, { key: 'services-switch', label: 'Services & Ports', isOn: s.isOn, hue: 'mint', onPress: () => k.actions.update(d => void (d.runtime.services = !d.runtime.services)) })}
              <Text size="footnote" dimColor>
                {!s.isOn ? 'Off' : s.isLooking ? 'Looking…' : s.at === null ? 'On' : `As of ${fmt.clock(s.at)}`}
              </Text>
            </Box>,
            s.isOn ? more(k, { key: 'services-look', label: 'Look again', onPress: () => k.actions.servicesLook() }) : null,
          ]
        },
      })}
      {s.isOn ? grid(kit, 'services', s.rows, serviceCard) : null}
    </Box>
  )
}

// ---------------------------------------------------------------------------
// Machine

/** One reading: a ring with its ceiling marked, and its last minutes as a curve. */
function reading(kit: Kit, width: string | undefined, input: { key: string; title: string; icon: Icon; hue: Hue; value: number | null; ceiling: number | null; series: readonly number[]; intervalSec: number; marks: { warn: number; bad: number } }): RenderElement {
  const tone = readingTone(input.value, input.ceiling, input.marks)
  const hue: Hue = tone === 'bad' ? 'red' : tone === 'warn' ? 'amber' : input.hue
  const n = input.series.length
  const said = input.value === null ? G.none : `${Math.round(input.value)}%`
  return panel(kit, {
    key: input.key,
    title: input.title,
    icon: input.icon,
    hue,
    width,
    aside: tone === 'bad' ? (input.ceiling === null ? 'high' : 'at its ceiling') : tone === 'warn' ? (input.ceiling === null ? 'getting high' : 'near its ceiling') : input.ceiling === null ? undefined : `ceiling ${input.ceiling}%`,
    asideTone: tone === 'bad' ? 'bad' : tone === 'warn' ? 'warn' : 'muted',
    rows: k => {
      const { Box } = glassUi(k)
      const points = input.series.map((v, i) => `${draw.n(n < 2 ? 1 : i / (n - 1))}:${draw.n(Math.min(100, Math.max(0, v)) / 100)}`).join(',')
      return [
        <Box key={`${input.key}-figures`} flexDirection="row" alignItems="center" gap="md">
          {ringOf(k, { share: (input.value ?? 0) / 100, mark: input.ceiling === null ? 0 : input.ceiling / 100, value: said, sub: 'now', hue, px: 112, alt: `${input.title} ${said}` })}
          <Box flexDirection="column" flexGrow={1} flexShrink={1} minWidth={0} gap="xs">
            {n < 2
              ? note(k, 'Its course shows here after a few readings.', `${input.key}-none`)
              : [span(k, figures.courses(`0,.985;${points}`, input.ceiling === null ? 0 : input.ceiling / 100, hue, true), 84, `${input.title} over the last ${fmt.duration(n * input.intervalSec * 1000)}`), feet(k, `${fmt.duration((n - 1) * input.intervalSec * 1000)} ago`, '', 'now')]}
          </Box>
        </Box>,
      ]
    },
  })
}

export function glassMachine(kit: Kit, pane: PaneShell, resources: ResourcesView | undefined): RenderElement {
  const { Box } = glassUi(kit)
  const r = pane.settings.resources
  const ceilings = resources?.ceilings ?? null
  const live = resources !== undefined && resources.status === 'live' ? resources : null
  return (
    <Box key="machine-page" flexDirection="column" gap="sm">
      {live === null
        ? head(kit, { key: 'machine-none', icon: 'gauge', hue: 'steel', isOn: false, title: 'The machine is not read', text: noReading(resources), about: 'the readings', help: 'Totals of the whole machine, other programs included, read on this machine alone.' })
        : cards(kit, 'machine-readings', kit.columns >= 92 ? 2 : 1, [
            (k, w) => reading(k, w, { key: 'machine-cpu', title: 'Processor', icon: 'chip', hue: 'sky', value: live.cpu, ceiling: ceilings?.cpu ?? null, series: live.cpuSeries, intervalSec: r.intervalSec, marks: { warn: 75, bad: 90 } }),
            (k, w) => reading(k, w, { key: 'machine-ram', title: 'Memory', icon: 'memory', hue: 'violet', value: live.ram, ceiling: ceilings?.ram ?? null, series: live.ramSeries, intervalSec: r.intervalSec, marks: { warn: 80, bad: 92 } }),
          ])}
      {card(kit, { key: 'load', title: 'Limits', aside: live === null ? undefined : `read every ${r.intervalSec} s`, footer: limitsAbout(r.level), rows: k => limitRows(k, pane, resources) })}
    </Box>
  )
}

// ---------------------------------------------------------------------------
// Tool log

/** One call on one line: how it went, the tool, what it was about, how long it took. */
function call(k: Kit, item: ActivityItemView): RenderElement {
  const { Box, Text } = glassUi(k)
  const s = CALL_STATUS[item.status] ?? CALL_STATUS.ok!
  const isQuiet = item.status === 'ok' && item.heavy.length === 0
  const reason = item.status === 'ok' || item.status === 'running' ? null : item.reason
  const isTrouble = item.status === 'error' || item.status === 'denied' || item.status === 'held'
  return (
    <Box key={`call-${item.id}`} flexDirection="row" alignItems="flex-start" columnGap={1.2} {...(isTrouble ? { borderStyle: 'round', borderColor: draw.flat(draw.TONE_HUE[s.tone], 0.3), backgroundColor: draw.flat(draw.TONE_HUE[s.tone], 0.09), paddingX: 'xs' as const, paddingY: 0.4 } : { paddingX: 'xs' as const })}>
      {bead(k, s.glyph, s.tone, isQuiet)}
      <Box width={Math.min(20, Math.max(11, Math.floor(k.columns * 0.16)))} flexShrink={0} {...clip(k)}>
        <Text size="footnote" weight="medium" dimColor={isQuiet ? true : undefined} wrap="truncate-end">
          {`${item.isSubagent ? '↳ ' : ''}${item.tool}`}
        </Text>
      </Box>
      <Box flexGrow={1} flexShrink={1} flexDirection="column" {...clip(k)}>
        <Text size="footnote" dimColor={isQuiet ? true : undefined} wrap="truncate-end">
          {item.label}
        </Text>
        {reason === null || reason === '' ? null : (
          <Text size="footnote" dimColor wrap="truncate-end">
            {reason}
          </Text>
        )}
      </Box>
      <Box flexShrink={0}>
        <Text size="footnote" dimColor tabular>
          {item.endedAt === null ? 'running' : fmt.duration(item.endedAt - item.startedAt)}
        </Text>
      </Box>
    </Box>
  )
}

export function glassLog(kit: Kit, view: ActivityView | undefined): RenderElement {
  if (view === undefined) return note(kit, 'Loading…', 'log-loading')
  const log = view.log
  const isNarrowed = log.search !== '' || log.status !== 'all'
  return card(kit, {
    key: 'calls',
    title: 'Every tool call',
    aside: log.kept === 0 ? undefined : isNarrowed ? `${log.found} of ${log.kept}` : `${view.sessionTools} in this context`,
    footer: 'Newest first, for this context. Subagents’ calls are marked ↳. What looks like a secret is masked.',
    rows: k => {
      const { Box, Input } = glassUi(k)
      return [
        log.kept === 0 ? null : (
          <Box key="log-bar" flexDirection="row" flexWrap="wrap" alignItems="center" justifyContent="space-between" gap="xs">
            {Input === undefined ? null : <Input key="log-search" value={log.search} placeholder="a command, a file, an error" submitLabel="Find" onSubmit={text => k.actions.callsSearch(text)} />}
            {segmented(k, { key: 'log-status', value: log.status, options: LOG_FILTERS, onSelect: v => k.actions.callsStatus(LOG_FILTERS.find(f => f.value === v)?.value ?? 'all') }).element}
          </Box>
        ),
        view.items.length === 0 ? (
          emptyState(k, isNarrowed ? 'No call matches.' : 'No tool calls yet.', 'calls-empty')
        ) : (
          <Box key="calls-list" flexDirection="column" rowGap={0.5}>
            {view.items.slice(0, 60).map(i => call(k, i))}
          </Box>
        ),
        log.found > 60 ? note(k, `${log.found - 60} more`, 'calls-more') : null,
        isNarrowed ? buttons(k, [{ key: 'log-clear', label: 'Show all', onPress: () => k.actions.callsSearch('', true) }], 'log-actions') : null,
      ]
    },
  })
}
