/**
 * Extensions at work (features/extensions.ts holds the model): what Claude is offered in this project, by the person's
 * choices, and Claude Code's three questions answered with them.
 *
 *   settings.read   the skill listing: `skillOverrides`, made stricter for this project (from 2.1.304)
 *   mcp.connect     a server at a session's start: one the person holds is not dialled (from 2.1.323)
 *   tool.offer      each tool, to the main conversation or to one kind of agent (from 2.1.331)
 *
 * Each was seen to change what Claude Code really sends, from that version on (docs/CAPABILITIES.md); on an older one the
 * panel says so and the answer is Claude Code's own. No settings file is written, nothing is installed or signed in, and
 * nothing Claude Code or a managed setting keeps away comes back.
 *
 * What is offered is part of the cached prompt. So a choice is kept at once and comes into force with the next fresh
 * context, unless there is no cache worth keeping or the person says now. `desired` is what they chose, `inForce` what
 * this context was given. An agent starts a context of its own, so limits on agents hold at once.
 */

import { STORE_ENTRIES } from '../constants'
import { versionAtLeast } from '../core/version'
import * as fmt from '../core/format'
import { clean } from '../core/text'
import type { CapabilityPack, ExtensionsView } from '../../types'
import { categoryOf } from '../features/agentModels'
import { GUARD_TOKENS } from '../features/cacheChange'
import * as E from '../features/extensions'
import * as History from '../features/history'
import type { Host } from '../host'
import type { Runtime } from './runtime'

/** The versions from which each answer was seen to change what is sent. */
export const SINCE = { skills: '2.1.304', servers: '2.1.323', tools: '2.1.331' } as const

/** The inventory is read again when a page opens and the last reading is older than this. */
const FRESH_MS = 20_000
/** Rows handed to the panel at once. */
const SHOWN = 60

type Stored = { choices: E.Choices; /** What the context of that session was given, while it differs. */ active: { session: string; choices: E.Choices } | null; dismissed: string[] }

const storedOf = (raw: unknown): Stored => {
  const r = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {}
  const a = typeof r.active === 'object' && r.active !== null ? (r.active as Record<string, unknown>) : null
  return {
    choices: E.choicesOf(raw),
    active: a !== null && typeof a.session === 'string' ? { session: a.session, choices: E.choicesOf(a.choices) } : null,
    dismissed: Array.isArray(r.dismissed) ? r.dismissed.filter((x): x is string => typeof x === 'string').slice(-60) : [],
  }
}

export class Extensions {
  desired: E.Choices = E.emptyChoices()
  inForce: E.Choices = E.emptyChoices()
  /** Servers this session's start did not dial, for a choice made before it. */
  heldNow: string[] = []
  rows: E.ExtensionRow[] = []

  private loading: Promise<void> | null = null
  private version: string | null = null
  private dismissed: string[] = []
  private at: number | null = null
  private reading: Promise<void> | null = null
  /** The person took the rebuild: the next list Claude Code asks for is sent at once. */
  private isBreaking = false
  /** What the last change made by a pack or by Automatic replaced, so it can be taken back. */
  private before: { choices: E.Choices; what: string; at: number } | null = null
  private said: string | null = null

  constructor(private readonly rt: Runtime) {}

  can(what: keyof typeof SINCE): boolean {
    const v = this.version ?? this.rt.engineVersion
    return v !== null && versionAtLeast(v, SINCE[what])
  }

  private key(): string {
    return `${STORE_ENTRIES.extensionsPrefix}${this.rt.historian.key()}`
  }

  // -------------------------------------------------------------------------
  // Loading: Claude Code's first question may come before anything else of the plugin ran

  /**
   * This project's choices, read once. It asks only for the version, the folder, the session and one stored value, so a
   * question Claude Code asks while it starts is answered without waiting for the rest of the plugin.
   */
  ready(host: Host | null = this.rt.host): Promise<void> {
    if (host === null) return Promise.resolve()
    this.loading ??= (async () => {
      const [version, root, session] = await Promise.all([host.version().catch(() => null), host.sessionRoot().catch(() => ''), host.sessionId().catch(() => null)])
      this.version = version?.version ?? null
      if (this.rt.root === '') this.rt.root = root
      const stored = storedOf(await host.storeGet(this.key()).catch(() => undefined))
      this.desired = stored.choices
      this.dismissed = stored.dismissed
      // A context that goes on (a reload, a resume) keeps what it was given; a new one has the choices as they stand.
      this.inForce = stored.active !== null && stored.active.session === session ? { ...stored.active.choices, agents: stored.choices.agents } : stored.choices
    })().catch(() => undefined)
    return this.loading
  }

  private save(): void {
    const host = this.rt.host
    const session = this.rt.sessionId
    const isSame = E.choiceDiff(this.inForce, this.desired).length === 0
    const stored = { ...this.desired, active: isSame || session === null ? null : { session, choices: this.inForce }, dismissed: this.dismissed }
    void host?.storeSet(this.key(), stored).catch(() => undefined)
    this.mark()
  }

  private mark(): void {
    this.rt.publisher.mark('extensions', 'pane')
  }

  // -------------------------------------------------------------------------
  // Claude Code's questions

  /** The merged settings, with this project's skill choices in `skillOverrides`: the same object when there is none. */
  overlay<T extends object>(settings: T): T {
    return this.can('skills') ? E.withSkillOverrides(settings, this.inForce) : settings
  }

  /** Whether a server may be dialled at the session's start. */
  mayConnect(server: string): boolean {
    if (!this.can('servers') || !E.isServerHeld(server, this.desired)) return true
    const id = E.idOfServer(server)
    if (!this.heldNow.includes(id)) this.heldNow = [...this.heldNow, id]
    this.rt.trace(`extensions: ${server} is not connected at this start: you hold it in this project`)
    return false
  }

  /** Whether a tool is offered, in a list or at one call; null to leave the answer to Claude Code. */
  offer(tool: string, about: 'list' | 'call', agent: { id: string; type: string } | null): { isOffered: false; breakPromptCache?: true } | { breakPromptCache: true } | null {
    const category = agent === null ? null : { type: agent.type, category: categoryOf({ subagentType: agent.type, description: this.rt.ops.agentLedger.get(agent.id)?.description ?? '' }) }
    const isOffered = E.isToolOffered(tool, { ...this.inForce, agents: this.desired.agents }, category)
    const isBreaking = this.isBreaking && about === 'list' && agent === null
    if (isOffered) return isBreaking ? { breakPromptCache: true } : null
    return isBreaking ? { isOffered: false, breakPromptCache: true } : { isOffered: false }
  }

  /** The main conversation's next request went out: the list it was sent is the one in force. */
  requestSent(): void {
    this.isBreaking = false
  }

  // -------------------------------------------------------------------------
  // Choosing

  /** What was chosen and this context does not have yet. */
  pending(): ReturnType<typeof E.choiceDiff> {
    return E.choiceDiff(this.inForce, this.desired).filter(d => !d.id.startsWith('held:'))
  }

  /**
   * A choice of the person's. It is kept at once; it is in force at once too where no large cache would be rewritten.
   * What it said is kept for the page and the command.
   */
  choose(next: E.Choices, what: string): string {
    const rt = this.rt
    this.desired = next
    const pending = this.pending()
    const cached = rt.changes.cached()
    const isFree = !cached.isWarm || cached.tokens < GUARD_TOKENS
    if (pending.length > 0 && isFree) {
      this.inForce = next
      rt.host?.invalidateOffers()
      this.said = `${what}: in force from the next request.`
    } else {
      // Only limits on agents, a held connection, a pin or a pack's name: nothing in this context's prompt.
      if (pending.length === 0) this.inForce = { ...next }
      this.said = pending.length === 0 ? `${what}.` : `${what}: with the next fresh context. Now would write ${fmt.tokens(cached.tokens)} cached tokens again.`
    }
    rt.trace(`extensions: ${what}${pending.length === 0 ? '' : isFree ? ' (in force now)' : ' (waits for a fresh context)'}`)
    this.save()
    return this.said
  }

  /** The choices that wait, now: the person takes the rebuild. */
  now(): string {
    const items = this.pending()
    if (items.length === 0) return 'No extension choice waits.'
    this.inForce = this.desired
    this.isBreaking = true
    this.rt.host?.invalidateOffers()
    this.rt.trace(`extensions: in force now by the person's choice: ${items.map(i => `${i.label} ${i.from} → ${i.to}`).join('; ')}`)
    this.rt.historian.mark('You changed what Claude is offered, at once')
    this.said = `In force from the next request: ${items.map(i => `${i.label} ${i.to.toLowerCase()}`).join(', ')}.`
    this.save()
    return this.said
  }

  /** The choices that wait are dropped: what this context has stays. */
  drop(): string {
    if (this.pending().length === 0) return 'No extension choice waits.'
    this.desired = { ...this.inForce, agents: this.desired.agents, held: this.desired.held }
    this.said = 'Dropped: Claude is offered what it has now.'
    this.save()
    return this.said
  }

  /**
   * A fresh or compacted context begins, before its first request: the choices as they stand are its own. With Automatic
   * on, what the record says is unused is hidden first, and can be taken back.
   */
  atBoundary(why: string): void {
    const rt = this.rt
    if (rt.settings.extensions.smart === 'auto') this.automatic()
    const items = this.pending()
    this.inForce = this.desired
    this.isBreaking = false
    if (items.length > 0) {
      rt.host?.invalidateOffers()
      rt.trace(`extensions: ${why}: ${items.map(i => `${i.label} ${i.from} → ${i.to}`).join('; ')}`)
      rt.journal.add({ type: 'settings', title: `${items.length === 1 ? 'An extension choice' : `${items.length} extension choices`} took effect`, detail: items.map(i => `${i.label}: ${i.to.toLowerCase()}`).join(', '), milestone: null })
    }
    this.save()
  }

  private automatic(): void {
    const list = E.automatic(this.recommendations())
    if (list.length === 0) return
    const was = this.desired
    this.desired = list.reduce(E.carryOut, this.desired)
    const what = list.map(r => r.text).join('; ')
    this.before = { choices: was, what: `Automatic: ${what}`, at: this.rt.clock() }
    this.rt.trace(`extensions: automatic: ${what}`)
    this.rt.announce(`Smart Extensions: ${what}. Extensions → Overview can take it back.`)
  }

  set(id: string, v: E.Visibility): string {
    const words = { auto: 'offered as Claude Code does', light: 'listed by name only', manual: 'yours to call, not Claude’s', off: 'hidden from Claude' }[v]
    return this.choose(E.withVisibility(this.desired, id, v), `${E.labelOf(id)} ${words}`)
  }

  pin(id: string, isPinned: boolean): string {
    return this.choose(E.withPinned(this.desired, id, isPinned), `${E.labelOf(id)} ${isPinned ? 'pinned: no pack or suggestion hides it' : 'no longer pinned'}`)
  }

  hold(id: string, isHeld: boolean): string {
    return this.choose(E.withHeld(this.desired, id, isHeld), `${E.labelOf(id)} ${isHeld ? 'is not connected from the next session on' : 'connects again from the next session on'}`)
  }

  limitAgents(kind: string, id: string, isOff: boolean): string {
    return this.choose(E.withAgentOff(this.desired, kind, id, isOff), `${E.labelOf(id)} ${isOff ? 'kept from' : 'open again to'} ${kind} agents`)
  }

  // -------------------------------------------------------------------------
  // Packs

  packs(): (CapabilityPack | (typeof E.BUILTIN_PACKS)[number])[] {
    return [...E.BUILTIN_PACKS, ...this.rt.settings.extensions.packs]
  }

  /** What a pack would change here; null for a name there is none of. */
  plan(id: string): { plan: E.PackPlan; diff: ReturnType<typeof E.choiceDiff>; next: E.Choices } | null {
    const pack = this.packs().find(p => p.id === id || p.name.toLowerCase() === id.toLowerCase())
    if (pack === undefined) return null
    const plan = E.resolvePack(pack, this.rows)
    const next = E.applyPack(this.desired, plan)
    return { plan, diff: E.choiceDiff(this.desired, next), next }
  }

  async applyPack(id: string): Promise<string> {
    if (this.rows.length === 0) await this.refresh()
    const p = this.plan(id)
    if (p === null) return `There is no pack “${id}”.`
    this.before = { choices: this.desired, what: `the ${p.plan.name} pack`, at: this.rt.clock() }
    return this.choose(p.next, `The ${p.plan.name} pack: ${p.diff.length === 0 ? 'nothing changes' : `${fmt.plural(p.diff.length, 'extension')} differ${p.diff.length === 1 ? 's' : ''}`}`)
  }

  savePack(name: string): string {
    const pack = E.packFrom(name, this.desired, this.rows)
    if (pack.name === '') return 'A pack needs a name.'
    const id = slug(pack.name)
    if (E.BUILTIN_PACKS.some(p => p.id === id)) return `“${pack.name}” is a built-in pack: choose another name.`
    this.rt.update(s => void (s.extensions.packs = [...s.extensions.packs.filter(p => p.id !== id), { ...pack, id }]))
    this.desired = { ...this.desired, pack: id }
    this.save()
    return `Pack “${pack.name}” saved: ${fmt.plural(pack.hide.length, 'extension')} hidden.`
  }

  deletePack(id: string): void {
    this.rt.update(s => void (s.extensions.packs = s.extensions.packs.filter(p => p.id !== id)))
    this.mark()
  }

  /** Takes back what the last pack or Automatic changed. */
  undo(): string {
    const b = this.before
    if (b === null) return 'There is nothing to take back.'
    this.before = null
    return this.choose(b.choices, `Taken back: ${b.what}`)
  }

  // -------------------------------------------------------------------------
  // What to suggest

  private contexts(): number {
    return this.rt.historian.project()?.contexts.length ?? 0
  }

  recommendations(): E.Recommendation[] {
    if (this.rt.settings.extensions.smart === 'manual') return []
    return E.recommend(this.rows, { contexts: this.contexts(), costly: History.costlyLoads(this.rt.historian.loads) }).filter(r => !this.dismissed.includes(r.id))
  }

  take(id: string): string {
    const r = this.recommendations().find(x => x.id === id)
    return r === undefined ? 'That suggestion is gone.' : this.choose(E.carryOut(this.desired, r), r.text)
  }

  dismiss(id: string): void {
    this.dismissed = [...this.dismissed.filter(x => x !== id), id].slice(-60)
    this.save()
  }

  // -------------------------------------------------------------------------
  // The inventory

  /** A page that shows it opened: read again when the last reading is old. */
  opened(): void {
    if (this.at !== null && this.rt.clock() - this.at < FRESH_MS) return
    void this.refresh()
  }

  refresh(): Promise<void> {
    this.reading ??= this.read()
      .catch(error => this.rt.trace(`extensions: not read: ${error instanceof Error ? clean(error.message, 140) : String(error)}`))
      .finally(() => {
        this.reading = null
        this.mark()
      })
    return this.reading
  }

  private async read(): Promise<void> {
    const rt = this.rt
    const host = rt.host
    if (host === null) return
    await this.ready()
    const [tools, commands, servers, plugins, usage, user, project, local, policy] = await Promise.all([
      host.listTools().catch(() => []),
      host.listCommands().catch(() => []),
      host.engineServers().catch(() => null),
      host.enginePlugins().catch(() => null),
      host.usageSummary().catch(() => null),
      host.settings('user').catch(() => ({})),
      host.settings('project').catch(() => ({})),
      host.settings('local').catch(() => ({})),
      host.settings('policy').catch(() => ({})),
    ])
    const overridesOf = (s: object): Record<string, unknown> => {
      const v = (s as { skillOverrides?: unknown }).skillOverrides
      return typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : {}
    }
    const b = usage?.context.breakdown as { mcpTools?: E.InventoryInput['breakdown'] extends infer B ? (B extends { mcpTools: infer M } ? M : never) : never; skills?: { skillFrontmatter?: readonly { name: string; source: string; pluginName?: string; tokens: number }[] } } | undefined
    const uses: Record<string, number> = Object.fromEntries(Object.entries(rt.historian.project()?.total.extensions ?? {}).map(([k, v]) => [k, v.n]))
    this.rows = E.inventory({
      tools,
      commands: commands.map(c => ({ name: c.name, source: String((c as { source?: unknown }).source ?? ''), ...((c as { plugin?: string }).plugin === undefined ? {} : { plugin: (c as { plugin?: string }).plugin! }) })),
      servers,
      plugins,
      breakdown: b === undefined ? null : { mcpTools: b.mcpTools ?? [], skills: b.skills?.skillFrontmatter ?? [] },
      overrides: { ...overridesOf(user), ...overridesOf(project), ...overridesOf(local) },
      managed: Object.keys(overridesOf(policy)),
      uses,
      contexts: this.contexts(),
      choices: this.desired,
      heldNow: this.heldNow,
    })
    this.at = rt.clock()
  }

  /** Connects a server this session did not dial, on the person's press: Claude Code's own connection, with its own checks. */
  async connect(id: string): Promise<string> {
    const row = this.rows.find(r => r.id === id)
    const host = this.rt.host
    if (row === undefined || host === null) return 'That server is not listed here.'
    const answer = await host.connectServer(row.name).catch(error => ({ isConnected: false, message: error instanceof Error ? clean(error.message, 140) : String(error) }))
    if (answer.isConnected) this.heldNow = this.heldNow.filter(x => x !== id)
    this.rt.trace(`extensions: connect ${row.name}: ${answer.isConnected ? 'connected' : (answer.message ?? 'refused')}`)
    this.said = answer.isConnected ? `${row.name} is connected.` : `${row.name} did not connect: ${answer.message ?? 'Claude Code refused'}.`
    await this.refresh()
    return this.said
  }

  /** The extensions pinned here, by name: a fresh context is told which ones this project keeps at hand. */
  pinnedNames(): string[] {
    return this.desired.pinned.slice(0, 8).map(E.labelOf)
  }

  view(): ExtensionsView {
    const rt = this.rt
    const ui = rt.ui.extensions
    const rows = this.rows.map(r => ({ ...r, visibility: E.visibilityOf(r.id, this.desired), isPinned: this.desired.pinned.includes(r.id), isHeldNext: this.desired.held.includes(r.id) }))
    const words = ui.search.toLowerCase().split(/\s+/).filter(Boolean)
    const found = rows.filter(r => words.every(w => `${r.name} ${r.origin}`.toLowerCase().includes(w)))
    const of = (kind: E.ExtensionKind) => found.filter(r => r.kind === kind).sort((a, b) => b.uses - a.uses || (b.tokens ?? 0) - (a.tokens ?? 0) || a.name.localeCompare(b.name))
    const count = (kind: E.ExtensionKind) => rows.filter(r => r.kind === kind).length
    const cached = rt.changes.cached()
    const suggested = rt.settings.extensions.smart === 'manual' ? null : E.packFor(rt.run?.objective ?? null)
    const preview = ui.pack === null ? null : this.plan(ui.pack)
    return {
      at: this.at,
      isReading: this.reading !== null,
      can: { skills: this.can('skills'), servers: this.can('servers'), tools: this.can('tools') },
      since: SINCE,
      smart: rt.settings.extensions.smart,
      search: ui.search,
      counts: { mcp: count('mcp'), skill: count('skill'), plugin: count('plugin'), tool: count('tool') },
      servers: of('mcp').slice(0, SHOWN),
      skills: of('skill').slice(0, SHOWN),
      plugins: of('plugin').slice(0, SHOWN),
      tools: of('tool').slice(0, SHOWN),
      more: { mcp: Math.max(0, of('mcp').length - SHOWN), skill: Math.max(0, of('skill').length - SHOWN), plugin: Math.max(0, of('plugin').length - SHOWN), tool: Math.max(0, of('tool').length - SHOWN) },
      attention: rows.filter(r => r.state === 'failed' || r.state === 'needs-auth').map(r => ({ id: r.id, name: r.name, kind: r.kind, state: r.state!, note: r.note })),
      /** What skills and loaded servers' tools take of every request, where Claude Code estimates it. */
      recurring: rows.some(r => r.tokens !== null) ? rows.reduce((n, r) => n + (r.kind === 'mcp' || r.kind === 'skill' ? (r.tokens ?? 0) : 0), 0) : null,
      pending: { items: this.pending(), tokens: cached.isWarm ? cached.tokens : 0 },
      recommendations: this.recommendations().map(r => ({ id: r.id, text: r.text, why: r.why, action: r.action })),
      contexts: { counted: this.contexts(), enough: E.ENOUGH_CONTEXTS },
      packs: this.packs().map(p => ({ id: p.id, name: p.name, tagline: p.tagline, isCustom: !('match' in p), isActive: this.desired.pack === p.id, isSuggested: suggested === p.id && this.desired.pack !== p.id })),
      preview: ui.pack === null || preview === null ? null : { id: preview.plan.id, name: preview.plan.name, kept: preview.plan.keep.length, diff: preview.diff },
      agents: { kind: ui.agentKind, off: this.desired.agents.find(a => a.kind === ui.agentKind)?.off ?? [], limited: this.desired.agents.map(a => ({ kind: a.kind, n: a.off.length })) },
      undo: this.before === null ? null : { what: this.before.what, at: this.before.at },
      said: this.said,
    }
  }
}

const slug = (name: string): string => name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 32)
