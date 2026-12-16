/**
 * Security on Claude Desktop. Overview: the shield, lit or not, with its switch and what stands open by weight. Findings: each
 * with its weight as its mark, opened in place. Rules, exceptions and scans; and the permissions in groups, two beside each
 * other, over a card that says who decides.
 *
 * The facts, the words and the actions are the plain look's (ui/pane/security.tsx, ui/pane/permissions.tsx).
 */

import type { RenderElement } from 'claude-code'

import type { PaneShell, PermissionsView, SecurityFindingView, SecurityView } from '../../../types'
import * as fmt from '../../core/format'
import { SECURITY_CATEGORIES } from '../../core/settings'
import { CATEGORY_WORDS } from '../../app/security'
import type { Kit } from '../kit'
import { ABOUT_PERMISSIONS, GROUPS, allowRemovedWords, permissionRow, permissionState, recentCard } from '../pane/permissions'
import { ABOUT_FINDINGS, ABOUT_SCANS, ABOUT_SECURITY, SEES, SEVERITIES, SEVERITY, STATUS_WORD, costCard, findingActions, forgetCallout, kindRows, offNote, openOf } from '../pane/security'
import { buttons, callout, card, clip, emptyState, listItem, metrics, note, opener, picker, segmented, twoUp } from '../primitives'
import { G } from '../theme'
import { glassUi } from './elements'
import * as figures from './figures'
import type { Hue } from './ink'
import { lead } from './lead'
import { actions, art, calm, cards, pill } from './parts'
import { bead, kept, knob, sunk } from './shared'

const loading = (kit: Kit): RenderElement => note(kit, 'Loading…', 'security-loading')

/** The hue of what stands open: its gravest weight. */
const openHue = (v: SecurityView): Hue => (v.counts.critical > 0 ? 'red' : v.counts.high > 0 ? 'amber' : 'mint')

// ---------------------------------------------------------------------------
// Overview

export function glassSecurity(kit: Kit, v: SecurityView | undefined): RenderElement {
  if (v === undefined) return loading(kit)
  const { Box } = glassUi(kit)
  const open = openOf(v)
  const hue: Hue = open > 0 ? openHue(v) : v.isOn ? 'mint' : 'steel'
  const px = kit.columns >= 84 ? 132 : 108
  const found = (k: Kit) =>
    open === 0 && v.elsewhere === 0
      ? null
      : card(k, {
          key: 'security-top',
          title: open > 0 ? 'The gravest' : 'Elsewhere',
          icon: 'alert',
          hue: open > 0 ? openHue(v) : 'steel',
          rows: r => [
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
  const sees = (k: Kit) => card(k, { key: 'security-sees', title: 'What it can see', rows: r => SEES.map(s => listItem(r, { key: s.key, glyph: s.isSeen ? G.ok : G.minus, tone: s.isSeen ? 'good' : 'muted', text: s.text, detail: s.detail, isWrapped: true })) })
  return (
    <Box key="security-page" flexDirection="column" gap="sm">
      {lead(kit, {
        key: 'security',
        section: 'security',
        hue,
        figure: { element: art(kit, figures.beacon(hue === 'red' || hue === 'amber' ? 'breach' : 'security', hue, v.isOn, px), px, px), px },
        head: k => {
          const { Text } = glassUi(k)
          return [
            <Box key="security-on-at" flexDirection="row" alignItems="center" columnGap={1}>
              {knob(k, { key: 'security-on', label: 'Look for secrets and risky actions', isOn: v.isOn, hue: 'mint', onPress: () => k.actions.update(d => void (d.security.enabled = !d.security.enabled)) })}
              <Text size="footnote" weight="medium">
                {v.isOn ? 'Looking for secrets and risky actions' : 'Off'}
              </Text>
            </Box>,
          ]
        },
        title: open > 0 ? `${fmt.plural(open, 'open finding')}` : v.isOn ? (v.total === 0 ? 'Nothing found yet' : 'Nothing open here') : 'Nothing is looked at',
        text: v.isOn ? 'Before a call runs, before Claude reads what it gave, and in your own messages.' : 'Turned on, it tells you what it finds and stops nothing until you choose that.',
        help: { about: 'the local checks', text: ABOUT_SECURITY },
        ...(v.isOn || open > 0
          ? { side: { width: 48, rows: k => [metrics(k, 'security-counts', SEVERITIES.map(s => ({ key: `security-${s}`, label: SEVERITY[s].word, value: String(v.counts[s]), tone: v.counts[s] === 0 ? ('normal' as const) : SEVERITY[s].tone })))] } }
          : {}),
      })}
      {twoUp(
        kit,
        'security-cards',
        k => [found(k), sees(k), costCard(k, v)],
        k => [kinds(k)],
        k => [found(k), kinds(k), sees(k), costCard(k, v)],
      )}
    </Box>
  )
}

// ---------------------------------------------------------------------------
// Findings

function finding(k: Kit, f: SecurityFindingView, isOpen: boolean): RenderElement {
  const { Box, Text } = glassUi(k)
  const look = SEVERITY[f.severity]
  const isQuiet = f.status !== 'open'
  const inner: Kit = { ...k, columns: Math.max(16, k.columns - 4) }
  return kept(
    'row',
    <Box key={`finding-${f.id}`} flexDirection="column" paddingY="xs" gap="xs">
      <Box flexDirection="row" columnGap={1.2} alignItems="flex-start">
        {bead(k, isQuiet ? G.ring : G.warn, isQuiet ? 'muted' : look.tone, isQuiet)}
        <Box flexDirection="column" flexGrow={1} flexShrink={1} {...clip(k)}>
          <Box flexDirection="row" alignItems="center" columnGap={2}>
            <Box flexGrow={1} flexShrink={1} {...clip(k)}>
              {opener(k, { key: `finding-${f.id}-open`, label: `${f.name}${f.n > 1 ? ` (${f.n} times)` : ''}`, isOpen, isDim: isQuiet, onPress: () => k.actions.securityOpen(isOpen ? null : f.id) })}
            </Box>
            <Box flexShrink={0}>
              <Text size="footnote" dimColor tabular>
                {fmt.when(f.lastAt, k.now)}
              </Text>
            </Box>
          </Box>
          <Text size="footnote" dimColor wrap={isOpen ? 'wrap' : 'truncate-end'}>
            {[look.word, f.evidence, f.outcome, STATUS_WORD[f.status], f.where].filter(x => x !== null && x !== '').join(' · ')}
          </Text>
        </Box>
      </Box>
      {!isOpen
        ? null
        : sunk(inner, `finding-${f.id}-more`, [
            <Text wrap="wrap">{f.advice}</Text>,
            <Box flexDirection="column">
              {note(inner, [f.place === null ? f.source : `${f.source}: ${f.place}`, f.agent === null ? null : `by ${f.agent}`, f.n > 1 ? `first seen ${fmt.when(f.at, k.now)}` : null].filter(Boolean).join(' · '), `finding-${f.id}-place`)}
              {note(inner, `Rule ${f.rule}${f.confidence === 'sure' ? '' : ': a likely match, it may be wrong'}`, `finding-${f.id}-by`)}
            </Box>,
            buttons(inner, findingActions(k, f), `finding-${f.id}-acts`),
          ])}
    </Box>,
  )
}

export function glassFindings(kit: Kit, v: SecurityView | undefined): RenderElement {
  if (v === undefined) return loading(kit)
  const { Box } = glassUi(kit)
  const q = v.filter
  const open = openOf(v)
  const isNarrowed = q.category !== 'all' || q.where !== 'project' || q.status !== 'open'
  return (
    <Box key="findings-page" flexDirection="column" gap="sm">
      {offNote(kit, v, 'What was found before stays here. Nothing new is looked for until you turn it on.')}
      {card(kit, {
        key: 'findings',
        title: 'Findings',
        hue: open > 0 ? openHue(v) : 'mint',
        icon: open > 0 ? 'alert' : 'security',
        aside: v.total === 0 ? undefined : `${open} open here`,
        asideTone: open > 0 ? 'warn' : 'muted',
        footer: ABOUT_FINDINGS,
        rows: k => [
          v.total === 0 ? null : (
            <Box key="findings-bar" flexDirection="row" flexWrap="wrap" alignItems="center" gap="xs">
              {segmented(k, { key: 'finding-status', value: q.status, options: [{ value: 'open', label: 'Open' }, { value: 'all', label: 'All' }], onSelect: s => k.actions.securityFilter({ status: s === 'all' ? 'all' : 'open' }) }).element}
              {v.elsewhere === 0 && q.where === 'project'
                ? null
                : segmented(k, { key: 'finding-where', value: q.where, options: [{ value: 'project', label: 'This project' }, { value: 'all', label: 'Every project' }], onSelect: w => k.actions.securityFilter({ where: w === 'all' ? 'all' : 'project' }) }).element}
              {v.total < 4 && q.category === 'all'
                ? null
                : picker(k, { key: 'finding-category', value: q.category, options: [{ value: 'all', label: 'Every kind' }, ...SECURITY_CATEGORIES.map(c => ({ value: c, label: CATEGORY_WORDS[c].label }))], onSelect: c => k.actions.securityFilter({ category: SECURITY_CATEGORIES.find(x => x === c) ?? 'all' }) }).element}
            </Box>
          ),
          ...v.findings.map(f => finding(k, f, v.selected === f.id)),
          v.findings.length === 0 ? calm(k, 'findings-none', v.total === 0 ? 'Nothing found yet' : isNarrowed ? 'None of these' : 'No open finding in this project', 'security') : null,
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
// Scans

export function glassScans(kit: Kit, v: SecurityView | undefined): RenderElement {
  if (v === undefined) return loading(kit)
  const { Box } = glassUi(kit)
  const s = v.scan
  const one = (kind: 'setup' | 'changed', title: string, text: string, isFirst: boolean) => (k: Kit, width: string | undefined) => {
    const isRunning = s?.isRunning === true && s.kind === kind
    return card(k, {
      key: `scan-of-${kind}`,
      title,
      icon: kind === 'changed' ? 'branch' : 'settings',
      hue: kind === 'changed' ? 'mint' : 'sky',
      width,
      ...(isFirst ? { footer: ABOUT_SCANS } : {}),
      rows: r => {
        const { Text } = glassUi(r)
        return [
          <Text dimColor={v.isOn ? undefined : true} wrap="wrap">
            {text}
          </Text>,
          v.isOn ? actions(r, `scan-${kind}-acts`, [{ key: `scan-${kind}`, label: isRunning ? 'Reading…' : 'Scan', icon: 'scan', kind: 'chosen', hue: kind === 'changed' ? 'mint' : 'sky', onPress: () => r.actions.securityScan(kind) }]) : null,
        ]
      },
    })
  }
  return (
    <Box key="scans-page" flexDirection="column" gap="sm">
      {offNote(kit, v, 'A scan needs it on. It still reads nothing by itself: only when you press one.')}
      {cards(kit, 'scan-cards', kit.columns >= 66 ? 2 : 1, [
        one('changed', 'The files that changed', 'What Git lists as changed or new, and what Claude edited in this session. Worth doing before a release.', true),
        one('setup', 'What steers Claude here', 'CLAUDE.md, AGENTS.md, .mcp.json, Claude Code’s settings, Git’s configuration, .npmrc.', false),
      ])}
      {s === null
        ? null
        : card(kit, {
            key: 'scan-result',
            title: s.isRunning ? 'Reading' : 'The last scan',
            icon: s.isRunning ? 'scan' : s.found === 0 ? 'check' : 'alert',
            hue: s.isRunning ? 'sky' : s.found === 0 ? 'mint' : 'amber',
            aside: fmt.when(s.at, kit.now),
            rows: k => [
              emptyState(k, s.words, 'scan-last'),
              s.isRunning || s.found === 0 ? null : buttons(k, [{ key: 'scan-findings', label: 'See the findings', isPrimary: true, onPress: () => k.actions.setTab('security', 'findings') }], 'scan-findings-wrap'),
            ],
          })}
    </Box>
  )
}

// ---------------------------------------------------------------------------
// Permissions

export function glassPermissions(kit: Kit, pane: PaneShell, permissions: PermissionsView | undefined): RenderElement {
  const { Box } = glassUi(kit)
  const p = permissionState(pane.settings.permissions)
  const px = kit.columns >= 84 ? 120 : 100
  const act = kit.actions
  const group = (id: string) => (k: Kit) => {
    const g = GROUPS.find(x => x.id === id)!
    return card(k, { key: `perm-${g.id}`, title: g.title, rows: r => g.categories.map(c => permissionRow(r, pane, c)) })
  }
  return (
    <Box key="permissions-page" flexDirection="column" gap="sm">
      {lead(kit, {
        key: 'permissions',
        section: 'security',
        hue: p.stricter === 0 ? 'steel' : 'mint',
        figure: { element: art(kit, figures.beacon('lock', p.stricter === 0 ? 'steel' : 'mint', p.stricter > 0, px), px, px), px },
        head: k => [
          pill(k, p.isGuarded ? 'Guarded' : p.stricter === 0 ? 'Default' : 'Your choice', p.stricter === 0 ? 'steel' : 'mint'),
          permissions === undefined || permissions.asked + permissions.denied === 0 ? null : note(k, `${permissions.asked} asked · ${permissions.denied} denied`, 'perm-activity'),
        ],
        title: p.stricter === 0 ? 'Claude Code decides' : `${fmt.plural(p.stricter, 'action')} held tighter than Claude Code`,
        text: 'Default leaves an action to Claude Code’s own permission mode and rules: it is not “allow everything”.',
        help: { about: 'what each choice means', text: ABOUT_PERMISSIONS },
        rows: k => [
          buttons(
            k,
            [
              { key: 'perm-guarded', label: 'Use the Guarded set', isHidden: p.isGuarded, onPress: () => act.update(p.guard) },
              { key: 'perm-reset', label: 'All to Default', isHidden: p.stricter === 0, onPress: () => act.update(p.reset) },
            ],
            'permissions-actions',
          ),
        ],
      })}
      {pane.allowRemoved.length === 0 ? null : callout(kit, { key: 'allow-removed', tone: 'info', title: 'Allow was removed in 1.4.0', text: allowRemovedWords(pane.allowRemoved) })}
      {twoUp(
        kit,
        'permission-cards',
        k => [group('project')(k), group('git')(k)],
        k => [group('network')(k), group('external')(k), group('safety')(k)],
        k => ['project', 'network', 'git', 'external', 'safety'].map(id => group(id)(k)),
      )}
      {permissions === undefined ? null : recentCard(kit, permissions)}
    </Box>
  )
}
