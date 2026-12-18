/**
 * Security: local checks over calls, results and messages, off unless turned on, and what they found.
 *
 *   Overview     the switch, what is open, what each kind of finding does, what can be seen and what cannot
 *   Findings     each one with its masked value, where it was and what was done; seen, or accepted
 *   Permissions  what Claude may do at all, on top of Claude Code's own permissions (permissions.tsx)
 *   Rules        the person's own, a text to try them on, and the built-in ones by kind
 *   Exceptions   what was accepted, for which value or project, and why
 *   Scans        the files that steer Claude here, or the files that changed: only when pressed
 *
 * The words keep to what is true: a rule matched, not "you are safe"; a call is stopped before it runs or not at all; what a
 * tool gave can be masked, never undone. Every value on these pages is masked before it gets here.
 */

import type { RenderElement } from 'claude-code'

import type { CustomSecurityRule, SecurityAction, SecurityCategory, SecurityFindingView, SecuritySeverity, SecurityView, Tone } from '../../../types'
import * as fmt from '../../core/format'
import { SECURITY_ACTIONS, SECURITY_CATEGORIES } from '../../core/settings'
import { ACTION_WORDS, CATEGORY_WORDS, isActionOf } from '../../app/security'
import type { Kit } from '../kit'
import { buttons, callout, card, emptyState, isNative, listItem, metrics, note, opener, picker, row, segmented, switchControl, twoUp } from '../primitives'
import { G } from '../theme'

const loading = (kit: Kit): RenderElement => note(kit, 'Loading…', 'security-loading')

export const SEVERITY: Record<SecuritySeverity, { word: string; tone: Tone }> = {
  critical: { word: 'Critical', tone: 'bad' },
  high: { word: 'High', tone: 'warn' },
  medium: { word: 'Medium', tone: 'info' },
  low: { word: 'Low', tone: 'muted' },
}
export const SEVERITIES: readonly SecuritySeverity[] = ['critical', 'high', 'medium', 'low']

const ACTION_HINT: Record<SecurityAction, string> = {
  off: 'not looked for',
  monitor: 'a finding in the list, nothing said',
  warn: 'a short message and a finding; nothing is stopped',
  ask: 'you decide before it happens; in what a tool gave, it is masked',
  redact: 'Claude reads it masked; in a call it is only told to you',
  block: 'does not happen; in what a tool gave, it is masked',
}

/** An action in words: on Claude Desktop the one that tells you is "Notify" (2.1); the terminal and the commands keep their words. */
const actionWords = (k: Kit, a: SecurityAction): string => (k.surface === 'desktop' && a === 'warn' ? 'Notify' : ACTION_WORDS[a])
const optionsOf = (k: Kit, c: SecurityCategory) => SECURITY_ACTIONS[c].map(a => ({ value: a, label: actionWords(k, a), hint: ACTION_HINT[a] }))

export const openOf = (v: SecurityView): number => SEVERITIES.reduce((n, s) => n + v.counts[s], 0)

/** A line at the top of the pages that do nothing while Security is off. */
export function offNote(kit: Kit, v: SecurityView, text: string): RenderElement | null {
  if (v.isOn) return null
  return callout(kit, { key: 'security-off', tone: 'info', title: 'Security is off', text, actions: [{ key: 'security-turn-on', label: 'Turn it on', onPress: () => kit.actions.update(d => void (d.security.enabled = true)) }] })
}

// ---------------------------------------------------------------------------
// Overview

/** What the checks are, and what they never do. */
export const ABOUT_SECURITY = 'Rules on this machine over what Project Sentinel can see. No model is asked and nothing is sent anywhere. Claude Code’s own permissions stand beneath all of it.'

/** What can be looked at, and what cannot. */
export const SEES: readonly { key: string; isSeen: boolean; text: string; detail: string }[] = [
  { key: 'sees-calls', isSeen: true, text: 'A call before it runs', detail: 'The command, the file Claude writes, the address, what goes to an MCP server' },
  { key: 'sees-results', isSeen: true, text: 'What a tool gave, before Claude reads it', detail: 'Files, command output, web pages, MCP answers, up to about 240,000 characters each' },
  { key: 'sees-prompts', isSeen: true, text: 'Your message, before it is sent', detail: 'For credentials and personal numbers' },
  { key: 'sees-not', isSeen: false, text: 'Not what a program does once it runs', detail: 'A script’s own commands, a server’s inside, the network. It is pattern matching, not a sandbox, and a miss is possible' },
]

/** Each kind of finding, with what happens when one is found. */
export const kindRows = (r: Kit, v: SecurityView): RenderElement[] =>
  SECURITY_CATEGORIES.map(c =>
    row(r, {
      key: `sec-${c}`,
      label: CATEGORY_WORDS[c].label,
      subtitle: CATEGORY_WORDS[c].what,
      isGuide: true,
      isDim: !v.isOn || v.actions[c] === 'off',
      // Each rule of one's own says what it does itself.
      ...(c === 'custom'
        ? { control: { element: buttons(r, [{ key: 'sec-own-rules', label: v.rules.length === 0 ? 'Add one' : fmt.plural(v.rules.length, 'rule'), onPress: () => r.actions.setTab('security', 'rules') }], 'sec-own-rules-wrap', true)!, width: 10 } }
        : { control: picker(r, { key: `sec-${c}`, value: v.actions[c], options: optionsOf(r, c), onSelect: a => void (isActionOf(c, a) && r.actions.securityAct(c, a)) }) }),
    }),
  )

/** What looking cost in this session; null while there is nothing to say of it. */
export const costCard = (k: Kit, v: SecurityView): RenderElement | null =>
  !v.isOn && v.cost.looks === 0 && v.other === null
    ? null
    : card(k, {
        key: 'security-cost',
        title: 'This session',
        rows: r => [
          v.cost.looks === 0
            ? emptyState(r, 'Nothing looked at yet.', 'security-cost-none')
            : row(r, { key: 'security-looks', label: 'Looks', subtitle: v.cost.worst < 1 ? 'Each took under a millisecond' : `The longest took ${v.cost.worst} ms`, value: `${v.cost.looks} in ${v.cost.ms} ms` }),
          v.cost.partial === 0 ? null : note(r, `${fmt.plural(v.cost.partial, 'text')} too long to be read whole: the start and the end were.`, 'security-partial', 'warn'),
          v.other === null ? null : note(r, `${v.other} looks at the same calls. Both may tell or ask you about one; turn one of them off if that is too much.`, 'security-other', 'warn'),
        ],
      })

export function securityPage(kit: Kit, v: SecurityView | undefined): RenderElement {
  if (v === undefined) return loading(kit)
  const open = openOf(v)
  const state = (k: Kit) =>
    card(k, {
      key: 'security',
      title: 'Local checks',
      footer: ABOUT_SECURITY,
      rows: r => [
        row(r, {
          key: 'security-on',
          label: 'Look for secrets and risky actions',
          subtitle: v.isOn ? 'Before a call runs, before Claude reads what it gave, and in your own messages' : 'Nothing is looked at. Turned on, it tells you what it finds and stops nothing until you choose that',
          control: switchControl(r, { key: 'security-on', isOn: v.isOn, onPress: () => r.actions.update(d => void (d.security.enabled = !d.security.enabled)) }),
        }),
        v.isOn || open > 0
          ? metrics(r, 'security-counts', SEVERITIES.map(s => (s === 'low' && v.counts.low === 0 ? null : { key: `security-${s}`, label: SEVERITY[s].word, value: String(v.counts[s]), tone: v.counts[s] === 0 ? ('normal' as const) : SEVERITY[s].tone })))
          : null,
        v.isOn && open === 0 ? emptyState(r, v.total === 0 ? 'Nothing found yet.' : 'No open finding in this project.', 'security-none') : null,
        ...v.top.map(f => listItem(r, { key: `top-${f.id}`, glyph: G.warn, tone: SEVERITY[f.severity].tone, text: f.name, detail: `${f.evidence} · ${f.outcome}`, right: fmt.when(f.lastAt, r.now) })),
        open === 0
          ? null
          : buttons(r, [{ key: 'security-findings', label: 'See the findings', onPress: () => r.actions.setTab('security', 'findings'), isPrimary: true }, { key: 'security-seen-all', label: 'Mark all as seen', onPress: () => r.actions.securitySeen('all') }], 'security-acts'),
        v.elsewhere === 0 ? null : note(r, `${fmt.plural(v.elsewhere, 'more open finding')} in other projects.`, 'security-elsewhere'),
      ],
    })
  const kinds = (k: Kit) =>
    card(k, {
      key: 'security-kinds',
      title: 'What happens when it finds one',
      footer: 'Ask and Refuse act before a call runs. What a tool gave has happened already: there they mask it, so Claude does not read the value.',
      rows: r => kindRows(r, v),
    })
  const sees = (k: Kit) =>
    card(k, {
      key: 'security-sees',
      title: 'What it can see',
      rows: r => SEES.map(x => listItem(r, { key: x.key, glyph: x.isSeen ? G.ok : G.minus, tone: x.isSeen ? 'good' : 'muted', text: x.text, detail: x.detail, isWrapped: true })),
    })
  return twoUp(
    kit,
    'security-page',
    k => [state(k), sees(k), costCard(k, v)],
    k => [kinds(k)],
    k => [state(k), kinds(k), sees(k), costCard(k, v)],
  )
}

// ---------------------------------------------------------------------------
// Findings

export const STATUS_WORD: Record<SecurityFindingView['status'], string | null> = { open: null, noted: 'written down', seen: 'seen', accepted: 'accepted' }

export const ABOUT_FINDINGS = 'Kept on this machine for 90 days, 240 at most, with the value masked. Seen: it stays in the list and is not counted. Accepted: it is not told again.'

/** What can be done with a finding. */
export const findingActions = (k: Kit, f: SecurityFindingView): { key: string; label: string; onPress: () => void; isPrimary?: boolean; isHidden?: boolean }[] => [
  { key: `finding-${f.id}-seen`, label: 'Mark as seen', onPress: () => k.actions.securitySeen(f.id), isPrimary: true, isHidden: f.status !== 'open' },
  { key: `finding-${f.id}-accept`, label: 'Accept this one', onPress: () => k.actions.securityAccept(f.id, 'value'), isHidden: f.status === 'accepted' || !f.isHere },
  { key: `finding-${f.id}-rule`, label: 'Rule off in this project', onPress: () => k.actions.securityAccept(f.id, 'project'), isHidden: f.status === 'accepted' || !f.isHere },
]

/** Asked before every finding is deleted. */
export const forgetCallout = (k: Kit, v: SecurityView): Parameters<typeof callout>[1] => ({
  key: 'findings-forget',
  tone: 'warn',
  title: 'Delete every finding?',
  text: `${fmt.plural(v.total, 'finding')} of every project. Your rules and exceptions stay. This cannot be undone.`,
  actions: [
    { key: 'findings-forget-yes', label: 'Delete them', onPress: k.actions.securityForget },
    { key: 'findings-forget-no', label: 'Keep them', onPress: () => k.actions.securityConfirm(false), isPrimary: true },
  ],
})

function findingBlock(k: Kit, f: SecurityFindingView, isOpen: boolean): RenderElement {
  const { Box, Text } = k.ui
  const look = SEVERITY[f.severity]
  const isQuiet = f.status !== 'open'
  return (
    <Box key={`finding-${f.id}`} flexDirection="column">
      <Box flexDirection="row" columnGap={1}>
        <Box width={2} flexShrink={0}>
          <Text {...(isQuiet || look.tone === 'muted' ? { dimColor: true } : { color: look.tone === 'bad' ? 'error' : look.tone === 'warn' ? 'warning' : 'suggestion' })}>{isQuiet ? G.ring : G.warn}</Text>
        </Box>
        <Box flexGrow={1} flexShrink={1}>
          {opener(k, { key: `finding-${f.id}-open`, label: `${f.name}${f.n > 1 ? ` (${f.n} times)` : ''}`, isOpen, isDim: isQuiet, onPress: () => k.actions.securityOpen(isOpen ? null : f.id) })}
        </Box>
        <Box flexShrink={0}>
          <Text dimColor>{fmt.when(f.lastAt, k.now)}</Text>
        </Box>
      </Box>
      <Box marginLeft={3} flexDirection="column">
        <Text dimColor wrap={isOpen ? 'wrap' : 'truncate-end'}>
          {[look.word, f.evidence, f.outcome, STATUS_WORD[f.status], f.where].filter(x => x !== null && x !== '').join(' · ')}
        </Text>
        {isOpen ? (
          <Box key={`finding-${f.id}-more`} flexDirection="column">
            <Text wrap="wrap">{f.advice}</Text>
            <Text dimColor wrap="wrap">
              {[f.place === null ? f.source : `${f.source}: ${f.place}`, f.agent === null ? null : `by ${f.agent}`, f.n > 1 ? `first seen ${fmt.when(f.at, k.now)}` : null].filter(Boolean).join(' · ')}
            </Text>
            <Text dimColor wrap="wrap">
              {`Rule ${f.rule}${f.confidence === 'sure' ? '' : ': a likely match, it may be wrong'}`}
            </Text>
          </Box>
        ) : null}
      </Box>
      {isOpen ? (
        <Box marginLeft={2}>
          {buttons(
            k,
            findingActions(k, f),
            `finding-${f.id}-acts`,
          )}
        </Box>
      ) : null}
    </Box>
  )
}

export function findingsPage(kit: Kit, v: SecurityView | undefined): RenderElement {
  const { Box } = kit.ui
  if (v === undefined) return loading(kit)
  const q = v.filter
  const open = openOf(v)
  const isNarrowed = q.category !== 'all' || q.where !== 'project' || q.status !== 'open'
  return (
    <Box flexDirection="column">
      {offNote(kit, v, 'What was found before stays here. Nothing new is looked for until you turn it on.')}
      {card(kit, {
        key: 'findings',
        title: 'Findings',
        aside: v.total === 0 ? undefined : `${open} open here`,
        footer: ABOUT_FINDINGS,
        rows: k => [
          v.total === 0 ? null : row(k, { key: 'finding-status', label: 'Show', control: segmented(k, { key: 'finding-status', value: q.status, options: [{ value: 'open', label: 'Open' }, { value: 'all', label: 'All' }], onSelect: s => k.actions.securityFilter({ status: s === 'all' ? 'all' : 'open' }) }) }),
          v.total < 4 && q.category === 'all'
            ? null
            : row(k, {
                key: 'finding-category',
                label: 'Kind',
                control: picker(k, { key: 'finding-category', value: q.category, options: [{ value: 'all', label: 'Every kind' }, ...SECURITY_CATEGORIES.map(c => ({ value: c, label: CATEGORY_WORDS[c].label }))], onSelect: c => k.actions.securityFilter({ category: SECURITY_CATEGORIES.find(x => x === c) ?? 'all' }) }),
              }),
          v.elsewhere === 0 && q.where === 'project'
            ? null
            : row(k, { key: 'finding-where', label: 'From', control: segmented(k, { key: 'finding-where', value: q.where, options: [{ value: 'project', label: 'This project' }, { value: 'all', label: 'Every project' }], onSelect: w => k.actions.securityFilter({ where: w === 'all' ? 'all' : 'project' }) }) }),
          ...v.findings.map(f => findingBlock(k, f, v.selected === f.id)),
          v.findings.length === 0 ? emptyState(k, v.total === 0 ? 'Nothing found yet.' : isNarrowed ? 'None of these.' : 'No open finding in this project.', 'findings-none') : null,
          v.more === 0 ? null : note(k, `${v.more} more: narrow the list by kind.`, 'findings-more'),
          v.isConfirming
            ? callout(k, forgetCallout(k, v))
            : buttons(
                k,
                [
                  { key: 'findings-seen', label: 'Mark all as seen', onPress: () => k.actions.securitySeen('all'), isHidden: open < 2 },
                  { key: 'findings-forget-ask', label: 'Delete all…', isDanger: true, onPress: () => k.actions.securityConfirm(true), isHidden: v.total === 0 },
                ],
                'findings-acts',
              ),
        ],
      })}
    </Box>
  )
}

// ---------------------------------------------------------------------------
// Rules

const KINDS: readonly { value: CustomSecurityRule['kind']; label: string; example: string; what: string }[] = [
  { value: 'keyword', label: 'Word', example: 'project-falcon', what: 'These words, in any case' },
  { value: 'regex', label: 'Pattern', example: 'ACME-\\d{6}', what: 'A regular expression; one that could run away is refused' },
  { value: 'path', label: 'Path', example: 'config/prod/**', what: 'Files Claude reads or writes' },
  { value: 'domain', label: 'Domain', example: '*.corp.example', what: 'Addresses named in calls and results' },
]
const kindOf = (kind: string) => KINDS.find(x => x.value === kind) ?? KINDS[0]!

function ownRule(k: Kit, r: SecurityView['rules'][number], isOpen: boolean): RenderElement {
  const { Box, Input } = k.ui
  return (
    <Box key={`rule-${r.id}`} flexDirection="column">
      {row(k, {
        key: `rule-${r.id}`,
        label: r.name,
        subtitle: [kindOf(r.kind).label, r.pattern === r.name ? null : r.pattern, SEVERITY[r.severity].word.toLowerCase(), r.project === null ? 'every project' : r.isHere ? 'this project' : 'another project', r.enabled ? null : 'off'].filter(Boolean).join(' · '),
        isDim: !r.enabled || !r.isHere,
        control: picker(k, { key: `rule-${r.id}-action`, value: r.action, options: optionsOf(k, 'custom').filter(o => o.value !== 'off'), onSelect: a => void (isActionOf('custom', a) && k.actions.ruleChange(r.id, { action: a })) }),
      })}
      {r.error === null ? null : note(k, `It is not used: ${r.error}`, `rule-${r.id}-error`, 'warn')}
      {opener(k, { key: `rule-${r.id}-open`, label: 'Change', isOpen, isDim: true, onPress: () => k.actions.ruleOpen(isOpen ? null : r.id) })}
      {isOpen ? (
        <Box key={`rule-${r.id}-more`} flexDirection="column" marginLeft={2} rowGap={isNative(k) ? 1 : 0}>
          {Input === undefined
            ? null
            : row(k, { key: `rule-${r.id}-name`, label: 'Name', control: { element: <Input key={`rule-${r.id}-name`} value={r.name} placeholder="a name" submitLabel={isNative(k) ? 'Save' : 'save'} onSubmit={text => k.actions.ruleChange(r.id, { name: text.trim().slice(0, 60) || r.name })} />, width: isNative(k) ? 30 : 24 } })}
          {row(k, { key: `rule-${r.id}-weight`, label: 'Weight', control: picker(k, { key: `rule-${r.id}-weight`, value: r.severity, options: SEVERITIES.map(s => ({ value: s, label: SEVERITY[s].word })), onSelect: s => k.actions.ruleChange(r.id, { severity: SEVERITIES.find(x => x === s) ?? r.severity }) }) })}
          {row(k, { key: `rule-${r.id}-scope`, label: 'Where', control: segmented(k, { key: `rule-${r.id}-scope`, value: r.project === null ? 'all' : 'here', options: [{ value: 'all', label: 'Every project' }, { value: 'here', label: r.project === null || r.isHere ? 'This project' : 'Another project' }], onSelect: s => k.actions.ruleChange(r.id, { isHereOnly: s === 'here' }) }) })}
          {buttons(k, [{ key: `rule-${r.id}-off`, label: r.enabled ? 'Turn it off' : 'Turn it on', onPress: () => k.actions.ruleChange(r.id, { enabled: !r.enabled }) }, { key: `rule-${r.id}-remove`, label: 'Remove', onPress: () => k.actions.ruleRemove(r.id) }], `rule-${r.id}-acts`, true)}
        </Box>
      ) : null}
    </Box>
  )
}

export function rulesPage(kit: Kit, v: SecurityView | undefined): RenderElement {
  const { Box } = kit.ui
  if (v === undefined) return loading(kit)
  const kind = kindOf(v.draftKind)
  const own = (k: Kit) => {
    const { Input } = k.ui
    return card(k, {
      key: 'own-rules',
      title: 'Your own rules',
      aside: v.rules.length === 0 ? undefined : `${v.rules.length} of 40`,
      rows: r => [
        ...v.rules.map(x => ownRule(r, x, v.editing === x.id)),
        v.rules.length === 0 ? emptyState(r, 'None yet. Name a word, a pattern, a path or a domain to be told about.', 'rules-none') : null,
        row(r, { key: 'rule-kind', label: 'Add a', subtitle: `${kind.what}, like ${kind.example}`, control: segmented(r, { key: 'rule-kind', value: v.draftKind, options: KINDS.map(x => ({ value: x.value, label: x.label })), onSelect: x => r.actions.ruleKind(kindOf(x).value) }) }),
        Input === undefined
          ? note(r, `Add one here with /cr security rule ${v.draftKind} <pattern>.`, 'rule-add-note')
          : row(r, { key: 'rule-add', label: kind.label, control: { element: <Input key={`rule-add-${v.draftKind}`} value="" placeholder={kind.example} submitLabel={isNative(r) ? 'Add' : 'add'} onSubmit={text => r.actions.ruleAdd(text)} />, width: isNative(r) ? 34 : 28 } }),
        v.said === null ? null : note(r, v.said, 'rule-said', v.said.startsWith('Not') ? 'warn' : 'muted'),
      ],
    })
  }
  const tester = (k: Kit) => {
    const { Input } = k.ui
    return card(k, {
      key: 'tester',
      title: 'Try a text',
      footer: 'It is looked at here by every rule, whatever each is set to, and not kept or sent.',
      rows: r => [
        Input === undefined
          ? note(r, 'Try one with /cr security test <text>, with made-up values.', 'tester-note')
          : row(r, { key: 'tester', label: 'Text', control: { element: <Input key="tester" value="" placeholder="a command, or words with a made-up key" submitLabel={isNative(r) ? 'Try' : 'try'} onSubmit={text => r.actions.securityTry(text)} />, width: isNative(r) ? 34 : 28 } }),
        v.test === null ? null : v.test.hits.length === 0 ? note(r, `No rule finds anything in those ${v.test.chars} characters.`, 'tester-none') : null,
        ...(v.test?.hits ?? []).map((x, i) => listItem(r, { key: `tester-${i}`, glyph: G.warn, tone: SEVERITY[x.severity].tone, text: x.name, detail: `${x.evidence} · ${x.rule}${x.isAccepted ? ' · accepted here' : ''}`, right: ACTION_WORDS[x.action] })),
      ],
    })
  }
  const builtin = (k: Kit) =>
    card(k, {
      key: 'builtin-rules',
      title: 'Built-in rules',
      footer: 'Off here means in this project. What a whole kind does is on the Overview. A part of these rules is adapted from AI Traffic Control (Apache-2.0).',
      rows: r =>
        SECURITY_CATEGORIES.filter(c => c !== 'custom').flatMap(c => {
          const isOpen = v.builtin?.category === c
          return [
            opener(r, { key: `builtin-${c}`, label: `${CATEGORY_WORDS[c].label}: ${actionWords(r, v.actions[c])}`, isOpen, isDim: v.actions[c] === 'off', onPress: () => r.actions.securityShow(isOpen ? null : c) }),
            ...(isOpen && v.builtin !== null
              ? v.builtin.rules.map(x =>
                  row(r, {
                    key: `builtin-${x.id}`,
                    label: x.name,
                    subtitle: `${SEVERITY[x.severity].word}${x.confidence === 'sure' ? '' : ', a likely match'} · ${x.id}`,
                    isDim: x.isOff,
                    control: switchControl(r, { key: `builtin-${x.id}`, isOn: !x.isOff, onPress: () => r.actions.securityRuleHere(x.id, x.isOff) }),
                  }),
                )
              : []),
          ]
        }),
    })
  return (
    <Box flexDirection="column" rowGap={kit.glass === undefined ? undefined : 1.2}>
      {offNote(kit, v, 'You can set the rules up now. Nothing is looked at until you turn it on.')}
      {twoUp(
        kit,
        'rules-page',
        k => [own(k), tester(k)],
        k => [builtin(k)],
      )}
    </Box>
  )
}

// ---------------------------------------------------------------------------
// Exceptions

export function exceptionsPage(kit: Kit, v: SecurityView | undefined): RenderElement {
  if (v === undefined) return loading(kit)
  return card(kit, {
    key: 'exceptions',
    title: 'Exceptions',
    aside: v.exceptions.length === 0 ? undefined : String(v.exceptions.length),
    footer: 'Each covers one value, or one rule in one project. To stop a whole kind everywhere, turn it off on the Overview.',
    rows: k => [
      ...v.exceptions.map(x =>
        row(k, {
          key: `exception-${x.id}`,
          label: x.name,
          subtitle: [x.scope, x.reason, fmt.when(x.at, k.now)].filter(s => s !== '').join(' · '),
          control: { element: buttons(k, [{ key: `exception-${x.id}-remove`, label: 'Look again', onPress: () => k.actions.exceptionRemove(x.id) }], `exception-${x.id}-acts`, true)!, width: 12 },
        }),
      ),
      v.exceptions.length === 0 ? emptyState(k, 'None. Accept a finding, or turn a rule off in this project, and it is listed here.', 'exceptions-none') : null,
    ],
  })
}

// ---------------------------------------------------------------------------
// Scans

export const ABOUT_SCANS = 'Only when you press it: no schedule, no sweep of the whole project. Up to 300 files of 600 KB, 8 MB in all; nothing leaves this machine. What it finds joins the findings, and the run’s journal says it ran.'

export function scansPage(kit: Kit, v: SecurityView | undefined): RenderElement {
  const { Box } = kit.ui
  if (v === undefined) return loading(kit)
  const s = v.scan
  const scanRow = (k: Kit, kind: 'setup' | 'changed', label: string, subtitle: string) =>
    row(k, {
      key: `scan-${kind}`,
      label,
      subtitle,
      isDim: !v.isOn,
      ...(v.isOn ? { control: { element: buttons(k, [{ key: `scan-${kind}`, label: s?.isRunning === true && s.kind === kind ? 'Reading…' : 'Scan', onPress: () => k.actions.securityScan(kind) }], `scan-${kind}-acts`, true)!, width: 10 } } : {}),
    })
  return (
    <Box flexDirection="column">
      {offNote(kit, v, 'A scan needs it on. It still reads nothing by itself: only when you press one.')}
      {card(kit, {
        key: 'scans',
        title: 'Look through files',
        footer: ABOUT_SCANS,
        rows: k => [
          scanRow(k, 'changed', 'The files that changed', 'What Git lists as changed or new, and what Claude edited in this session. Worth doing before a release'),
          scanRow(k, 'setup', 'What steers Claude here', 'CLAUDE.md, AGENTS.md, .mcp.json, Claude Code’s settings, Git’s configuration, .npmrc'),
          s === null
            ? null
            : listItem(k, { key: 'scan-last', glyph: s.isRunning ? G.run : s.found === 0 ? G.ok : G.warn, tone: s.isRunning ? 'info' : s.found === 0 ? 'good' : 'warn', text: s.words, right: fmt.when(s.at, k.now), isWrapped: true }),
          s === null || s.isRunning || s.found === 0 ? null : buttons(k, [{ key: 'scan-findings', label: 'See the findings', onPress: () => k.actions.setTab('security', 'findings') }], 'scan-findings-wrap'),
        ],
      })}
    </Box>
  )
}
