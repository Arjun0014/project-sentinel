/**
 * The panel's frame: its name and the active profile, the sections, the views of the one that is open, what must be
 * seen on every page (a change that waits for a choice, a warning), then the page.
 *
 * A wide panel sets the sections in a column beside the page and the page's cards in two columns; a narrow one sets
 * them above it. What a page is for, and which view models it reads, is in ui/nav.ts.
 */

import type { RenderElement } from 'claude-code'

import type { ActivityView, ChainView, ExtensionsView, GlanceModel, HistoryView, LiveModel, OpsView, PaneModel, PaneShell, PermissionsView, ResourcesView, RuntimeView, SecurityView } from '../../../types'
import type { Kit } from '../kit'
import { SECTIONS, sectionOf, viewOf } from '../nav'
import { type NavItem, SIDE_NAV, buttons, callout, card, clip, listItem, navBar, note, sideNav, subNav } from '../primitives'
import { G } from '../theme'
import { changeActions } from '../hud'
import { glassAgentAccess, glassAgents } from '../desk/agents'
import { glassGlance } from '../desk/bar'
import { glassAnalytics, glassAutopilot, glassContextCache, glassContextNow } from '../desk/context'
import { glassDashboard } from '../desk/dashboard'
import { glassExtensions, glassList, glassPacks } from '../desk/extensions'
import { glassOperations } from '../desk/operations'
import { isGlass, notice } from '../desk/parts'
import { glassHandoffs, glassMission } from '../desk/run'
import { glassActivity, glassLog, glassMachine, glassProcesses, glassServices } from '../desk/runtime'
import { glassFindings, glassPermissions, glassScans, glassSecurity } from '../desk/security'
import { glassAbout, glassDisplay, glassModules, glassProfiles } from '../desk/settings'
import { glassPane } from '../desk/shell'
import { activityPage, logPage } from './activity'
import { agentAccessPage, agentPolicyPage } from './agentPolicy'
import { agentsPage } from './agents'
import { analyticsPage } from './analytics'
import { behaviorPage } from './behavior'
import { autopilotPage, contextCachePage, contextNowPage } from './context'
import { dashboardPage } from './dashboard'
import { extensionsPage, packsPage, pluginsPage, serversPage, skillsPage, toolsPage } from './extensions'
import { operationsPage } from './operations'
import { handoffsPage, missionPage } from './run'
import { machinePage, processesPage, servicesPage } from './runtime'
import { permissionsPage } from './permissions'
import { exceptionsPage, findingsPage, rulesPage, scansPage, securityPage } from './security'
import { aboutPage, displayPage, modulesPage, notificationsPage, profilesPage, searchBlock } from './settings'

/** What a page draws from: where the person is and the settings, then whatever its view reads (ui/nav.ts `needs`). */
export type PaneData = {
  pane: PaneShell
  glance?: GlanceModel
  live?: LiveModel
  resources?: ResourcesView
  runtime?: RuntimeView
  extensions?: ExtensionsView
  chain?: ChainView
  activity?: ActivityView
  permissions?: PermissionsView
  security?: SecurityView
  ops?: OpsView
  history?: HistoryView
}

function page(kit: Kit, d: PaneData): RenderElement {
  const { pane } = d
  switch (`${pane.tab}/${viewOf(pane.tab, pane.view).id}`) {
    case 'run/mission':
      return isGlass(kit) ? glassMission(kit, pane, d.activity) : missionPage(kit, pane, d.activity)
    case 'run/ops':
      return isGlass(kit) && d.ops !== undefined ? glassOperations(kit, pane, d.ops) : operationsPage(kit, pane, d.ops)
    case 'run/handoffs':
      return isGlass(kit) ? glassHandoffs(kit, pane, d.live, d.ops, d.chain, d.glance) : handoffsPage(kit, pane, d.live, d.ops, d.chain, d.glance)
    case 'context/now':
      return isGlass(kit) ? glassContextNow(kit, pane, d.live, d.glance, d.history) : contextNowPage(kit, pane, d.live, d.glance, d.history)
    case 'context/cache':
      return isGlass(kit) ? glassContextCache(kit, pane, d.live, d.ops) : contextCachePage(kit, pane, d.live, d.ops)
    case 'context/autopilot':
      return isGlass(kit) ? glassAutopilot(kit, pane, d.live, d.glance) : autopilotPage(kit, pane, d.live, d.glance)
    case 'context/analytics':
      return isGlass(kit) ? glassAnalytics(kit, d.history) : analyticsPage(kit, pane, d.history)
    case 'agents/now':
      return isGlass(kit) ? glassAgents(kit, d.ops) : agentsPage(kit, d.ops)
    case 'agents/policy':
      return agentPolicyPage(kit, pane, d.live, d.ops)
    case 'agents/access':
      return isGlass(kit) ? glassAgentAccess(kit, d.extensions) : agentAccessPage(kit, d.extensions)
    case 'runtime/activity':
      return isGlass(kit) ? glassActivity(kit, d.activity, d.runtime) : activityPage(kit, d.activity, d.runtime)
    case 'runtime/processes':
      return isGlass(kit) ? glassProcesses(kit, d.runtime) : processesPage(kit, d.runtime)
    case 'runtime/services':
      return isGlass(kit) ? glassServices(kit, d.runtime) : servicesPage(kit, d.runtime)
    case 'runtime/machine':
      return isGlass(kit) ? glassMachine(kit, pane, d.resources) : machinePage(kit, pane, d.resources)
    case 'runtime/log':
      return isGlass(kit) ? glassLog(kit, d.activity) : logPage(kit, d.activity)
    case 'security/overview':
      return isGlass(kit) ? glassSecurity(kit, d.security) : securityPage(kit, d.security)
    case 'security/findings':
      return isGlass(kit) ? glassFindings(kit, d.security) : findingsPage(kit, d.security)
    case 'security/rules':
      return rulesPage(kit, d.security)
    case 'security/exceptions':
      return exceptionsPage(kit, d.security)
    case 'security/scans':
      return isGlass(kit) ? glassScans(kit, d.security) : scansPage(kit, d.security)
    case 'security/permissions':
      return isGlass(kit) ? glassPermissions(kit, pane, d.permissions) : permissionsPage(kit, pane, d.permissions)
    case 'extensions/overview':
      return isGlass(kit) ? glassExtensions(kit, d.extensions, d.history) : extensionsPage(kit, d.extensions, d.history)
    case 'extensions/skills':
      return skillsPage(kit, d.extensions, isGlass(kit) ? glassList : undefined)
    case 'extensions/servers':
      return serversPage(kit, d.extensions, isGlass(kit) ? glassList : undefined)
    case 'extensions/plugins':
      return pluginsPage(kit, d.extensions, isGlass(kit) ? glassList : undefined)
    case 'extensions/tools':
      return toolsPage(kit, d.extensions, isGlass(kit) ? glassList : undefined)
    case 'extensions/packs':
      return isGlass(kit) ? glassPacks(kit, d.extensions) : packsPage(kit, d.extensions)
    case 'settings/behavior':
      return behaviorPage(kit, pane, d.live)
    case 'settings/profiles':
      return isGlass(kit) ? glassProfiles(kit, pane) : profilesPage(kit, pane)
    case 'settings/modules':
      return isGlass(kit) ? glassModules(kit, pane) : modulesPage(kit, pane)
    case 'settings/notifications':
      return notificationsPage(kit, pane)
    case 'settings/display':
      return isGlass(kit) ? glassDisplay(kit, pane) : displayPage(kit, pane)
    case 'settings/about':
      return isGlass(kit) ? glassAbout(kit, pane) : aboutPage(kit, pane)
    default:
      return d.glance === undefined ? note(kit, 'Loading…', 'page-loading') : isGlass(kit) ? glassDashboard(kit, pane, d.glance, d.chain) : dashboardPage(kit, pane, d.glance, d.chain)
  }
}

/**
 * The Cache Change Guard, on top of every page: the change it asks about (what differs, what it costs, three ways on),
 * and what waits for the next fresh context, with the way to apply it now or drop it.
 */
const changeWords = (i: { label: string; from: string; to: string }): string => `${i.label}: ${i.from} ${G.chevron} ${i.to}`

/** The change that waits for a choice, as a callout on any surface; null with none. */
export function changeNotice(kit: Kit, asking: PaneModel['change']['asking']): Parameters<typeof callout>[1] | null {
  if (asking === null) return null
  const costly = asking.items.filter(i => i.impact === 'potential' || i.impact === 'confirmed')
  const rest = asking.items.length - costly.length
  return {
    key: 'change',
    tone: 'warn',
    title: 'This change rewrites the prompt cache',
    text: `${costly.map(changeWords).join('; ')}. ${asking.cost} At the next fresh context it costs nothing.${rest === 0 ? '' : ` ${rest === 1 ? 'One other setting changes' : `${rest} other settings change`} at no cost: ${rest === 1 ? 'it applies' : 'they apply'} either way.`}`,
    actions: changeActions(kit),
  }
}

export function changeCards(kit: Kit, change: PaneModel['change'], draw: (kit: Kit, input: Parameters<typeof callout>[1]) => RenderElement = callout): RenderElement[] {
  const out: RenderElement[] = []
  const asking = change.asking
  const question = changeNotice(kit, asking)
  if (question !== null) out.push(draw(kit, question))
  const staged = change.staged
  if (staged !== null) {
    out.push(
      card(kit, {
        key: 'staged',
        title: 'Waits for the next fresh context',
        rows: k => [
          ...staged.items.map((i, n) => listItem(k, { key: `staged-${n}`, glyph: G.wait, tone: 'info', text: changeWords(i), detail: i.why })),
          asking !== null
            ? null
            : buttons(
                k,
                [
                  { key: 'staged-now', label: 'Apply now', onPress: kit.actions.changeNow },
                  { key: 'staged-drop', label: 'Drop', onPress: kit.actions.changeCancel },
                ],
                'staged-actions',
              ),
        ],
      }),
    )
  }
  return out
}

/** The widest a page draws in one column: beyond it a row's label and its control drift too far apart to read as one line. */
export const MAX_COLUMNS = 80
/** The widest the page gets beside the section column: two columns of cards at their best width. */
const MAX_WIDE = 148
/** From this wide, the sections sit in a column beside the page. */
export const WIDE_FROM = 100
/** Between the section column and the page. */
const SIDE_GAP = 3

/**
 * Desktop's minimized panel (`widget`): a glance, never the panel. Clicks may not reach it, so it holds no controls: what
 * needs the person, what is happening, then the context and the handoff, the work, agents running.
 */
export function widgetView(kit: Kit, g: GlanceModel | undefined): RenderElement {
  const { Box, Text } = kit.ui
  const lines: { key: string; text: string; color?: string; dim?: boolean }[] = []
  if (g !== undefined) {
    const ctx = g.ctx
    const about = ctx.isProvisional ? '~' : ''
    const size = ctx.pct !== null ? `${about}${ctx.pct}%` : ctx.tokens === null ? 'new context' : `${about}${Math.round(ctx.tokens / 1000)}k`
    if (g.alert !== null) lines.push({ key: 'w-alert', text: `${G.warn} ${g.alert.text}`, color: g.alert.tone === 'bad' ? 'error' : 'warning' })
    else if (g.incident !== null) lines.push({ key: 'w-incident', text: `${G.warn} ${g.incident.title}`, color: 'warning' })
    lines.push({ key: 'w-now', text: g.headline.text })
    lines.push({ key: 'w-ctx', text: `Context ${size}${g.autopilot.isOn ? ` · ${g.autopilot.text}` : ''}`, dim: true })
    if (g.work !== null) lines.push({ key: 'w-work', text: `Work ${g.work.done}/${g.work.total}${g.work.current === null ? '' : ` · ${g.work.current}`}`, dim: true })
    if (g.agents.running > 0) lines.push({ key: 'w-agents', text: `${g.agents.running} agent${g.agents.running === 1 ? '' : 's'} running`, dim: true })
  }
  return (
    <Box key="widget" flexDirection="column" paddingX={1}>
      <Text key="w-title" bold>
        <Text color="claude">{G.brand}</Text>
        {' Sentinel'}
      </Text>
      {lines.map(l => (
        <Text key={l.key} wrap="truncate-end" {...(l.color === undefined ? {} : { color: l.color })} {...(l.dim === true ? { dimColor: true } : {})}>
          {l.text}
        </Text>
      ))}
    </Box>
  )
}

/** The sections as the navigation draws them, each with what waits in it. */
export const navItems = (badges: PaneModel['badges']): NavItem[] => SECTIONS.map(s => ({ id: s.id, label: s.label, accent: s.accent, badge: badges[s.id] }))

function header(kit: Kit, pane: PaneShell): RenderElement {
  const { Box, Text, Button } = kit.ui
  const p = pane.profile
  return (
    <Box key="header" flexDirection="row" justifyContent="space-between" alignItems="center">
      <Text>
        <Text color="claude" bold>
          {G.brand}
        </Text>
        <Text bold>{' Control Room'}</Text>
      </Text>
      <Button key="header-profile" label={`${p.name}${p.isModified ? ' · edited' : ''}`} plain dimColor={p.id === 'normal'} onPress={() => kit.actions.setTab('settings', 'profiles')} />
    </Box>
  )
}

/** What the frame adds to every page on Desktop's glass: warnings, the Cache Change Guard, the settings search. */
function glassBody(kit: Kit, data: PaneData): RenderElement[] {
  const { pane } = data
  const { Box } = kit.ui
  const search = pane.tab === 'settings' ? searchBlock(kit, pane) : { field: null, results: null }
  return [
    ...pane.notes.map((n, i) => notice(kit, { key: `note-${i}`, tone: 'warn', title: n })),
    ...changeCards(kit, pane.change, (k, input) => notice(k, input, true)),
    ...(search.field === null ? [] : [<Box key="search-wrap">{search.field}</Box>]),
    search.results ?? page(kit, data),
  ]
}

export function paneView(base: Kit, data: PaneData): RenderElement {
  if (base.placement === 'widget') return isGlass(base) ? glassGlance(base, data.glance) : widgetView(base, data.glance)
  if (isGlass(base)) {
    const { pane } = data
    return glassPane(base, { rows: base.rows ?? 0, pane, tabs: navItems(pane.badges), section: sectionOf(pane.tab), view: viewOf(pane.tab, pane.view), body: k => glassBody(k, data) })
  }
  const { pane } = data
  const inner = Math.max(24, base.columns - 2)
  const isWide = inner >= WIDE_FROM
  const content = isWide ? Math.min(MAX_WIDE, inner - SIDE_NAV - SIDE_GAP) : Math.min(MAX_COLUMNS, inner)
  const whole = isWide ? content + SIDE_NAV + SIDE_GAP : content
  const kit: Kit = { ...base, openPicker: pane.openPicker, columns: content }
  const { Box, Text, Button } = kit.ui
  const tabs = navItems(pane.badges)
  const section = sectionOf(pane.tab)
  const view = viewOf(pane.tab, pane.view)
  const onSelect = (id: PaneShell['tab']) => kit.actions.setTab(id)
  // A short frame above the prompt: the sections sit right under the title, so the page starts sooner.
  const isShort = kit.placement === 'inline' && kit.surface === 'terminal'
  const search = pane.tab === 'settings' ? searchBlock(kit, pane) : { field: null, results: null }
  const body = (
    <Box key="page" flexDirection="column" {...(isWide ? { width: content, flexShrink: 1, ...clip(kit) } : {})}>
      {section.views.length < 2 ? null : subNav(kit, { section: section.label, accent: section.accent, current: view.id, views: section.views, onSelect: v => kit.actions.setTab(pane.tab, v) })}
      {pane.notes.length === 0 ? null : (
        <Box flexDirection="column" marginTop={1} key="notes">
          {pane.notes.map((n, i) => (
            <Text key={`note-${i}`} color="warning" wrap="wrap">{`${G.warn} ${n}`}</Text>
          ))}
        </Box>
      )}
      {changeCards(kit, pane.change)}
      {search.field === null ? null : (
        <Box key="search-wrap" marginTop={1} flexDirection="column">
          {search.field}
        </Box>
      )}
      {search.results ?? page(kit, data)}
      <Box marginTop={1} key="footer" flexDirection="row" justifyContent="space-between" columnGap={2}>
        <Box flexShrink={1} {...clip(kit)}>
          {kit.surface === 'terminal' ? (
            <Text dimColor wrap="truncate-end">
              {'Tab to move · Enter to choose · Esc to return'}
            </Text>
          ) : null}
        </Box>
        {/* The sections do not stay in view while the page scrolls; this brings them back from the end of any page. */}
        <Box flexShrink={0}>
          <Button key="to-top" label={`${G.top} Sections`} plain dimColor onPress={kit.actions.scrollToTop} />
        </Box>
      </Box>
    </Box>
  )
  const framed = (
    <Box key="page-body" flexDirection="column" paddingX={1} width={whole === inner ? undefined : whole + 2}>
      {header(kit, pane)}
      {isWide ? (
        <Box key="page-wide" flexDirection="row" columnGap={SIDE_GAP} marginTop={1} alignItems="flex-start">
          {sideNav(kit, { tabs, current: pane.tab, onSelect })}
          {body}
        </Box>
      ) : (
        <Box key="nav-wrap" marginTop={isShort ? 0 : 1} flexDirection="column">
          {navBar(kit, { tabs, current: pane.tab, onSelect })}
          {body}
        </Box>
      )}
    </Box>
  )
  // Capped in a wider frame: centred, so the margins match.
  if (whole === inner) return framed
  return (
    <Box flexDirection="column" alignItems="center">
      {framed}
    </Box>
  )
}
