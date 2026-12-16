/**
 * The Runtime section as commands: `/cr services`, `/cr tasks`, `/cr journal`, `/cr checkpoint`, `/cr checkpoints`. They
 * answer in words, so they work where no panel is drawn; null for a word that is not theirs.
 */

import * as fmt from '../core/format'
import type { Runtime } from './runtime'

export async function runtimeCommand(rt: Runtime, args: string, words: readonly string[]): Promise<{ text: string } | null> {
  const [verb, a1, a2] = words
  switch (verb) {
    case 'services':
    case 'ports':
      return { text: await servicesText(rt) }
    case 'tasks':
    case 'processes':
      return { text: tasksText(rt) }
    case 'journal':
      return { text: journalText(rt) }
    case 'checkpoints':
      return { text: checkpointsText(rt) }
    case 'checkpoint': {
      const found = a1 === undefined ? null : rt.checkpoints.find(a1)
      if (found !== null && a2 === undefined) return { text: await rt.checkpoints.text(found) }
      if (found !== null && (a2 === 'continue' || a2 === 'resume')) return { text: await rt.checkpoints.prepare(found.id) }
      if (a1 !== undefined && /^c-\d+$/.test(a1)) return { text: `There is no checkpoint ${a1.toUpperCase()} in this run. ${checkpointsText(rt)}` }
      const why = args.trim().replace(/^\S+\s*/, '')
      const made = await rt.checkpoints.take('manual', why === '' ? 'You asked for it' : why)
      return { text: made === null ? 'There is no run to record yet.' : `${made.id} recorded: ${made.done} of ${made.total} milestones done${made.git?.head == null ? '' : `, at ${made.git.head.slice(0, 8)}`}. It is a record: your files are not copied.` }
    }
    default:
      return null
  }
}

async function servicesText(rt: Runtime): Promise<string> {
  if (!rt.services.isOn()) return 'Services & Ports is off (Settings → Modules). /cr tasks lists what Claude runs in the background.'
  await rt.services.look('/cr services')
  const s = rt.services.servicesView()
  if (s.error !== null) return `The ports could not be read: ${s.error}.`
  const others = s.others === 0 ? '' : `\n${fmt.plural(s.others, 'other program')} listen${s.others === 1 ? 's' : ''} on this machine: not Claude’s, so not shown.`
  if (s.rows.length === 0) return `No server of this project listens on a port.${others}`
  const lines = s.rows.map(r => `  ${r.url.padEnd(30)} ${r.task?.description ?? r.name} · process ${r.pid}${r.startedAt === null ? '' : ` · since ${fmt.clock(r.startedAt)}`}\n  ${''.padEnd(30)} ${r.confidence}: ${r.why}`)
  const twice = s.duplicates.map(d => `▲ The same server runs twice: ${d.what}${d.ports.length === 0 ? '' : ` (ports ${d.ports.join(', ')})`}`)
  return ['◆ Services', ...lines, ...twice].join('\n') + others
}

function tasksText(rt: Runtime): string {
  const rows = rt.services.taskRows()
  if (rows.length === 0) return 'Nothing runs in the background.'
  return [
    '◆ Background work',
    ...rows.map(t =>
      t.endedAt === null
        ? `  ▸ ${t.description} (${t.id})${t.url === null ? '' : ` · ${t.url}`}${t.fromSession !== null ? ` · since session ${t.fromSession}` : t.since === null ? '' : ` · since ${fmt.clock(t.since)}`}${t.handoff === null ? '' : ` · ${t.handoff}`}`
        : `    ${t.description}: ${t.status ?? 'ended'} at ${fmt.clock(t.endedAt)}`,
    ),
  ].join('\n')
}

function journalText(rt: Runtime): string {
  const all = [...rt.journal.list()].reverse().slice(0, 25)
  if (all.length === 0) return 'Nothing in this run’s journal yet.'
  const mark = { good: '✓', bad: '✗', warn: '▲', none: '·' } as const
  return ['◆ What happened in this run, newest first', ...all.map(e => `  ${fmt.clock(e.until)}  ${mark[e.outcome]} ${e.title}${e.n > 1 && e.type !== 'work' ? ` ×${e.n}` : ''}${e.agent === null ? '' : ` · ${e.agent}`}${e.detail === null ? '' : ` · ${e.detail}`}`)].join('\n')
}

function checkpointsText(rt: Runtime): string {
  const list = [...rt.checkpoints.list()].reverse()
  if (list.length === 0) return 'No checkpoint in this run yet: one is taken at each handoff and verified milestone, or with /cr checkpoint.'
  return ['◆ Checkpoints, newest first', ...list.map(c => `  ${c.id.padEnd(5)} ${fmt.when(c.at, Date.now())}  session ${c.session}  ${c.done}/${c.total}  ${c.why}`), 'See one: /cr checkpoint C-1'].join('\n')
}
