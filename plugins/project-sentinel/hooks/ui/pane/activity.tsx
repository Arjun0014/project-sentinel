/**
 * Runtime → Activity: what happened, as a person would tell it. The run's journal (work, checks, troubles, agents,
 * handoffs, grouped by rules), the turn under way or the last one, what needs a look, and the files it changed.
 * Runtime → Tool log: every call in order, with a search, for debugging and as evidence.
 */

import type { RenderElement } from 'claude-code'

import type { ActivityItemView, ActivityView, AttentionView, ChangeGroupView, FileChangeView, JournalEntryView, JournalFilter, RuntimeView, Tone, TurnTimelineView } from '../../../types'
import * as fmt from '../../core/format'
import { JOURNAL_FILTERS } from '../../features/journal'
import type { Kit } from '../kit'
import { type Control, buttons, card, clip, diffSquares, emptyState, isNative, legend, listItem, note, picker, row, segmented, timelineStrip, twoUp } from '../primitives'
import { G, SVG_COLOR, TIMELINE } from '../theme'

export const CALL_STATUS: Record<string, { glyph: string; tone: Tone }> = {
  running: { glyph: G.run, tone: 'info' },
  ok: { glyph: G.ok, tone: 'good' },
  error: { glyph: G.fail, tone: 'bad' },
  denied: { glyph: G.stop, tone: 'warn' },
  held: { glyph: G.stop, tone: 'warn' },
}

const elapsed = (kit: Kit, since: number): string => fmt.duration(Math.max(0, kit.now - since))

// ---------------------------------------------------------------------------
// This turn

/** The legend under a turn's time strip: the kinds of work that appear in it. */
export function timelineLegend(kit: Kit, timeline: TurnTimelineView): RenderElement {
  const kinds = (['read', 'edit', 'run', 'check', 'web', 'agent', 'other'] as const).filter(kind => timeline.spans.some(s => s.kind === kind))
  // Two kinds drawn alike are one entry.
  const items = kinds.map(kind => ({ label: TIMELINE[kind].label, color: TIMELINE[kind].key, svg: TIMELINE[kind].svg })).filter((x, i, all) => all.findIndex(y => y.label === x.label) === i)
  if (timeline.spans.some(s => s.isFailed)) items.push({ label: 'failed', color: 'error', svg: SVG_COLOR.bad })
  return legend(kit, 'turn-legend', items)
}

function turnCard(kit: Kit, view: ActivityView): RenderElement {
  const { Box, Text } = kit.ui
  const t = view.turnSummary
  const time = t.durationMs === null ? null : fmt.duration(t.durationMs)
  const aside = view.turn === 0 ? undefined : t.isRunning ? `Running${time === null ? '' : ` · ${time}`}` : `${time === null ? '' : `${time} · `}${fmt.plural(t.tools, 'tool call')}`
  const timeline = view.timeline
  return card(kit, {
    key: 'turn',
    title: 'This turn',
    aside,
    rows: k => [
      ...(timeline === null
        ? []
        : [
            // The chart and its legend, a blank line apart from the counted lines under them.
            <Box key="turn-chart" flexDirection="column" marginBottom={t.lines.length === 0 ? 0 : 1}>
              {timelineStrip(k, { key: 'turn-strip', spans: timeline.spans, from: timeline.from, to: timeline.to, width: k.columns })}
              {timelineLegend(k, timeline)}
            </Box>,
          ]),
      ...(t.lines.length === 0
        ? [emptyState(k, view.turn === 0 ? 'Nothing yet. Claude’s work shows here as it happens.' : 'No tool calls in this turn.', 'turn-empty')]
        : t.lines.map((line, i) => (
            <Text key={`turn-line-${i}`} wrap="wrap">
              {line}
            </Text>
          ))),
    ],
  })
}

// ---------------------------------------------------------------------------
// The journal

export const TYPE_GLYPH: Record<JournalEntryView['type'], string> = { work: G.arrow, check: G.ok, problem: G.fail, agent: G.ring, task: G.wait, service: G.dot, milestone: G.square, handoff: G.chevron, cache: G.warn, decision: G.ring, security: G.warn, settings: G.mid }
export const OUTCOME_TONE: Record<JournalEntryView['outcome'], Tone> = { good: 'good', bad: 'bad', warn: 'warn', none: 'muted' }

/** What an entry of the journal says: its mark, its title, the words under it. */
export function entryWords(e: JournalEntryView): { glyph: string; tone: Tone; title: string; detail: string } {
  const files = e.type === 'work' && (e.files?.length ?? 0) > 1 ? e.files!.map(f => f.split('/').pop() ?? f).join(', ') : null
  return {
    glyph: e.outcome === 'bad' ? G.fail : e.outcome === 'warn' ? G.warn : e.outcome === 'good' && e.type !== 'milestone' ? G.ok : TYPE_GLYPH[e.type],
    tone: OUTCOME_TONE[e.outcome],
    title: `${e.title}${e.n > 1 && e.type !== 'work' ? ` ${e.n} times` : ''}`,
    detail: [e.agent, files, e.detail, e.type === 'milestone' || e.milestone === null ? null : `for “${e.milestone}”`].filter((x): x is string => x !== null).join(' · '),
  }
}

function entryRow(kit: Kit, e: JournalEntryView): RenderElement {
  const w = entryWords(e)
  return listItem(kit, { key: `entry-${e.id}`, glyph: w.glyph, tone: w.tone, text: w.title, detail: w.detail, right: fmt.clock(e.until), isDim: e.outcome === 'none' && e.type !== 'work' })
}

type Journal = RuntimeView['journal']
/** The journal's choices, as many as make a difference: what is shown, from which contexts, by whom, for which milestone. */
export function journalChoices(k: Kit, j: Journal): { key: string; label: string; control: Control }[] {
  const q = j.query
  const set = k.actions.journalQuery
  if (j.total === 0) return []
  return [
    { key: 'journal-filter', label: 'Show', control: picker(k, { key: 'journal-filter', value: q.filter, options: JOURNAL_FILTERS.map(f => ({ value: f.id, label: f.label })), onSelect: v => set({ filter: v as JournalFilter }) }) },
    ...(j.session > 1 ? [{ key: 'journal-scope', label: 'From', control: segmented(k, { key: 'journal-scope', value: q.scope, options: [{ value: 'run', label: 'The whole run' }, { value: 'context', label: 'This context' }], onSelect: v => set({ scope: v === 'context' ? 'context' : 'run' }) }) }] : []),
    ...(j.agents.length > 0
      ? [{ key: 'journal-who', label: 'By', control: picker(k, { key: 'journal-who', value: q.agent ?? '*', options: [{ value: '*', label: 'Everyone' }, { value: 'main', label: 'Claude itself' }, ...j.agents.map(a => ({ value: a, label: a }))], onSelect: v => set({ agent: v === '*' ? null : v }) }) }]
      : []),
    ...(j.milestones.length > 1
      ? [{ key: 'journal-for', label: 'For', control: picker(k, { key: 'journal-for', value: q.milestone ?? '*', options: [{ value: '*', label: 'Every milestone' }, ...j.milestones.map(m => ({ value: m, label: m }))], onSelect: v => set({ milestone: v === '*' ? null : v }) }) }]
      : []),
  ]
}

export const ABOUT_JOURNAL = 'Grouped by rules from what Claude Code reported, kept with the run. Every single call is in the tool log.'

/** With nothing to list: why, and the way back to all of it where a choice hides it. */
export function journalEmpty(k: Kit, j: Journal): RenderElement[] {
  const q = j.query
  const isNarrowed = j.total > 0 && (q.filter !== 'all' || q.agent !== null || q.milestone !== null || q.scope !== 'run')
  const all = isNarrowed ? buttons(k, [{ key: 'journal-all', label: 'Show everything', onPress: () => k.actions.journalQuery({ filter: 'all', scope: 'run', agent: null, milestone: null }) }], 'journal-actions') : null
  return [emptyState(k, isNarrowed ? 'Nothing of that kind in this run.' : 'Nothing yet. Work, checks and handoffs show here as they happen.', 'journal-empty'), ...(all === null ? [] : [all])]
}

function journalCard(kit: Kit, view: RuntimeView): RenderElement {
  const { Text } = kit.ui
  const j = view.journal
  return card(kit, {
    key: 'journal',
    title: 'What happened',
    aside: j.total === 0 ? undefined : fmt.plural(j.entries.length + j.more, 'entry', 'entries'),
    footer: ABOUT_JOURNAL,
    rows: k => {
      const out: RenderElement[] = journalChoices(k, j).map(c => row(k, c))
      if (j.entries.length === 0) return [...out, ...journalEmpty(k, j)]
      let session = -1
      for (const e of j.entries) {
        if (e.session !== session && j.session > 1) {
          session = e.session
          out.push(
            <Text key={`session-${e.session}-${e.id}`} dimColor bold>
              {e.session === j.session ? `Session ${e.session}, this context` : `Session ${e.session}`}
            </Text>,
          )
        }
        out.push(entryRow(k, e))
      }
      if (j.more > 0) out.push(note(k, `${j.more} earlier`, 'journal-more'))
      return out
    },
  })
}

// ---------------------------------------------------------------------------
// Attention

export function attentionRow(kit: Kit, a: AttentionView): RenderElement {
  const tried = a.attempts > 1 ? `tried ${a.attempts}×` : null
  const detail = [a.reason, tried].filter((x): x is string => x !== null && x !== '').join(' · ')
  switch (a.kind) {
    case 'failed':
      return a.state === 'recovered'
        ? listItem(kit, { key: `att-${a.id}`, glyph: G.ok, tone: 'good', text: a.title, detail, right: 'recovered', rightTone: 'good', isDim: true })
        : listItem(kit, { key: `att-${a.id}`, glyph: G.fail, tone: 'bad', text: a.title, detail, right: 'unresolved', rightTone: 'bad' })
    case 'blocked':
      return listItem(kit, { key: `att-${a.id}`, glyph: G.stop, tone: 'warn', text: a.title, detail, right: 'blocked', rightTone: 'warn' })
    case 'held':
      return listItem(kit, { key: `att-${a.id}`, glyph: G.stop, tone: 'warn', text: a.title, detail, right: 'held back', rightTone: 'warn' })
    case 'running':
      return listItem(kit, { key: `att-${a.id}`, glyph: G.run, tone: 'info', text: a.title, right: `running ${elapsed(kit, a.since)}`, rightTone: 'info' })
    case 'slow':
      return listItem(kit, { key: `att-${a.id}`, glyph: G.warn, tone: 'warn', text: a.title, detail: 'Took longer than usual', right: a.durationMs === null ? 'slow' : fmt.duration(a.durationMs) })
    // A finished milestone whose files changed since it was verified: its verification is stale, never "wrong".
    case 'stale':
      return listItem(kit, { key: `att-${a.id}`, glyph: G.warn, tone: 'warn', text: a.title, detail: a.reason, right: 'verification stale', rightTone: 'warn' })
  }
}

/** How many of them still ask for a look. */
export const openAttention = (view: ActivityView): number => view.attention.filter(a => (a.kind === 'failed' && a.state === 'unresolved') || a.kind === 'blocked' || a.kind === 'held' || a.kind === 'stale').length

export function attentionCard(kit: Kit, view: ActivityView): RenderElement | null {
  if (view.attention.length === 0) return null
  const open = openAttention(view)
  const running = view.attention.filter(a => a.kind === 'running').length
  return card(kit, {
    key: 'attention',
    title: 'Attention',
    aside: open > 0 ? `${open} open` : running > 0 ? `${running} still running` : 'all clear',
    asideTone: open > 0 ? 'warn' : running > 0 ? 'info' : 'good',
    rows: k => [
      ...view.attention.map(a => attentionRow(k, a)),
      // Stale verification is accepted where the milestones are.
      view.attention.some(a => a.kind === 'stale')
        ? buttons(k, [{ key: 'attention-evidence', label: 'See the milestones', onPress: () => k.actions.setTab('run', 'mission') }], 'attention-actions')
        : null,
    ],
  })
}

// ---------------------------------------------------------------------------
// Changes

export function changeNote(f: FileChangeView): { text: string; tone: Tone }[] {
  if (f.isDeleted) return [{ text: 'deleted', tone: 'muted' }]
  if (!f.hasDiff) return [{ text: f.isCreated ? 'new · diff unavailable' : 'diff unavailable', tone: 'muted' }]
  const counts: { text: string; tone: Tone }[] = [{ text: `+${f.added}`, tone: 'good' }]
  if (f.removed > 0 || !f.isCreated) counts.push({ text: `−${f.removed}`, tone: 'bad' })
  if (f.isCreated) counts.push({ text: 'new', tone: 'muted' })
  return counts
}

function fileRow(kit: Kit, f: FileChangeView, view: ActivityView, isDim: boolean): RenderElement {
  const { Box, Button, Code, Text } = kit.ui
  const isSelected = view.selectedPath === f.path
  const parts = changeNote(f)
  return (
    <Box key={`file-${f.path}`} flexDirection="column">
      <Box flexDirection="row" columnGap={1}>
        <Box flexGrow={1} flexShrink={1} {...clip(kit)}>
          <Button
            key={`pick-${f.path}`}
            label={`${isSelected ? G.down : G.arrow} ${f.display}`}
            plain
            dimColor={!isSelected}
            onPress={() => kit.actions.selectFile(isSelected ? null : f.path)}
          />
        </Box>
        {f.hasDiff && !f.isDeleted ? (
          <Box flexShrink={0} alignItems="center">
            {diffSquares(kit, { key: `file-${f.path}-squares`, added: f.added, removed: f.removed })}
          </Box>
        ) : null}
        <Box flexShrink={0}>
          <Text>
            {parts.map((p, i) => (
              <Text key={`file-${f.path}-${i}`} color={p.tone === 'good' ? 'success' : p.tone === 'bad' ? 'error' : undefined} dimColor={p.tone === 'muted' || isDim ? true : undefined}>
                {`${i > 0 ? ' ' : ''}${p.text}`}
              </Text>
            ))}
          </Text>
        </Box>
      </Box>
      {isSelected ? (
        <Box key={`diff-${f.path}`} flexDirection="column" marginLeft={2}>
          {view.selectedHunks === '' ? (
            emptyState(kit, f.hasDiff ? 'No line-level diff recorded for this change.' : 'No tool reported the lines of this change.', 'diff-empty')
          ) : (
            <Code source={view.selectedHunks} format="diff" path={f.path} wrap="truncate-end" />
          )}
        </Box>
      ) : null}
    </Box>
  )
}

function groupBlock(kit: Kit, g: ChangeGroupView, view: ActivityView): RenderElement {
  const { Box, Text } = kit.ui
  return (
    <Box key={`group-${g.id}`} flexDirection="column">
      <Text dimColor bold>{`${g.label.toUpperCase()}  ${g.files.length}`}</Text>
      {g.files.map(f => fileRow(kit, f, view, false))}
    </Box>
  )
}

function changesCard(kit: Kit, view: ActivityView): RenderElement {
  const { Box, Button } = kit.ui
  const real = view.groups.filter(g => g.id !== 'generated')
  const generated = view.groups.find(g => g.id === 'generated')
  let added = 0
  let removed = 0
  for (const g of real) for (const f of g.files) if (f.hasDiff) (added += f.added), (removed += f.removed)
  const count = real.reduce((n, g) => n + g.files.length, 0)
  return card(kit, {
    key: 'files',
    title: 'Changes',
    aside: count === 0 ? undefined : `${fmt.plural(count, 'file')}  +${added} −${removed}`,
    footer: 'From the edit tools’ own results. A file a command created shows without a diff when Claude Code reports none.',
    rows: k => [
      count === 0 && generated === undefined ? emptyState(k, 'Claude has not changed any files yet.', 'files-empty') : null,
      count === 0 && generated !== undefined ? emptyState(k, 'No project files changed yet.', 'files-none-real') : null,
      ...real.map(g => groupBlock(k, g, view)),
      generated === undefined ? null : (
        <Box key="group-generated" flexDirection="column">
          <Button
            key="toggle-generated"
            label={`${view.showGenerated ? G.down : G.arrow} ${generated.label} · ${generated.files.length}`}
            plain
            dimColor
            onPress={kit.actions.toggleGenerated}
          />
          {view.showGenerated ? generated.files.map(f => fileRow(k, f, view, true)) : null}
        </Box>
      ),
      count === 0 && generated === undefined ? null : buttons(k, [{ key: 'act-clear', label: 'Clear list', onPress: kit.actions.clearChanges }], 'files-actions'),
    ],
  })
}

// ---------------------------------------------------------------------------
// Every tool call (the secondary view)

function callItem(kit: Kit, item: ActivityItemView): RenderElement {
  const s = CALL_STATUS[item.status] ?? CALL_STATUS.ok!
  return listItem(kit, {
    key: `call-${item.id}`,
    glyph: s.glyph,
    tone: s.tone,
    text: `${item.isSubagent ? '↳ ' : ''}${item.tool}  ${item.label}`,
    detail: item.status === 'ok' || item.status === 'running' ? null : item.reason,
    right: item.endedAt === null ? 'running' : fmt.duration(item.endedAt - item.startedAt),
    isDim: item.status === 'ok' && item.heavy.length === 0,
  })
}

export const LOG_FILTERS: readonly { value: ActivityView['log']['status']; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'trouble', label: 'Failed' },
  { value: 'shell', label: 'Commands' },
  { value: 'edits', label: 'Edits' },
  { value: 'agents', label: 'Agents' },
]

function rawCard(kit: Kit, view: ActivityView): RenderElement {
  const { Text, Input } = kit.ui
  const log = view.log
  const isNarrowed = log.search !== '' || log.status !== 'all'
  return card(kit, {
    key: 'calls',
    title: 'Every tool call',
    aside: log.kept === 0 ? undefined : isNarrowed ? `${log.found} of ${log.kept}` : `${view.sessionTools} in this context`,
    footer: 'Newest first, for this context. Subagents’ calls are marked ↳. What looks like a secret is masked.',
    rows: k => [
      log.kept === 0 || Input === undefined
        ? null
        : row(k, { key: 'log-search', label: 'Find', control: { element: <Input key="log-search" value={log.search} placeholder="a command, a file, an error" submitLabel={isNative(k) ? 'Find' : 'find'} onSubmit={text => k.actions.callsSearch(text)} />, width: isNative(k) ? 36 : 30 } }),
      log.kept === 0 ? null : row(k, { key: 'log-status', label: 'Show', control: segmented(k, { key: 'log-status', value: log.status, options: LOG_FILTERS, onSelect: v => k.actions.callsStatus(LOG_FILTERS.find(f => f.value === v)?.value ?? 'all') }) }),
      ...(view.items.length === 0 ? [emptyState(k, isNarrowed ? 'No call matches.' : 'No tool calls yet.', 'calls-empty')] : view.items.slice(0, 60).map(item => callItem(k, item))),
      log.found > 60 ? (
        <Text key="calls-more" dimColor>
          {`${log.found - 60} more`}
        </Text>
      ) : null,
      isNarrowed ? buttons(k, [{ key: 'log-clear', label: 'Show all', onPress: () => k.actions.callsSearch('', true) }], 'log-actions') : null,
    ],
  })
}

// ---------------------------------------------------------------------------
// The views

export function activityPage(kit: Kit, view: ActivityView | undefined, runtime: RuntimeView | undefined): RenderElement {
  if (view === undefined || runtime === undefined) return note(kit, 'Loading…', 'activity-loading')
  return twoUp(
    kit,
    'activity-page',
    k => [attentionCard(k, view), journalCard(k, runtime)],
    k => [turnCard(k, view), changesCard(k, view)],
    k => [turnCard(k, view), attentionCard(k, view), journalCard(k, runtime), changesCard(k, view)],
  )
}

export function logPage(kit: Kit, view: ActivityView | undefined): RenderElement {
  return view === undefined ? note(kit, 'Loading…', 'log-loading') : rawCard(kit, view)
}
