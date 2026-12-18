/**
 * The panel on Claude Desktop: its lit ground, its sign, the sections and the views of the one that is open, then the page.
 *
 * Wide, the sign, the sections and the profile stand in a column beside the page, which begins at the top; narrow, they
 * are two rows above it, each section an icon over its name. Every control keeps the key it has everywhere else.
 */

import type { RenderElement } from 'claude-code'

import type { PaneShell, TabId } from '../../../types'
import type { Kit } from '../kit'
import type { Section, View } from '../nav'
import { type NavItem, clip } from '../primitives'
import { glassUi } from './elements'
import * as draw from './ink'
import { art, face, iconOf, layer, lift, more } from './parts'
import { glassParts } from './shared'
import { withTips } from './tips'

/** From this wide the sections stand beside the page. */
const WIDE_FROM = 100
const SIDE = 22
/** From this wide the eight sections share one row, in equal parts (the engine takes whole percentages only); below it, two. */
const ONE_ROW = 62
/** The widest the page gets: three columns of cards at their best width. */
const MAX_PAGE = 160

const drawsOwn = (t: NavItem, isCurrent: boolean): boolean => isCurrent || (t.badge !== undefined && t.badge > 0)

function navItem(kit: Kit, t: NavItem, isCurrent: boolean, isWide: boolean, onSelect: (id: TabId) => void): RenderElement {
  const { Box, Text, Button } = glassUi(kit)
  // The section's hue under Sentinel Glass; another finish's accent for the place one is at, and its quiet one for the rest.
  const hue = draw.chrome(draw.SECTION_HUE[t.id], isCurrent)
  const count = t.badge === undefined || t.badge === 0 ? null : String(t.badge)
  const label = count === null ? t.label : `${t.label}, ${count} to look at`
  // Its icon is in the one drawing under all the sections, unless it draws its own (`sectionIcons`).
  const mark = drawsOwn(t, isCurrent) ? iconOf(kit, t.id, hue, 18) : <Box width={2.2} height={0.9} flexShrink={0} />
  return (
    <Box key={`nav-at-${t.id}`} flexDirection="column" {...(isWide ? {} : kit.columns >= ONE_ROW ? { width: '0%', flexGrow: 1, minWidth: 0 } : { width: '25%', flexShrink: 1, minWidth: 0 })}>
      {/* Over the sections' icons as a whole, and where it is lit over its own light too. */}
      {isCurrent ? layer(kit, draw.placeFace(hue)) : lift(kit)}
      <Box flexDirection="column">
        {isCurrent ? lift(kit) : null}
        <Button key={`tab-${t.id}`} label={label} plain onPress={() => onSelect(t.id)}>
          {isWide ? (
            <Box flexDirection="row" alignItems="center" columnGap={1} paddingX="md" paddingY="xs">
              {mark}
              <Box flexGrow={1} flexShrink={1} {...clip(kit)}>
                <Text dimColor={isCurrent ? undefined : true} weight={isCurrent ? 'semibold' : 'regular'} wrap="truncate-end">
                  {t.label}
                </Text>
              </Box>
              {count === null ? null : (
                <Text color="warning" size="footnote" weight="semibold">
                  {count}
                </Text>
              )}
            </Box>
          ) : (
            <Box flexDirection="column" alignItems="center" paddingY="xs">
              <Box flexDirection="row" alignItems="center" columnGap={1}>
                {mark}
                {count === null ? null : (
                  <Text color="warning" size="caption" weight="semibold">
                    {count}
                  </Text>
                )}
              </Box>
              <Text size="caption" dimColor={isCurrent ? undefined : true} weight={isCurrent ? 'semibold' : 'regular'} wrap="truncate-end">
                {t.label}
              </Text>
            </Box>
          )}
        </Button>
      </Box>
    </Box>
  )
}

/** The second level: the section's views in one sunk group, the current one lit in the section's hue. */
function views(kit: Kit, section: Section, current: View, onSelect: (view: string) => void): RenderElement {
  const { Box, Text, Button } = glassUi(kit)
  const hue = draw.SECTION_HUE[section.id]
  return (
    <Box key="views" flexDirection="row">
      <Box flexDirection="column" flexShrink={1} minWidth={0}>
        {layer(kit, draw.segmentsFace())}
        <Box flexDirection="row" flexWrap="wrap" alignItems="center">
          {lift(kit)}
          {section.views.map(v => (
            <Box key={`view-at-${v.id}`} flexDirection="column" flexShrink={0}>
              {v.id === current.id ? layer(kit, draw.placeFace(hue)) : null}
              <Box flexDirection="column">
                {lift(kit)}
                <Button key={`view:${v.id}`} label={v.label} plain onPress={() => onSelect(v.id)}>
                  <Box paddingX="md" paddingY="xs">
                    <Text weight={v.id === current.id ? 'semibold' : 'regular'} dimColor={v.id === current.id ? undefined : true}>
                      {v.label}
                    </Text>
                  </Box>
                </Button>
              </Box>
            </Box>
          ))}
        </Box>
      </Box>
    </Box>
  )
}

function sign(kit: Kit): RenderElement {
  const { Box, Text } = glassUi(kit)
  return (
    <Box key="sign" flexDirection="row" alignItems="center" columnGap={1} flexShrink={0}>
      {art(kit, draw.shield(26), 26, 26)}
      <Text size="heading" weight="bold">
        Sentinel
      </Text>
    </Box>
  )
}

/** The applied profile, and that it was changed: a way to Settings → Profiles. */
function profile(kit: Kit, pane: PaneShell): RenderElement {
  const { Box, Text, Button } = glassUi(kit)
  const p = pane.profile
  return (
    <Box key="header-profile-at" flexShrink={0}>
      <Button key="header-profile" label={`Profile: ${p.name}${p.isModified ? ', edited' : ''}`} plain onPress={() => kit.actions.setTab('settings', 'profiles')}>
        <Box flexDirection="row" alignItems="center" columnGap={1} paddingX="md" paddingY="xs" {...face('steel', 0.14, 0.26)}>
          <Text size="footnote" weight="medium">
            {p.name}
          </Text>
          {p.isModified ? (
            <Text size="footnote" dimColor>
              edited
            </Text>
          ) : null}
        </Box>
      </Button>
    </Box>
  )
}

/**
 * The frame around a page. `body` draws what stands above the page on every section (a change that waits, a warning) and
 * the page itself, for the width it gets. `rows`: how many lines the pane shows; a shorter page's ground fills them.
 */
function frame(base: Kit, input: { rows: number; pane: PaneShell; tabs: readonly NavItem[]; section: Section; view: View; body: (k: Kit) => readonly (RenderElement | null)[] }): RenderElement {
  const { pane, tabs, section, view } = input
  const { Box } = glassUi(base)
  const inner = Math.max(24, base.columns - 4)
  const isWide = base.columns >= WIDE_FROM
  const room = inner - SIDE - 2
  const columns = isWide ? Math.min(MAX_PAGE, room) : inner
  // The page's own hue (its links, the view one is at, its charts): the section's under Sentinel Glass, the finish's accent under another.
  const kit: Kit = { ...base, columns, openPicker: pane.openPicker, glass: glassParts(draw.chrome(draw.SECTION_HUE[section.id], true), draw.SECTION_HUE[section.id]) }
  const onSelect = (id: TabId): void => kit.actions.setTab(id)
  const shared = tabs.map(t => (drawsOwn(t, t.id === pane.tab) ? '' : t.id)).join(',')
  const page = (
    <Box key="page" flexDirection="column" gap="sm" {...(isWide ? { width: columns, flexShrink: 1, flexGrow: room > MAX_PAGE ? 0 : 1, minWidth: 0 } : {})}>
      {section.views.length < 2 ? null : views(kit, section, view, v => kit.actions.setTab(pane.tab, v))}
      {input.body(kit).filter((c): c is RenderElement => c !== null)}
      <Box key="footer" flexDirection="row" justifyContent="flex-end">
        {more(kit, { key: 'to-top', label: 'Back to the top', onPress: kit.actions.scrollToTop })}
      </Box>
    </Box>
  )
  return (
    <Box key="page-body" flexDirection="column" minHeight={input.rows}>
      {layer(kit, draw.ground(draw.SECTION_HUE[section.id]))}
      {isWide ? (
        <Box key="page-wide" flexDirection="row" alignItems="flex-start" justifyContent="center" paddingX="lg" paddingY="lg" columnGap={2}>
          {lift(kit)}
          <Box key="nav" flexDirection="column" width={SIDE} flexShrink={0} gap="xs">
            <Box paddingX="sm" paddingBottom="sm">
              {sign(kit)}
            </Box>
            <Box flexDirection="column" gap="xs">
              {layer(kit, draw.sectionIcons(true, 1, shared))}
              {tabs.map(t => navItem(kit, t, t.id === pane.tab, true, onSelect))}
            </Box>
            <Box paddingTop="md" flexDirection="row">
              {profile(kit, pane)}
            </Box>
          </Box>
          {page}
        </Box>
      ) : (
        <Box key="page-narrow" flexDirection="column" paddingX="md" paddingY="md" gap="sm">
          {lift(kit)}
          <Box key="header" flexDirection="row" alignItems="center" justifyContent="space-between">
            {sign(kit)}
            {profile(kit, pane)}
          </Box>
          <Box key="nav" flexDirection="row" flexWrap="wrap">
            {layer(kit, draw.sectionIcons(false, kit.columns >= ONE_ROW ? tabs.length : 4, shared))}
            {tabs.map(t => navItem(kit, t, t.id === pane.tab, false, onSelect))}
          </Box>
          {page}
        </Box>
      )}
    </Box>
  )
}

/** The frame around a page, its hover labels where they can be read (desk/tips.tsx). `base.top`: the first line in view. */
export function glassPane(base: Kit, input: Parameters<typeof frame>[1]): RenderElement {
  return withTips(base, { top: base.top ?? 0, rows: input.rows, draw: kit => frame(kit, input) })
}
