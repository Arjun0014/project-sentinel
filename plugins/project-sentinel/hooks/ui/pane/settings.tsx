/**
 * Settings: profiles (everything at once, with what one would change shown before it is applied), the optional modules
 * and what each costs, display, and about. What belongs to a section is set there; the search finds it.
 */

import type { RenderElement } from 'claude-code'

import type { NotifyEvent, PaneShell } from '../../../types'
import { NOTIFY_SINCE } from '../../app/notifier'
import { VERSION } from '../../constants'
import { MODULES, type ModuleInfo } from '../../core/modules'
import { diffSystems, listProfiles } from '../../core/profiles'
import { NOTIFY_EVENTS, systemsOf } from '../../core/settings'
import { versionAtLeast } from '../../core/version'
import type { Kit } from '../kit'
import * as fmt from '../../core/format'
import { placeName } from '../nav'
import { searchSettings } from '../settingsIndex'
import { buttons, card, emptyState, isNative, isTwoUp, link, note, picker, row, segmented, stepper, switchControl, twoUp } from '../primitives'
import { G } from '../theme'
import { FINISHES, finishOf } from '../desk/finish'
import { isGlass } from '../desk/parts'

/** The settings' search: a field, and what it found in place of the page. */
export function searchBlock(kit: Kit, pane: PaneShell): { field: RenderElement | null; results: RenderElement | null } {
  const { Input } = kit.ui
  const wanted = pane.search.trim()
  const field =
    Input === undefined
      ? null
      : row(kit, {
          key: 'settings-search',
          label: 'Find a setting',
          control: { element: <Input key="settings-search" value={pane.search} placeholder="keep warm, threshold" submitLabel={isNative(kit) ? 'Find' : 'find'} onSubmit={text => kit.actions.searchSettings(text)} />, width: isNative(kit) ? 36 : 26 },
        })
  if (wanted === '') return { field, results: null }
  const found = searchSettings(wanted)
  return {
    field,
    results: card(kit, {
      key: 'search',
      title: `“${wanted}”`,
      aside: fmt.plural(found.length, 'setting'),
      rows: k => [
        ...found.slice(0, 10).map((e, i) => row(k, { key: `found-${i}`, label: e.label, control: link(k, { key: `found-${i}`, label: placeName(e.tab, e.view), onPress: () => k.actions.setTab(e.tab, e.view) }) })),
        found.length === 0 ? emptyState(k, 'Nothing by that name. Try one word, as “cache” or “handoff”.', 'search-none') : null,
        buttons(k, [{ key: 'search-clear', label: 'Clear the search', onPress: () => k.actions.searchSettings('') }], 'search-actions'),
      ],
    }),
  }
}

// ---------------------------------------------------------------------------
// Profiles

/**
 * How telling a change from the profile is, by the system it touches: what
 * changes how Claude works or what it may do comes before presentation.
 */
const WEIGHT: readonly string[] = ['autopilot', 'frontier', 'permissions', 'guard', 'qa', 'resources', 'subagents', 'agentModels', 'cache', 'answers', 'progress', 'focus']

const weightOf = (path: string): number => {
  const i = WEIGHT.indexOf(path.split('.')[0] ?? '')
  return i < 0 ? WEIGHT.length : i
}

/** Setup lists this many changes before "View all". */
const CHANGES_SHOWN = 4


/** The changes that tell most come first. */
const ordered = (list: ReturnType<typeof diffSystems>): ReturnType<typeof diffSystems> =>
  list
    .map((c, i) => ({ c, i }))
    .sort((a, b) => weightOf(a.c.path) - weightOf(b.c.path) || a.i - b.i)
    .map(x => x.c)

/** The profiles, the one that is applied, and what was changed since. */
export function profileState(pane: PaneShell) {
  const s = pane.settings
  const profiles = listProfiles(s)
  const active = profiles.find(p => p.id === s.profile)
  return { profiles, active, changes: active === undefined ? [] : ordered(diffSystems(active.systems, systemsOf(s))) }
}

/** What another profile would change, with the way to use it; null with none looked at. */
export function previewCard(kit: Kit, pane: PaneShell): RenderElement | null {
  const s = pane.settings
  const { profiles } = profileState(pane)
  const previewed = profiles.find(p => p.id === pane.preview)
  if (previewed === undefined) return null
  const diff = ordered(diffSystems(systemsOf(s), previewed.systems))
  return card(kit, {
    key: 'preview',
    title: `${previewed.name} would change`,
    aside: fmt.plural(diff.length, 'setting'),
    rows: k => [
      ...diff.slice(0, 16).map(c => row(k, { key: `preview-${c.path}`, label: c.label, value: `${c.from} ${G.chevron} ${c.to}` })),
      diff.length > 16 ? note(k, `and ${diff.length - 16} more`, 'preview-more') : null,
      diff.length === 0 ? emptyState(k, 'Nothing: every setting already reads so.', 'preview-none') : null,
      buttons(
        k,
        [
          { key: `apply-${previewed.id}`, label: `Use ${previewed.name}`, onPress: () => k.actions.applyProfile(previewed.id), isPrimary: true },
          { key: 'preview-close', label: 'Not now', onPress: () => k.actions.previewProfile(null) },
          { key: `delete-${previewed.id}`, label: 'Delete it', isDanger: true, onPress: () => k.actions.deleteProfile(previewed.id), isHidden: previewed.isBuiltin },
        ],
        'preview-actions',
      ),
    ],
  })
}

/** What was changed since the profile was applied, the ways back and on; null while nothing was. */
export function changesCard(kit: Kit, pane: PaneShell): RenderElement | null {
  const { Input } = kit.ui
  const { active, changes } = profileState(pane)
  const shown = pane.showAllChanges || changes.length <= CHANGES_SHOWN + 1 ? changes : changes.slice(0, CHANGES_SHOWN)
  if (changes.length === 0 || active === undefined) return null
  return card(kit, {
      key: 'changes',
      title: `Changed from ${active.name}`,
      aside: fmt.plural(changes.length, 'change'),
      rows: k => [
        ...shown.map(c => row(k, { key: `change-${c.path}`, label: c.label, value: `${c.from} ${G.chevron} ${c.to}` })),
        shown.length < changes.length || pane.showAllChanges
          ? row(k, {
              key: 'changes-all',
              label: pane.showAllChanges ? 'Every change is listed' : `${changes.length - shown.length} more`,
              isDim: true,
              control: link(k, { key: 'changes-all', label: pane.showAllChanges ? 'Show fewer' : `View all ${changes.length}`, onPress: kit.actions.toggleChanges }),
            })
          : null,
        Input === undefined
          ? null
          : row(k, {
              key: 'profile-save',
              label: 'Keep as a profile',
              // A native text field is far wider than its placeholder, so it moves under the label sooner.
              control: { element: <Input key="profile-save" value="" placeholder="Type a name" submitLabel={isNative(k) ? 'Save' : 'save'} onSubmit={name => kit.actions.saveProfile(name)} />, width: isNative(k) ? 36 : 18 },
            }),
        buttons(k, [{ key: 'profile-revert', label: `Back to ${active.name}`, onPress: () => kit.actions.applyProfile(active.id) }], 'profile-actions'),
      ],
    })
}

export function profilesPage(kit: Kit, pane: PaneShell): RenderElement {
  const s = pane.settings
  const { profiles, changes } = profileState(pane)
  const listCard = (kit: Kit) =>
    card(kit, {
      key: 'profiles',
      title: 'Profile',
      footer: 'A profile sets everything at once. Change anything afterwards and the profile shows as edited.',
      rows: k => {
        const { Text } = k.ui
        return profiles.map(p => {
          const isActive = p.id === s.profile
          const isPlain = isActive && changes.length === 0
          const isShown = pane.preview === p.id
          return row(k, {
            key: `profile-${p.id}`,
            label: p.name,
            subtitle: isActive && changes.length > 0 ? 'In use, edited' : p.tagline,
            isDim: !isActive,
            control: isPlain
              ? { element: <Text key={`profile-${p.id}-used`} color="success">{`${G.ok} In use`}</Text>, width: 8 }
              : link(k, { key: `preview-${p.id}`, label: isShown ? 'Hide' : 'See changes', onPress: () => k.actions.previewProfile(isShown ? null : p.id) }),
          })
        })
      },
    })

  return twoUp(
    kit,
    'profiles-page',
    k => [listCard(k)],
    k => [previewCard(k, pane), changesCard(k, pane)],
  )
}

// ---------------------------------------------------------------------------
// Modules

export const lowerFirst = (text: string): string => `${text.charAt(0).toLowerCase()}${text.slice(1)}`

export const ALWAYS_ON = 'Always on, because the rest depends on them: the run and its milestones, handoffs, the context’s size, the prompt cache’s figures, incidents.'

/** Every optional part: what it does, what it costs while on, what stops when it is off. */
export function modulesPage(kit: Kit, pane: PaneShell): RenderElement {
  const s = pane.settings
  const half = Math.ceil(MODULES.length / 2)
  const moduleRow = (k: Kit, m: ModuleInfo) =>
    row(k, {
      key: `module-${m.id}`,
      label: m.label,
      subtitle: m.isOn(s) ? `${m.what}. Costs ${lowerFirst(m.cost)}` : `${m.what}. Off: ${lowerFirst(m.off)}`,
      control: switchControl(k, { key: `module-${m.id}`, isOn: m.isOn(s), onPress: () => k.actions.update(d => m.set(d, !m.isOn(d))) }),
    })
  const first = (list: readonly ModuleInfo[]) => (k: Kit) =>
    card(k, {
      key: 'modules',
      title: 'Modules',
      footer: ALWAYS_ON,
      rows: r => list.map(m => moduleRow(r, m)),
    })
  if (!isTwoUp(kit)) return first(MODULES)(kit)
  return twoUp(
    kit,
    'modules-page',
    k => [first(MODULES.slice(0, half))(k)],
    k => [card(k, { key: 'modules-more', title: 'More modules', rows: r => MODULES.slice(half).map(m => moduleRow(r, m)) })],
  )
}

// ---------------------------------------------------------------------------
// Notifications

const NOTIFY_WORDS: Record<NotifyEvent, { label: string; what: string }> = {
  decision: { label: 'A decision that blocks the run', what: 'Claude cannot go on without your answer' },
  handoff: { label: 'A handoff that waits for you', what: 'It stopped, or is written and waits for you to start fresh' },
  budget: { label: 'The run budget reached', what: 'Cost, time or handoffs' },
  finding: { label: 'A critical security finding', what: 'While Security is on' },
  watcher: { label: 'A watcher that could not wake the run', what: 'The run changed, or waking it would cost too much' },
  done: { label: 'The run finished', what: 'Every milestone is done' },
  usage: { label: 'Your plan’s limit reached', what: 'With the time it resets' },
}
const hourWords = (hour: number): string => `${String(hour).padStart(2, '0')}:00`

export function notificationsPage(kit: Kit, pane: PaneShell): RenderElement {
  const n = pane.settings.notify
  const u = kit.actions.update
  const isKnown = pane.engine.version === null || versionAtLeast(pane.engine.version, NOTIFY_SINCE)
  const isQuiet = n.quietFrom !== null && n.quietTo !== null
  const step = (which: 'quietFrom' | 'quietTo', delta: number) => u(d => void (d.notify[which] = ((d.notify[which] ?? 0) + delta + 24) % 24))
  const main = (k: Kit) =>
    card(k, {
      key: 'notify',
      title: 'When you are away',
      footer: 'Through the channel you use for Claude Code’s own notifications. Each is held for a moment and not sent if it was settled by then; the app throws it away if you are back. Handoffs that work, finished calls and checks never raise one.',
      rows: r => [
        isKnown ? null : note(r, `This needs Claude Code ${NOTIFY_SINCE} or newer. Until then the messages in the session are all there is.`, 'notify-old', 'warn'),
        row(r, { key: 'notify-on', label: 'System notifications', subtitle: n.enabled ? 'For what needs you, one each' : 'Messages inside the session only', control: switchControl(r, { key: 'notify-on', isOn: n.enabled, onPress: () => u(d => void (d.notify.enabled = !d.notify.enabled)) }) }),
        row(r, { key: 'notify-quiet', label: 'Quiet hours', subtitle: isQuiet ? 'Nothing is sent then, nor caught up on afterwards' : 'None', control: switchControl(r, { key: 'notify-quiet', isOn: isQuiet, onPress: () => u(d => void Object.assign(d.notify, isQuiet ? { quietFrom: null, quietTo: null } : { quietFrom: 22, quietTo: 7 })) }) }),
        !isQuiet ? null : row(r, { key: 'notify-from', label: 'From', control: stepper(r, { key: 'notify-from', display: hourWords(n.quietFrom!), onDecrease: () => step('quietFrom', -1), onIncrease: () => step('quietFrom', 1) }) }),
        !isQuiet ? null : row(r, { key: 'notify-to', label: 'To', control: stepper(r, { key: 'notify-to', display: hourWords(n.quietTo!), onDecrease: () => step('quietTo', -1), onIncrease: () => step('quietTo', 1) }) }),
        pane.notified === null ? null : note(r, pane.notified, 'notify-last'),
        buttons(r, [{ key: 'notify-test', label: 'Send one now', onPress: kit.actions.notifyTest, isHidden: !isKnown }], 'notify-acts'),
      ],
    })
  const events = (k: Kit) =>
    card(k, {
      key: 'notify-events',
      title: 'For what',
      rows: r => NOTIFY_EVENTS.map(e => row(r, { key: `notify-${e}`, label: NOTIFY_WORDS[e].label, subtitle: NOTIFY_WORDS[e].what, isDim: !n.enabled, control: switchControl(r, { key: `notify-${e}`, isOn: n.events[e], onPress: () => u(d => void (d.notify.events[e] = !d.notify.events[e])) }) })),
    })
  return twoUp(kit, 'notify-page', k => [main(k)], k => [events(k)])
}

// ---------------------------------------------------------------------------
// Display

export const HUD_SIZE: Record<string, string> = {
  compact: 'What is happening and the context, on one line',
  standard: 'What is happening, over the readings',
  expanded: 'With the next milestone, the checks and what runs',
}

/** The status bar's and the panel's settings, each a row. */
export function displayRows(k: Kit, pane: PaneShell): { where: RenderElement; size: RenderElement | false; rest: (RenderElement | null)[] } {
  const s = pane.settings
  const u = k.actions.update
  return {
    where: row(k, {
      key: 'ui-hud',
      label: 'Where it shows',
      subtitle: s.ui.hud === 'off' ? '/cr still opens Control Room' : 'Live readings while you work',
      control: picker(k, {
        key: 'ui-hud',
        value: s.ui.hud,
        options: [
          { value: 'band', label: 'Above prompt' },
          { value: 'status', label: 'Status line' },
          { value: 'both', label: 'Both' },
          { value: 'off', label: 'Hidden' },
        ],
        onSelect: v => u(d => void (d.ui.hud = (['band', 'status', 'both', 'off'].includes(v) ? v : 'band') as typeof d.ui.hud)),
      }),
    }),
    size:
      s.ui.hud !== 'off' &&
        s.ui.hud !== 'status' &&
        row(k, {
          key: 'ui-size',
          label: 'Size',
          subtitle: HUD_SIZE[s.ui.hudSize],
          control: segmented(k, {
            key: 'ui-size',
            value: s.ui.hudSize,
            options: [
              { value: 'compact', label: 'One line' },
              { value: 'standard', label: 'Standard' },
              { value: 'expanded', label: 'Expanded' },
            ],
            onSelect: v => u(d => void (d.ui.hudSize = v === 'compact' ? 'compact' : v === 'expanded' ? 'expanded' : 'standard')),
          }),
        }),
    rest: [
      // Claude Desktop's finish: its look only, outside every profile. Only Desktop's own look draws one (an older engine's
      // Desktop keeps the plain look, which has none); nowhere else is it offered.
      isGlass(k)
        ? row(k, {
            key: 'ui-theme',
            label: 'Theme',
            subtitle: FINISHES.find(f => f.id === s.ui.desktopTheme)?.note ?? FINISHES[0]!.note,
            control: picker(k, {
              key: 'ui-theme',
              value: s.ui.desktopTheme,
              options: FINISHES.map(f => ({ value: f.id, label: f.label })),
              onSelect: v => u(d => void (d.ui.desktopTheme = finishOf(v))),
            }),
          })
        : null,
      row(k, {
        key: 'ui-load',
        label: 'Live CPU and memory',
        subtitle: `Machine-wide totals every ${s.resources.intervalSec} s`,
        control: switchControl(k, { key: 'ui-load', isOn: s.ui.liveLoad, onPress: () => u(d => void (d.ui.liveLoad = !d.ui.liveLoad)) }),
      }),
      row(k, {
        key: 'ui-toasts',
        label: 'Toasts',
        subtitle: 'Brief notes when something changes',
        isGuide: true,
        control: switchControl(k, { key: 'ui-toasts', isOn: s.ui.toasts, onPress: () => u(d => void (d.ui.toasts = !d.ui.toasts)) }),
      }),
      row(k, {
        key: 'ui-companion',
        label: 'Companion',
        subtitle: s.ui.companion ? 'Kit shows what Claude is doing, and answers a click' : 'A small pixel creature on the status bar that shows what Claude is doing',
        control: switchControl(k, { key: 'ui-companion', isOn: s.ui.companion, onPress: () => u(d => void (d.ui.companion = !d.ui.companion)) }),
      }),
      row(k, {
        key: 'ui-motion',
        label: 'Reduce motion',
        subtitle: 'Still drawings instead of animation',
        isGuide: true,
        control: switchControl(k, { key: 'ui-motion', isOn: s.ui.reducedMotion, onPress: () => u(d => void (d.ui.reducedMotion = !d.ui.reducedMotion)) }),
      }),
      row(k, {
        key: 'ui-open',
        label: 'Open at start',
        subtitle: k.surface === 'terminal' ? 'In terminals 144 columns or wider' : 'Open Control Room with each session',
        control: switchControl(k, { key: 'ui-open', isOn: s.ui.openOnStart, onPress: () => u(d => void (d.ui.openOnStart = !d.ui.openOnStart)) }),
      }),
    ],
  }
}

/** How tool calls show in the transcript. */
export function transcriptCard(kit: Kit, pane: PaneShell): RenderElement {
  const focus = pane.settings.focus
  const u = kit.actions.update
  return card(kit, {
    key: 'transcript',
    title: 'Transcript',
    footer: 'Focus view changes what you see, never what Claude reads. Press ▸ on a row to open it.',
    rows: k => [
      row(k, {
        key: 'act-focus',
        label: 'Focus view',
        subtitle: 'One quiet line per tool call',
        isGuide: true,
        control: switchControl(k, { key: 'act-focus', isOn: focus.enabled, onPress: kit.actions.toggleFocus }),
      }),
      focus.enabled &&
        row(k, {
          key: 'act-tools',
          label: 'Tool calls',
          control: segmented(k, {
            key: 'act-tools',
            value: focus.tools,
            options: [
              { value: 'compact', label: 'One line' },
              { value: 'hidden', label: 'Hidden' },
            ],
            onSelect: v => u(d => void (d.focus.tools = v === 'hidden' ? 'hidden' : 'compact')),
          }),
        }),
      focus.enabled && row(k, { key: 'act-results', label: 'Tool results', control: switchControl(k, { key: 'act-results', isOn: focus.results, onPress: () => u(d => void (d.focus.results = !d.focus.results)) }) }),
      focus.enabled && row(k, { key: 'act-diffs', label: 'Inline file diffs', control: switchControl(k, { key: 'act-diffs', isOn: focus.diffs, onPress: () => u(d => void (d.focus.diffs = !d.focus.diffs)) }) }),
      focus.enabled &&
        row(k, {
          key: 'act-spinner',
          label: 'Activity line',
          subtitle: 'A summary in the spinner while Claude works',
          isGuide: true,
          control: switchControl(k, { key: 'act-spinner', isOn: focus.spinner, onPress: () => u(d => void (d.focus.spinner = !d.focus.spinner)) }),
        }),
    ],
  })
}

export function displayPage(kit: Kit, pane: PaneShell): RenderElement {
  const barCard = (kit: Kit) =>
    card(kit, {
      key: 'display',
      title: 'Status bar and panel',
      rows: k => {
        const rows = displayRows(k, pane)
        return [rows.where, rows.size, ...rows.rest]
      },
    })
  return twoUp(
    kit,
    'display-page',
    k => [barCard(k)],
    k => [transcriptCard(k, pane)],
  )
}

// ---------------------------------------------------------------------------
// About

export const ABOUT_PRIVACY = 'It keeps its settings and run history in Claude Code’s plugin store.'

export function aboutPage(kit: Kit, pane: PaneShell): RenderElement {
  return card(kit, {
      key: 'about',
      title: 'About',
      rows: k => [
        row(k, { key: 'about-version', label: 'Control Room', value: VERSION, valueTone: 'muted' }),
        row(k, { key: 'about-engine', label: 'Claude Code', value: pane.engine.version ?? 'unknown', valueTone: pane.engine.isSupported ? 'muted' : 'warn' }),
        note(k, `Runs on your machine only. No network requests, no telemetry. ${ABOUT_PRIVACY}`, 'about-privacy'),
        buttons(k, [{ key: 'reset', label: 'Reset all settings', onPress: kit.actions.resetSettings }], 'about-actions'),
      ],
    })
}
