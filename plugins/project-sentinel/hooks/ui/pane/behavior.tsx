/**
 * Settings → Behavior: how Claude works, and how it writes to you. One card per system: its title names it and carries
 * its live state, the first row says what it does and holds its switch, and its finer settings follow only while it is
 * on. A row never repeats its card's title.
 */

import type { RenderElement } from 'claude-code'

import type { LiveModel, PaneModel, PaneShell } from '../../../types'
import { ANSWER_STYLE_INFO } from '../../core/answers'
import { ANSWER_STYLES } from '../../core/settings'
import type { Kit } from '../kit'
import { card, link, note, picker, row, segmented, stepper, switchControl, twoUp } from '../primitives'

export const EFFORT_WORD: Record<string, string> = { max: 'Maximum', xhigh: 'Extra High', high: 'High', medium: 'Medium', low: 'Low' }

/**
 * Whether Frontier Max reached Claude in this context, from the requests themselves (app/ledger.ts):
 * how it travelled and the effort the latest request was sent with. One quiet line; amber only when
 * a request went out without it, or when it is off but a held section still says it is on.
 */
export function frontierDeliveryText(d: PaneModel['frontier']['delivery']): { text: string; tone: 'normal' | 'muted' | 'warn' } {
  const effort = d.effort === null ? '' : ` · at your ${EFFORT_WORD[d.effort] ?? d.effort} effort`
  const how: Record<string, string> = {
    system: 'in the system prompt',
    'held+note': 'as a note (the cached system prompt keeps its earlier section)',
    held: 'in the held system prompt',
    context: 'with the prompt (this setup skips the system prompt’s hook)',
    none: 'nowhere',
  }
  switch (d.state) {
    case 'delivered':
      return { text: `Delivered ${how[d.method ?? 'system']}${d.isFirstRequest === true ? ' from the first request' : ''}${effort}`, tone: 'normal' }
    case 'waiting':
      return { text: 'Reaches Claude with its next request', tone: 'muted' }
    case 'missing':
      return { text: `Not delivered: the last request went out without it${effort}`, tone: 'warn' }
    case 'stale':
      return { text: 'Off, but the cached system prompt still has it until the note saying so goes with Claude’s next tool results or prompt', tone: 'warn' }
    case 'off':
      return { text: 'Off', tone: 'muted' }
  }
}

/** The line's own words for each state: "Reached Claude" stands only over a delivery that was seen. */
const DELIVERY_LABEL: Record<PaneModel['frontier']['delivery']['state'], string> = {
  delivered: 'Reached Claude in this context',
  waiting: 'On its way to Claude',
  missing: 'Did not reach Claude',
  stale: 'Still with Claude for now',
  off: 'Off',
}

function frontierDeliveryRow(k: Kit, d: PaneModel['frontier']['delivery']): RenderElement {
  const t = frontierDeliveryText(d)
  return row(k, { key: 'fr-delivery', label: DELIVERY_LABEL[d.state], subtitle: t.text, subtitleTone: t.tone })
}

const STRICTNESS_HINT: Record<string, string> = {
  lenient: 'Only obvious hand-backs',
  standard: 'Clear signs the job is unfinished',
  strict: 'Any unverified or unfinished work',
}

export function behaviorPage(kit: Kit, pane: PaneShell, live: LiveModel | undefined): RenderElement {
  if (live === undefined) return note(kit, 'Loading…', 'behavior-loading')
  const s = pane.settings
  const st = pane.status
  const u = kit.actions.update
  const style = s.answers.style
  const info = ANSWER_STYLE_INFO[style]
  const native = pane.nativeOutputStyle

  const answersCard = (kit: Kit) =>
    card(kit, {
        key: 'answers',
        title: 'Answer style',
        aside: native === null ? undefined : 'Paused',
        asideTone: 'warn',
        // Why it is paused is never behind a mark.
        isFooterShown: native !== null,
        footer:
          native !== null
            ? `Claude Code’s own output style, ${native}, is in use and takes precedence. Set it back to Default in Claude Code (/config) to use these.`
            : (info.note ?? undefined),
        rows: k => [
          row(k, {
            key: 'an-style',
            label: 'How Claude writes to you',
            subtitle: info.hint,
            control: picker(k, {
              key: 'an-style',
              value: style,
              options: ANSWER_STYLES.map(v => ({ value: v, label: ANSWER_STYLE_INFO[v].label, hint: ANSWER_STYLE_INFO[v].hint })),
              onSelect: v => u(d => void (d.answers.style = ANSWER_STYLES.find(x => x === v) ?? 'standard')),
            }),
          }),
          native === null && info.sample !== null && row(k, { key: 'an-sample', label: 'For example', subtitle: `“${info.sample}”` }),
          native === null &&
            style === 'quest' &&
            row(k, { key: 'an-quest', label: 'Your progress', control: link(k, { key: 'an-quest', label: 'Run', onPress: () => kit.actions.setTab('run', 'mission') }) }),
        ],
      })
  const frontierCard = (kit: Kit) =>
    card(kit, {
        key: 'frontier',
        title: 'Frontier Max',
        aside: s.frontier.enabled ? st.frontier.text : undefined,
        // What it is, plainly: a policy in Claude's instructions. Never the model, never the effort.
        footer:
          'Gives Claude an engineering policy: investigate before acting, finish the job, verify before calling it done. The model and the effort stay yours, in Claude Code (/model, /effort). “This context” is read from the requests themselves, not from what Claude says.',
        rows: k => [
          row(k, {
            key: 'fr-on',
            label: 'Hold Claude to senior-engineer standards',
            control: switchControl(k, { key: 'fr-on', isOn: s.frontier.enabled, onPress: () => u(d => void (d.frontier.enabled = !d.frontier.enabled)) }),
          }),
          (s.frontier.enabled || live.frontier.delivery.state === 'stale') && frontierDeliveryRow(k, live.frontier.delivery),
        ],
      })
  const guardCard = (kit: Kit) =>
    card(kit, {
        key: 'guard',
        title: 'Lazy-exit guard',
        aside: s.guard.enabled ? st.guard.text : undefined,
        rows: k => [
          row(k, {
            key: 'gu-on',
            label: 'Keep Claude going when it stops early',
            control: switchControl(k, { key: 'gu-on', isOn: s.guard.enabled, onPress: () => u(d => void (d.guard.enabled = !d.guard.enabled)) }),
          }),
          s.guard.enabled &&
            row(k, {
              key: 'gu-strict',
              label: 'Strictness',
              subtitle: STRICTNESS_HINT[s.guard.strictness],
              control: segmented(k, {
                key: 'gu-strict',
                value: s.guard.strictness,
                options: [
                  { value: 'lenient', label: 'Lenient' },
                  { value: 'standard', label: 'Standard' },
                  { value: 'strict', label: 'Strict' },
                ],
                onSelect: v => u(d => void (d.guard.strictness = (['lenient', 'standard', 'strict'].includes(v) ? v : 'standard') as typeof d.guard.strictness)),
              }),
            }),
          s.guard.enabled &&
            row(k, {
              key: 'gu-turn',
              label: 'Times per turn',
              subtitle: 'At most this many nudges in one turn',
              isGuide: true,
              control: stepper(k, {
                key: 'gu-turn',
                display: String(s.guard.maxPerTurn),
                onDecrease: s.guard.maxPerTurn > 1 ? () => u(d => void (d.guard.maxPerTurn -= 1)) : undefined,
                onIncrease: s.guard.maxPerTurn < 5 ? () => u(d => void (d.guard.maxPerTurn += 1)) : undefined,
              }),
            }),
          s.guard.enabled &&
            row(k, {
              key: 'gu-model',
              label: 'Smart check',
              subtitle: 'A small model call when the signs are unclear',
              control: switchControl(k, { key: 'gu-model', isOn: s.guard.modelCheck, onPress: () => u(d => void (d.guard.modelCheck = !d.guard.modelCheck)) }),
            }),
        ],
      })
  const qaCard = (kit: Kit) =>
    card(kit, {
        key: 'qa',
        title: 'Release check',
        rows: k => [
          row(k, {
            key: 'qa-on',
            label: 'Test before calling work done',
            subtitle: 'And say plainly what could not be checked',
            control: switchControl(k, { key: 'qa-on', isOn: s.qa.enabled, onPress: () => u(d => void (d.qa.enabled = !d.qa.enabled)) }),
          }),
        ],
      })
  const progressCard = (kit: Kit) =>
    card(kit, {
        key: 'progress',
        title: 'Run progress',
        footer:
          pane.planSource === 'tasks'
            ? 'Counted from Claude Code’s own task list.'
            : 'Claude Code offers no task list here, so Control Room gives Claude a small milestones tool. Progress is done of total, never estimated.',
        rows: k => [
          pane.planSource === 'tasks'
            ? row(k, { key: 'pr-source', label: 'Milestones', subtitle: 'From Claude’s task list', value: 'Automatic', valueTone: 'muted' })
            : row(k, {
                key: 'pr-milestones',
                label: 'Keep milestones for the run',
                subtitle: s.progress.milestones ? 'Claude records its steps; Run and the status bar count them' : 'No run progress is shown',
                control: switchControl(k, { key: 'pr-milestones', isOn: s.progress.milestones, onPress: () => u(d => void (d.progress.milestones = !d.progress.milestones)) }),
              }),
        ],
      })
  return twoUp(
    kit,
    'behavior',
    k => [answersCard(k), frontierCard(k), progressCard(k)],
    k => [guardCard(k), qaCard(k)],
  )
}
