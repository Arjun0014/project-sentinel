/**
 * Extensions at work (features/extensions.ts holds the model): what Claude is offered in this project, by the person's
 * choices, and Claude Code's questions answered with them.
 *
 *   prompt.attachment   the list of skills a context is given: an entry left out, or kept to its name
 *   settings.read       `skillOverrides` at a session's start: a skill turned off leaves the person's menu too (from 2.1.304)
 *   mcp.connect         a server at a session's start: one the person holds is not dialled (from 2.1.323)
 *   tool.offer          each tool, to the main conversation or to one kind of agent (from 2.1.331)
 *
 * Each was seen to change what Claude Code really sends, from that version on (docs/CAPABILITIES.md); on an older one the
 * panel says so and the answer is Claude Code's own. No settings file is written, nothing is installed or signed in, and
 * nothing Claude Code or a managed setting keeps away comes back.
 *
 * What is offered is part of the cached prompt. So a choice is kept at once and comes into force with the next fresh
 * context, unless it changes nothing of the prompt (tools that wait to be loaded), there is no cache worth keeping, or the
 * person says now. `desired` is what they chose, `inForce` what
 * this context was given. An agent starts a context of its own, so limits on agents hold at once.
 *
 * Choices belong to the project, and several sessions may be open in it. Each choice is written as a change to what the
 * store holds then, never as a copy of what this session last saw, and a fresh context begins with what stands there.
 */

import { MIN_ENGINE, STORE_ENTRIES } from '../constants'
import { versionAtLeast } from '../core/version'
import * as fmt from '../core/format'
import { clean } from '../core/text'
import type { CapabilityPack, ExtensionsView } from '../../types'
import { categoryOf } from '../features/agentModels'
import { GUARD_TOKENS } from '../features/cacheChange'
import * as E from '../features/extensions'
import * as History from '../features/history'
import type { Host } from '../host'
import { updateStore } from './persist'
import type { Runtime } from './runtime'

/** The versions from which each answer was seen to change what is sent. */
export const SINCE = { skills: MIN_ENGINE, servers: '2.1.323', tools: '2.1.331' } as const

/** The inventory is read again when a page opens and the last reading is older than this. */
const FRESH_MS = 20_000
/** Rows handed to the panel at once. */
const SHOWN = 60

/** What so many of the latest contexts were given is kept, so one that is resumed finds its list as it was. */
const ACTIVE_KEPT = 8
/** Listings kept with what Claude Code wrote, so one asked about again is answered from the whole of it. */
const LISTINGS_KEPT = 6
const DISMISSED_KEPT = 120

type Active = { session: string; choices: E.Choices }
type Stored = {
  choices: E.Choices
  /** What the latest sessions' contexts were given: a reload or a resume finds it here and changes nothing of a cached prompt. */
  active: Active[]
  /** Suggestions the person said no to, by hand or by taking one back. */
  dismissed: string[]
  /** What the last pack or Automatic changed, so it can be taken back. */
  before: E.ManyChange | null
}

const storedOf = (raw: unknown): Stored => {
  const r = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {}
  const active = (Array.isArray(r.active) ? r.active : [r.active]).filter((a): a is Record<string, unknown> => typeof a === 'object' && a !== null && typeof (a as Record<string, unknown>).session === 'string')
  return {
    choices: E.choicesOf(raw),
    active: active.map(a => ({ session: String(a.session), choices: E.choicesOf(a.choices) })).slice(-ACTIVE_KEPT),
    dismissed: Array.isArray(r.dismissed) ? r.dismissed.filter((x): x is string => typeof x === 'string').slice(-DISMISSED_KEPT) : [],
    before: E.changeOf(r.before),
  }
}

const packed = (s: Stored): Record<string, unknown> => ({ ...s.choices, active: s.active, dismissed: s.dismissed, before: s.before })

/** The suggestions about one extension, by their ids: a choice made by hand settles them. */
const suggestionsOf = (id: string): string[] => [`hide:${id}`, `light:${id}`]

export class Extensions {
  desired: E.Choices = E.emptyChoices()
  inForce: E.Choices = E.emptyChoices()
  /** Servers this session's start did not dial, for a choice made before it. */
  heldNow: string[] = []
  /** Skills Claude Code itself left out when it last read the settings: they come back with a session, not with a /clear. */
  offNow: string[] = []
  rows: E.ExtensionRow[] = []

  private loading: Promise<void> | null = null
  private version: string | null = null
  private dismissed: string[] = []
  private at: number | null = null
  private reading: Promise<void> | null = null
  /** A changed tool list is to be sent with the next request: at once where it costs nothing, or the person took the rebuild. */
  private isBreaking = false
  private before: E.ManyChange | null = null
  private said: string | null = null
  /** Writes go one after another; while one waits, what the store answers is not yet the whole of what was chosen here. */
  private writing: Promise<void> = Promise.resolve()
  private waiting = 0
  /** What was seen to wait to be loaded: once it is hidden, Claude Code no longer says. */
  private deferred = new Set<string>()
  /** Each listing answered for this context, and what Claude Code had written: asked again, it hands back the answer. */
  private listings = new Map<string, string>()
  /** The session whose list is in the store, and the one whose first request went out. */
  private noted: string | null = null
  private sent: string | null = null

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
      this.before = stored.before
      // A context that goes on (a reload, a resume) keeps what it was given; a new one has the choices as they stand.
      this.inForce = stored.active.find(a => a.session === session)?.choices ?? stored.choices
    })().catch(() => undefined)
    return this.loading
  }

  /**
   * A session that starts fresh, before its first request. Its choices are in force already; with Automatic on, what the
   * record says is unused is hidden now rather than at the first /clear.
   */
  async began(): Promise<void> {
    if (this.rt.settings.extensions.smart !== 'auto') return
    await this.refresh()
    this.atBoundary('the session began')
  }

  /**
   * What other sessions of the project chose since, for a context that has just begun: in force here too while nothing was
   * sent in it. Nothing waits for it: the fresh context's own notes must not be late for its first message.
   */
  async join(): Promise<void> {
    const session = this.rt.sessionId
    await this.catchUp()
    if (this.rt.sessionId === session && this.sent !== session && this.pending().length > 0) this.atBoundary('another session of the project chose')
  }

  /** What stands in the store now, with what other sessions chose since. */
  async catchUp(): Promise<void> {
    const host = this.rt.host
    if (host === null) return
    await this.ready()
    await this.writing
    const raw = await host.storeGet(this.key()).catch(() => undefined)
    if (this.waiting === 0 && raw !== undefined) this.adopt(storedOf(raw))
  }

  private adopt(stored: Stored): void {
    this.desired = stored.choices
    this.dismissed = stored.dismissed
    this.before = stored.before
  }

  /**
   * Writes a change to the project's record as it stands now, so two sessions never undo each other's, with what this
   * session's context was given.
   */
  private save(edit: (s: Stored) => Stored = s => s): void {
    const host = this.rt.host
    this.mark()
    if (host === null) return
    const session = this.rt.sessionId
    const inForce = this.inForce
    this.noted = session
    this.waiting += 1
    this.writing = this.writing.then(async () => {
      try {
        const stands = await updateStore(host, this.key(), raw => {
          const next = edit(storedOf(raw))
          const others = next.active.filter(a => a.session !== session)
          return packed({ ...next, active: session === null ? others : [...others, { session, choices: inForce }].slice(-ACTIVE_KEPT) })
        })
        this.waiting -= 1
        // Nothing chosen here waits to be written: what stands is the project's, with what another session chose in between.
        if (this.waiting === 0) this.adopt(storedOf(stands))
      } catch (error) {
        this.waiting -= 1
        this.rt.trace(`extensions: the choice was not stored (${error instanceof Error ? clean(error.message, 120) : String(error)}); it holds in this session`)
      }
      this.mark()
    })
  }

  private mark(): void {
    this.rt.publisher.mark('extensions', 'pane')
  }

  // -------------------------------------------------------------------------
  // Claude Code's questions

  /**
   * The list of skills a context is about to be given. An agent starts a context of its own, so the choices as they stand
   * count for it; the main conversation's are the ones in force.
   */
  listing(text: string, isAgent: boolean): string {
    if (isAgent) return E.narrowedListing(text, this.desired)
    const whole = this.listings.get(text) ?? text
    const answer = E.narrowedListing(whole, this.inForce)
    this.listings.delete(answer)
    this.listings.set(answer, whole)
    if (this.listings.size > LISTINGS_KEPT) this.listings.delete(this.listings.keys().next().value as string)
    if (answer !== whole) this.rt.trace(`extensions: the skill list goes out ${whole.length - answer.length} characters shorter`)
    return answer
  }

  /** Why Claude may not call a skill, for one it was not offered; null when it may. */
  refusesSkill(name: string, isAgent: boolean): string | null {
    const v = E.visibilityOf(`skill:${name.replace(/^\//, '')}`, isAgent ? this.desired : this.inForce)
    return v === 'off' || v === 'manual' ? `The skill ${name} is not open to Claude in this project: the person keeps it ${v === 'off' ? 'off' : 'for themselves'} (Control Room → Extensions → Skills). Go on without it, or tell them if the work needs it.` : null
  }

  /** The merged settings, with the skills turned off here in `skillOverrides`: the same object when there is none. */
  overlay<T extends object>(settings: T, isEngine: boolean): T {
    const choices = this.inForce
    if (isEngine) this.offNow = choices.off.filter(id => id.startsWith('skill:'))
    return E.withSkillsOff(settings, choices)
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

  /** The main conversation's next request went out: the list it was sent is the one in force, and this context's from here on. */
  requestSent(): void {
    this.isBreaking = false
    this.sent = this.rt.sessionId
    if (this.rt.sessionId !== null && this.noted !== this.rt.sessionId) this.save()
  }

  // -------------------------------------------------------------------------
  // Choosing

  /** Whether this Claude Code acts on a choice about this extension. */
  private honours(id: string): boolean {
    return this.can(id.startsWith('skill:') ? 'skills' : 'tools')
  }

  /** What was chosen and this context does not have yet, but the next one will. */
  pending(): ReturnType<typeof E.choiceDiff> {
    return E.promptDiff(this.inForce, this.desired).filter(d => this.honours(d.id) && !this.isGone(d.id))
  }

  /** A skill Claude Code left out when the session started: whatever is chosen now, it is not there before the next session. */
  private isGone(id: string): boolean {
    return this.offNow.includes(id)
  }

  /** Whether a choice about it leaves the cached prompt as it is. */
  private isFree(id: string): boolean {
    const row = this.rows.find(r => r.id === id)
    return row !== undefined && (E.isFreeToChange(row) || (row.loaded === null && this.deferred.has(id)))
  }

  /** These choices, in force from the next request: Claude Code asks again about them, and sends a changed tool list at once. */
  private bring(items: readonly { id: string }[]): void {
    this.inForce = E.withItems(this.inForce, this.desired, items.map(i => i.id))
    if (items.some(i => i.id.startsWith('skill:'))) this.rt.host?.invalidateListing()
    if (items.every(i => i.id.startsWith('skill:'))) return
    this.isBreaking = true
    this.rt.host?.invalidateOffers()
  }

  /** The rows as last read, with the choices as they are now. */
  private current(): E.ExtensionRow[] {
    return this.rows.map(r => {
      const given = r.kind === 'skill' ? E.visibilityOf(r.id, this.inForce) : 'auto'
      // Claude Code counts a skill whole, whatever of it this context was given.
      const tokens = given === 'auto' ? r.tokens : given === 'light' ? null : 0
      return { ...r, tokens, visibility: E.visibilityOf(r.id, this.desired), isPinned: this.desired.pinned.includes(r.id), note: this.isGone(r.id) && !this.desired.off.includes(r.id) ? E.BACK_LATER : r.note === E.BACK_LATER ? null : r.note }
    })
  }

  /**
   * A choice of the person's, as a change to the choices. It is kept at once; it is in force at once too where no large cache
   * would be rewritten. What it said is kept for the page and the command.
   */
  private choose(edit: (c: E.Choices) => E.Choices, what: string, also: (s: Stored) => Stored = s => s): string {
    const rt = this.rt
    const was = this.desired
    this.desired = edit(was)
    const own = E.promptDiff(was, this.desired).filter(d => this.honours(d.id) && !this.isGone(d.id))
    const isLater = own.length === 0 && E.promptDiff(was, this.desired).some(d => this.isGone(d.id) && d.to !== 'Off')
    const pending = this.pending()
    const cached = rt.changes.cached()
    const isSmall = !cached.isWarm || cached.tokens < GUARD_TOKENS
    const now = isSmall ? pending : pending.filter(d => this.isFree(d.id))
    if (now.length > 0) this.bring(now)
    const waiting = this.pending()
    if (waiting.length === 0) this.inForce = this.desired
    if (isSmall && cached.isWarm && now.length > 0) rt.historian.mark('You changed what Claude is offered')
    const later = own.filter(d => waiting.some(w => w.id === d.id)).length
    const cost = `Now would write ${fmt.tokens(cached.tokens)} cached tokens again.`
    // Only a change to the prompt waits: a limit on agents, a held connection or a pin is said as it is, whatever else waits.
    this.said = isLater
      ? `${what}, from the next session on: Claude Code left it out when this one started.`
      : own.length === 0 || pending.length === 0
        ? `${what}.`
        : later === 0
          ? `${what}: in force from the next request${isSmall ? '' : ', and the cache is kept'}.`
          : later === own.length
            ? `${what}: with the next fresh context. ${cost}`
            : `${what}: ${own.length - later} in force from the next request, ${later} with the next fresh context. ${cost}`
    rt.trace(`extensions: ${what}${own.length === 0 || pending.length === 0 ? '' : later === 0 ? ' (in force now)' : ` (${later} of ${own.length} wait for a fresh context)`}`)
    this.save(s => also({ ...s, choices: edit(s.choices) }))
    return this.said
  }

  /** The choices that wait, now: the person takes the rebuild. */
  now(): string {
    const items = this.pending()
    if (items.length === 0) return 'No extension choice waits.'
    this.bring(items)
    this.inForce = this.desired
    this.rt.trace(`extensions: in force now by the person's choice: ${items.map(i => `${i.label} ${i.from} → ${i.to}`).join('; ')}`)
    this.rt.historian.mark('You changed what Claude is offered, at once')
    this.said = `In force from the next request: ${items.map(i => `${i.label} ${i.to.toLowerCase()}`).join(', ')}.`
    this.save()
    return this.said
  }

  /** The choices that wait are dropped: what this context has stays. */
  drop(): string {
    if (this.pending().length === 0) return 'No extension choice waits.'
    const inForce = this.inForce
    this.desired = E.withoutPending(inForce, this.desired)
    this.said = 'Dropped: Claude is offered what it has now.'
    this.save(s => ({ ...s, choices: E.withoutPending(inForce, s.choices) }))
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
    this.listings.clear()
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
    const what = list.map(r => r.text).join('; ')
    const edit = (c: E.Choices): E.Choices => list.reduce(E.carryOut, c)
    const change = E.changeBetween(this.desired, edit(this.desired), { what: `Automatic: ${what}`, at: this.rt.clock(), isAutomatic: true })
    this.desired = edit(this.desired)
    this.before = change
    this.save(s => ({ ...s, choices: edit(s.choices), before: change }))
    this.rt.trace(`extensions: automatic: ${what}`)
    this.rt.announce(`Smart Extensions: ${what}. Extensions → Overview can take it back.`)
  }

  set(id: string, v: E.Visibility): string {
    const words = { auto: 'offered as Claude Code does', light: 'listed by name only', manual: 'yours to call, not Claude’s', off: 'hidden from Claude' }[v]
    return this.choose(c => E.withVisibility(c, id, v), `${E.labelOf(id)} ${words}`, s => this.settled(s, id, v === 'auto'))
  }

  pin(id: string, isPinned: boolean): string {
    return this.choose(c => E.withPinned(c, id, isPinned), `${E.labelOf(id)} ${isPinned ? 'pinned: no pack or suggestion hides it' : 'no longer pinned'}`)
  }

  hold(id: string, isHeld: boolean): string {
    return this.choose(c => E.withHeld(c, id, isHeld), `${E.labelOf(id)} ${isHeld ? 'is not connected from the next session on' : 'connects again from the next session on'}`)
  }

  limitAgents(kind: string, id: string, isOff: boolean): string {
    return this.choose(c => E.withAgentOff(c, kind, id, isOff), `${E.labelOf(id)} ${isOff ? 'kept from' : 'open again to'} ${kind} agents`)
  }

  /** The person chose to have an extension offered: it is not suggested for hiding again, nor hidden by Automatic. */
  private settled(s: Stored, id: string, isShown: boolean): Stored {
    if (!isShown) return s
    return { ...s, dismissed: this.withDismissed(s.dismissed, suggestionsOf(id)) }
  }

  private withDismissed(list: readonly string[], more: readonly string[]): string[] {
    return [...list.filter(x => !more.includes(x)), ...more].slice(-DISMISSED_KEPT)
  }

  // -------------------------------------------------------------------------
  // Packs

  packs(): (CapabilityPack | (typeof E.BUILTIN_PACKS)[number])[] {
    return [...E.BUILTIN_PACKS, ...this.rt.settings.extensions.packs]
  }

  /** What a pack would change here; null for a name there is none of. Only what this Claude Code acts on is in it. */
  plan(id: string): { plan: E.PackPlan; diff: ReturnType<typeof E.choiceDiff>; next: E.Choices } | null {
    const pack = this.packs().find(p => p.id === id || p.name.toLowerCase() === id.toLowerCase())
    if (pack === undefined) return null
    const plan = E.resolvePack(pack, this.current().filter(r => this.honours(r.id)))
    const next = E.applyPack(this.desired, plan)
    return { plan, diff: E.choiceDiff(this.desired, next), next }
  }

  async applyPack(id: string): Promise<string> {
    if (this.rows.length === 0) await this.refresh()
    const p = this.plan(id)
    if (p === null) return `There is no pack “${id}”.`
    const change = E.changeBetween(this.desired, p.next, { what: `the ${p.plan.name} pack`, at: this.rt.clock(), isAutomatic: false })
    if (change !== null) this.before = change
    return this.choose(c => E.applyPack(c, p.plan), `The ${p.plan.name} pack: ${p.diff.length === 0 ? 'nothing changes' : `${fmt.plural(p.diff.length, 'extension')} differ${p.diff.length === 1 ? 's' : ''}`}`, s => (change === null ? s : { ...s, before: change }))
  }

  savePack(name: string): string {
    const pack = E.packFrom(name, this.desired, this.current())
    if (pack.name === '') return 'A pack needs a name.'
    const id = slug(pack.name)
    if (id === '') return `“${pack.name}” has no letter or digit to name the pack by.`
    if (E.BUILTIN_PACKS.some(p => p.id === id)) return `“${pack.name}” is a built-in pack: choose another name.`
    this.rt.update(s => void (s.extensions.packs = [...s.extensions.packs.filter(p => p.id !== id), { ...pack, id }]))
    this.choose(c => ({ ...c, pack: id }), `Pack “${pack.name}” is in use`)
    this.said = `Pack “${pack.name}” saved: ${fmt.plural(pack.hide.length, 'extension')} hidden.`
    return this.said
  }

  deletePack(id: string): void {
    this.rt.update(s => void (s.extensions.packs = s.extensions.packs.filter(p => p.id !== id)))
    if (this.rt.ui.extensions.pack === id) this.rt.ui.extensions.pack = null
    // What it hid stays hidden: only its name goes.
    if (this.desired.pack === id) this.choose(c => (c.pack === id ? { ...c, pack: null } : c), 'The pack is gone; what it hid stays hidden')
    this.mark()
  }

  /** Takes back what the last pack or Automatic changed, and nothing chosen since. */
  undo(): string {
    const b = this.before
    if (b === null) return 'There is nothing to take back.'
    this.before = null
    // What Automatic hid and the person took back is not hidden again at the next fresh context.
    const no = b.isAutomatic ? b.items.flatMap(i => suggestionsOf(i.id)) : []
    this.dismissed = this.withDismissed(this.dismissed, no)
    return this.choose(c => E.takenBack(c, b), `Taken back: ${b.what}`, s => ({ ...s, before: null, dismissed: this.withDismissed(s.dismissed, no) }))
  }

  // -------------------------------------------------------------------------
  // What to suggest

  private contexts(): number {
    return this.rt.historian.project()?.contexts.length ?? 0
  }

  recommendations(): E.Recommendation[] {
    if (this.rt.settings.extensions.smart === 'manual') return []
    const needs = { hide: 'tools', light: 'skills', fix: 'servers', pin: null } as const
    return E.recommend(this.current(), { contexts: this.contexts(), costly: History.costlyLoads(this.rt.historian.loads), held: this.desired.held }).filter(r => {
      const need = needs[r.action]
      return (need === null || this.can(need)) && !this.dismissed.includes(r.id)
    })
  }

  take(id: string): string {
    const r = this.recommendations().find(x => x.id === id)
    return r === undefined ? 'That suggestion is gone.' : this.choose(c => E.carryOut(c, r), r.action === 'fix' ? `${E.labelOf(r.target)} is not connected from the next session on` : r.text)
  }

  dismiss(id: string): void {
    this.dismissed = this.withDismissed(this.dismissed, [id])
    this.save(s => ({ ...s, dismissed: this.withDismissed(s.dismissed, [id]) }))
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
    await this.catchUp()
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
    const b = usage?.context.breakdown as { deferredBuiltinTools?: readonly { name: string; tokens: number; isLoaded: boolean }[]; mcpTools?: E.InventoryInput['breakdown'] extends infer B ? (B extends { mcpTools: infer M } ? M : never) : never; skills?: { skillFrontmatter?: readonly { name: string; source: string; pluginName?: string; tokens: number }[] } } | undefined
    const uses: Record<string, number> = Object.fromEntries(Object.entries(rt.historian.project()?.total.extensions ?? {}).map(([k, v]) => [k, v.n]))
    this.rows = E.inventory({
      tools,
      commands: commands.map(c => ({ name: c.name, source: String((c as { source?: unknown }).source ?? ''), ...((c as { plugin?: string }).plugin === undefined ? {} : { plugin: (c as { plugin?: string }).plugin! }) })),
      servers,
      plugins,
      breakdown: b === undefined ? null : { mcpTools: b.mcpTools ?? [], skills: b.skills?.skillFrontmatter ?? [], ...(b.deferredBuiltinTools === undefined ? {} : { deferredTools: b.deferredBuiltinTools }) },
      overrides: { ...overridesOf(user), ...overridesOf(project), ...overridesOf(local) },
      managed: Object.keys(overridesOf(policy)),
      uses,
      contexts: this.contexts(),
      choices: this.desired,
      heldNow: this.heldNow,
      offNow: this.offNow,
    })
    for (const r of this.rows) {
      if (r.loaded === 0) this.deferred.add(r.id)
      else if (r.loaded !== null) this.deferred.delete(r.id)
    }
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
    const rows = this.current().map(r => ({ ...r, isHeldNext: this.desired.held.includes(r.id) }))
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
