/**
 * Runtime → Processes, Services and Machine: what Claude has running in the background across contexts, which of it
 * listens on which port, and how hard the machine works. Stop is Claude Code's own, for one task; a program outside
 * Claude's tasks is shown and never touched. The load limits are advice to Claude, never an OS limit.
 */

import type { RenderElement } from 'claude-code'

import type { PaneShell, ResourcesView, RuntimeView, ServiceRowView, TaskRowView, Tone } from '../../../types'
import * as fmt from '../../core/format'
import type { Kit } from '../kit'
import { buttons, callout, card, clip, emptyState, gauge, listItem, note, picker, row, stepper, switchControl, twoUp } from '../primitives'
import { G, readingTone } from '../theme'

const LEVELS = [
  { value: 'off', label: 'Off', hint: 'readings only' },
  { value: 'low', label: 'Low', hint: 'CPU 50% · RAM 75%' },
  { value: 'medium', label: 'Medium', hint: 'CPU 70% · RAM 85%' },
  { value: 'high', label: 'High', hint: 'CPU 90% · RAM 92%' },
  { value: 'custom', label: 'Custom', hint: 'your own ceilings' },
]

export const KIND_WORDS: Record<string, string> = { command: 'Command', agent: 'Agent', workflow: 'Workflow', monitor: 'Monitor' }

/** "240 MB", "1.3 GB". */
export const memoryWords = (bytes: number): string => (bytes >= 1_073_741_824 ? `${(bytes / 1_073_741_824).toFixed(1)} GB` : `${Math.max(1, Math.round(bytes / 1_048_576))} MB`)

/** The end of a task's output, in a box of its own under its row. */
export function logBlock(k: Kit, log: NonNullable<RuntimeView['log']>): RenderElement {
  const { Box, Code } = k.ui
  return (
    <Box key={`log-${log.id}`} flexDirection="column" marginLeft={2}>
      {log.error !== null
        ? note(k, sentence(log.error), 'log-error')
        : log.text === null
          ? note(k, 'Reading…', 'log-reading')
          : log.text.trim() === ''
            ? note(k, 'Nothing written yet.', 'log-empty')
            : <Code source={log.text} wrap="truncate-end" />}
      {log.text === null || log.text.trim() === '' ? null : note(k, `The last lines at ${fmt.clock(log.at)}. What looks like a secret is masked.`, 'log-note')}
    </Box>
  )
}

export const sentence = (text: string): string => `${text.charAt(0).toUpperCase()}${text.slice(1)}.`

/** A task's facts in one line: what it is, why it stays, since when, what it holds. */
export const taskFacts = (k: Kit, t: TaskRowView): string =>
  [
    KIND_WORDS[t.kind] ?? t.kind,
    t.class === 'persistent' ? (t.why ?? 'keeps running') : null,
    t.fromSession !== null ? `since session ${t.fromSession}` : t.since === null ? null : `since ${fmt.when(t.since, k.now)}`,
    t.memory === null ? null : memoryWords(t.memory),
  ]
    .filter((x): x is string => x !== null)
    .join(' · ')

/** What can be done with a task. */
export const taskActions = (k: Kit, t: TaskRowView, isOpen: boolean): { key: string; label: string; isHidden?: boolean; onPress: () => void }[] => [
  { key: `log-${t.id}`, label: isOpen ? 'Hide output' : 'Output', isHidden: !t.hasLog, onPress: () => k.actions.taskLog(isOpen ? null : t.id) },
  { key: `copy-${t.id}`, label: 'Copy address', isHidden: t.url === null, onPress: () => k.actions.copy(t.url ?? '', k.surface) },
  { key: `stop-${t.id}`, label: 'Stop', onPress: () => k.actions.stopTask(t.id) },
]

function taskBlock(k: Kit, t: TaskRowView, log: RuntimeView['log']): RenderElement {
  const { Box, Text } = k.ui
  const isOpen = log?.id === t.id
  return (
    <Box key={`task-${t.id}`} flexDirection="column">
      <Box flexDirection="row" columnGap={1} alignItems="flex-start">
        <Box width={2} flexShrink={0}>
          <Text color={t.class === 'persistent' ? 'success' : 'suggestion'}>{t.class === 'persistent' ? G.dot : G.run}</Text>
        </Box>
        <Box flexGrow={1} flexShrink={1} flexDirection="column" {...clip(k)}>
          <Text bold wrap="truncate-end">
            {t.description}
          </Text>
          {t.url === null ? null : <Text wrap="truncate-end">{t.url}</Text>}
          <Text dimColor wrap="wrap">
            {taskFacts(k, t)}
          </Text>
          {t.command === null ? null : (
            <Text dimColor wrap="truncate-end">
              {t.command}
            </Text>
          )}
          {t.handoff === null ? null : (
            <Text dimColor wrap="wrap">
              {sentence(t.handoff)}
            </Text>
          )}
        </Box>
      </Box>
      <Box marginLeft={3} flexDirection="column">
        {buttons(
          k,
          taskActions(k, t, isOpen),
          `task-${t.id}-actions`,
          true,
        )}
        {isOpen && log !== null ? logBlock(k, log) : null}
      </Box>
    </Box>
  )
}

export const END_LOOK: Record<string, { glyph: string; tone: Tone; word: string }> = {
  completed: { glyph: G.ok, tone: 'good', word: 'finished' },
  failed: { glyph: G.fail, tone: 'bad', word: 'failed' },
  killed: { glyph: G.stop, tone: 'muted', word: 'stopped' },
}

export function processesPage(kit: Kit, view: RuntimeView | undefined): RenderElement {
  if (view === undefined) return note(kit, 'Loading…', 'processes-loading')
  const running = view.tasks.filter(t => t.endedAt === null)
  const ended = view.tasks.filter(t => t.endedAt !== null)
  return twoUp(
    kit,
    'processes-page',
    k => [
      card(k, {
        key: 'processes',
        title: 'Running in the background',
        aside: running.length === 0 ? undefined : String(running.length),
        footer: 'As Claude Code lists them. Stop is Claude Code’s own, for that task alone.',
        rows: r => (running.length === 0 ? [emptyState(r, 'Nothing runs in the background.', 'processes-none')] : running.map(t => taskBlock(r, t, view.log))),
      }),
    ],
    k => [
      ended.length === 0
        ? null
        : card(k, {
            key: 'ended',
            title: 'Ended lately',
            rows: r =>
              ended.map(t => {
                const look = END_LOOK[t.status ?? ''] ?? { glyph: G.ring, tone: 'muted' as Tone, word: 'ended' }
                return listItem(r, { key: `ended-${t.id}`, glyph: look.glyph, tone: look.tone, text: t.description, detail: t.command, right: `${look.word} ${fmt.when(t.endedAt, r.now)}`, rightTone: look.tone === 'bad' ? 'bad' : 'muted', isDim: true })
              }),
          }),
      agentsHint(k),
    ],
  )
}

/** Agents have a section of their own: the way there, not a second list of them. */
function agentsHint(k: Kit): RenderElement {
  return card(k, { key: 'agents-hint', title: 'Agents', link: { label: 'Open', onPress: () => k.actions.openAgents() }, rows: r => [note(r, 'What each subagent is doing, with Message, Stop and Resume, is in Agents.', 'agents-hint-note')] })
}

// ---------------------------------------------------------------------------
// Services

export const OWNER_WORDS: Record<ServiceRowView['owner'], string> = { task: 'Claude’s background task', session: 'Started by this session', project: 'This project’s', used: 'Used by Claude' }

export const serviceFacts = (k: Kit, s: ServiceRowView): string =>
  [s.name, `process ${s.pid}`, s.startedAt === null ? null : `since ${fmt.when(s.startedAt, k.now)}`, s.memory === null ? null : memoryWords(s.memory), s.isLocalOnly ? 'this machine only' : 'reachable from your network'].filter((x): x is string => x !== null).join(' · ')

export const serviceActions = (k: Kit, s: ServiceRowView): { key: string; label: string; isHidden?: boolean; onPress: () => void }[] => [
  { key: `service-copy-${s.port}`, label: 'Copy address', onPress: () => k.actions.copy(s.url, k.surface) },
  { key: `service-task-${s.port}`, label: 'Its task', isHidden: s.task === null, onPress: () => k.actions.setTab('runtime', 'processes') },
]

function serviceBlock(k: Kit, s: ServiceRowView): RenderElement {
  const { Box, Text } = k.ui
  return (
    <Box key={`service-${s.key}`} flexDirection="column">
      <Box flexDirection="row" columnGap={1} alignItems="flex-start">
        <Box width={2} flexShrink={0}>
          <Text color="success">{G.dot}</Text>
        </Box>
        <Box flexGrow={1} flexShrink={1} flexDirection="column" {...clip(k)}>
          <Text bold wrap="truncate-end">
            {s.url}
          </Text>
          <Text wrap="wrap">{`${OWNER_WORDS[s.owner]}${s.task === null ? '' : `: ${s.task.description}`}`}</Text>
          <Text dimColor wrap="wrap">
            {`${s.confidence === 'confirmed' ? 'Confirmed' : 'Likely'}: ${s.why}`}
          </Text>
          <Text dimColor wrap="wrap">
            {serviceFacts(k, s)}
          </Text>
        </Box>
      </Box>
      <Box marginLeft={3}>
        {buttons(
          k,
          serviceActions(k, s),
          `service-${s.key}-actions`,
          true,
        )}
      </Box>
    </Box>
  )
}

export const ports = (list: readonly number[]): string => (list.length === 0 ? '' : ` (${list.length === 1 ? 'port' : 'ports'} ${list.join(', ')})`)

/** A port that was taken, a server that runs twice: told above the list. */
export function serviceNotices(s: RuntimeView['services']): Parameters<typeof callout>[1][] {
  const c = s.conflict
  return [
    ...(c === null || c.holder === null || c.holder === 'nothing any more' ? [] : [{ key: 'port-taken', tone: 'warn' as const, title: `Port ${c.port} was taken`, text: `${c.what} could not start at ${fmt.clock(c.at)}: the port is held by ${c.holder}.` }]),
    ...s.duplicates.map((d, i) => ({ key: `twice-${i}`, tone: 'warn' as const, title: 'The same server runs twice', text: `${d.what}${ports(d.ports)}. Stop the one that is not needed, in Processes.` })),
  ]
}

/** Where the list comes from, and what is left out of it. */
export function servicesAbout(s: RuntimeView['services']): string {
  const others = s.others === 0 || s.at === null ? '' : ` ${s.others === 1 ? 'One other program listens' : `${s.others} other programs listen`} here: not Claude’s, so not shown.`
  return `Read from this machine’s own list of listening ports when a server starts, at a handoff, and when you open this page.${others} A fresh context is told of what runs here, so it does not start it again.`
}

export const SERVICES_OFF = 'Off: Project Sentinel does not look at ports. Processes still lists Claude’s background tasks.'

export function servicesPage(kit: Kit, view: RuntimeView | undefined): RenderElement {
  const { Box } = kit.ui
  if (view === undefined) return note(kit, 'Loading…', 'services-loading')
  const s = view.services
  const u = kit.actions.update
  return (
    <Box flexDirection="column">
      {serviceNotices(s).map(n => callout(kit, n))}
      {card(kit, {
        key: 'services',
        title: 'Services',
        aside: !s.isOn ? 'off' : s.isLooking ? 'looking…' : s.at === null ? undefined : `as of ${fmt.clock(s.at)}`,
        footer: s.isOn ? servicesAbout(s) : undefined,
        rows: k => [
          !s.isOn ? note(k, SERVICES_OFF, 'services-off') : null,
          s.isOn && s.error !== null ? note(k, `The ports could not be read: ${s.error}.`, 'services-error', 'warn') : null,
          ...(s.isOn ? s.rows.map(x => serviceBlock(k, x)) : []),
          s.isOn && s.rows.length === 0 && s.error === null ? emptyState(k, s.at === null ? 'Looking…' : 'No server of this project listens on a port.', 'services-none') : null,
          row(k, {
            key: 'services-switch',
            label: 'Services & Ports',
            subtitle: 'One look at a time, never in the background',
            control: switchControl(k, { key: 'services-switch', isOn: s.isOn, onPress: () => u(d => void (d.runtime.services = !d.runtime.services)) }),
          }),
          s.isOn ? buttons(k, [{ key: 'services-look', label: 'Look again', onPress: () => k.actions.servicesLook() }], 'services-actions') : null,
        ],
      })}
    </Box>
  )
}

// ---------------------------------------------------------------------------
// Machine

/** The load's limits: which, your own ceilings, what happens past them, what it did so far. */
export function limitRows(k: Kit, pane: PaneShell, resources: ResourcesView | undefined): (RenderElement | false)[] {
  const u = k.actions.update
  const r = pane.settings.resources
  const ceilings = resources?.ceilings ?? null
  return [
    row(k, {
      key: 'res-level',
      label: 'Limit',
      subtitle: r.level === 'off' ? 'No ceilings' : r.level === 'custom' ? 'Your own ceilings' : `Ceilings at CPU ${ceilings?.cpu ?? r.cpu}% · RAM ${ceilings?.ram ?? r.ram}%`,
      control: picker(k, { key: 'res-level', value: r.level, options: LEVELS, onSelect: v => u(d => void (d.resources.level = (['off', 'low', 'medium', 'high', 'custom'].includes(v) ? v : 'off') as typeof d.resources.level)) }),
    }),
    r.level === 'custom' &&
      row(k, {
        key: 'res-cpu',
        label: 'CPU ceiling',
        control: stepper(k, {
          key: 'res-cpu',
          display: `${r.cpu}%`,
          onDecrease: r.cpu > 10 ? () => u(d => void (d.resources.cpu = Math.max(10, d.resources.cpu - 5))) : undefined,
          onIncrease: r.cpu < 100 ? () => u(d => void (d.resources.cpu = Math.min(100, d.resources.cpu + 5))) : undefined,
        }),
      }),
    r.level === 'custom' &&
      row(k, {
        key: 'res-ram',
        label: 'Memory ceiling',
        control: stepper(k, {
          key: 'res-ram',
          display: `${r.ram}%`,
          onDecrease: r.ram > 10 ? () => u(d => void (d.resources.ram = Math.max(10, d.resources.ram - 5))) : undefined,
          onIncrease: r.ram < 100 ? () => u(d => void (d.resources.ram = Math.min(100, d.resources.ram + 5))) : undefined,
        }),
      }),
    r.level !== 'off' &&
      row(k, {
        key: 'res-enf',
        label: 'When over',
        control: picker(k, {
          key: 'res-enf',
          value: r.enforcement,
          options: [
            { value: 'inform', label: 'Just tell Claude' },
            { value: 'limit', label: 'Hold extra heavy jobs' },
            { value: 'strict', label: 'Hold all heavy jobs' },
          ],
          onSelect: v => u(d => void (d.resources.enforcement = (['inform', 'limit', 'strict'].includes(v) ? v : 'limit') as typeof d.resources.enforcement)),
        }),
      }),
    r.level !== 'off' && resources !== undefined && (resources.noticesSent > 0 || resources.refused > 0) && note(k, `${fmt.plural(resources.noticesSent, 'notice')} to Claude · ${fmt.plural(resources.refused, 'heavy job')} held back`, 'res-stats'),
  ]
}

/** Why there is no reading now. */
export const noReading = (resources: ResourcesView | undefined): string =>
  resources?.status === 'unavailable' ? `Readings unavailable${resources.error === null ? '' : `: ${resources.error}`}` : resources?.status === 'starting' ? 'Starting the sampler…' : 'Turn on live readings in Settings → Display, or set a limit, to see CPU and memory.'

export const limitsAbout = (level: string): string =>
  level === 'off' ? 'Readings only. Set a limit to have Claude ease off when your machine is busy.' : 'Advisory and machine-wide: Claude is told about pressure and slows down. Not an OS limit, and other programs are never touched.'

export function machinePage(kit: Kit, pane: PaneShell, resources: ResourcesView | undefined): RenderElement {
  const r = pane.settings.resources
  const ceilings = resources?.ceilings ?? null
  const live = resources !== undefined && resources.status === 'live' ? resources : null
  return card(kit, {
        key: 'load',
        title: 'Machine load',
        aside: live === null ? undefined : `every ${r.intervalSec} s`,
        footer: limitsAbout(r.level),
        rows: k => [
          live !== null && gauge(k, { key: 'cpu', label: 'CPU', value: live.cpu, ceiling: ceilings?.cpu ?? null, series: live.cpuSeries, tone: readingTone(live.cpu, ceilings?.cpu ?? null, { warn: 75, bad: 90 }) }),
          live !== null && gauge(k, { key: 'ram', label: 'Memory', value: live.ram, ceiling: ceilings?.ram ?? null, series: live.ramSeries, tone: readingTone(live.ram, ceilings?.ram ?? null, { warn: 80, bad: 92 }) }),
          live === null &&
            note(
              k,
              noReading(resources),
              'res-status',
            ),
          ...limitRows(k, pane, resources),
    ],
  })
}
