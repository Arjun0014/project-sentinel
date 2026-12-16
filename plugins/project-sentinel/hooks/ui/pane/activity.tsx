/**
 * Runtime → Activity: what happened, as a person would tell it. The turn under way or the last one (where its time went
 * and what it did, in counted lines), what needs a look, and the files it changed, real project changes first.
 * Runtime → Tool log: every call in order, for debugging and as evidence.
 */

import type { RenderElement } from 'claude-code'

import type { ActivityItemView, ActivityView, AttentionView, ChangeGroupView, FileChangeView, Tone, TurnTimelineView } from '../../../types'
import * as fmt from '../../core/format'
import type { Kit } from '../kit'
import { buttons, card, clip, diffSquares, emptyState, legend, listItem, note, timelineStrip, twoUp } from '../primitives'
import { G, SVG_COLOR, TIMELINE } from '../theme'

const CALL_STATUS: Record<string, { glyph: string; tone: Tone }> = {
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
function timelineLegend(kit: Kit, timeline: TurnTimelineView): RenderElement {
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
// Attention

function attentionRow(kit: Kit, a: AttentionView): RenderElement {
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

function attentionCard(kit: Kit, view: ActivityView): RenderElement | null {
  if (view.attention.length === 0) return null
  const open = view.attention.filter(a => (a.kind === 'failed' && a.state === 'unresolved') || a.kind === 'blocked' || a.kind === 'held' || a.kind === 'stale').length
  const running = view.attention.filter(a => a.kind === 'running').length
  return card(kit, {
    key: 'attention',
    title: 'Attention',
    aside: open > 0 ? `${open} open` : running > 0 ? `${running} still running` : 'all clear',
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

function changeNote(f: FileChangeView): { text: string; tone: Tone }[] {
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

function rawCard(kit: Kit, view: ActivityView): RenderElement {
  const { Text } = kit.ui
  return card(kit, {
    key: 'calls',
    title: 'All tool calls',
    aside: view.sessionTools === 0 ? undefined : `${view.sessionTools} in this context`,
    footer: 'Newest first. Subagents’ calls are marked ↳.',
    rows: k =>
      view.items.length === 0
        ? [emptyState(k, 'No tool calls yet.', 'calls-empty')]
        : [
            ...view.items.slice(0, 60).map(item => callItem(k, item)),
            view.items.length > 60 ? (
              <Text key="calls-more" dimColor>
                {`${view.items.length - 60} more`}
              </Text>
            ) : null,
          ],
  })
}

// ---------------------------------------------------------------------------
// The views

export function activityPage(kit: Kit, view: ActivityView | undefined): RenderElement {
  if (view === undefined) return note(kit, 'Loading…', 'activity-loading')
  return twoUp(
    kit,
    'activity-page',
    k => [turnCard(k, view), attentionCard(k, view)],
    k => [changesCard(k, view)],
  )
}

export function logPage(kit: Kit, view: ActivityView | undefined): RenderElement {
  return view === undefined ? note(kit, 'Loading…', 'log-loading') : rawCard(kit, view)
}
