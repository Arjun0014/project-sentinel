/**
 * Agents on Claude Desktop. Now: Claude at the head, and each agent hung under the one that started it, with what it does, its
 * own plan as a bar, and Stop and Message. Access: the kind of agent as a lit group, then what it may use.
 *
 * The facts, the words and the actions are the plain look's (ui/pane/agents.tsx, ui/pane/agentPolicy.tsx).
 */

import type { RenderElement } from 'claude-code'

import type { AgentRowView, ExtensionRowView, ExtensionsView, OpsView } from '../../../types'
import * as fmt from '../../core/format'
import { AGENT_CATEGORIES } from '../../core/settings'
import { CATEGORY_LABEL } from '../../features/agentModels'
import type { Kit } from '../kit'
import { ABOUT_ACCESS } from '../pane/agentPolicy'
import { ABOUT_AGENTS, WORKFLOW_NOTE, agentWords, emptyText, hierarchyOf, isAliveRow, look } from '../pane/agents'
import { buttons, card, clip, emptyState, listItem, note, row, segmented, switchControl, twoUp } from '../primitives'
import { G, toneProps } from '../theme'
import { STATE_WORD } from './dashboard'
import { glassUi } from './elements'
import * as draw from './ink'
import type { Hue } from './ink'
import { lead, ringOf } from './lead'
import { actions, allClear, face, lamp, more, pill, span } from './parts'
import { alone, arranged, sunk } from './shared'

const isOpen = (ops: OpsView, id: string): boolean => ops.ui.expanded.includes(id)

/** What is behind an agent's line: its model and size, where it came from, its answer, its latest calls. */
function details(k: Kit, a: AgentRowView, w: ReturnType<typeof agentWords>): RenderElement {
  const { Box, Text } = glassUi(k)
  return sunk(k, `agent-${a.id}-details`, [
    <Box key={`agent-${a.id}-known`} flexDirection="column">
      {note(k, w.facts, `agent-${a.id}-facts`)}
      {note(k, w.origin, `agent-${a.id}-origin`)}
      {note(k, `Id ${a.id}`, `agent-${a.id}-id`)}
    </Box>,
    a.result === null ? null : <Text wrap="wrap">{a.result}</Text>,
    ...a.recent.map((c, i) => listItem(k, { key: `agent-${a.id}-call-${i}`, glyph: c.status === 'running' ? G.run : c.status === 'ok' ? G.ok : G.fail, tone: c.status === 'running' ? 'info' : c.status === 'ok' ? 'muted' : 'bad', text: c.label, isDim: c.status === 'ok' })),
  ])
}

/** One agent in a place of its own: lit while it works, quiet once it ended. */
function agentCard(k: Kit, ops: OpsView, a: AgentRowView): RenderElement {
  const { Box, Text, Input } = glassUi(k)
  const l = look(a.status)
  const alive = isAliveRow(a)
  const w = agentWords(k, a)
  const hue: Hue = a.isFailed ? 'red' : alive ? 'purple' : 'steel'
  const inner: Kit = { ...k, columns: Math.max(16, k.columns - 4) }
  const isMessaging = ops.ui.messaging === a.id && Input !== undefined
  return (
    <Box key={`agent-${a.id}`} flexDirection="column" gap="xs" {...face(hue, alive ? 0.12 : 0.06, alive ? 0.36 : 0.2)} paddingX="md" paddingY="md">
      <Box flexDirection="row" alignItems="center" columnGap={1.2}>
        {lamp(k, a.isFailed ? 'red' : 'purple', alive || a.isFailed)}
        <Box flexDirection="row" alignItems="center" columnGap={1} flexGrow={1} flexShrink={1} {...clip(k)}>
          <Box flexShrink={1} {...clip(k)}>
            <Text weight="semibold" dimColor={alive ? undefined : true} wrap="truncate-end">
              {w.name}
            </Text>
          </Box>
          {w.about === null ? null : (
            <Box flexShrink={2} {...clip(k)}>
              <Text size="footnote" dimColor wrap="truncate-end">
                {w.about}
              </Text>
            </Box>
          )}
        </Box>
        <Box flexShrink={0}>
          <Text size="footnote" tabular {...toneProps(a.isFailed ? 'bad' : l.tone === 'info' ? 'info' : 'muted')}>
            {w.right}
          </Text>
        </Box>
      </Box>
      {w.now === null ? null : (
        <Text size="footnote" dimColor maxLines={2}>
          {w.now}
        </Text>
      )}
      {a.plan === null ? null : (
        <Box key={`agent-${a.id}-plan`} flexDirection="column" gap="xs">
          {span(k, draw.milestones(a.plan.track.join(','), false), 8, `${a.plan.done} of ${a.plan.total} of its own steps done`)}
          <Text size="footnote" wrap="truncate-end">
            {`${a.plan.done} of ${a.plan.total}${a.plan.current === null ? '' : ` · ${a.plan.current}`}`}
          </Text>
        </Box>
      )}
      {a.note === null ? null : note(k, a.note, `agent-${a.id}-note`)}
      {w.compacted === null ? null : note(k, w.compacted, `agent-${a.id}-compacted`)}
      {isOpen(ops, a.id) ? details(inner, a, w) : null}
      {isMessaging ? (
        <Box key={`agent-${a.id}-msg`} flexDirection="column" gap="xs">
          <Input key={`agent-${a.id}-text`} value="" rows={2} placeholder={alive ? 'Stop after this file' : 'Pick up where you stopped and finish the review'} submitLabel={alive ? 'Send' : 'Resume'} onSubmit={text => k.actions.agentMessage(a.id, text)} />
          {buttons(k, [{ key: `agent-${a.id}-msg-cancel`, label: 'Cancel', onPress: () => k.actions.editMessage(null) }], `agent-${a.id}-msg-acts`, true)}
        </Box>
      ) : (
        <Box key={`agent-${a.id}-acts`} flexDirection="row" alignItems="center" columnGap={1}>
          {actions(k, `agent-${a.id}-buttons`, [
            { key: `agent-${a.id}-message`, label: 'Message', icon: 'send', size: 'small', onPress: () => k.actions.editMessage(a.id), isHidden: !a.canMessage || Input === undefined },
            { key: `agent-${a.id}-resume`, label: 'Resume', icon: 'run', size: 'small', onPress: () => k.actions.editMessage(a.id), isHidden: !a.canResume || Input === undefined },
            { key: `agent-${a.id}-stop`, label: 'Stop', size: 'small', onPress: () => k.actions.agentStop(a.id), isHidden: !a.canStop },
          ])}
          <Box flexGrow={1} />
          {more(k, { key: `ops-more-${a.id}`, label: isOpen(ops, a.id) ? 'Less' : 'Details', onPress: () => k.actions.toggleOpsRow(a.id) })}
        </Box>
      )}
    </Box>
  )
}

/** Agents under the one that started them, each step in with a line at its left. */
function tree(k: Kit, ops: OpsView, rows: readonly AgentRowView[]): RenderElement[] {
  const { Box } = glassUi(k)
  const hung = (key: string, depth: number, element: RenderElement): RenderElement =>
    depth === 0 ? (
      element
    ) : (
      <Box key={key} flexDirection="row" alignItems="stretch" columnGap={1.2} marginLeft={Math.min(3, depth) * 1.6}>
        <Box width={0.14} flexShrink={0} backgroundColor={draw.flat('purple', 0.45)} />
        <Box flexDirection="column" flexGrow={1} flexShrink={1} minWidth={0}>
          {element}
        </Box>
      </Box>
    )
  return hierarchyOf(rows).flatMap(e => {
    if (e.kind === 'agent') {
      const depth = Math.min(3, e.depth)
      return [hung(`hung-${e.row.id}`, depth, agentCard({ ...k, columns: k.columns - depth * 3 }, ops, e.row))]
    }
    const done = e.rows.filter(r => !isAliveRow(r)).length
    return [
      listItem(k, { key: `workflow-${e.runId}`, glyph: G.chevron, tone: done === e.rows.length ? 'muted' : 'info', text: `Workflow ${e.runId}`, right: `${done} of ${fmt.plural(e.rows.length, 'agent')} ended`, detail: WORKFLOW_NOTE }),
      ...e.rows.map(r => hung(`hung-${r.id}`, 1, agentCard({ ...k, columns: k.columns - 3 }, ops, r))),
    ]
  })
}

export function glassAgents(kit: Kit, ops: OpsView | undefined): RenderElement {
  if (ops === undefined) return note(kit, 'Loading…', 'agents-loading')
  const { Box } = glassUi(kit)
  const alive = ops.agents.filter(isAliveRow)
  const ended = ops.agents.filter(a => !isAliveRow(a))
  const most = ops.agentLimits?.concurrent ?? null
  const px = kit.columns >= 84 ? 120 : 104
  const state = draw.STATE_HUE[ops.main.state]
  const running = (k: Kit) =>
    alive.length === 0
      ? card(k, { key: 'agents-running', title: 'Running now', icon: 'agents', hue: 'purple', rows: r => [allClear(r, 'agents-none', 'No subagent', emptyText(ops, ended.length), 'agents', 'purple')] })
      : card(k, { key: 'agents-running', title: 'Running now', icon: 'agents', hue: 'purple', aside: String(alive.length), rows: r => tree(r, ops, alive) })
  const earlier = (k: Kit) => (ended.length === 0 ? null : card(k, { key: 'agents-ended', title: 'Earlier', aside: 'last 10 minutes', rows: r => tree(r, ops, ended) }))
  return (
    <Box key="agents-page" flexDirection="column" gap="sm">
      {lead(kit, {
        key: 'ops-agents',
        section: 'agents',
        hue: 'purple',
        figure: {
          element: ringOf(kit, {
            // Of the agents Claude Code runs at once, where it says how many; else only whether there are any.
            share: most !== null && most > 0 ? alive.length / most : alive.length > 0 ? 1 : 0,
            value: String(alive.length),
            sub: most === null ? 'running' : `of ${most} at once`,
            hue: 'purple',
            to: 'pink',
            px,
            alt: `${fmt.plural(alive.length, 'agent')} running`,
          }),
          px,
        },
        head: k => [pill(k, STATE_WORD[ops.main.state], state.hue, { isOn: ops.isTurnRunning, isPulsing: false }), more(k, { key: 'ops-agents-link', label: 'What Claude may start', onPress: () => k.actions.setTab('agents', 'policy') })],
        title: alive.length === 0 ? 'Claude works alone' : `Claude and ${fmt.plural(alive.length, 'agent')}`,
        text: ops.main.text,
        meta: 'The main conversation',
        help: { about: 'what is told of agents', text: ABOUT_AGENTS },
      })}
      {ended.length === 0 ? running(kit) : twoUp(kit, 'agents-cards', k => [running(k)], k => [earlier(k)])}
    </Box>
  )
}

// ---------------------------------------------------------------------------
// Access

export function glassAgentAccess(kit: Kit, x: ExtensionsView | undefined): RenderElement {
  if (x === undefined) return note(kit, 'Loading…', 'agent-access-loading')
  const { Box } = glassUi(kit)
  const limited = (c: string): number => x.agents.limited.find(l => l.kind === c)?.n ?? 0
  const label = CATEGORY_LABEL[x.agents.kind as keyof typeof CATEGORY_LABEL] ?? x.agents.kind
  const offered = (rows: readonly ExtensionRowView[]) => rows.filter(r => r.visibility !== 'off')
  const servers = offered(x.servers)
  const tools = offered(x.tools)
  const line = (k: Kit, r: ExtensionRowView): RenderElement => {
    const isOff = x.agents.off.includes(r.id)
    return row(k, {
      key: `access-${r.id}`,
      label: r.name,
      subtitle: r.kind === 'mcp' && r.tools !== null ? fmt.plural(r.tools, 'tool') : undefined,
      isDim: isOff,
      control: switchControl(k, { key: `access-${r.id}`, isOn: !isOff, onPress: () => k.actions.accessSet(x.agents.kind, r.id, !isOff) }),
    })
  }
  const nothing = (k: Kit) => emptyState(k, x.at === null ? 'Reading what Claude Code lists…' : `Nothing optional is offered, so there is nothing to keep from ${label} agents.`, 'access-none')
  return (
    <Box key="agent-access-page" flexDirection="column" gap="sm">
      {card(kit, {
        key: 'agent-access',
        title: 'What agents may use',
        aside: x.agents.limited.length === 0 ? 'no limits' : `${fmt.plural(x.agents.limited.length, 'kind')} limited`,
        footer: ABOUT_ACCESS,
        rows: k => [
          x.can.tools ? null : note(k, `Limiting agents needs Claude Code ${x.since.tools} or newer.`, 'access-old', 'warn'),
          alone(k, segmented(k, { key: 'access-kind', value: x.agents.kind, options: AGENT_CATEGORIES.map(c => ({ value: c, label: `${CATEGORY_LABEL[c]}${limited(c) === 0 ? '' : ` · ${limited(c)} off`}` })), onSelect: v => k.actions.accessKind(v) })),
          x.can.tools && servers.length + tools.length === 0 ? nothing(k) : null,
        ],
      })}
      {!x.can.tools || servers.length + tools.length === 0
        ? null
        : twoUp(
            kit,
            'agent-access-cards',
            k => [servers.length === 0 ? null : card(k, { key: 'agent-servers', title: 'MCP servers', icon: 'server', hue: 'sky', aside: `for ${label}`, rows: r => servers.map(s => line(r, s)) })],
            k => [tools.length === 0 ? null : card(k, { key: 'agent-tools', title: 'Claude Code’s optional tools', aside: `for ${label}`, rows: r => arranged(r, 'agent-tools-list', tools.map(t => line(r, t))) })],
          )}
    </Box>
  )
}
