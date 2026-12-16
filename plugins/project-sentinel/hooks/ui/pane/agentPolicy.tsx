/**
 * Agents → Policy: what subagents Claude may start, the model each kind of work gets, and the session's advisor. None
 * of it touches the main conversation's model or effort.
 */

import type { RenderElement } from 'claude-code'

import type { AgentModelChoice, ExtensionRowView, ExtensionsView, LiveModel, OpsView, PaneModel, PaneShell } from '../../../types'
import { AGENT_CATEGORIES } from '../../core/settings'
import { CATEGORY_LABEL as AGENT_CATEGORY_LABEL, SUGGESTED as SUGGESTED_AGENT_MODELS } from '../../features/agentModels'
import * as fmt from '../../core/format'
import type { Kit } from '../kit'
import { card, emptyState, link, listItem, note, picker, row, stepper, switchControl, twoUp } from '../primitives'
import { G } from '../theme'

const AGENT_HINT: Record<string, string> = {
  unrestricted: 'Claude may run helpers in parallel',
  limit: 'Past the limit, Claude waits or does it itself',
  ask: 'You approve each one',
  block: 'Claude works alone; agent types are hidden from it',
}

/** A subagent's model under the Agent Model Policy: only what Claude Code takes at a spawn. */
const AGENT_MODEL_OPTIONS: readonly { value: AgentModelChoice; label: string; hint: string }[] = [
  { value: 'agent', label: 'Agent’s own', hint: 'its definition’s model, or Claude’s choice' },
  { value: 'session', label: 'Session model', hint: 'the main conversation’s model' },
  { value: 'haiku', label: 'Haiku', hint: 'fastest, lowest cost' },
  { value: 'sonnet', label: 'Sonnet', hint: 'balanced' },
  { value: 'opus', label: 'Opus', hint: 'deep work' },
  { value: 'fable', label: 'Fable', hint: 'the most capable' },
]

const asChoice = (v: string): AgentModelChoice => AGENT_MODEL_OPTIONS.find(m => m.value === v)?.value ?? 'agent'

/**
 * The session's advisor: Claude Code's server-side advisor tool, a stronger model Claude consults at key moments.
 * One per session (subagents inherit it where Claude Code pairs it with their model); set with Claude Code's own
 * /advisor, and shown as the setting reads back, with its calls in this context.
 */
function advisorRow(k: Kit, a: PaneModel['models']['advisor']) {
  const used = a.uses + a.agentUses
  const subtitle =
    a.available === null
      ? 'Claude Code offers no advisor in this session'
      : a.configured === null
        ? 'A stronger model Claude can consult at key moments. Session-wide: subagents inherit it'
        : [a.pairing !== null && !a.pairing.isPaired ? `Not used: it ${a.pairing.text}` : used === 0 ? 'Not consulted yet in this context' : `Consulted ${used}× in this context${a.agentUses > 0 ? ` (${a.agentUses} by subagents)` : ''}`, a.lastSet !== null && a.lastSet.outcome !== 'applied' ? `last change not applied: run /advisor ${a.lastSet.to}` : null].filter(Boolean).join(' · ')
  if (a.available === null) return row(k, { key: 'mo-advisor', label: 'Advisor', subtitle, value: a.configured ?? 'Not available', valueTone: 'muted' })
  const hint = a.isConfirmed ? 'consulted at key moments' : 'if this account has it: Claude Code says if not'
  const options = [{ value: 'off', label: 'Off', hint: 'no advisor' }, ...a.available.map(m => ({ value: m, label: m.charAt(0).toUpperCase() + m.slice(1), hint }))]
  return row(k, {
    key: 'mo-advisor',
    label: 'Advisor',
    subtitle,
    control: picker(k, { key: 'mo-advisor', value: a.configured ?? 'off', options, onSelect: v => k.actions.setAdvisor(v) }),
  })
}

/**
 * A model as Claude Code names it in its own footer: `claude-opus-5-5[1m]` → `Opus 5.5`,
 * `claude-haiku-4-5-20251001` → `Haiku 4.5`, the alias `sonnet` → `Sonnet`. Any other id keeps its
 * own spelling without the `claude-` prefix and a date suffix.
 */
export function modelName(id: string): string {
  const bare = id.replace(/\[1m\]$/i, '')
  const m = /^(?:claude-)?(haiku|sonnet|opus|fable)(?:-(\d{1,2})(?:-(\d{1,2}))?)?(?=$|-\d{8}$)/i.exec(bare)
  if (m === null) return bare.replace(/^claude-/, '').replace(/-\d{8}$/, '')
  const family = m[1]!.charAt(0).toUpperCase() + m[1]!.slice(1).toLowerCase()
  return m[2] === undefined ? family : `${family} ${m[2]}${m[3] === undefined ? '' : `.${m[3]}`}`
}

export function agentPolicyPage(kit: Kit, pane: PaneShell, live: LiveModel | undefined, ops: OpsView | undefined): RenderElement {
  const bounds = ops?.agentLimits ?? null
  if (live === undefined) return note(kit, 'Loading…', 'agent-policy-loading')
  const s = pane.settings
  const u = kit.actions.update
  const allowedCard = (kit: Kit) =>
    card(kit, {
        key: 'agents',
        title: 'What Claude may start',
        aside: live.agents.running.length > 0 ? `${live.agents.running.length} running` : undefined,
        link: { label: 'See what is running', onPress: () => kit.actions.openAgents() },
        footer: bounds === null ? undefined : `Claude Code’s own bounds: ${bounds.concurrent} at once, ${bounds.depth === 1 ? 'no agent starts another' : `nested ${bounds.depth} deep`}${bounds.isBackgroundEnabled ? '' : ', none in the background'}.`,
        rows: k => [
          row(k, {
            key: 'sa-mode',
            label: 'Allowed',
            subtitle: AGENT_HINT[s.subagents.mode],
            control: picker(k, {
              key: 'sa-mode',
              value: s.subagents.mode,
              options: [
                { value: 'unrestricted', label: 'No limit', hint: 'helpers run in parallel' },
                { value: 'limit', label: 'Up to a number', hint: 'at most a few at once' },
                { value: 'ask', label: 'Ask each time', hint: 'you approve each one' },
                { value: 'block', label: 'None', hint: 'Claude works alone' },
              ],
              onSelect: v => u(d => void (d.subagents.mode = (['unrestricted', 'limit', 'ask', 'block'].includes(v) ? v : 'unrestricted') as typeof d.subagents.mode)),
            }),
          }),
          s.subagents.mode === 'limit' &&
            row(k, {
              key: 'sa-limit',
              label: 'At most',
              control: stepper(k, {
                key: 'sa-limit',
                display: String(s.subagents.limit),
                onDecrease: s.subagents.limit > 1 ? () => u(d => void (d.subagents.limit -= 1)) : undefined,
                onIncrease: s.subagents.limit < 16 ? () => u(d => void (d.subagents.limit += 1)) : undefined,
              }),
            }),
          s.subagents.mode === 'limit' &&
            row(k, {
              key: 'sa-team',
              label: 'Count teammates',
              subtitle: 'Agent-team teammates count toward the limit',
              control: switchControl(k, { key: 'sa-team', isOn: s.subagents.countTeammates, onPress: () => u(d => void (d.subagents.countTeammates = !d.subagents.countTeammates)) }),
            }),
          ...live.agents.running.map(a => listItem(k, { key: `agent-${a.id}`, glyph: G.dot, tone: 'info', text: `${a.type}  ${a.description}`, right: a.status })),
        ],
      })
  const modelsCard = (kit: Kit) =>
    card(kit, {
        key: 'models',
        title: 'Models',
        footer: 'A prompt cache belongs to one model: switching the main conversation re-sends its whole context uncached. A subagent starts a fresh context of its own, so its model costs the main cache nothing.',
        rows: k => {
          const p = s.agentModels
          const known = new Set(live.models.resolved.map(r => r.alias))
          const options = AGENT_MODEL_OPTIONS.filter(o => o.value !== 'fable' || known.has('fable') || AGENT_CATEGORIES.some(c => p[c] === 'fable'))
          const last = live.models.decisions.at(-1)
          return [
            row(k, {
              key: 'mo-main',
              label: 'Main conversation',
              subtitle: 'Chosen in Claude Code (/model). Control Room never switches it',
              value: live.models.session === '' ? 'Claude Code’s' : modelName(live.models.session),
              valueTone: 'muted',
            }),
            row(k, {
              key: 'mo-guard',
              label: 'Cache protection',
              subtitle: s.cache.guardModelSwitch ? 'Asks before a model switch re-sends 100k+ warm cached tokens' : 'A model switch is not asked about',
              control: link(k, { key: 'mo-guard', label: s.cache.guardModelSwitch ? 'On' : 'Off', onPress: () => kit.actions.setTab('context', 'cache') }),
            }),
            row(k, {
              key: 'mo-agents',
              label: 'Agent models by kind of work',
              subtitle: p.enabled ? 'Each subagent gets the model set for its kind of work' : 'Each subagent runs on its own definition’s model, or Claude’s choice',
              control: switchControl(k, {
                key: 'mo-agents',
                isOn: p.enabled,
                onPress: () =>
                  u(d => {
                    d.agentModels.enabled = !d.agentModels.enabled
                    // Turned on with nothing chosen yet: start from the suggested policy (cheap search, careful debugging).
                    if (d.agentModels.enabled && AGENT_CATEGORIES.every(c => d.agentModels[c] === 'agent')) for (const c of AGENT_CATEGORIES) d.agentModels[c] = SUGGESTED_AGENT_MODELS[c]
                  }),
              }),
            }),
            ...(p.enabled
              ? AGENT_CATEGORIES.map(c =>
                  row(k, {
                    key: `mo-${c}`,
                    label: AGENT_CATEGORY_LABEL[c],
                    control: picker(k, { key: `mo-${c}`, value: p[c], options, onSelect: v => u(d => void (d.agentModels[c] = asChoice(v))) }),
                  }),
                )
              : []),
            p.enabled && p.overrides.length > 0 && row(k, { key: 'mo-overrides', label: 'Per agent', subtitle: p.overrides.map(o => `${o.type} → ${o.model}`).join(' · ') }),
            p.enabled && last !== undefined && row(k, { key: 'mo-last', label: 'Latest agent', subtitle: last.agent, value: last.model === null ? 'its own model' : modelName(last.model), valueTone: 'muted' }),
            advisorRow(k, live.models.advisor),
          ]
        },
      })
  return twoUp(
    kit,
    'agent-policy',
    k => [allowedCard(k)],
    k => [modelsCard(k)],
  )
}

// ---------------------------------------------------------------------------
// Access

/** What a limit is, and how a kind is told. */
export const ABOUT_ACCESS = 'Only ever less than Claude itself has, and within Claude Code’s own permissions. A kind is told from the agent’s type and the words of its task.'

/**
 * Agents → Access: what one kind of agent may not use, on top of what is hidden from everyone here. An agent starts a
 * fresh context of its own, so a limit holds from the next one it starts and costs the main cache nothing.
 */
export function agentAccessPage(kit: Kit, x: ExtensionsView | undefined): RenderElement {
  if (x === undefined) return note(kit, 'Loading…', 'agent-access-loading')
  const { Box } = kit.ui
  const limitedOf = (c: string): number => x.agents.limited.find(l => l.kind === c)?.n ?? 0
  const label = AGENT_CATEGORY_LABEL[x.agents.kind as keyof typeof AGENT_CATEGORY_LABEL] ?? x.agents.kind
  const offered = (rows: readonly ExtensionRowView[]) => rows.filter(r => r.visibility !== 'off')
  const servers = offered(x.servers)
  const tools = offered(x.tools)
  const switchRow = (k: Kit, r: ExtensionRowView): RenderElement => {
    const isOff = x.agents.off.includes(r.id)
    return row(k, {
      key: `access-${r.id}`,
      label: r.name,
      subtitle: r.kind === 'mcp' ? (r.tools === null ? 'MCP server' : `MCP server · ${fmt.plural(r.tools, 'tool')}`) : undefined,
      isDim: isOff,
      control: switchControl(k, { key: `access-${r.id}`, isOn: !isOff, onPress: () => k.actions.accessSet(x.agents.kind, r.id, !isOff) }),
    })
  }
  const hasTools = x.can.tools && tools.length > 0
  return (
    <Box flexDirection="column">
      {card(kit, {
        key: 'agent-access',
        title: 'What agents may use',
        aside: x.agents.limited.length === 0 ? 'no limits' : `${fmt.plural(x.agents.limited.length, 'kind')} limited`,
        footer: hasTools ? undefined : ABOUT_ACCESS,
        rows: k => [
          x.can.tools ? null : note(k, `Limiting agents needs Claude Code ${x.since.tools} or newer.`, 'access-old', 'warn'),
          row(k, {
            key: 'access-kind',
            label: 'Kind of agent',
            control: picker(k, { key: 'access-kind', value: x.agents.kind, options: AGENT_CATEGORIES.map(c => ({ value: c, label: AGENT_CATEGORY_LABEL[c], ...(limitedOf(c) === 0 ? {} : { hint: `${limitedOf(c)} kept from it` }) })), onSelect: v => k.actions.accessKind(v) }),
          }),
          ...(x.can.tools ? servers.map(r => switchRow(k, r)) : []),
          x.can.tools && servers.length + tools.length === 0 ? emptyState(k, x.at === null ? 'Reading what Claude Code lists…' : `Nothing optional is offered, so there is nothing to keep from ${label} agents.`, 'access-none') : null,
        ],
      })}
      {hasTools ? card(kit, { key: 'agent-tools', title: 'Claude Code’s optional tools', aside: `for ${label}`, footer: ABOUT_ACCESS, rows: k => tools.map(r => switchRow(k, r)) }) : null}
    </Box>
  )
}
