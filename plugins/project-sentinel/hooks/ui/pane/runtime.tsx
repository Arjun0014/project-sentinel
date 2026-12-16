/**
 * Runtime → Processes and Machine: what Claude has running in the background, and how hard the machine works. The
 * limits are advice to Claude, never an OS limit; other programs are never touched.
 */

import type { RenderElement } from 'claude-code'

import type { LiveModel, PaneShell, ResourcesView } from '../../../types'
import * as fmt from '../../core/format'
import type { Kit } from '../kit'
import { buttons, card, emptyState, gauge, listItem, note, picker, row, stepper } from '../primitives'
import { G, readingTone, toneOfLevel } from '../theme'

const LEVELS = [
  { value: 'off', label: 'Off', hint: 'readings only' },
  { value: 'low', label: 'Low', hint: 'CPU 50% · RAM 75%' },
  { value: 'medium', label: 'Medium', hint: 'CPU 70% · RAM 85%' },
  { value: 'high', label: 'High', hint: 'CPU 90% · RAM 92%' },
  { value: 'custom', label: 'Custom', hint: 'your own ceilings' },
]

export function processesPage(kit: Kit, resources: ResourcesView | undefined, live: LiveModel | undefined): RenderElement {
  const { Box } = kit.ui
  if (resources === undefined || live === undefined) return note(kit, 'Loading…', 'processes-loading')
  const left = (live.handoff?.leftRunning ?? []).filter(t => t.endedAt === null && !resources.background.some(b => b.id === t.id))
  return (
    <Box flexDirection="column">
      {card(kit, {
        key: 'processes',
        title: 'Background tasks',
        aside: resources.background.length === 0 ? undefined : String(resources.background.length),
        footer: 'As Claude Code lists them. Stop is Claude Code’s own, for that task alone.',
        rows: k =>
          resources.background.length + left.length + resources.heavyRunning.length === 0
            ? [emptyState(k, 'Nothing runs in the background.', 'processes-none')]
            : [
                ...resources.background.map(b => {
                  const stop = buttons(k, [{ key: `stop-${b.id}`, label: 'Stop', onPress: () => k.actions.stopTask(b.id) }], `stop-wrap-${b.id}`, true)
                  return row(k, {
                    key: `bg-${b.id}`,
                    label: b.label,
                    subtitle: `Background job · ${fmt.duration(k.now - b.since)}`,
                    subtitleTone: toneOfLevel(resources.level) === 'bad' ? 'bad' : 'muted',
                    ...(stop === null ? {} : { control: { element: stop, width: 8 } }),
                  })
                }),
                ...left.map(t => listItem(k, { key: `left-${t.id}`, glyph: G.wait, tone: 'info', text: t.description, detail: t.isService ? `Service, left running since session ${t.fromSession}: reuse it` : `Left running since session ${t.fromSession}; its result arrives by itself` })),
                ...resources.heavyRunning.map((label, i) => listItem(k, { key: `heavy-${i}`, glyph: G.run, tone: 'info', text: label, right: 'heavy' })),
              ],
      })}
    </Box>
  )
}

export function machinePage(kit: Kit, pane: PaneShell, resources: ResourcesView | undefined): RenderElement {
  const u = kit.actions.update
  const r = pane.settings.resources
  const ceilings = resources?.ceilings ?? null
  const live = resources !== undefined && resources.status === 'live' ? resources : null
  return card(kit, {
        key: 'load',
        title: 'Machine load',
        aside: live === null ? undefined : `every ${r.intervalSec} s`,
        footer:
          r.level === 'off'
            ? 'Readings only. Set a limit to have Claude ease off when your machine is busy.'
            : 'Advisory and machine-wide: Claude is told about pressure and slows down. Not an OS limit, and other programs are never touched.',
        rows: k => [
          live !== null && gauge(k, { key: 'cpu', label: 'CPU', value: live.cpu, ceiling: ceilings?.cpu ?? null, series: live.cpuSeries, tone: readingTone(live.cpu, ceilings?.cpu ?? null, { warn: 75, bad: 90 }) }),
          live !== null && gauge(k, { key: 'ram', label: 'Memory', value: live.ram, ceiling: ceilings?.ram ?? null, series: live.ramSeries, tone: readingTone(live.ram, ceilings?.ram ?? null, { warn: 80, bad: 92 }) }),
          live === null &&
            note(
              k,
              resources?.status === 'unavailable'
                ? `Readings unavailable${resources.error === null ? '' : `: ${resources.error}`}`
                : resources?.status === 'starting'
                  ? 'Starting the sampler…'
                  : 'Turn on live readings in Setup, or set a limit, to see CPU and memory.',
              'res-status',
            ),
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
    ],
  })
}
