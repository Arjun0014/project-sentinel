/**
 * Settings on Claude Desktop, where a page has a design of its own: the profiles as a grid to choose from, the modules with what
 * each costs in sight and what it does behind its mark, the status bar's three sizes drawn small, and what this is. Behavior
 * and Notifications are the plain pages' own cards, in the glass of the shared parts.
 *
 * The facts, the words and the actions are the plain look's (ui/pane/settings.tsx).
 */

import type { RenderElement } from 'claude-code'

import type { PaneShell } from '../../../types'
import { VERSION } from '../../constants'
import { MODULES, type ModuleInfo } from '../../core/modules'
import type { Kit } from '../kit'
import { ABOUT_PRIVACY, ALWAYS_ON, HUD_SIZE, changesCard, displayRows, lowerFirst, previewCard, profileState, transcriptCard } from '../pane/settings'
import { card, clip, row, switchControl, twoUp } from '../primitives'
import { glassUi } from './elements'
import * as figures from './figures'
import * as draw from './ink'
import { lead } from './lead'
import { actions, art, cards, more, pill } from './parts'
import { NONE, hueOf, kept } from './shared'

// ---------------------------------------------------------------------------
// Profiles

export function glassProfiles(kit: Kit, pane: PaneShell): RenderElement {
  const { Box } = glassUi(kit)
  const p = profileState(pane)
  const grid = (k: Kit): RenderElement[] => {
    const perRow = k.columns >= 100 ? 4 : k.columns >= 50 ? 2 : 1
    const out: RenderElement[] = []
    for (let i = 0; i < p.profiles.length; i += perRow) {
      const part = p.profiles.slice(i, i + perRow)
      out.push(
        <Box key={`profiles-${i}`} flexDirection="row" alignItems="stretch" gap="xs">
          {part.map(x => tile({ ...k, columns: Math.floor(k.columns / perRow) - 3 }, x))}
          {Array.from({ length: perRow - part.length }, (_, n) => (
            <Box key={`gap-${n}`} width="0%" flexGrow={1} borderStyle="round" borderColor={NONE} paddingX="md" paddingY={0} />
          ))}
        </Box>,
      )
    }
    return out
  }
  const tile = (k: Kit, x: (typeof p.profiles)[number]): RenderElement => {
    const { Text } = glassUi(k)
    const isActive = x.id === pane.settings.profile
    const isEdited = isActive && p.changes.length > 0
    const isShown = pane.preview === x.id
    const hue: draw.Hue = isShown ? 'violet' : isActive ? 'mint' : 'steel'
    return (
      <Box key={`profile-${x.id}`} width="0%" flexGrow={1} flexDirection="column" justifyContent="space-between" borderStyle="round" paddingX="md" paddingY="sm" rowGap={0.8} borderColor={draw.flat(hue, isActive || isShown ? 0.6 : 0.2)} backgroundColor={draw.flat(hue, isActive || isShown ? 0.16 : 0.07)} {...clip(k)}>
        <Box flexDirection="column">
          <Box flexDirection="row" alignItems="center" columnGap={1}>
            <Box flexShrink={1} {...clip(k)}>
              <Text weight="semibold" wrap="truncate-end">
                {x.name}
              </Text>
            </Box>
            {isActive ? (
              <Text size="caption" color="success">
                {isEdited ? 'in use, edited' : 'in use'}
              </Text>
            ) : null}
          </Box>
          <Text size="footnote" dimColor maxLines={3}>
            {x.tagline}
          </Text>
        </Box>
        {isActive && !isEdited ? null : more(k, { key: `preview-${x.id}`, label: isShown ? 'Hide' : 'See changes', onPress: () => k.actions.previewProfile(isShown ? null : x.id) })}
      </Box>
    )
  }
  return (
    <Box key="profiles-page" flexDirection="column" gap="sm">
      {card(kit, { key: 'profiles', title: 'Profile', footer: 'A profile sets everything at once. Change anything afterwards and the profile shows as edited.', rows: grid })}
      {/* One of the two alone takes the row: never half a row with nothing beside it. */}
      {previewCard(kit, pane) === null
        ? changesCard(kit, pane)
        : changesCard(kit, pane) === null
          ? previewCard(kit, pane)
          : twoUp(
              kit,
              'profiles-cards',
              k => [previewCard(k, pane)],
              k => [changesCard(k, pane)],
            )}
    </Box>
  )
}

// ---------------------------------------------------------------------------
// Modules

export function glassModules(kit: Kit, pane: PaneShell): RenderElement {
  const s = pane.settings
  const half = Math.ceil(MODULES.length / 2)
  const on = MODULES.filter(m => m.isOn(s)).length
  // What a module costs, or what stops without it, is always in sight; what it does waits behind its mark.
  const line = (k: Kit, m: ModuleInfo): RenderElement =>
    row(k, {
      key: `module-${m.id}`,
      label: m.label,
      subtitle: m.isOn(s) ? `Costs ${lowerFirst(m.cost)}` : `Off: ${lowerFirst(m.off)}`,
      guide: `${m.what}.`,
      control: switchControl(k, { key: `module-${m.id}`, isOn: m.isOn(s), onPress: () => k.actions.update(d => m.set(d, !m.isOn(d))) }),
    })
  return twoUp(
    kit,
    'modules-page',
    k => [card(k, { key: 'modules', title: 'Modules', icon: 'extensions', hue: 'sky', aside: `${on} of ${MODULES.length} on`, footer: ALWAYS_ON, rows: r => MODULES.slice(0, half).map(m => line(r, m)) })],
    k => [card(k, { key: 'modules-more', title: 'More modules', icon: 'extensions', hue: 'violet', rows: r => MODULES.slice(half).map(m => line(r, m)) })],
    k => [card(k, { key: 'modules', title: 'Modules', icon: 'extensions', hue: 'sky', aside: `${on} of ${MODULES.length} on`, footer: ALWAYS_ON, rows: r => MODULES.map(m => line(r, m)) })],
  )
}

// ---------------------------------------------------------------------------
// Display

const SIZES = [
  { value: 'compact', label: 'One line' },
  { value: 'standard', label: 'Standard' },
  { value: 'expanded', label: 'Expanded' },
] as const

/** The status bar's sizes, each drawn small: the one in use is lit, a press takes another. */
function sizes(k: Kit, pane: PaneShell): RenderElement {
  const { Box, Text, Button } = glassUi(k)
  const hue = hueOf(k)
  const now = pane.settings.ui.hudSize
  return kept(
    'row',
    <Box key="row-ui-size" flexDirection="column" paddingY="xs" gap="xs">
      <Box flexDirection="column">
        <Text>Size</Text>
        <Text size="footnote" dimColor>
          {HUD_SIZE[now] ?? ''}
        </Text>
      </Box>
      <Box key="ui-size" flexDirection="row" alignItems="stretch" gap="xs">
        {SIZES.map(o => {
          const isChosen = o.value === now
          return (
            <Box key={`ui-size-at-${o.value}`} flexDirection="column" width="0%" flexGrow={1} minWidth={0}>
              <Button key={`ui-size:${o.value}`} label={isChosen ? `${o.label}, chosen` : o.label} plain onPress={() => k.actions.update(d => void (d.ui.hudSize = o.value))}>
                <Box flexDirection="column" alignItems="center" gap="xs" borderStyle="round" paddingX="sm" paddingY="sm" borderColor={draw.flat(isChosen ? hue : 'steel', isChosen ? 0.65 : 0.2)} backgroundColor={draw.flat(isChosen ? hue : 'steel', isChosen ? 0.2 : 0.07)}>
                  {art(k, figures.barSize(o.value, isChosen ? hue : 'steel'), 132, 54)}
                  <Text size="footnote" weight={isChosen ? 'semibold' : 'regular'} dimColor={isChosen ? undefined : true}>
                    {o.label}
                  </Text>
                </Box>
              </Button>
            </Box>
          )
        })}
      </Box>
    </Box>,
  )
}

export function glassDisplay(kit: Kit, pane: PaneShell): RenderElement {
  const s = pane.settings
  const hasBar = s.ui.hud === 'band' || s.ui.hud === 'both'
  return twoUp(
    kit,
    'display-page',
    k => [
      card(k, {
        key: 'display',
        title: 'Status bar and panel',
        rows: r => {
          const rows = displayRows(r, pane)
          return [rows.where, hasBar && sizes(r, pane), ...rows.rest]
        },
      }),
    ],
    k => [transcriptCard(k, pane)],
  )
}

// ---------------------------------------------------------------------------
// About

export function glassAbout(kit: Kit, pane: PaneShell): RenderElement {
  const { Box } = glassUi(kit)
  const px = kit.columns >= 84 ? 120 : 96
  const engine = pane.engine
  return (
    <Box key="about-page" flexDirection="column" gap="sm">
      {lead(kit, {
        key: 'about',
        section: 'settings',
        hue: 'coral',
        figure: { element: art(kit, draw.shield(px), px, px), px },
        head: k => [pill(k, `Version ${VERSION}`, 'coral'), pill(k, `Claude Code ${engine.version ?? 'unknown'}`, engine.isSupported ? 'steel' : 'amber')],
        title: 'Project Sentinel',
        text: 'Runs on your machine only. No network requests, no telemetry.',
        meta: ABOUT_PRIVACY,
      })}
      {cards(kit, 'about-cards', 1, [
        (k, w) =>
          card(k, {
            key: 'reset',
            title: 'Start over',
            icon: 'history',
            hue: 'steel',
            width: w,
            rows: r => [
              row(r, { key: 'reset-words', label: 'Every setting back to how it came', subtitle: 'Your own security rules, exceptions and packs go with them. Your saved profiles, the runs and their history stay.', control: { element: actions(r, 'about-actions', [{ key: 'reset', label: 'Reset all settings', kind: 'chosen', hue: 'red', size: 'small', onPress: r.actions.resetSettings }])!, width: 20 } }),
            ],
          }),
      ])}
    </Box>
  )
}
