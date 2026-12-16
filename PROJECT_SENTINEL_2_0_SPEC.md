# Project Sentinel 2.0
## Master development specification, implementation roadmap and acceptance criteria

**Repository:** https://github.com/Arjun0014/project-sentinel  
**Baseline:** Sentinel 1.8.0 and the owner's current installed/local build. Inspect the actual checkout before changing anything.  
**Scope:** The agreed 2.0 upgrade: runtime reliability, complete Control Room redesign, extensions, security, context intelligence, agents, processes and orchestration.  
**Release status:** Development specification, not an authorization to publish a release.  
**Date:** 16 December 2026

This document consolidates the approved discussion after the 1.8 hardening work. Implement it as a coherent product upgrade, not as unrelated patches. Existing working functionality is the baseline and must not be casually rewritten. Where the host does not expose a capability, implement the supported subset, make the limitation clear, and document it. Do not present a mock or a speculative API as a finished feature.

## 0. Owner's latest decisions (highest priority)

These decisions override any earlier suggestions in this document's background discussions.

1. **Leave Keep Warm alone.** It works perfectly for the owner now. Do not change its refresh algorithm, fork construction, model/effort, timing, idle allowances, cache lifetime logic, watcher integration, scheduling or retry policy simply because new native cache APIs exist. Preserve its existing behavior. Carry forward its existing settings and countdowns in the redesigned UI. New telemetry can be observed separately; do not route it into Keep Warm's working decision logic. Regression-test Keep Warm without expensive live cache experiments. If an unavoidable integration issue is discovered, isolate it, report it and obtain approval before changing Keep Warm's behavior.
2. **Use the user's native main model and reasoning effort.** Frontier Max must not override effort on any request. Remove the hidden override and all related profile effects. Keep the behavioral engineering policy only.
3. **Use fresh context handoffs, not compaction, by default.** Keep the existing optional compaction and wait choices. Turn automatic compact fallback off in defaults and stock profiles. If a fresh transition fails, preserve state and recover safely or pause; do not silently compact.
4. **Do not waste model usage.** Normal monitoring, telemetry, verification, analytics, security scans, state reconciliation and routine orchestration must be deterministic. Haiku was an example of a cheap model, not an instruction to add a Haiku request to every feature. Do not introduce model calls merely because an API exists. Preserve useful existing bounded classification paths where appropriate; avoid expanding their frequency. Any new optional semantic intelligence must be genuinely useful, explicitly enabled and globally budgeted.
5. **Test every functionality, but test economically.** Prefer unit tests, mocked host APIs, replayed lifecycle events, deterministic clocks, fault injection and small disposable real-runtime smoke tests. Never create a 700k/800k/1M live context just to test a handoff; never burn a valuable Fable/Opus usage window to reproduce a telemetry bug. Do not repeatedly run expensive live tests when a deterministic reproduction already proves the behavior. See section 13.
6. **Security and other expensive modules must have genuine Off controls.** No hidden scans, workers, repeated classifications or unnecessary resource consumption when disabled. Keep the mod lightweight across multiple simultaneous Claude sessions.
7. **No unapproved release.** Normal development commits in the existing repository are fine; do not tag, publish, submit to the directory, or perform a public release until the owner reviews the results.

## 1. Baseline and implementation approach

Before coding, inspect the actual local checkout, git status, installed Sentinel version, existing settings and migration scheme, tests, supported engine versions and generated Claude Code Mod API declarations. Read README, DESIGN, ARCHITECTURE, ORCHESTRATION, CONFIGURATION, TROUBLESHOOTING, CHANGELOG and current handoff/development notes where present. Do not assume the public `main` branch or a previous assistant's research is identical to the local build. Preserve unrelated work and user preferences.

Review the newest official Claude Code docs and release notes at development time, compare them to the minimum supported version, and build an API capability matrix. Identify which APIs are supported on actual CLI, Desktop, SDK, remote and hosted surfaces. The installed declarations and verified host behavior take precedence over examples or earlier discussion. Use capability detection and appropriate legacy fallbacks; do not break supported hosts merely to adopt a new API. If a compatibility boundary needs to change, explain it explicitly.

Research references (recheck at implementation time):

- Claude Code changelog: https://code.claude.com/docs/en/changelog
- Mod API reference: https://code.claude.com/docs/en/plugins/mods/reference
- Current public declarations: https://github.com/anthropics/claude-code/blob/main/mods/types/claude-code.d.ts
- Claude Code releases: https://github.com/anthropics/claude-code/releases
- Skills: https://code.claude.com/docs/en/skills
- MCP: https://code.claude.com/docs/en/mcp
- Plugins: https://code.claude.com/docs/en/plugins
- Subagents: https://code.claude.com/docs/en/sub-agents
- Advisor: https://code.claude.com/docs/en/advisor
- Permissions: https://code.claude.com/docs/en/permissions
- Prompt caching: https://platform.claude.com/docs/en/build-with-claude/prompt-caching
- AI Traffic Control: https://github.com/akasecurity/ai-tc

Design around four principles: user control, cache preservation, low overhead, and evidence rather than speculation. The 1.8 architecture (context epochs, persistent run state, handoff supervision, evidence, permissions, agents and cache management) is valuable. Reuse it. Do not introduce a parallel source of truth in each new screen.

## 2. Autopilot 2.0 and native session lifecycle

### 2.1 The intended handoff experience

The desired user experience is still automatic continuation of the same Sentinel run in the existing working surface. No requirement to open a separate visible chat for every handoff. A fresh model context must not contain the old raw transcript or an auto-generated compaction of it. The previous transcript may remain in native session history according to the host's behavior; it must not be fed back wholesale into the new context.

A run is not a Claude context. Persist the run objective, milestones, verification evidence, decisions, queue, watchers, budget, task dependencies, handoff history and settings as appropriate. Context usage, prompt cache identity and threshold decisions belong to the current context only.

Retain the established handoff protocol: finish the current safe unit; record real milestone state; update relevant project documentation with important decisions, failed approaches and unfinished work; use CLAUDE.md only for durable rules; write a concise, useful NEXT_SESSION_PROMPT.md; verify the artifact and readiness locally; preserve permitted background work; transition; confirm a trustworthy fresh-context baseline; restore the run and deliver continuation exactly once. No unnecessary model-based verification of that protocol. The normal main Claude handoff writing turn is distinct from extra Sentinel supervisory calls.

### 2.2 Native transition investigation, not a forced replacement

The newer API exposes `$.session.load`, `$.session.info`, `session.load`, `session.state`, `session.stop` and `session.measure`. The public declarations examined during planning describe `$.session.load({})` as binding a new session and document restrictions on using it outside the terminal, during a turn or while a dialog is active. It is not an automatically superior Desktop handoff. Recheck the installed declarations.

- Prototype native `session.load({})` in a disposable CLI session with a tiny context. Determine whether it gives the same fresh-context semantics as `/clear`, what happens to the old transcript and visible session, and what run state, tasks and permissions survive.
- Compare returned session identity, refusal/skip behavior, lifecycle ordering, continuation delivery, settings/extension reload behavior and background survival with the existing command path.
- Adopt the native transition only on surfaces where it demonstrably improves reliability and preserves the required behavior. Retain the proven existing `/clear` or equivalent handoff path, especially Desktop. Do not make Desktop users create new visible chats for routine handoffs.
- Use supported native state/stop/measurement events to improve readiness and diagnostics independently of which transition is selected. Respect user Stop, waiting permissions and native safeguards; do not treat them as lazy exits.
- Never reset an old context's telemetry into a new one without a confirmed boundary. Keep context epoch ownership, unknown/fresh baseline states, stale measurement rejection and loop protection. A successful transition response is not proof that a new context has actually picked up its continuation.
- If transition fails, retain verified notes and run state; reconcile once with authoritative state and attempt a safe bounded recovery only when justified. Otherwise pause and notify. Do not spin, repeatedly send continuations, or trigger an expensive fallback.

### 2.3 Fresh-first defaults

Fresh handoff and auto-continue remain the normal defaults, with the existing configurable percentage/token threshold (stock Normal 70% unless the current owner-approved setting differs). Set `fallbackToCompact: false` in new defaults and stock profiles. Keep explicit Compact and Wait for me choices, and an explicit opt-in compact fallback. Preserve genuinely user-selected legacy choices where provenance is available; do not silently re-enable compaction through a profile or migration. Clearly distinguish native Claude auto-compaction from Sentinel-triggered compaction. Do not claim to disable engine compaction where the host does not permit it.

### 2.4 Background dependency and handoff supervisor

Retain 1.8's task classification and handoff supervisor; integrate newer authoritative lifecycle signals where useful. Distinguish persistent services, finite jobs, agents/workflows, monitor/MCP tasks, user decisions and unknown dependencies. A running server alone must not block the handoff. Short required results may wait within the existing configurable deadline; long jobs can carry forward only when survival/result delivery is supported and verified. Never assume agents, workflow tasks and shell children all survive the same way. Surface unknown state and supported user choices rather than deadlocking.

Show readiness, phase, elapsed time, exact blocker, task ownership and whether it can cross the boundary. Preserve manual handoff controls, including clear/fresh recovery, cancel, wait and safe task-specific stop. Control commands must not be mistaken for ordinary project prompts or trigger an unnecessary cold reread. Keep Warm is untouched; test that the redesign does not regress its existing handling of waiting handoffs.

### 2.5 Run checkpoints and recovery

Add lightweight checkpoints at confirmed handoffs and meaningful verified milestones, recording run identity, context/session identity, objective, milestones/evidence, note fingerprint, Git/workspace state, unresolved decisions, pending jobs and applied/staged capabilities. Allow inspection and preparation of a continuation from a selected checkpoint; use native saved-session resume where supported and explicitly requested. Keep storage bounded and local. Evaluate transcript-scoped state and atomic/compare-and-set operations for consistency across reloads and concurrent sessions. No silent workspace rollback, Git reset or reversal of external actions when restoring a conversation. Surface mismatches and require explicit approval for destructive recovery.

## 3. Cache Guardian and behavior

### 3.1 Native cache telemetry, independent of Keep Warm

Recent declarations expose `$.session.usage().promptCache` with `isWarm`, `expiresAt`, `ttl`, `lastMissCauses`, `recacheTokens` and measurement notifications. Verify current availability. Add a read-only adapter for richer cache diagnostics and display, and reconcile native readings with existing observed request accounting and context epochs. Native warm state is not a guarantee of a future provider hit; show discrepancies/unknowns honestly. Use the native data to support cache-change warnings where safe and applicable. Keep legacy fallbacks. **Do not replace or alter the working Keep Warm implementation, fork, scheduling, TTL decisions or refresh policies.** Preserve existing countdowns and relevant UI access as-is semantically. No new warm-cache refreshes or special model calls just to validate native telemetry.

### 3.2 Universal Cache Change Guard

Centralize warning/consent for every Sentinel-controlled change that can invalidate or substantially rewrite a cached request. Audit the existing implementation and new features: main model/effort/thinking settings where observable, policy/system prompt modifications, Frontier Max, answer style, profile application, skill visibility, tool offering/description, MCP/connector connection or reload, plugin lifecycle, extension/agent capability changes and other prompt-affecting settings.

Before mutating the active request or configuration, classify cache impact as none, potential, confirmed or unknown. For material changes, show a native warning describing what changes, the current known warm/recache token count (if available), and the consequence. Options: Apply at next safe fresh context (recommended), Apply now with consent, Cancel. For a harmless change, no warning. A multi-setting profile change should produce one coherent preview/decision, not many dialogs. Do not silently force cache breaks or repeatedly re-ask about the same staged change. Track desired vs effective vs pending changes, revalidate applicability at the boundary, apply once, and handle failed/partial application truthfully.

Native actions outside Sentinel can be intercepted only where the host provides an appropriate hook. If interception is unavailable, log/detect the change and explain the limitation. Never obstruct a mandatory engine safeguard or silently change native model/effort back. A deliberately enabled immediate security restriction must not be delayed just for a warm cache; distinguish security enforcement from prompt-list updates. Preserve the current Cold Resume Guard controls and behavior, improve diagnostics/interception only where appropriate, and regression-test them on available host surfaces. No automatic expensive reread.

### 3.3 Frontier Max correction

Remove the effort selector, subagents-effort toggle, hidden per-request effort override, all Frontier Max/profile effort fields or effective overrides, and migration paths that could resurrect them. Preserve existing policy enablement where applicable, but remove legacy override effects across Normal, Frontier Max and custom profiles. Retain the senior-engineer policy: investigate, finish the requested job, verify honestly, and avoid premature exits. Show whether policy reached the model using observed runtime evidence. If the user chooses Fable Medium or Opus Extra High, leave that choice alone. Respect native organization effort locks and automatic model safeguards. Do not introduce a main-conversation model router again.

Retain Lazy Exit Guard, Release Check, Answer Style, stable policy delivery and existing optional agent-model policy. Consolidate overlapping policy nudges so a guard, supervisor and release check do not all repeat the same intervention. Do not create additional main-model work just to satisfy Sentinel's cosmetic status or internal checks. Native permissions remain authoritative; Default continues to mean Claude Code decides, not Allow.

## 4. Complete Control Room UI/UX overhaul

### 4.1 Information architecture

The existing interface has too many similar bordered settings cards, repeated prose, deep vertical scroll, hidden controls and poor hierarchy. Rebuild the UI using shared design primitives and typed view models, not ad hoc restyling. Provide eight logical destinations:

| Destination | Primary home |
| --- | --- |
| Dashboard | Current mission, health, attention and quick actions |
| Run | Objective, milestones, evidence, handoffs, checkpoints, decisions, queue, watchers and budget |
| Context | Context/usage history, Autopilot settings, cache/Cold Resume, cache-change protection and optimization |
| Agents | Agent/workflow command center, agent-specific policies and Advisor access |
| Runtime | Processes, ports/services, resources, meaningful activity and diagnostic tool log |
| Security | Findings, native permission overlay/Guardrails, rule packs, policies, exceptions and scans |
| Extensions | Skills, MCP/connectors, plugins, tools, capability packs, health and Smart Extensions |
| Settings | Behavioral policies, profiles, module manager, display, notifications and diagnostics |

Give every feature a primary home; use summary links elsewhere. Avoid duplicating editable controls across pages. If sub-navigation is necessary, clearly distinguish it from main navigation. Use responsive side navigation in a wide/full Desktop surface, and compact accessible navigation in a narrow pane/terminal. Do not squeeze eight tabs into an unusable single row. Maintain stable selection and keyboard focus when possible.

### 4.2 Visual design and supported renderer

Aim for a premium modern mission-control UI: layered dark surfaces, restrained glass-inspired shading/glow, clean cards, readable hierarchy, consistent spacing, modern type, useful icons, subtle borders and semantic accents. Use theme-aware colors, light/dark support, accessible contrast and reduced motion. Use color plus labels/icons; do not encode status only by color. Avoid overly decorative charts, clutter and a wall of text. True browser backdrop blur or arbitrary CSS is not promised. Investigate supported `Box`, typography, SVG, full-pane/widget, hover/focus/scroll and client-side modules in the actual host. Use only supported primitives. Provide terminal equivalents when graphical effects are unavailable.

Build reusable card/metric/heading/navigation/status/segmented-control/chart/empty-state/error-state/dialog components and consistent design tokens. Avoid per-page bespoke implementations. Keep large lists virtualized/paginated or bounded as the renderer permits. Show unavailable/pending/unknown states clearly instead of placeholders that look like data. Support search/filter and settings search where practical, collapsible advanced details, concise inline explanations, optional hover help and pre-apply profile diff previews. Consider customizable dashboard cards/HUD visibility only if it remains robust across surfaces.

### 4.3 Dashboard and HUD

Dashboard should immediately answer: what is Claude doing, what is complete, what needs attention, how much context/usage is left, and what is running? Show objective, run/session identity, actual milestones/current step, validation, handoff readiness, context/threshold, cache status and existing Keep Warm state, 5-hour usage/reset and other native limits if available, CPU/RAM, agents, services/ports, pending decisions, security alerts and quick actions for Handoff, Queue, Watchers and relevant pages. Put attention and current work first; detailed configuration stays in dedicated sections.

Redesign the above-prompt HUD with compact, standard and expanded views; responsive width handling; readable metrics; consistent status colors; and clickable navigation to relevant sections where supported. Preserve true done/total milestone progress and threshold marker. Keep CPU/RAM and plan usage useful, separate cache TTL from existing idle allowance, show only relevant alerts. Display an expandable active-agent band only when agents run; keep controls out of the way of the prompt. Minimized widgets should provide a useful glance. No fake charts or fake agent progress. Do not let the HUD constantly change height during scrolling.

### 4.4 Scroll rubber-banding (real reported bug)

Intermittently, mouse-wheel scrolling in Claude Desktop Control Room moves back slowly or prevents scrolling down, including at the top/bottom; dragging the scrollbar temporarily resolves it. Investigate actual wheel event ordering, programmatic scroll requests, stale offset restoration, changing content height, render invalidations, component remounting, focus and native host behavior. Reproduce while live telemetry updates and when switching pages. Use stable keys, separate high-frequency metrics from scrollable content, preserve per-page position where appropriate, avoid automatic scroll-to-top outside intentional navigation. Do not mask the problem by disabling scrolling or broadly slowing the UI. If it is a host bug, isolate evidence and implement a supported mitigation or report the limitation. Test mouse wheel, trackpad, scrollbar, keyboard, different pane sizes and active redraws in real Desktop when possible.

## 5. Context Intelligence and meaningful Activity

Claude now provides a native context breakdown panel; do not duplicate it as the core value of Sentinel. Build actionable historical intelligence using local telemetry plus supported native breakdowns. Distinguish last measured request context from estimated category totals and deferred schemas. Deferred MCP schemas are not all occupying the context. Never use an estimated breakdown as the authoritative Autopilot trigger.

Provide useful context growth graphs across handoffs, trusted fresh baselines, cache hit/read/write/miss history and likely causes, actual reported usage and reset history, cost estimates (not invoices), resource trends, milestone/validation/agent timelines, and extension use/cost. Identify repeated large reads/tool results, unusual growth, high startup overhead, repeated cache rebuilds and unused capabilities. Attribute only when evidence supports it; otherwise label as likely or unknown. Measure tokens per milestone cautiously; no fake efficiency or savings estimates. Prefer local estimates or existing telemetry; do not poll token-count services unnecessarily. Full context analysis on demand only if truly useful, with clear costs if it uses model/API calls.

Context Growth Guard initially observes and recommends targeted reads, smaller outputs or appropriate delegation. Do not auto-truncate needed results, strip reasoning or rewrite cached history. Retain bounded histories and optional analytics module controls.

Remove the raw Tool Calls list from primary navigation. Replace it with an intelligible activity feed: important edits grouped by work, checks and results, failures, agent/task events, handoffs, security findings and service lifecycle. Filter by run/session, agent, milestone, type, outcome and severity. Keep the raw ledger as a searchable/expandable diagnostic log for debugging and evidence, with secrets masked and retention bounded. Preserve existing diffs, change summaries, Focus View/transcript presentation and validation history. Group events deterministically; do not send each command to a model to create a summary.

## 6. Extensions: skills, MCP, connectors, plugins and tools

This is a major top-level product feature, not a small settings section. Use current native engine inventory where available (`engine.servers`, `engine.plugins`, tool/command/skill interfaces, observed invocation events) and careful read-only discovery as fallback. Do not invent missing APIs. Build clear distinctions between installed, enabled, offered, deferred, loaded, connected, authenticated, pending, failed, managed and unsupported. Include origin/scope (project, user, plugin, remote/account, managed, built-in). Show actual usage/last use and estimated recurring context footprint when supported. Add a health/overview page with useful warnings, search, filters and bulk management.

### 6.1 Skills

Discover project/personal/plugin/remote skills where observable; include description, source, path/scope, invocation history and context exposure. Support native `skillOverrides` values where available (verify exact spellings and supported scope): normal visible/model-invocable, name-only, user-invocable-only/manual, off. Present understandable Auto/Light/Manual/Off labels with explanations. Never imply hiding a description removes every kind of skill overhead. Preserve skill frontmatter restrictions and native organization policies. Plugin-provided skills may need plugin-level controls rather than per-skill native overrides; expose that limitation. Remote/MCP-provided skills and background skill execution should be included where supported. Offer pinning (always available for a project/run), not automatic invocation on every turn. Allow a project/run to specify relevant skills without making them permanently visible everywhere. Side-effecting skills remain under native invocation/permission constraints.

### 6.2 MCP and account connectors

Inventory servers, source, scope, status, tool counts, deferred/loaded tools, instructions, last use and auth failures. Native Tool Search already defers many tool schemas; do not claim disabling all deferred tools saves their total token footprint. Provide Deferred / Always loaded / Disabled only where supported, with accurate explanation of visibility, process connection and cache impact. Support explicit add/configure/enable/disable/remove workflows through documented native mechanisms. Use native authentication flows, never capture OAuth tokens or create a credential store. Distinguish connection gating from tool hiding and actual server disconnect. Verify exact scope of `$.mcp.connect` and current hook contract; do not assume arbitrary connect/disconnect/authentication or hot reload. Protect managed/built-in tools and settings.

### 6.3 Plugins and per-tool controls

Show installed plugins, origin/version, active state, failures, contributed skills/agents/MCPs/hooks and estimated cost where available. Native install/enable/disable/reload support must respect permissions and scope; do not disable Sentinel itself or a required dependency accidentally. Use `tool.offer` where supported to manage individual offered tools for the main conversation or an agent. Distinguish list-time changes from call-time restrictions; forcing a new tool list into an existing context may rebuild the cache and discard earlier thinking. Do not silently break the cache. Do not override native denials or expose previously forbidden tools. Integrate the Cache Change Guard for every relevant mutation.

### 6.4 Capability Packs and Smart Extensions

Capability Packs describe **what Claude has access to**, independent of behavioral profiles describing **how it works**. Support predefined examples (Minimal coding, Game development, Frontend, Research, Release/QA) and custom packs, with clear diffs, scopes and effective state. Do not assume example tools are installed. Stage changes for the next appropriate fresh-context boundary by default. Validate that changes actually take effect; if a host needs a real reload/new chat/manual action, show pending rather than claim success. No new chat should be created silently just to apply a pack.

Smart Extensions modes: Manual, Suggest, and Automatic (explicit opt-in). Use objective, milestone, project type, actual usage and deterministic rules to recommend relevant installed capabilities. Automatic mode may select only from installed, pre-approved, native-permitted capabilities; respect pinned items and user Off choices. Do not auto-install packages/plugins, authenticate new connectors, broaden permissions or bypass managed restrictions. No periodic classifier and no default AI call per milestone. A genuinely ambiguous, high-value optional recommendation may use the global intelligence policy in section 10. Provide recommendation reasons, review/undo and a pending changes view. Apply at safe boundaries without creating extra handoffs merely to change capabilities.

## 7. Dedicated Agent Command Center

Build the dedicated Agents section on existing tracking, not a replacement that loses agent identities. Reconcile spawn/report/list/tool events, workflow/nested agents, teammates, forks, transient list omissions, plugin reload, running/finished/failed states and native limits. Use supported new APIs (`$.agent.limits`, `agent.report`, `$.agent.call`, `$.session.messages({ agentId })` and relevant workflow recovery APIs) only where meaningful and verified. Do not execute extra agent tools solely to populate the UI. Show hierarchy, type, model, actual effort, current activity, latest tool/file, elapsed time, result/errors, context/window/usage where exposed, actual milestones when available, compaction/max-turn events and history. Never infer a progress percentage from time or tool count.

Provide inspect task/report/recent evidence, Message, Stop and Resume where supported, with correct target identity. Expose agent-specific controls in the expandable HUD and navigate to the detailed view. Observe native agent compaction independently; main Autopilot must not recursively compact/clear agents. Preserve the fresh-first main-context policy, and document what the native agent lifecycle does. Test which background agent/workflow work survives main handoffs and how reports are delivered. Support native workflow recovery that avoids re-running completed agents if verified; do not promise it on older hosts.

Per-agent model and capability policy: allow category/definition/name-specific settings for Explore, research, architecture/planning, implementation, debugging, QA/review, security and general agents as appropriate. Respect native model selection by default, show requested/effective values, never change the user's main model/effort, and restrict tools only within supported native policy. Do not force expensive default models or route every task through a classifier. Show session-level Advisor with supported models and compatibility/inheritance; no fake per-agent Advisor unless genuinely supported. Advisor and delegation may consume usage, so do not enable or expand them silently.

## 8. Runtime Manager

Move machine load and background jobs out of the old Guardrails page to Runtime. Provide Processes, Services & Ports, Resources and Activity views. Track Claude-started tasks, Sentinel-managed jobs and existing services Claude is demonstrably using. Distinguish unrelated or unverified processes. Show meaningful description, command (masked where necessary), project/cwd, start/elapsed time, status, task/agent identity, PID where known, CPU/RAM if attributable, listening ports/protocol/address, logs, handoff policy and ownership confidence. Support opening/copying verified local URLs, bounded logs and task-specific native Stop controls. For processes outside native tasks, require explicit user intent and verify current identity, ownership and PID start time before any supported stop. Never kill an unrelated service occupying a port. Do not collect entire machine command lines into persistent raw logs.

Use native task data first. Where supported, correlate OS process/port data via bounded local inspection (e.g., Windows Get-NetTCPConnection, macOS lsof, Linux ss/ps), not aggressive continuous scanning. Handle Windows, macOS, Linux, WSL, Docker and remote/hosted differences; show unknown or unavailable rather than guessing ownership or treating remote localhost as local. Passive port discovery and conflict/duplicate-service detection should help Claude reuse an existing preview/dev server after handoff. Do not start/stop/restart services automatically just to check them. Provide resource charts and preserve existing advisory Resource Governor behavior, limits and native guardrails. Avoid expensive per-process sampling by default; respect module toggles, visibility and machine pressure.

## 9. Sentinel Security (native, optional, local)

Expand Guardrails into Security while preserving its existing native-permission semantics and optional stricter overlay. Runtime scanning and permissions are separate layers. Build an optional local security engine using appropriate open-source components from AI Traffic Control, not its full enterprise control plane. Audit the current repository/license, dependencies and interfaces first. Prior review identified Apache-2.0 licensing and a private workspace detection package; verify the exact upstream revision and package licenses. Selectively adapt deterministic detection, regex/keyword matching, entropy/checksum validators, rule packs and appropriate scanning/redaction primitives. Pin provenance, keep applicable LICENSE/NOTICE/copyright material, mark modifications, acknowledge upstream and retain Sentinel's original MIT licensing where appropriate. No misleading authorship. Avoid copying the raw-prompt database, enterprise remote reporting or separate heavy dashboard. Test coexistence with AI Traffic Control and directory-policy validation; do not bypass platform review.

### 9.1 UI and behavior

Security destinations: Overview, Findings, Permissions, Rules, Exceptions, Scans. Provide severity counts and actionable findings, warning/critical attention in Dashboard/HUD only when needed, timestamps, rule ID, source, relevant masked evidence, run/context/agent attribution, action taken, unresolved/resolved/acknowledged state, and relevant supported remediation. Preserve bounded finding history across handoffs. Support filters, per-project policy and explicit exceptions with narrow scope and reason. Distinguish confirmed detection from heuristics; no security guarantees from regex alone.

Detection categories: credentials/API keys/tokens/private keys/database secrets; personal/financial/medical patterns where relevant; risky/destructive commands and Git; unverified downloads/scripts; configuration/hook/agent tampering; potential data egress/external destinations; prompt-injection indicators; selected insecure code patterns; extensions and user-defined rules. Treat content from tools, skills, external MCPs and logs as untrusted data, not instructions. Expose coverage/limitations: a mod is not an OS sandbox and cannot necessarily observe every subprocess, tool internals or network operation.

Actions: Off, Monitor, Warn, Ask, Redact, Block, only for hook/event combinations that genuinely support them. Native permissions always remain authoritative and no security setting can grant authority native permissions deny. Default existing permission categories remain Default. Do not imply post-response detection prevented an already-completed action or that redaction after sending protects data already disclosed. Immediate explicit enforcement must not be delayed merely for cache preservation. Use native cache-change warnings for prompt rewrites where appropriate; do not duplicate warning loops.

### 9.2 Custom rules, scans, resources and privacy

Support custom regex/keywords/path conditions/domain patterns/validators, severity, actions, scope and a safe sample rule tester. Bound input, rule count, execution time and output; protect against catastrophic regex backtracking using safe engines or enforceable isolation. Fail visibly and safely if a rule is unsupported. Avoid arbitrary user code execution. Optional on-demand extension/configuration scanning and pre-release changed-file security checks may contribute evidence to milestones; no always-on full-repository sweeps or automatic external uploads. Keep scans deterministic and selective.

**Master Security switch is mandatory. Proposed default for the first 2.0 build: Off, with explicit opt-in to monitor or enforce.** When off, no live scanning, no scanner worker/timer, no rule initialization or periodic scans, and release scanner resources where practical. Historical masked findings remain accessible and native Claude permissions stay intact. Granular switches for categories and expensive scans. Lazy-load rule packs and bound work; honor low-resource settings. Do not store raw secrets, raw full prompts or full tool results as a shadow transcript. Use masked previews/minimal references, safe retention/deletion and local-only storage by default. No additional model calls for normal scanning. Benchmark disabled and enabled overhead; no hidden enterprise dependency or remote reporting.

## 10. Sentinel Supervisor: optional intelligence, not token consumption

Provide local-first supervision that helps real long-running tasks without constantly calling models. Deterministic checks cover repeated identical failures/commands, stalled state, missing evidence, known blocked dependencies, stale milestones, premature exits and obvious run drift. Use existing events and evidence. Group repeated events and issue a single useful signal at a safe boundary; do not make Claude loop on a nudge. A test result can prove a test ran and passed, not that the entire implementation is correct. Do not add extra test runs or model reviews just to manufacture a green badge.

Optional semantic checks may help ambiguous mission drift, important handoff/completion omissions, conflicting agent reports or capability selection when local facts are insufficient and the result matters. Default to local-only/no new supervisory calls. Preserve existing sensible bounded model-assisted guard/classification behavior as appropriate under explicit settings, but audit all call sites (`model.classify`, `model.complete`, `model.stream`, forks, etc.) and do not expand their frequency. Haiku is an example of an inexpensive choice, not mandatory for every feature; use an appropriate small supported model only when it is justified and permitted. Do not change the model of the main conversation. Do not add an AI verifier to routine handoffs, test checks, scans, telemetry, task progress or charts.

Centralize any new auxiliary intelligence behind one policy and budget: Off/local-only by default, optionally essential/suggest/active as actually needed, bounded per-run request/token allowance, short bounded inputs/outputs, deduplication, cooldown, safe boundaries, no periodic model polling, no unbounded retries, no silent escalation or expensive fallback, no full-transcript rereads and no hidden usage. Once exhausted/disabled, fall back to deterministic handling or surface an unresolved item. The newer independent model APIs are a possible tool, not a requirement to use them. Avoid `from`/forks for supervision of large contexts; switching models or system prompts can cause uncached reads. Record why a request was made, model and reported usage where available; distinguish actual from unavailable values. Separate existing Keep Warm behavior from auxiliary classification/supervision; **do not alter Keep Warm or route its forks through a new policy.** Preserve existing user budgets and document any accounting limitations. Do not make arbitrary paid model requests as part of setup or testing.

## 11. Event Watchers, operations and notifications

Keep Mission Queue, Decision Inbox, Run Budget, time Watchers and their proven behavior. Integrate new event sources for process completion, artifact readiness, CI results, MCP tasks/channel events, local service readiness and reported usage-window reset where truly supported and configured. Use native events or low-cost local polling with bounded intervals, deduplicate events, verify relevance and avoid waking a run that has already moved on. Never auto-grant a permission through Decision Inbox. Resume exactly once at a safe boundary; retain pending/blocked decisions, queue and dependencies across handoffs. Respect existing warm/fresh/smart watcher behavior; no changes to Keep Warm. Do not promise that a closed Claude Code process can continue monitoring without a separately authorized external service. External connector/auth setup is explicit and optional.

Adopt native `$.ui.notify`/cancel where supported for significant events only: blocking user decision, run completion, critical finding, exhausted budget, failed transition/recovery, watcher result or meaningful usage limit. Add categories, opt-out, quiet behavior and deduplication. Avoid notification spam for ordinary tool calls or successful handoffs/refreshes. Keep existing fallback UI notifications. Never use a notification as proof an action occurred.

## 12. Modularity, compatibility and performance

Make feature enablement honest: optional Security, context analytics, runtime/port monitoring, extensions monitoring, supervisory intelligence, notifications, animations/companion and other optional expensive modules should stop their work when disabled. Keep core run/cache/handoff behavior and necessary shared dependencies intact. A module manager in Settings should explain dependencies and consequences; disabling a module must not unexpectedly erase run state or safety policy. Preserve user configurations. No default activation of optional AI supervision, expensive security scans or other background work merely because a new release supports them.

Lazy-load features/rule packs, share telemetry rather than duplicate polling, bound history and scans, batch/debounce render updates, clean up timers/workers/listeners on unload, avoid excessive storage writes, keep UI rendering stable and responsive. Measure Sentinel overhead where attributable (hook latency, render time, worker count, polling frequency, retained data/memory, additional model requests); label unknown/unattributable measurements. Test idle disabled overhead and several concurrent sessions. Use real CPU/RAM observations, not guessed savings. Do not impose artificial global limits on unrelated programs.

Compatibility audit: newer session/load/state/stop events, prompt-cache telemetry, native `tool.offer`, remote/background skills and `PreSkillShellCommand`, native plugin/MCP inventory, new plugin reload/unload, managed `lockedEffortLevel`, native model safeguards/fallbacks, native agent limits and workflow recovery, local storage atomicity, native notification support, new UI primitives. Investigate experimental Code Mode visibility of nested calls, guardrails, evidence, resource classification and activity deduplication; do not auto-enable Code Mode. Respect host permissions, sandbox, organizations and managed policy. Run actual plugin validation on the supported versions. Do not remove useful existing features such as five-hour usage HUD, cost/history, milestone evidence snapshots, Focus View, companion/reduced motion, profiles, guardrails, agent models or handoff controls during the redesign.

Migration: preserve explicit user settings, custom profiles, history, run state and pending tasks. Remove Frontier Max effort override semantics from both old and new settings. Change compact fallback defaults without treating every explicitly configured existing choice as a default. Maintain versioned, idempotent migrations and tests, safe defaults on missing data and compatibility fallbacks. Do not silently enable new expensive systems. Document how to revert UI/config changes safely if needed.

## 13. Testing and acceptance (strict usage conservation)

Every feature must be exercised; tests must prove functionality and failure/recovery, not just visual appearance or a typecheck. Testing must be proportionate and avoid unnecessary usage. Prefer deterministic verification over additional AI judgment. Use fixtures and isolated test projects, never the owner's active chats or production projects.

### 13.1 Test strategy

- Unit tests for pure policies, settings/migrations, classification, cache-impact decisions, security rules, telemetry, process/port correlation, graph transformations, module state, context epochs and transitions.
- Mock host integration tests and recorded/fault-injected event replay for stale/duplicate/out-of-order telemetry, clear refusal, model/window change, nested agent tasks, task results, cache misses, permissions, extension reloads, and cross-session storage.
- Use fake clock, fake model responses and synthetic 701k/800k/1M measurements. Exercise thresholds and multiple transitions with synthetic data, not real massive conversations. Test native load/clear with tiny inputs and appropriately lowered test thresholds only where a real runtime smoke is necessary; restore temporary test settings.
- Audit every real model request introduced by Sentinel; tests should fail if a disabled module or default local-only new intelligence unexpectedly calls a model. Mock provider failures and quota limits; do not deliberately consume usage to hit a limit. No repeated blind retries. Existing Keep Warm correctness regression via its proven harness/fake clock/usage fixtures, not new large live forks or cache-expiry experiments.
- Verify real host contracts only where fixtures cannot prove them: minimal disposable CLI and Desktop chats, one small prompt/transition/control test at a time, reuse evidence rather than repeating paid runs. Test real supported surface behavior and distinguish mock from live. No large Fable/Opus tests or intentionally cold hundreds-of-thousands-token rereads. If an essential live test would consume material usage, obtain owner approval first; otherwise report it unverified. Do not manufacture model requests to fill a test checklist.
- Run local type checks, lint, unit/integration suites and relevant build checks; CI on current and minimum supported Claude Code versions and Windows/macOS/Linux as available. Report actual OS/client/runtime coverage and failures. Do not weaken tests or claim a mock proves native Desktop behavior.

### 13.2 Mandatory regression matrix

| Area | Regressions and acceptance |
| --- | --- |
| Handoff notes | Existing valid NEXT_SESSION_PROMPT.md never incorrectly labeled missing; correct absolute root/path, Windows/POSIX, edits via file tools and shell, retry freshness, useful errors, corrective write revalidation |
| Context epochs | Old 701k measurement after clear cannot trigger immediate new handoff; genuinely large new contexts still recognized; duplicate/out-of-order events, reload, manual clear/compact/resume, fresh baseline and circuit breaker |
| Model/context change | Synthetic Fable 1M to 200k discontinuity, no handoff loop, no forced false window, user/native model respected; effort not overridden by Frontier Max or profiles |
| Fresh-first policy | All stock/default paths clear/fresh; refusal preserves state and stops safely; compact only deliberate opt-in; explicit choice retained appropriately |
| Background work | Persistent servers not waited for indefinitely; finite/long jobs, workflow/agent result and unknown dependencies handled per proven survival; no duplicate services |
| Handoff recovery | UI/commands/state agree; /cr handoff and /cr fresh recover safely; no deadlock with Cold Resume; continuation once; no premature work in old context |
| Keep Warm | Existing behavior preserved, no scheduling/fork/effort/policy changes, no extra refreshes; existing idle and TTL semantics and watcher behavior preserved |
| Cold Resume | Cold warnings where supported, model/cache switch checks, Desktop/macOS paths, Continue/Start Fresh/Cancel/explicit Compact correctly and at most once; no lost prompt or run state |
| Run continuity | Objective/milestones/evidence, decisions, budget, watchers, queue and checkpoint restore across many simulated handoffs; stale evidence clearly marked, not falsified |
| Agents | Spawn/list race, workflow/nested agents, reload and omission, correct Message/Stop/Resume targets, honest progress/context data, no zombie agents, report/compaction handling |
| Permissions | Default native behavior, optional Ask/Deny overlay, no native bypass, no organization or model safeguard interference |
| Extensions | Skills/MCP/plugins/tool visibility, native scopes, deferred vs loaded, pins/packs, managed restrictions, auth flow, pending/effective state, cache-change decisions, failed application, per-agent policies |
| Security | Off means no scans/workers, safe bounded regex, masked logs, severity/actions, exceptions, unsupported hooks, no native permissions bypass, no raw secret persistence, coexistence, pre-release scan opt-in |
| Runtime | Actual owned process/port correlation, reused PID, unrelated process, local/remote distinction, task stop and log controls, duplicate server detection, bounded sampling |
| Supervisor | Local-only produces no new model calls; optional calls bounded/deduplicated, no automatic escalation or full-context requests, no runaway nudges, budget persists across handoff |
| UI | Real Dashboard, all routes, charts with actual/unknown data, narrow/expanded layout, keyboard/controls, light/dark, reduced motion, live updates, wheel/trackpad/scrollbar stability and HUD |
| Operations | Queue once, Watcher wake once, stale watcher no destructive transition, blocking decisions/native permissions, budget pause at safe boundary, notification deduplication |
| Performance | Disabled modules do not run; bounded history, no unnecessary polling, no expensive loops, unload cleanup, multiple sessions, actual measured overhead |

### 13.3 Integrated scenario (primarily simulated)

Build a deterministic multi-context scenario with a synthetic large context, persistent preview server, finite validation job, simulated multi-hour job, two agents/workflow, queued task, blocking and nonblocking decisions, watcher, verified milestone whose evidence changes, pending extension pack, cache-change confirmation, optional security finding, clear refusal/recovery, stale old context measurement, native model/window discontinuity, reload and fresh continuation. Continue across at least three synthetic contexts. Prove exactly-once handling, correct run state, real readiness logic, no unintended compaction, no duplicate job, no fake cache claims, no uncontrolled model calls and no lost evidence. Supplement only with the smallest real smoke tests needed for host-specific contracts. Test all significant feature paths separately; do not use this one scenario as an excuse to burn a large context.

### 13.4 Actual Desktop UI testing

Request computer control from the owner if available and permitted, since mod changes may require a new conversation or plugin reload. Open a separate disposable Claude Code chat/project running the development build. Never clear, manipulate or stop the owner's existing conversations or services. Verify actual renderer, tabs/menu, expanded/narrow panes, Dashboard, HUD, scrolling, live redraw, focus, dropdowns, settings, profile preview, warning dialogs, agents, local service/port discovery and module toggles. Capture screenshots, inspect and iterate visually. Use a local mock data harness for charts/edge states and keep it clearly separate from real telemetry. Test CLI independently. If computer control or macOS/Linux/Desktop is unavailable, do not claim real verification; record what remains untested and what evidence is needed.

## 14. Development sequence and deliverables

Work in dependency order; use persistent project milestones and handoff notes so development itself can continue cleanly across contexts. No need to wait for the owner after every ordinary step; stop only for genuine blockers, permissions, material paid testing or irreversible release actions. Use efficient autonomous work; avoid unnecessary parallel agents and duplicate research.

1. **Foundation:** inspect baseline and APIs, capability matrix, tests, native-effort correction, fresh-first defaults, module architecture and cache-change guard, read-only native telemetry and lifecycle prototype (leave Keep Warm untouched).
2. **Design system and shell:** new information architecture, dashboard, HUD, responsive UI, navigation, search/settings, scroll bug investigation and initial real Desktop checks.
3. **Run, runtime and context:** checkpoints/recovery, native lifecycle integration where proven, processes/ports/resources, Activity redesign, telemetry history and Context Intelligence.
4. **Extensions and agents:** inventory, native mutations, capability packs, staged changes, smart deterministic selection, individual tool control, agent center/policies and report/workflow support.
5. **Security:** selective licensed reuse, lightweight local detection, optional module, policy/rules/findings/scans and performance/privacy verification.
6. **Orchestration and intelligence:** event watchers, native notifications, optional bounded supervisor, deduplication, checkpoint and cross-feature integration.
7. **QA and release readiness:** complete regression matrix, integrated synthetic chaos test, targeted real host/UI checks, performance measurements, migrations, compatibility and plugin validation. Address actual defects; do not rewrite proven systems for aesthetics.

Update the relevant README, DESIGN, ARCHITECTURE, ORCHESTRATION, CONFIGURATION, TROUBLESHOOTING, CHANGELOG, release notes and dedicated module documentation. Add a concise capability/surface matrix, migration notes, upstream security attribution, documented privacy/coverage, limitations, module settings, native vs fallback transition behavior, no-compaction defaults and auxiliary intelligence accounting. Keep `CLAUDE.md` for durable rules rather than progress logs; maintain `NEXT_SESSION_PROMPT.md` and a development ledger when handing off.

## 15. Final report and release gate

Report each scope item as implemented, partially supported, deferred due to verified host limitation, or not implemented; do not silently drop items. Include links/paths, commits, rationale, actual tests and results, known gaps, and migration behavior. For each important feature distinguish unit/mock/replay, real CLI, real Desktop, and unverified. Include screenshots from real available surfaces and performance results, Security disabled overhead, context/agent/task lifecycle evidence, cache warning and new optional model-call accounting. Specifically confirm that Frontier Max no longer changes native effort, compact fallback is off by default, fresh transitions do not loop, and Keep Warm's working behavior has not been changed. Report if any change would require owner approval to finish.

Use the existing repository directly for development as authorized. Do not create a fork, tag, publish, submit to the plugin directory, or announce release without approval. A passing test suite alone is not a release decision.

**Definition of done:** Sentinel 2.0 is an intuitive, reliable, modular, low-overhead runtime control plane that preserves the working strengths of 1.8, gives the user direct control over models, effort, capabilities, security and processes, and enables long autonomous runs without unnecessary model requests or compaction. It must earn trust through actual evidence, not through expensive verification loops or feature claims unsupported by Claude Code.
