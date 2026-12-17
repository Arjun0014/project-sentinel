/**
 * The Control Centre's actions: what every Button, Select and Input calls.
 * Each goes through the Runtime, which validates, persists, reconfigures
 * the live systems and republishes the views.
 */

import { deleteCustomProfile, saveCustomProfile } from '../core/profiles'
import { defaultSettings } from '../core/settings'
import { isEventText } from '../features/watchEvents'
import { parseDuration } from '../features/when'
import type { Actions } from '../ui/kit'
import type { Runtime } from './runtime'

export function actionsOf(rt: Runtime): Actions {
  return {
    openPane: () => void rt.openPane(true),
    closePane: () => void rt.closePane(),
    togglePane: () => void rt.togglePane(),
    setTab: (tab, view) => rt.setTab(tab, view),
    togglePicker: key => rt.togglePicker(key),
    toggleChanges: () => {
      rt.ui.showAllChanges = !rt.ui.showAllChanges
      rt.publisher.mark('pane')
    },
    previewProfile: id => {
      rt.ui.preview = id
      rt.publisher.mark('pane')
    },
    searchSettings: text => {
      rt.ui.search = text.trim().slice(0, 60)
      rt.publisher.mark('pane')
    },
    historyScope: scope => {
      rt.ui.history = { ...rt.ui.history, scope, exported: null, confirming: null }
      rt.publisher.mark('history')
      // Every project's record is read only when it is looked at.
      if (scope === 'all') void rt.historian.loadAll()
    },
    historyDays: days => {
      rt.ui.history.days = days
      rt.publisher.mark('history')
    },
    historyFilter: filter => {
      rt.ui.history.filter = filter
      rt.publisher.mark('history')
    },
    openIncident: id => {
      rt.ui.history.selected = id
      rt.publisher.mark('history')
      if (id === null || (rt.ui.tab === 'context' && rt.ui.views.context === 'analytics' && rt.ui.isPaneOpen)) return
      // What Security found is seen to among its findings; everything else has its evidence in Analytics.
      if (rt.historian.incidents.find(i => i.id === id)?.kind === 'security') void rt.openAt('security', 'findings')
      else void rt.openAt('context', 'analytics')
    },
    ackIncident: id => {
      if (id === 'all') for (const i of rt.historian.openHere()) rt.historian.acknowledge(i.id)
      else rt.historian.acknowledge(id)
    },
    historyExport: scope =>
      void rt.historian.exportFile(scope).then(done => {
        rt.ui.history.exported = 'path' in done ? `Saved ${done.path}` : `Not saved: ${done.error}`
        rt.publisher.mark('history')
      }),
    historyConfirm: scope => {
      rt.ui.history.confirming = scope
      rt.publisher.mark('history')
    },
    historyForget: () => {
      const scope = rt.ui.history.confirming
      if (scope === null) return
      rt.ui.history = { ...rt.ui.history, confirming: null, selected: null, exported: null }
      void rt.historian.forget(scope).catch(() => undefined)
      rt.publisher.mark('history')
    },
    toggleGenerated: () => {
      rt.ui.showGenerated = !rt.ui.showGenerated
      rt.publisher.mark('activity')
    },
    scrollToTop: () => rt.toTop(),
    update: change => void rt.requestFromPanel(draft => void change(draft)),
    applyProfile: id => {
      rt.ui.preview = null
      rt.applyProfileById(id)
      rt.publisher.mark('pane')
    },
    changeLater: () => rt.sayToPerson(rt.changes.later()),
    changeNow: () => rt.sayToPerson(rt.changes.now()),
    changeCancel: () => rt.sayToPerson(rt.changes.cancel()),
    saveProfile: name => {
      const clean = name.trim()
      if (clean === '') return
      // Bookkeeping: what is in force does not change.
      rt.update(s => saveCustomProfile(s, clean, Date.now()))
      rt.host?.toast(`Profile “${clean}” saved`, 3000)
    },
    deleteProfile: id => {
      rt.ui.preview = null
      rt.update(s => deleteCustomProfile(s, id))
    },
    handoff: () => void rt.requestHandoff().then(text => rt.sayToPerson(text)),
    fresh: () => void rt.startFreshContext().then(text => rt.sayToPerson(text)),
    freshForce: () => void rt.forceFresh().then(text => rt.sayToPerson(text)),
    snooze: () => rt.snoozeAutopilot(),
    handoffNow: () => void rt.handoffNow().then(text => rt.sayToPerson(text)),
    stopAndHandoff: taskId => void rt.stopAndHandOff(taskId).then(text => rt.sayToPerson(text)),
    keepWaiting: () => void rt.keepWaiting().then(text => rt.sayToPerson(text)),
    cancelHandoff: () => rt.sayToPerson(rt.cancelHandoff()),
    loopRecheck: () => rt.sayToPerson(rt.recheckLoop()),
    pauseAutopilot: () => rt.sayToPerson(rt.pauseAutopilot('you paused it after a handoff loop was prevented')),
    windowAccept: () => rt.sayToPerson(rt.resolveWindowHold('accept')),
    windowRevert: () => void rt.revertWindowModel().then(text => rt.sayToPerson(text)),
    windowPause: () => rt.sayToPerson(rt.resolveWindowHold('pause')),
    stopTask: taskId => void rt.stopBackgroundTask(taskId),
    taskLog: id => void rt.services.openLog(id),
    servicesLook: () => rt.services.opened(true),
    journalQuery: change => {
      rt.ui.runtime.query = { ...rt.ui.runtime.query, ...change }
      rt.ui.openPicker = null
      rt.publisher.mark('runtime', 'pane')
    },
    callsSearch: (text, isReset) => {
      rt.ui.runtime.calls = { search: text.trim().slice(0, 80), status: isReset === true ? 'all' : rt.ui.runtime.calls.status }
      rt.publisher.mark('activity')
    },
    callsStatus: status => {
      rt.ui.runtime.calls.status = status
      rt.publisher.mark('activity')
    },
    extensionsSearch: text => {
      rt.ui.extensions.search = text.trim().slice(0, 60)
      rt.publisher.mark('extensions')
    },
    extensionSet: (id, v) => {
      rt.ui.openPicker = null
      rt.sayToPerson(rt.extensions.set(id, v))
    },
    extensionPin: (id, isPinned) => rt.sayToPerson(rt.extensions.pin(id, isPinned)),
    extensionHold: (id, isHeld) => rt.sayToPerson(rt.extensions.hold(id, isHeld)),
    extensionConnect: id => void rt.extensions.connect(id).then(text => rt.sayToPerson(text)),
    extensionsNow: () => rt.sayToPerson(rt.extensions.now()),
    extensionsDrop: () => rt.sayToPerson(rt.extensions.drop()),
    extensionsUndo: () => rt.sayToPerson(rt.extensions.undo()),
    suggestionTake: id => rt.sayToPerson(rt.extensions.take(id)),
    suggestionDismiss: id => rt.extensions.dismiss(id),
    packPreview: id => {
      rt.ui.extensions.pack = id
      rt.publisher.mark('extensions')
    },
    packApply: id => {
      rt.ui.extensions.pack = null
      void rt.extensions.applyPack(id).then(text => rt.sayToPerson(text))
    },
    packSave: name => rt.sayToPerson(rt.extensions.savePack(name)),
    packDelete: id => rt.extensions.deletePack(id),
    accessKind: kind => {
      rt.ui.extensions.agentKind = kind
      rt.ui.openPicker = null
      rt.publisher.mark('extensions', 'pane')
    },
    accessSet: (kind, id, isOff) => void rt.extensions.limitAgents(kind, id, isOff),
    securityAct: (category, action) => {
      rt.ui.openPicker = null
      rt.update(s => void (s.security.actions[category] = action))
    },
    securityFilter: change => {
      rt.ui.security = { ...rt.ui.security, ...change, isConfirming: false }
      rt.ui.openPicker = null
      rt.publisher.mark('security', 'pane')
    },
    securityOpen: id => {
      rt.ui.security.selected = id
      rt.publisher.mark('security')
    },
    securitySeen: id => rt.sayToPerson(rt.security.seen(id)),
    securityAccept: (id, scope) => rt.sayToPerson(rt.security.acceptById(id, scope)),
    securityConfirm: isAsking => {
      rt.ui.security.isConfirming = isAsking
      rt.publisher.mark('security')
    },
    securityForget: () => {
      rt.ui.security.isConfirming = false
      rt.sayToPerson(rt.security.forget())
    },
    securityShow: category => {
      rt.ui.security.shows = category
      rt.publisher.mark('security')
    },
    securityRuleHere: (rule, isOn) => void rt.security.ruleHere(rule, isOn),
    ruleKind: kind => {
      rt.ui.security.draftKind = kind
      rt.ui.security.said = null
      rt.publisher.mark('security')
    },
    ruleAdd: pattern => {
      rt.ui.security.said = rt.security.addRule(rt.ui.security.draftKind, pattern)
      rt.publisher.mark('security')
    },
    ruleOpen: id => {
      rt.ui.security.editing = id
      rt.publisher.mark('security')
      if (id !== null) void rt.focusField(`rule-${id}-name`)
    },
    ruleChange: (id, { isHereOnly, ...change }) => {
      rt.ui.openPicker = null
      rt.security.editRule(id, { ...change, ...(isHereOnly === undefined ? {} : { project: isHereOnly ? rt.historian.key() : null }) })
    },
    ruleRemove: id => rt.security.removeRule(id),
    securityTry: text => void rt.security.test(text),
    exceptionRemove: id => rt.security.removeException(id),
    securityScan: kind => void (kind === 'setup' ? rt.security.scanSetup() : rt.security.scanChanged()).then(text => rt.sayToPerson(text)),
    notifyTest: () => void rt.notifier.test().then(text => rt.sayToPerson(text)),
    checkpointTake: () => void rt.checkpoints.take('manual', 'You asked for it').then(c => rt.sayToPerson(c === null ? 'There is no run to record yet.' : `${c.id} recorded: ${c.done} of ${c.total} milestones done.`)),
    checkpointOpen: id => void rt.checkpoints.look(id),
    checkpointContinue: (id, surface) => void rt.checkpoints.prepare(id, surface).then(text => rt.sayToPerson(text.length > 300 ? 'The prompt could not be put in the box or copied: /cr checkpoint prints it.' : text)),
    selectFile: path => rt.selectChangedFile(path),
    clearChanges: () => {
      rt.activity.clearChanges()
      rt.ui.selectedPath = null
      rt.publisher.mark('activity', 'pane')
    },
    toggleRow: id => rt.toggleRow(id),
    toggleFocus: () =>
      void rt.requestFromPanel(s => {
        s.focus.enabled = !s.focus.enabled
      }),
    resetSettings: () => {
      const outcome = rt.requestFromPanel(s => ({ ...defaultSettings(), customProfiles: s.customProfiles }), 'the reset to Normal')
      if (outcome === 'applied') rt.host?.toast('Settings reset to Normal (Autopilot at 70%, Frontier Max’s policy)', 3000)
    },
    copy: (text, surface) => void rt.host?.copy(text, surface),
    dismissOnboarding: () => rt.dismissOnboarding(),

    openOps: (section, focusKey) => void rt.openOps(focusKey, section),
    openAgents: () => void rt.openAt('agents', 'now'),
    openAt: (tab, view, reading) => {
      if (reading !== undefined && !rt.ui.pressed.delete(reading)) rt.ui.pressed.add(reading)
      void rt.openAt(tab, view)
    },
    acceptEvidence: key => void rt.acceptEvidence(key).then(text => rt.sayToPerson(text)),
    toggleOpsRow: id => {
      const open = rt.ui.ops.expanded
      rt.ui.ops.expanded = open.includes(id) ? open.filter(x => x !== id) : [...open, id].slice(-12)
      rt.publisher.mark('ops')
    },
    queueAdd: text => {
      const done = rt.ops.queueAdd(text, rt.ui.ops.queueTarget)
      rt.ui.ops.error = done.ok ? null : done.error
      if (done.ok && rt.settings.ui.toasts) rt.host?.toast(`Queued ${done.id} · ${done.when}`, 3000)
      rt.publisher.mark('ops')
    },
    setQueueTarget: target => {
      rt.ui.ops.queueTarget = target
      rt.ui.openPicker = null
      rt.publisher.mark('ops', 'pane')
    },
    editQueue: id => {
      rt.ui.ops.editing = id
      rt.publisher.mark('ops')
      if (id !== null) void rt.focusField(`q-${id}-text`)
    },
    queueEdit: (id, text) => {
      rt.ops.queueEdit(id, { text })
      rt.ui.ops.editing = null
      rt.publisher.mark('ops')
    },
    queueRetarget: (id, target) => {
      rt.ops.queueEdit(id, { target })
      rt.ui.openPicker = null
      rt.publisher.mark('ops', 'pane')
    },
    queueMove: (id, delta) => rt.ops.queueMove(id, delta),
    queueNow: id => rt.ops.queueNow(id),
    queueCancel: id => rt.ops.queueCancel(id),

    answer: (id, text) => {
      const done = rt.ops.answer(id, text)
      rt.ui.ops.error = done.ok ? null : done.error
      rt.publisher.mark('ops')
    },
    answerNow: id => rt.ops.answerNow(id),
    withdraw: id => rt.ops.withdraw(id),

    watchLabel: label => {
      // A draft: kept as typed, never redrawn per key.
      rt.ui.ops.watchLabel = label
    },
    setWatchStrategy: strategy => {
      rt.ui.ops.watchStrategy = strategy
      rt.ui.openPicker = null
      rt.publisher.mark('ops', 'pane')
    },
    watchAdd: when => {
      if (isEventText(when)) {
        void rt.ops.armWhen(when, rt.ui.ops.watchLabel, rt.ui.ops.watchStrategy).then(done => {
          rt.ui.ops.choices = null
          rt.ui.ops.error = done.ok ? null : done.error
          if (done.ok) {
            rt.ui.ops.watchLabel = ''
            if (rt.settings.ui.toasts) rt.host?.toast(`Watcher ${done.words}`, 5000)
          }
          rt.publisher.mark('ops')
        })
        return
      }
      const done = rt.ops.armFrom(rt.ui.ops.watchLabel, when, rt.ui.ops.watchStrategy)
      rt.ui.ops.choices = done.ok ? null : (done.options ?? null)
      rt.ui.ops.error = done.ok ? null : done.error
      if (done.ok) {
        rt.ui.ops.watchLabel = ''
        if (rt.settings.ui.toasts) rt.host?.toast(`Watcher ${done.words}`, 5000)
      }
      rt.publisher.mark('ops')
    },
    watchPick: at => {
      const done = rt.ops.armAt(rt.ui.ops.watchLabel, { kind: 'at', at, words: '' }, rt.ui.ops.watchStrategy)
      rt.ui.ops.choices = null
      rt.ui.ops.error = done.ok ? null : done.error
      if (done.ok) {
        rt.ui.ops.watchLabel = ''
        if (rt.settings.ui.toasts) rt.host?.toast(`Watcher ${done.words}`, 5000)
      }
      rt.publisher.mark('ops')
    },
    watchWake: id => void rt.ops.wakeNow(id),
    watchCheck: id => void rt.ops.checkNow(id),
    watchFresh: id => void rt.ops.wakeFreshNow(id),
    watchSnooze: (id, minutes) => void rt.ops.rescheduleAt(id, rt.clock() + minutes * 60_000),
    watchReschedule: (id, when) => {
      const done = rt.ops.reschedule(id, when)
      rt.ui.ops.error = done.ok ? null : done.error
      if (done.ok) rt.ui.ops.rescheduling = null
      rt.publisher.mark('ops')
    },
    editWatch: id => {
      rt.ui.ops.rescheduling = id
      rt.publisher.mark('ops')
      if (id !== null) void rt.focusField(`w-${id}-when`)
    },
    watchPause: id => rt.ops.pause(id),
    watchResume: id => rt.ops.resume(id),
    watchDismiss: id => rt.ops.dismiss(id),
    watchStrategy: (id, strategy) => {
      rt.ops.setStrategy(id, strategy)
      rt.ui.openPicker = null
      rt.publisher.mark('ops', 'pane')
    },
    watchNotes: id => void rt.ops.prepareNotes(id),
    suggestTake: () => {
      const done = rt.ops.takeSuggestion()
      if (done.ok && rt.settings.ui.toasts) rt.host?.toast(`Watcher ${done.words}`, 5000)
      if (!done.ok) void rt.openOps()
    },
    suggestAt: when => {
      const done = rt.ops.takeSuggestion(when)
      rt.ui.ops.error = done.ok ? null : done.error
      rt.ui.ops.choices = done.ok ? null : (done.options ?? null)
      if (done.ok && rt.settings.ui.toasts) rt.host?.toast(`Watcher ${done.words}`, 5000)
      rt.publisher.mark('ops')
    },
    suggestIgnore: () => rt.ops.ignoreSuggestion(),

    heldPutBack: () => rt.ops.heldPutBack(),
    heldSend: () => rt.ops.heldSend(),
    heldDiscard: () => rt.ops.heldDiscard(),

    budgetOpen: isOpen => {
      rt.ui.ops.budgetOpen = isOpen
      rt.publisher.mark('ops')
      if (isOpen) void rt.focusField('budget-cost-input')
    },
    budgetCost: text => {
      const t = text.trim()
      const n = Number(t.replace(/[$,\s]/g, ''))
      if (t === '' || t === '0') rt.ops.setBudget({ costUsd: null })
      else if (Number.isFinite(n) && n > 0) rt.ops.setBudget({ costUsd: Math.round(n * 100) / 100 })
      else rt.ui.ops.error = `"${t}" is not an amount: try 30 or 12.50.`
      rt.publisher.mark('ops')
    },
    budgetTime: text => {
      const t = text.trim()
      const ms = t === '' || t === '0' ? null : parseDuration(t)
      if (ms === null && t !== '' && t !== '0') rt.ui.ops.error = `"${t}" is not a duration: try 6h or 90m.`
      else rt.ops.setBudget({ durationMs: ms })
      rt.publisher.mark('ops')
    },
    budgetHandoffs: delta => {
      const now = rt.ops.current().budget?.handoffs ?? 0
      const next = Math.max(0, Math.min(50, now + delta))
      rt.ops.setBudget({ handoffs: next === 0 ? null : next })
    },
    budgetAtLimit: atLimit => {
      rt.ops.setBudget({ atLimit })
      rt.ui.openPicker = null
      rt.publisher.mark('ops', 'pane')
    },
    budgetClear: () => {
      rt.ops.setBudget(null)
      rt.ui.ops.budgetOpen = false
      rt.publisher.mark('ops')
    },
    budgetApprove: () => rt.ops.approveBudget(),

    foreignBring: () => void rt.ops.bringForeign(),
    foreignDismiss: () => rt.ops.dismissForeign(),
    agentStop: id => void rt.ops.stopAgent(id),
    editMessage: id => {
      rt.ui.ops.messaging = id
      rt.publisher.mark('ops')
      if (id !== null) void rt.focusField(`agent-${id}-text`)
    },
    agentMessage: (id, text) => {
      void rt.ops.messageAgent(id, text)
      rt.ui.ops.messaging = null
      rt.publisher.mark('ops')
    },
    setAdvisor: choice =>
      void rt.setAdvisor(choice).then(text => {
        if (rt.settings.ui.toasts) rt.host?.toast(text, 6000)
      }),
  }
}
