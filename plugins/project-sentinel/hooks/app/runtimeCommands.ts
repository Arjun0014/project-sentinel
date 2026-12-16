/**
 * The 2.0 sections as commands: `/cr services`, `/cr tasks`, `/cr journal`, `/cr checkpoint`, `/cr checkpoints`,
 * `/cr extensions`, `/cr pack`. They answer in words, so they work where no panel is drawn; null for a word that is not theirs.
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
    case 'extensions':
    case 'extension':
    case 'ext':
      return { text: await extensionsText(rt, args, words) }
    case 'pack':
    case 'packs':
      return { text: await packText(rt, args, words) }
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

const EXT_USAGE = 'Usage: /cr extensions [hide|show|light|manual|pin|unpin|hold|unhold <name>] · now · drop · undo'

async function extensionsText(rt: Runtime, args: string, words: readonly string[]): Promise<string> {
  const x = rt.extensions
  await x.refresh()
  const verb = words[1]
  if (verb === 'now') return x.now()
  if (verb === 'drop' || verb === 'cancel') return x.drop()
  if (verb === 'undo') return x.undo()
  if (verb !== undefined && verb !== 'list') {
    const name = args.trim().split(/\s+/).slice(2).join(' ').replace(/^\//, '').toLowerCase()
    if (name === '' || !['hide', 'off', 'show', 'auto', 'light', 'manual', 'pin', 'unpin', 'hold', 'unhold'].includes(verb)) return EXT_USAGE
    const found = x.rows.filter(r => r.kind !== 'plugin' && (r.name.toLowerCase() === name || r.id.toLowerCase() === name))
    const row = found[0] ?? x.rows.find(r => r.kind !== 'plugin' && r.name.toLowerCase().includes(name))
    if (row === undefined) return `Claude Code lists no server, skill or tool named “${name}” here.`
    if (row.isManaged) return `${row.name} is set by your organization.`
    if (row.kind === 'skill' && row.isWholePlugin) return `/${row.name} comes with its plugin: turn the plugin off in /plugin.`
    const needs = verb === 'hold' || verb === 'unhold' ? 'servers' : row.kind === 'skill' ? 'skills' : 'tools'
    if (verb !== 'pin' && verb !== 'unpin' && !x.can(needs)) return `This Claude Code does not honour that choice: it needs ${x.view().since[needs]} or newer.`
    if (verb === 'pin' || verb === 'unpin') return x.pin(row.id, verb === 'pin')
    if (verb === 'hold' || verb === 'unhold') return row.kind === 'mcp' ? x.hold(row.id, verb === 'hold') : 'Only a server can be held.'
    if ((verb === 'light' || verb === 'manual') && row.kind !== 'skill') return `${row.name} is offered or hidden; light and manual are for skills.`
    return x.set(row.id, verb === 'hide' || verb === 'off' ? 'off' : verb === 'light' ? 'light' : verb === 'manual' ? 'manual' : 'auto')
  }
  const v = x.view()
  const line = (r: (typeof v.servers)[number]) => `  ${(r.kind === 'skill' ? `/${r.name}` : r.name).slice(0, 34).padEnd(35)} ${r.visibility === 'auto' ? '' : `${r.visibility} · `}${r.state === null ? '' : `${r.state} · `}${r.tools === null ? '' : `${fmt.plural(r.tools, 'tool')} · `}${r.uses > 0 ? `used ${r.uses}×` : 'not used here'}${r.isPinned ? ' · pinned' : ''}`
  const top = <T,>(list: readonly T[], n: number): readonly T[] => list.slice(0, n)
  return [
    `◆ Extensions · ${fmt.plural(v.counts.mcp, 'server')}, ${fmt.plural(v.counts.skill, 'skill')}, ${fmt.plural(v.counts.plugin, 'plugin')}`,
    ...(v.servers.length === 0 ? [] : ['Servers', ...top(v.servers, 20).map(line)]),
    ...(v.skills.length === 0 ? [] : ['Skills', ...top(v.skills, 20).map(line)]),
    ...(v.skills.length > 20 ? [`  … ${v.counts.skill - 20} more`] : []),
    ...(v.recommendations.length === 0 ? [] : ['Suggested', ...v.recommendations.map(r => `  ${r.text}: ${r.why}`)]),
    v.pending.items.length === 0 ? EXT_USAGE : `Waits for the next fresh context: ${v.pending.items.map(i => `${i.label} ${i.from} → ${i.to}`).join('; ')}. /cr extensions now, or drop.`,
  ].join('\n')
}

async function packText(rt: Runtime, args: string, words: readonly string[]): Promise<string> {
  const x = rt.extensions
  await x.refresh()
  if (words[1] === 'save') return x.savePack(args.trim().split(/\s+/).slice(2).join(' '))
  const name = args.trim().split(/\s+/).slice(1).join(' ')
  if (name !== '') return x.applyPack(name)
  return ['◆ Capability packs', ...x.view().packs.map(p => `  ${p.id.padEnd(14)} ${p.name}${p.isActive ? ' (in use)' : p.isSuggested ? ' (fits this run)' : ''}: ${p.tagline}`), 'Use one: /cr pack <name> · save the choices as they are: /cr pack save <name>'].join('\n')
}
