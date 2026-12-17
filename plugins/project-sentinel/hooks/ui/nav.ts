/**
 * Where everything lives: the panel's eight sections and the views inside each. One list, read by the navigation, the
 * commands that open a place, the settings search and the tests.
 *
 *   Dashboard    What is Claude doing, and what needs me?
 *   Run          What is the run for, how far is it, and what is planned?
 *   Context      How full is it, what did the cache do, when does it hand off, and what did it all cost?
 *   Agents       Who else is working, and what may they use?
 *   Runtime      What happened, what is running, and how is the machine?
 *   Security     What may Claude do, and what did the local checks find?
 *   Extensions   What has Claude access to?
 *   Settings     How does Claude work, and how does the panel look?
 *
 * `needs`: the published view models a view draws from. The render hook reads only these, so a page is drawn again
 * only when something it shows changed.
 */

import type { TabId } from '../../types'
import { ACCENT } from './theme'

export type AtomKey = 'glance' | 'live' | 'resources' | 'runtime' | 'extensions' | 'chain' | 'activity' | 'permissions' | 'security' | 'ops' | 'history'

export type View = { id: string; label: string; needs: readonly AtomKey[] }

export type Section = { id: TabId; label: string; accent: string; views: readonly View[] }

const section = (id: TabId, label: string, views: readonly View[]): Section => ({ id, label, accent: ACCENT[id], views })

export const SECTIONS: readonly Section[] = [
  section('dashboard', 'Dashboard', [{ id: 'home', label: 'Dashboard', needs: ['glance', 'chain'] }]),
  section('run', 'Run', [
    { id: 'mission', label: 'Mission', needs: ['activity'] },
    { id: 'ops', label: 'Operations', needs: ['ops'] },
    { id: 'handoffs', label: 'Handoffs', needs: ['live', 'ops', 'chain', 'glance'] },
  ]),
  section('context', 'Context', [
    { id: 'now', label: 'Now', needs: ['live', 'glance', 'history'] },
    { id: 'cache', label: 'Cache', needs: ['live', 'ops'] },
    { id: 'autopilot', label: 'Autopilot', needs: ['live', 'glance'] },
    { id: 'analytics', label: 'Analytics', needs: ['history'] },
  ]),
  section('agents', 'Agents', [
    { id: 'now', label: 'Now', needs: ['ops'] },
    { id: 'policy', label: 'Policy', needs: ['live', 'ops'] },
    { id: 'access', label: 'Access', needs: ['extensions'] },
  ]),
  section('runtime', 'Runtime', [
    { id: 'activity', label: 'Activity', needs: ['activity', 'runtime'] },
    { id: 'processes', label: 'Processes', needs: ['runtime'] },
    { id: 'services', label: 'Services', needs: ['runtime'] },
    { id: 'machine', label: 'Machine', needs: ['resources'] },
    { id: 'log', label: 'Tool log', needs: ['activity'] },
  ]),
  section('security', 'Security', [
    { id: 'overview', label: 'Overview', needs: ['security'] },
    { id: 'findings', label: 'Findings', needs: ['security'] },
    { id: 'permissions', label: 'Permissions', needs: ['permissions'] },
    { id: 'rules', label: 'Rules', needs: ['security'] },
    { id: 'exceptions', label: 'Exceptions', needs: ['security'] },
    { id: 'scans', label: 'Scans', needs: ['security'] },
  ]),
  section('extensions', 'Extensions', [
    { id: 'overview', label: 'Overview', needs: ['extensions', 'history'] },
    { id: 'skills', label: 'Skills', needs: ['extensions'] },
    { id: 'servers', label: 'Servers', needs: ['extensions'] },
    { id: 'plugins', label: 'Plugins', needs: ['extensions'] },
    { id: 'tools', label: 'Tools', needs: ['extensions'] },
    { id: 'packs', label: 'Packs', needs: ['extensions'] },
  ]),
  section('settings', 'Settings', [
    { id: 'behavior', label: 'Behavior', needs: ['live'] },
    { id: 'profiles', label: 'Profiles', needs: [] },
    { id: 'modules', label: 'Modules', needs: [] },
    { id: 'notifications', label: 'Notifications', needs: [] },
    { id: 'display', label: 'Display', needs: [] },
    { id: 'about', label: 'About', needs: [] },
  ]),
]

export const sectionOf = (id: TabId): Section => SECTIONS.find(s => s.id === id) ?? SECTIONS[0]!

/** A section's view by its id; its first view for one it does not have. */
export function viewOf(tab: TabId, id: string | undefined): View {
  const views = sectionOf(tab).views
  return views.find(v => v.id === id) ?? views[0]!
}

/** Every section on its first view. */
export const firstViews = (): Record<TabId, string> => Object.fromEntries(SECTIONS.map(s => [s.id, s.views[0]!.id])) as Record<TabId, string>

/** "Run → Operations", as messages and commands name a place. */
export function placeName(tab: TabId, view?: string): string {
  const s = sectionOf(tab)
  return s.views.length === 1 || view === undefined ? s.label : `${s.label} → ${viewOf(tab, view).label}`
}
