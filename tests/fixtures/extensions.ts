import type { On } from 'claude-code'

import type { fakeHost } from './fake-host'
import { world } from './world'

/**
 * What a made-up machine has installed, in the shapes Claude Code lists it: three servers (one waiting for a sign-in, one
 * your organization's), two plugins, two skills of one's own and one that comes with a plugin. Nothing is started.
 */
export const SERVERS = [
  { name: 'github', scope: 'user', state: 'connected' },
  { name: 'claude.ai Gmail', scope: 'claudeai', state: 'needs-auth' },
  { name: 'corp', scope: 'managed', state: 'connected' },
]
export const PLUGINS = [
  { name: 'easel', scope: 'user', state: 'enabled' },
  { name: 'project-sentinel', scope: 'user', state: 'enabled' },
]
export const TOOLS = ['Bash', 'Read', 'Edit', 'Write', 'WebSearch', 'NotebookEdit', 'mcp__github__get_issue', 'mcp__github__list_issues', 'mcp__corp__lookup']
export const BREAKDOWN = {
  categories: [],
  mcpTools: [
    { name: 'mcp__github__get_issue', serverName: 'github', tokens: 400, isLoaded: true },
    { name: 'mcp__github__list_issues', serverName: 'github', tokens: 900, isLoaded: false },
    { name: 'mcp__corp__lookup', serverName: 'corp', tokens: 300, isLoaded: true },
  ],
  deferredBuiltinTools: [{ name: 'NotebookEdit', tokens: 500, isLoaded: false }],
  skills: { skillFrontmatter: [{ name: 'review', source: 'userSettings', tokens: 120 }, { name: 'notes', source: 'projectSettings', tokens: 40 }, { name: 'easel:chart', source: 'plugin', pluginName: 'easel', tokens: 90 }] },
}

/** The fake host with those installed, on a Claude Code that honours every kind of choice unless the test names another. */
export function installed(f: ReturnType<typeof fakeHost>, version = '2.1.348'): void {
  f.live.version = version
  f.live.servers = SERVERS.map(s => ({ ...s }))
  f.live.plugins = PLUGINS.map(p => ({ ...p }))
  f.live.tools = [...TOOLS]
  f.live.usage = { ...f.live.usage, context: { ...f.live.usage.context, breakdown: BREAKDOWN as never } }
}

/** The same beneath the engine: a world with those installed, on that Claude Code. */
export function worldWith(on: On, options: Parameters<typeof world>[1] = {}): ReturnType<typeof world> {
  on('state.get', ($, e, next) => {
    if (e.plugin !== ('engine' as never)) return next(e)
    const value = (e.key as string) === 'servers' ? SERVERS : (e.key as string) === 'plugins' ? PLUGINS : undefined
    return value === undefined ? next(e) : ({ value: { value, version: 1 } } as never)
  })
  on('tool.list', () => ({ value: TOOLS.map(name => ({ name, description: '', mcp: name.startsWith('mcp__') })) }) as never)
  const w = world(on, { version: '2.1.348', ...options })
  w.live.usage = { ...w.live.usage, context: { ...w.live.usage.context, breakdown: BREAKDOWN as never } }
  return w
}
