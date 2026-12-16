/**
 * Security as commands: `/cr security`, `/cr findings`, `/cr scan`. They answer in words, so they work where no panel is
 * drawn; null for a word that is not theirs. What is typed after a command is part of the conversation, so the help says to
 * try a rule on made-up text; the panel's own tester keeps the text out of it.
 */

import { clean } from '../core/text'
import * as fmt from '../core/format'
import { SECURITY_ACTIONS, SECURITY_CATEGORIES } from '../core/settings'
import type { CustomSecurityRule, SecurityAction, SecurityCategory } from '../../types'
import type { Finding } from '../features/security/findings'
import type { Runtime } from './runtime'
import { ACTION_WORDS, CATEGORY_WORDS, OUTCOME_WORDS, isActionOf } from './security'

const KINDS: readonly CustomSecurityRule['kind'][] = ['regex', 'keyword', 'path', 'domain']

/** What a person may type for an action: the setting's own word, or the page's. */
const ACTION_BY_WORD: Record<string, SecurityAction> = { off: 'off', monitor: 'monitor', record: 'monitor', 'write-down': 'monitor', warn: 'warn', tell: 'warn', ask: 'ask', redact: 'redact', mask: 'redact', block: 'block', refuse: 'block' }

export async function securityCommand(rt: Runtime, args: string, words: readonly string[]): Promise<{ text: string } | null> {
  const [verb, a1, a2] = words
  // The words as typed: a pattern, a path and a reason keep their case.
  const typed = args.trim().split(/\s+/)
  switch (verb) {
    case 'security':
      return { text: securityText(rt, a1, a2, typed) }
    case 'findings':
    case 'finding':
      await rt.security.refresh()
      return { text: findingsText(rt, a1, a2, typed) }
    case 'scan':
      if (a1 !== undefined && a1 !== 'changed' && a1 !== 'setup') return { text: 'Use /cr scan changed (the files that changed) or /cr scan setup (the files that steer Claude here).' }
      return { text: a1 === 'setup' ? await rt.security.scanSetup() : await rt.security.scanChanged() }
    default:
      return null
  }
}

function securityText(rt: Runtime, a1: string | undefined, a2: string | undefined, typed: readonly string[]): string {
  const sec = rt.security
  if (a1 === undefined || a1 === 'status') return overview(rt)
  if (a1 === 'on' || a1 === 'off') {
    rt.update(s => void (s.security.enabled = a1 === 'on'))
    return a1 === 'on' ? `Security is on. ${overview(rt)}` : 'Security is off: nothing is looked at from now on. What was found stays in Security → Findings. Claude Code’s own permissions are unchanged.'
  }
  if (a1 === 'test') {
    const text = typed.slice(2).join(' ')
    return text === '' ? 'Use /cr security test <text>, with made-up values: what you type here is part of the conversation. Security → Rules tries a text without that.' : sec.test(text)
  }
  if (a1 === 'rule' || a1 === 'rules') return ruleText(rt, a2, typed.slice(2))
  if ((SECURITY_CATEGORIES as readonly string[]).includes(a1)) {
    const category = a1 as SecurityCategory
    const can = SECURITY_ACTIONS[category].map(a => ACTION_WORDS[a].toLowerCase()).join(', ')
    if (a2 === undefined) return `${CATEGORY_WORDS[category].label}: ${ACTION_WORDS[rt.settings.security.actions[category]]}. It can be: ${can}.`
    // "tell me", "write down": the first word is enough, or the two joined.
    const action = ACTION_BY_WORD[a2 === 'write' ? 'monitor' : a2]
    if (action === undefined || !isActionOf(category, action)) return `${CATEGORY_WORDS[category].label} can be: ${can}.`
    rt.update(s => void (s.security.actions[category] = action))
    return `${CATEGORY_WORDS[category].label}: ${ACTION_WORDS[action]}.${sec.isOn() ? '' : ' Security is off, so nothing is looked at yet: /cr security on.'}`
  }
  return 'Use /cr security [on|off], /cr security <kind> <action>, /cr security test <text> or /cr security rule …. The kinds: ' + SECURITY_CATEGORIES.join(', ') + '.'
}

function overview(rt: Runtime): string {
  const v = rt.security.view()
  const s = rt.settings.security
  const open = v.counts.critical + v.counts.high + v.counts.medium + v.counts.low
  const head = `◆ Security · ${v.isOn ? 'on' : 'off'}${open === 0 ? ' · no open finding in this project' : ` · ${fmt.plural(open, 'open finding')} in this project (${v.counts.critical} critical, ${v.counts.high} high)`}`
  if (!v.isOn) return [head, 'Nothing is looked at while it is off. /cr security on turns it on: it then tells you what it finds and stops nothing until you choose that.'].join('\n')
  return [
    head,
    ...SECURITY_CATEGORIES.map(c => `${CATEGORY_WORDS[c].label.padEnd(26)}${ACTION_WORDS[s.actions[c]]}${c === 'custom' ? ` (${fmt.plural(v.rules.length, 'rule')} of yours)` : ''}`),
    v.cost.looks === 0 ? 'Nothing looked at yet in this session.' : `${fmt.plural(v.cost.looks, 'look')} in this session, ${fmt.plural(v.cost.ms, 'millisecond')} in all${v.cost.partial === 0 ? '' : `; ${fmt.plural(v.cost.partial, 'text')} too long to be read whole`}.`,
    'Rules over what the plugin can see, not a sandbox. /cr findings · /cr scan changed|setup · /cr security <kind> <action>',
  ].join('\n')
}

function ruleText(rt: Runtime, what: string | undefined, typed: readonly string[]): string {
  const list = rt.settings.security.rules
  const use = `Use /cr security rule ${KINDS.join('|')} <pattern> [as <name>], or /cr security rule on|off|remove <n>.`
  if (what === undefined || what === 'list') {
    return list.length === 0 ? `You have no rules of your own. ${use}` : [...list.map((r, i) => `  ${i + 1}  ${r.name} · ${r.kind} ${r.pattern} · ${ACTION_WORDS[r.action]}${r.enabled ? '' : ' · off'}${r.project === null ? '' : ' · one project'}`), use].join('\n')
  }
  if (what === 'on' || what === 'off' || what === 'remove') {
    const rule = list[Number(typed[1]) - 1]
    if (rule === undefined) return `There is no rule ${typed[1] ?? ''}. /cr security rule lists them.`
    if (what === 'remove') rt.security.removeRule(rule.id)
    else rt.security.editRule(rule.id, { enabled: what === 'on' })
    return `“${rule.name}” is ${what === 'remove' ? 'gone' : what}.`
  }
  const kind = KINDS.find(k => k === what)
  if (kind === undefined) return use
  const rest = typed.slice(1).join(' ')
  const named = / as ([^]+)$/.exec(rest)
  return rt.security.addRule(kind, named === null ? rest : rest.slice(0, named.index), named?.[1] ?? '')
}

const line = (f: Finding, n: number): string =>
  `  ${String(n).padStart(2)}  ${f.severity.toUpperCase().padEnd(8)} ${f.name}: ${f.evidence}${f.n > 1 ? ` · ${f.n} times` : ''} · ${f.source}${f.place === null ? '' : `: ${f.place}`} · ${OUTCOME_WORDS[f.outcome]}${f.status === 'open' ? '' : ` · ${f.status}`} (${f.rule})`

function findingsText(rt: Runtime, a1: string | undefined, a2: string | undefined, typed: readonly string[]): string {
  const sec = rt.security
  const open = sec.ordered('open')
  if (a1 === 'forget') return a2 === 'confirm' ? sec.forget() : `This deletes every finding of every project (${sec.list.length}); your rules and exceptions stay. Run /cr findings forget confirm.`
  if (a1 === 'seen') {
    if (a2 === undefined || a2 === 'all') return sec.seen('all')
    const f = open[Number(a2) - 1]
    return f === undefined ? `There is no open finding ${a2}. /cr findings lists them.` : sec.seen(f.id)
  }
  if (a1 === 'accept') {
    const f = open[Number(a2) - 1]
    if (f === undefined) return 'Use /cr findings accept <n> [rule] [reason]. /cr findings lists them.'
    const isRule = typed[3]?.toLowerCase() === 'rule'
    return sec.acceptById(f.id, isRule ? 'project' : 'value', clean(typed.slice(isRule ? 4 : 3).join(' '), 200))
  }
  const isAll = a1 === 'all'
  if (a1 !== undefined && !isAll) return 'Use /cr findings [all], /cr findings seen [n|all], /cr findings accept <n> [rule] [reason] or /cr findings forget.'
  const list = isAll ? sec.ordered('all') : open
  if (list.length === 0) return `${isAll ? 'Nothing was found in this project.' : 'No open finding in this project.'}${sec.isOn() ? '' : ' Security is off: /cr security on.'}`
  return [`◆ Findings in this project${isAll ? ', every one kept' : ''} (${list.length})`, ...list.slice(0, 30).map((f, i) => line(f, i + 1)), ...(list.length > 30 ? [`  … ${list.length - 30} more`] : []), '  /cr findings seen <n|all> · accept <n> [rule] [reason]: not told again'].join('\n')
}
