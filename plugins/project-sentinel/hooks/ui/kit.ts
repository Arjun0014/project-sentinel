/**
 * What every view function receives: the surface's element constructors
 * (from `$.ui.resolve(e)`), the actions its controls call, and the room it
 * has. Views never touch `$`; actions mutate the Runtime, which republishes.
 */

import type {
  BoxProps,
  ButtonProps,
  CodeProps,
  ElementConstructor,
  InputProps,
  MarkdownProps,
  RenderSurface,
  SelectProps,
  SvgProps,
  TextProps,
} from 'claude-code'

import type { ActivityView, ControlRoomSettings, CustomSecurityRule, ExtensionRowView, DrawCaps, HistoryScope, HistoryView, JournalQueryView, QueueTarget, SecurityAction, SecurityCategory, SecurityView, TabId, WatchStrategy } from '../../types'
import type { GlassParts } from './desk/shared'
import type { TipBook } from './desk/tips'

export type Ui = {
  Box: ElementConstructor<BoxProps>
  Text: ElementConstructor<TextProps>
  Button: ElementConstructor<ButtonProps>
  Code: ElementConstructor<CodeProps>
  Markdown: ElementConstructor<MarkdownProps>
  /** Desktop and VS Code only: their native popup works with pointer and keys alike. */
  Select?: ElementConstructor<SelectProps>
  Input?: ElementConstructor<InputProps>
  /** Remote surfaces only (Desktop, VS Code, mobile). */
  Svg?: ElementConstructor<SvgProps>
}

export type Actions = {
  openPane: () => void
  closePane: () => void
  togglePane: () => void
  /** Opens a section, at one of its views when named, else where it was last left. */
  setTab: (tab: TabId, view?: string) => void
  /** Opens one in-place picker, or closes it when it is the open one; null closes any. */
  togglePicker: (key: string | null) => void
  toggleGenerated: () => void
  /** Settings → Profiles: every change from the profile, or the most telling few; what applying one would change. */
  toggleChanges: () => void
  previewProfile: (id: string | null) => void
  /** Settings: lists the settings these words name; empty shows the section again. */
  searchSettings: (text: string) => void
  // Analytics & History
  historyScope: (scope: HistoryScope) => void
  historyDays: (days: HistoryView['days']) => void
  historyFilter: (filter: HistoryView['filter']) => void
  /** Opens an incident's evidence in Context → Analytics (from anywhere), or closes it. */
  openIncident: (id: string | null) => void
  /** The person has seen to it: one, or all shown as open. */
  ackIncident: (id: string | 'all') => void
  historyExport: (scope: 'project' | 'all') => void
  /** Asks before deleting; `historyForget` deletes what was asked about. */
  historyConfirm: (scope: 'project' | 'all' | null) => void
  historyForget: () => void
  /** Brings the section bar back into view. */
  scrollToTop: () => void
  update: (change: (draft: ControlRoomSettings) => void) => void
  applyProfile: (id: string) => void
  /** The Cache Change Guard's question: at the next fresh context, now, or not at all (with none open, the staged changes: now, or dropped). */
  changeLater: () => void
  changeNow: () => void
  changeCancel: () => void
  saveProfile: (name: string) => void
  deleteProfile: (id: string) => void
  handoff: () => void
  fresh: () => void
  /** Start fresh from notes Project Sentinel could not verify: it says what that means and asks first. */
  freshForce: () => void
  snooze: () => void
  /** A handoff's ways out of a wait: hand off now and leave background work running, stop it first, wait longer, call it off. */
  handoffNow: () => void
  stopAndHandoff: (taskId?: string) => void
  keepWaiting: () => void
  cancelHandoff: () => void
  /** The circuit breaker's choices: watch again from the next request, or pause Autopilot for this session. */
  loopRecheck: () => void
  pauseAutopilot: () => void
  /** A held window change: use Claude Code's limit, switch back to the model before, or pause Autopilot. */
  windowAccept: () => void
  windowRevert: () => void
  windowPause: () => void
  stopTask: (taskId: string) => void
  /** Runtime: a task's output (read when opened), another look at the ports, what the journal and the tool log show. */
  taskLog: (taskId: string | null) => void
  servicesLook: () => void
  journalQuery: (change: Partial<JournalQueryView>) => void
  callsSearch: (text: string, isReset?: boolean) => void
  callsStatus: (status: ActivityView['log']['status']) => void
  // Extensions: each a choice for this project, in force with the next fresh context unless said otherwise
  extensionsSearch: (text: string) => void
  extensionSet: (id: string, visibility: ExtensionRowView['visibility']) => void
  extensionPin: (id: string, isPinned: boolean) => void
  /** Not connected from the next session on (or connected again); Claude Code's own connection now. */
  extensionHold: (id: string, isHeld: boolean) => void
  extensionConnect: (id: string) => void
  extensionsNow: () => void
  extensionsDrop: () => void
  extensionsUndo: () => void
  suggestionTake: (id: string) => void
  suggestionDismiss: (id: string) => void
  packPreview: (id: string | null) => void
  packApply: (id: string) => void
  packSave: (name: string) => void
  packDelete: (id: string) => void
  /** Agents → Access: the kind looked at, and one extension kept from it (or open again). */
  accessKind: (kind: string) => void
  accessSet: (kind: string, id: string, isOff: boolean) => void
  // Security: what is listed, what is seen to or accepted, the rules, a text tried, a scan
  securityAct: (category: SecurityCategory, action: SecurityAction) => void
  securityFilter: (change: Partial<SecurityView['filter']>) => void
  /** Opens a finding's details, or closes them. */
  securityOpen: (id: string | null) => void
  securitySeen: (id: string | 'all') => void
  /** Not told again: this value alone, or the rule in this project. */
  securityAccept: (id: string, scope: 'value' | 'project') => void
  /** Asks before every finding is deleted; `securityForget` deletes them. */
  securityConfirm: (isAsking: boolean) => void
  securityForget: () => void
  /** The built-in rules of one kind, listed; one of them off in this project, or on again. */
  securityShow: (category: SecurityCategory | null) => void
  securityRuleHere: (rule: string, isOn: boolean) => void
  ruleKind: (kind: CustomSecurityRule['kind']) => void
  ruleAdd: (pattern: string) => void
  ruleOpen: (id: string | null) => void
  ruleChange: (id: string, change: Partial<Pick<CustomSecurityRule, 'severity' | 'action' | 'enabled' | 'name'>> & { isHereOnly?: boolean }) => void
  ruleRemove: (id: string) => void
  securityTry: (text: string) => void
  exceptionRemove: (id: string) => void
  securityScan: (kind: 'setup' | 'changed') => void
  /** Settings → Notifications: one now, to see what it looks like. */
  notifyTest: () => void
  /** Checkpoints: take one, look at one, and put the prompt that goes on from one in the prompt box. */
  checkpointTake: () => void
  checkpointOpen: (id: string | null) => void
  checkpointContinue: (id: string, surface: RenderSurface) => void
  selectFile: (path: string | null) => void
  clearChanges: () => void
  toggleRow: (id: string) => void
  toggleFocus: () => void
  resetSettings: () => void
  /** The first-run card's "Got it". */
  dismissOnboarding: () => void
  copy: (text: string, surface: RenderSurface) => void
  /** Opens the panel at Run → Operations, at one of its cards when given (`ops-review`, `ops-budget`, ...). */
  openOps: (section?: string, focusKey?: string) => void
  /** Opens the panel at Agents (the agent band, the agents chip). */
  openAgents: () => void
  /** Opens the panel at any place (a status bar chip, a reading). */
  /** `reading`: the one in the status bar that was pressed for it. */
  openAt: (tab: TabId, view?: string, reading?: string) => void
  /** Milestone evidence: accept stale milestones' files as they are now (one by key, or all). */
  acceptEvidence: (key: string | null) => void
  /** Opens or closes a row's details (a watcher, a queued item, an agent, a decision). */
  toggleOpsRow: (id: string) => void
  // Mission Queue
  queueAdd: (text: string) => void
  setQueueTarget: (target: QueueTarget) => void
  editQueue: (id: string | null) => void
  queueEdit: (id: string, text: string) => void
  queueRetarget: (id: string, target: QueueTarget) => void
  queueMove: (id: string, delta: -1 | 1) => void
  queueNow: (id: string) => void
  queueCancel: (id: string) => void
  // Decision Inbox
  answer: (id: string, text: string) => void
  answerNow: (id: string) => void
  withdraw: (id: string) => void
  // Watchers
  watchLabel: (label: string) => void
  setWatchStrategy: (strategy: WatchStrategy) => void
  /** Arms a watcher from the form: its label draft, this time ("in 2h", "at 14:00"), its strategy. */
  watchAdd: (when: string) => void
  watchPick: (at: number) => void
  watchWake: (id: string) => void
  watchCheck: (id: string) => void
  watchFresh: (id: string) => void
  watchSnooze: (id: string, minutes: number) => void
  watchReschedule: (id: string, when: string) => void
  editWatch: (id: string | null) => void
  watchPause: (id: string) => void
  watchResume: (id: string) => void
  watchDismiss: (id: string) => void
  watchStrategy: (id: string, strategy: WatchStrategy) => void
  watchNotes: (id: string) => void
  suggestTake: () => void
  suggestAt: (when: string) => void
  suggestIgnore: () => void
  // The Cold Resume Guard's held message
  heldPutBack: () => void
  heldSend: () => void
  heldDiscard: () => void
  // Run Budget
  budgetOpen: (isOpen: boolean) => void
  budgetCost: (text: string) => void
  budgetTime: (text: string) => void
  budgetHandoffs: (delta: number) => void
  budgetAtLimit: (atLimit: 'notify' | 'ask' | 'finish') => void
  budgetClear: () => void
  budgetApprove: () => void
  // An ended run's operations, and agents
  foreignBring: () => void
  foreignDismiss: () => void
  agentStop: (id: string) => void
  editMessage: (id: string | null) => void
  agentMessage: (id: string, text: string) => void
  /** Claude Code's /advisor, on the person's choice (`off` or a model it lists). */
  setAdvisor: (choice: string) => void
}

export type Kit = {
  ui: Ui
  actions: Actions
  /** Cells across the body the tree draws into. */
  columns: number
  surface: RenderSurface
  now: number
  /** The in-place picker drawn open, by key. */
  openPicker: string | null
  /**
   * Where a pane sits: docked beside the transcript, a short frame above the prompt, or (Desktop, Claude
   * Code 2.1.325+) `widget`, the small form of a minimized pane, which draws a glance (clicks may not reach it).
   */
  placement?: 'dock' | 'inline' | 'widget'
  /** Lines of the pane in view, where the surface says, and the first of them. */
  rows?: number
  top?: number
  /** What this Claude Code draws beyond the oldest one supported; absent: nothing more. */
  caps?: DrawCaps
  /** Claude Desktop's own drawing of the shared parts, and the hue of the place (ui/desk/shared.tsx); absent wherever each part draws itself. */
  glass?: GlassParts
  /** The hover labels the page being drawn asks for, on Claude Desktop (ui/desk/tips.tsx); absent outside a page. */
  tips?: TipBook
}

/** A pane placement as the engine reports it, read as Kit's: an unknown seat is `dock`, as the engine asks. */
export function placementOf(raw: unknown): Kit['placement'] {
  return raw === 'inline' || raw === 'widget' || raw === 'dock' ? raw : raw === undefined ? undefined : 'dock'
}

/**
 * Picks the surface's element table into a Ui. The engine completes every
 * table (an element a surface lacks draws as an empty fragment), so what a
 * surface can really draw is decided by the surface, not by presence.
 *
 * The terminal's Select is left out on purpose: its option list cannot be
 * picked or closed with the pointer, so the terminal draws choices in place.
 */
export function uiOf(table: Partial<Ui> & Pick<Ui, 'Box' | 'Text' | 'Button' | 'Code' | 'Markdown'>, surface: RenderSurface): Ui {
  const isNative = surface === 'desktop' || surface === 'vscode'
  return {
    Box: table.Box,
    Text: table.Text,
    Button: table.Button,
    Code: table.Code,
    Markdown: table.Markdown,
    Select: isNative ? table.Select : undefined,
    Input: surface === 'mobile' ? undefined : table.Input,
    Svg: surface === 'terminal' ? undefined : table.Svg,
  }
}
