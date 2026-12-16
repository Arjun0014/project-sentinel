/**
 * Security → Permissions: what Claude may do, on top of Claude Code's own permissions. One card per group a person
 * thinks in (Project, Network, Git, External, Safety). Every value reads as a word ("Ask", "Deny"); its options open in
 * place with one line on what each means. Default always means Claude Code decides.
 */

import type { RenderElement } from 'claude-code'

import type { PaneShell, PermissionCategory, PermissionState, PermissionsView } from '../../../types'
import * as fmt from '../../core/format'
import { DEFAULT_PERMISSIONS, LEGACY_PERMISSIONS, PERMISSION_CATEGORIES, PERMISSION_LABEL } from '../../core/settings'
import { CATEGORY_INFO } from '../../features/permissions/categories'
import { clampState, statesFor } from '../../features/permissions/decide'
import type { Kit } from '../kit'
import { card, footnote, listItem, picker, row, spaced } from '../primitives'
import { G } from '../theme'

const STATE: Record<PermissionState, { label: string; hint: string; sentence: string }> = {
  default: { label: 'Default', hint: 'Claude Code decides', sentence: 'Claude Code decides' },
  ask: { label: 'Ask', hint: 'always asks you first', sentence: 'Asks you first' },
  deny: { label: 'Deny', hint: 'never runs', sentence: 'Never runs' },
}

/** What became of a call, as the log says it. */
const OUTCOME_WORD: Record<string, string> = { denied: 'denied', approved: 'you approved', declined: 'you declined', 'refused-heavy': 'held back' }

/**
 * The permission categories in the groups a person thinks in: what happens
 * to the project's files, what reaches the network, what Git records and
 * sends, what leaves for other systems, and the commands that are never safe.
 */
export const GROUPS: readonly { id: string; title: string; categories: readonly PermissionCategory[] }[] = [
  { id: 'project', title: 'Project', categories: ['edit', 'editOutside', 'delete'] },
  { id: 'network', title: 'Network', categories: ['network', 'download', 'install'] },
  { id: 'git', title: 'Git', categories: ['commit', 'push', 'gitDestructive'] },
  { id: 'external', title: 'External', categories: ['deploy'] },
  { id: 'safety', title: 'Safety', categories: ['dangerous'] },
]

/** Where the permissions stand, and the two ways to set them all at once. */
export function permissionState(p: PaneShell['settings']['permissions']) {
  return {
    /** How many are the person's own, on top of Claude Code's. */
    stricter: PERMISSION_CATEGORIES.filter(c => p[c] !== DEFAULT_PERMISSIONS[c]).length,
    isDefault: PERMISSION_CATEGORIES.every(c => p[c] === DEFAULT_PERMISSIONS[c]),
    isGuarded: PERMISSION_CATEGORIES.every(c => p[c] === LEGACY_PERMISSIONS[c]),
    reset: (d: PaneShell['settings']) => void (d.permissions = { ...DEFAULT_PERMISSIONS }),
    guard: (d: PaneShell['settings']) => void (d.permissions = { ...LEGACY_PERMISSIONS }),
  }
}

/** One permission: what its value means, and whether it is Sentinel's default (told without knowing profiles). */
export function permissionRow(k: Kit, pane: PaneShell, c: PermissionCategory): RenderElement {
  const p = pane.settings.permissions
  return row(k, {
    key: `perm-${c}`,
    label: PERMISSION_LABEL[c],
    // Claude Desktop's own look says once, above them all, what Default is; the examples wait behind the row's mark.
    subtitle: k.openPicker === `perm-${c}` ? `e.g. ${CATEGORY_INFO[c].examples}` : p[c] !== 'default' ? `${STATE[p[c]].sentence} · on top of Claude Code` : k.glass === undefined ? STATE.default.sentence : undefined,
    guide: `For example ${CATEGORY_INFO[c].examples}.`,
    // A stricter choice is the person's (or a profile's), not a problem: quiet, never amber.
    subtitleTone: undefined,
    control: picker(k, {
      key: `perm-${c}`,
      value: p[c],
      options: statesFor(c).map(state => ({ value: state, label: STATE[state].label, hint: STATE[state].hint })),
      onSelect: v => k.actions.update(d => void (d.permissions[c] = clampState(c, v))),
    }),
  })
}

export const ABOUT_PERMISSIONS = 'Default: Project Sentinel does not override the action; Claude Code’s own permission mode and rules decide (not “allow everything”). Ask always asks you first and Deny always stops an action, in every mode; Claude Code’s own rules still apply after a yes. Shell commands are matched by pattern: this narrows what Claude does, it is not a sandbox.'

export const allowRemovedWords = (list: readonly string[]): string => `${list.join(', ')} now use${list.length === 1 ? 's' : ''} Default, so Claude Code’s own rules decide. To skip those prompts, add allow rules in Claude Code’s permissions.`

/** What was denied, asked about and approved lately; null with none. */
export function recentCard(kit: Kit, permissions: PermissionsView): RenderElement | null {
  return permissions.recent.length === 0
    ? null
    : card(kit, {
        key: 'perm-recent',
        title: 'Recent decisions',
        rows: k =>
          permissions.recent.slice(0, 6).map((e, i) =>
            listItem(k, {
              key: `perm-log-${i}`,
              glyph: e.outcome === 'approved' ? G.ok : G.fail,
              tone: e.outcome === 'approved' ? 'good' : e.outcome === 'declined' ? 'warn' : 'bad',
              text: spaced(kit, [OUTCOME_WORD[e.outcome] ?? e.outcome, e.evidence]),
              right: fmt.clock(e.at),
            }),
          ),
      })
}

export function permissionsPage(kit: Kit, pane: PaneShell, permissions: PermissionsView | undefined): RenderElement {
  const { Box } = kit.ui
  const u = kit.actions.update
  const p = permissionState(pane.settings.permissions)
  const activity = permissions === undefined || permissions.asked + permissions.denied === 0 ? undefined : `${permissions.asked} asked · ${permissions.denied} denied`

  return (
    <Box flexDirection="column">
      {/* The permissions: one card per group, each titled in the section's accent, then what they share. */}
      {GROUPS.map((g, gi) =>
        card(kit, {
          key: `perm-${g.id}`,
          title: g.title,
          aside: gi === 0 ? activity : undefined,
          rows: k => g.categories.map(c => permissionRow(k, pane, c)),
        }),
      )}
      {footnote(kit, {
        key: 'permissions',
        actions: [
          ...(p.isDefault ? [] : [{ key: 'perm-reset', label: 'All to Default (Claude Code decides)', onPress: () => u(p.reset) }]),
          ...(p.isGuarded ? [] : [{ key: 'perm-guarded', label: 'Use the Guarded set', onPress: () => u(p.guard) }]),
        ],
        text: ABOUT_PERMISSIONS,
      })}
      {pane.allowRemoved.length === 0
        ? null
        : footnote(kit, {
            key: 'allow-removed',
            text: `Allow was removed in 1.4.0: ${allowRemovedWords(pane.allowRemoved)}`,
          })}

      {permissions === undefined ? null : recentCard(kit, permissions)}
    </Box>
  )
}
