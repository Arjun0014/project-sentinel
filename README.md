
# Project Sentinel
https://github.com/user-attachments/assets/9f3d3613-bb56-40e0-bd39-2a9e17b06d9b


Mission control for long Claude Code runs: context, run progress and the prompt cache at a
glance, Autopilot handoffs before the context fills up, guardrails, and a calm view of what Claude
did. For the terminal CLI and for local sessions in Claude Desktop's Code tab.

Project Sentinel was called **Control Room** until 1.4.0; its panel still is, and `/cr` still
opens it. An existing install moves over by itself (see [Coming from Control Room](#coming-from-control-room)).

[![Check](https://github.com/Arjun0014/project-sentinel/actions/workflows/check.yml/badge.svg)](https://github.com/Arjun0014/project-sentinel/actions/workflows/check.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
![Claude Code 2.1.289 or newer](https://img.shields.io/badge/Claude%20Code-%E2%89%A5%202.1.289-d97757)

<p align="center">
  <img src="docs/images/desktop-dashboard.webp" width="860" alt="The panel's Dashboard on Claude Desktop at full width: dark glass lit in each section's color. The eight sections in a column with an icon each; across the top the run, Moving the bounds check out, step 2 of 6, its milestones as a bar, the buttons Queue work, Hand off, Set a watcher and Budget, and the context as a dial, 41% with the handoff point marked at 70%; under it four tiles, the prompt cache rebuilt, the five-hour usage, the processor and the memory; then what is open now, the automation and the access, each with its state; last the run so far, its five contexts as bars against the handoff point, with the pointer on the third: Session 3, handed off, two hours, filled to 861k of 1M tokens, 9 turns, $32.00">
  <br><sub>The Dashboard on Claude Desktop, over made-up data. <a href="#in-claude-desktop">More of it, and how the pictures were made.</a></sub>
</p>

One plugin gives you:

- a calm **status bar** above the prompt, a mission HUD: what the run is doing or waiting for,
  in words, and only what needs a look; below it the run's instruments (work, context, the prompt
  cache, the plan's five-hour usage), each its own shape; above it, while subagents run, one line per
  agent
- the **Control Room** panel, docked beside the conversation
- **Autopilot** (Context Autopilot): Claude writes handoff notes, the context is cleared, and Claude
  carries on in a fresh one, before this one fills up; then Project Sentinel checks what the handoff
  left and what the fresh context picked up
- **Cache Guardian**: the prompt cache in view, why each rebuild happened and how to avoid the
  next, model switches confirmed before they throw a large cache away, and *Keep warm*, which
  holds the cache while you are away
- a **Dashboard** that says it all on one page, down to the run's contexts as bars: rest the pointer on one (on Claude Desktop) for when
  it ran, how full it got, its turns and cost
- **run progress** that survives those handoffs, with **evidence** for each verified milestone (it
  says when a later change made a verification stale), and an **Activity** view that leads with what
  needs a look and tells what happened in the run, kept across contexts
- **Analytics & History**: costly cache rebuilds explained from evidence and kept until you have seen
  to them, and what each context, run and project used, on this machine only
- **Extensions**: the skills, MCP servers and tools Claude has in this project, with what they cost
  and how often they are used; hide, pin or hold them, one by one or as a **capability pack**
- **Security**, off until you turn it on: local checks for secrets, risky commands, changes to what
  steers Claude and orders hidden in what it reads; told, asked, masked or refused, as you choose
- **Operations**, the run over time: work you queue for Claude for later, decisions Claude leaves
  for you instead of stopping, **watchers** that park the run until a time or an event (a file, a
  port, a task, the usage window) and then wake it, a **Cold Resume Guard** that asks before a large conversation whose cache has lapsed is
  re-read, the agents actually running, and an optional run budget
- **answer styles**: brief, Simplified Technical English, mission-control status calls, or a quest
  log with XP for verified progress
- policies for finishing the job, subagents and their models, machine load and risky actions,
  with **profiles** that set everything at once. A fresh install starts opinionated (Autopilot at 70%,
  Frontier Max's policy, permissions left to Claude Code) and says so once; an existing install
  keeps what it had. The main conversation's model and effort are never changed
- **Kit**, if you like: a small Claude-orange creature above the status bar that shows what Claude
  is doing, and answers a click

> **Version 2.1.1** ([what is new](CHANGELOG.md#211---2026-12-19) · [what was checked, and how](#compatibility)). Project Sentinel
> is built on Claude Code's function-hooks plugin API ("mods"), which is still early access and may change between
> Claude Code releases. It is verified on Claude Code **2.1.289** (the minimum) to **2.1.353** on Windows 11, and in CI on
> Linux and macOS. See [Compatibility](#compatibility).

<p align="center">
  <img src="docs/images/cli-status-bar.png" alt="The status bar in a 150-column terminal, mid-turn. Kit, a small orange creature, works on the bar's top edge. The headline reads Adding orbitalPeriod, step 3 of 4, with a red Lint failing chip and the Control Room button on the right. Below: WORK, a track of four milestones with two done and the third under way, 2/4; CONTEXT, a green bar at 47% with an orange notch, hands off at 70%; CACHE rebuilt 446k in amber after a model switch">
</p>

---

## Contents

- [Screenshots](#screenshots)
- [Features](#features)
- [Requirements](#requirements)
- [Install](#install)
- [Using Project Sentinel](#using-project-sentinel)
- [Profiles](#profiles)
- [How the systems interact](#how-the-systems-interact)
- [Security and privacy](#security-and-privacy)
- [Compatibility](#compatibility)
- [Limitations](#limitations)
- [Development](#development)
- [License](#license)

Further reading: [Configuration](docs/CONFIGURATION.md) ·
[Troubleshooting](docs/TROUBLESHOOTING.md) · [Design](docs/DESIGN.md) ·
[Architecture](docs/ARCHITECTURE.md) · [Security](SECURITY.md) · [Changelog](CHANGELOG.md) ·
[Contributing](CONTRIBUTING.md)

## Screenshots

### In Claude Desktop

<p align="center">
  <img src="docs/images/desktop-status-bar.webp" width="836" alt="The status bar on Claude Desktop three times. Lit blue while Claude runs the regression tests, step 3 of 10: the work as a bar of ten pieces, the context as a small dial at 24%, the cache as a whole ring, warm, the processor and the memory as two bars, the five-hour usage as a ring at 36%. With two agents above it, a line each with what it does. Lit violet while a watcher has the run sleep, with a question above it: Frontier Max is not applied yet, the next request would send the 240k cached tokens again; At the next fresh context, Apply now, Cancel">
  <br><img src="docs/images/desktop-status-bar-light.webp" width="836" alt="The same status bar under the app's light theme">
</p>

<table>
  <tr>
    <td width="50%" valign="top"><img src="docs/images/desktop-mission.webp" alt="Run, Mission in a docked pane: the objective over the milestones as a bar, the milestones as a path with the one under way lit, one waiting and one blocked, the checks passing after two failures, the quest at level 1"></td>
    <td width="50%" valign="top"><img src="docs/images/desktop-autopilot.webp" alt="Context, Autopilot during a handoff: the context as a dial at 41%, Handoff requested, and its three stages, Finish the step done, Write the notes under way, Start fresh to come; below, when it hands off, at 70% of the window, and what follows"></td>
  </tr>
  <tr>
    <td><b>Run → Mission</b>: where the work stands, and what holds it.</td>
    <td><b>Context → Autopilot</b>: the handoff in its three stages, and when the next one comes.</td>
  </tr>
  <tr>
    <td width="50%" valign="top"><img src="docs/images/desktop-cache.webp" alt="Context, Cache: warm, an hour left as a ring, 412k tokens cached, a third of what was sent read from it, three requests; Keep warm, off; one rebuild because the model changed; the protections and the Cold Resume Guard"></td>
    <td width="50%" valign="top"><img src="docs/images/desktop-analytics.webp" alt="Context, Analytics for the project over 30 days: cost, the share read from the cache, rebuilds, contexts, requests, milestones, checks and agents in numbers; an 844k-token cache rebuild opened, with what is suspected, what is ruled out and what cannot be seen from here"></td>
  </tr>
  <tr>
    <td><b>Context → Cache</b>: how long it stays warm, and why it was rebuilt.</td>
    <td><b>Context → Analytics</b>: what the runs used, and a costly rebuild explained from its evidence.</td>
  </tr>
  <tr>
    <td width="50%" valign="top"><img src="docs/images/desktop-operations.webp" alt="Run, Operations: a change that would rewrite the prompt cache asks first, At the next fresh context, Apply now or Cancel; a decision Claude left, Postgres or SQLite for the cache store, with its options and a field for other words; two items of work queued for after the handoff"></td>
    <td width="50%" valign="top"><img src="docs/images/desktop-agents.webp" alt="Agents, Now: Claude and two agents running, each on a card with what it does now, its own plan as a bar, Message, Stop and Details; below, one that finished with its answer and Resume"></td>
  </tr>
  <tr>
    <td><b>Run → Operations</b>: work for later, decisions left for you, watchers, the budget.</td>
    <td><b>Agents → Now</b>: each with its own plan, and the ways to step in.</td>
  </tr>
  <tr>
    <td width="50%" valign="top"><img src="docs/images/desktop-activity.webp" alt="Runtime, Activity: changed 3 files, ran tests three times, passing after a fix; the turn as a strip of look, change, run and failed; what happened in the run as a path, entry by entry; the changed files with their size"></td>
    <td width="50%" valign="top"><img src="docs/images/desktop-packs.webp" alt="Extensions, Packs: Everything, Minimal coding, Frontend, Game development, Research, Release / QA; Minimal coding opened with the four changes it would make, two servers off and two skills manual, and Use Minimal coding"></td>
  </tr>
  <tr>
    <td><b>Runtime → Activity</b>: where the time went, and what happened in the run.</td>
    <td><b>Extensions → Packs</b>: what a pack would change, before it does.</td>
  </tr>
  <tr>
    <td width="50%" valign="top"><img src="docs/images/desktop-security.webp" alt="Security, Overview, on: four open findings counted by weight, the gravest a GitHub token shown as ghp_ and dots, with See the findings and Mark all as seen; what happens to each kind"></td>
    <td width="50%" valign="top"><img src="docs/images/desktop-modules.webp" alt="Settings, Modules: Analytics and History, Security, Services and Ports, Machine readings, Run supervision, Small model checks, Watchers, Decision Inbox, Notifications and Kit, each with a switch and what it costs"></td>
  </tr>
  <tr>
    <td><b>Security</b>, once you turn it on: the value is kept masked.</td>
    <td><b>Settings → Modules</b>: every optional part, what it costs, and its switch.</td>
  </tr>
</table>

<sub>Made-up data, drawn by Claude Desktop's own pane code and styles outside the app
([tools/desktop-wire](tools/desktop-wire/README.md)): not photographs of the app's window. This look needs Claude Code
2.1.337 or newer, follows the app's light or dark theme and never sets one; older versions and VS Code get a plainer one.
Shown in Sentinel Glass; since 2.1.1 the default is Obsidian Glass, and Settings → Display → *Theme* draws the same pages in
all five finishes.</sub>

### In the terminal

<table>
  <tr>
    <td width="50%"><img src="docs/images/cli-dashboard.png" alt="Dashboard in the terminal: run 1, session 1 with all four milestones done on a track, what changed and how the checks went; one open item, Lint failing; vital signs with the context at 51% of a million tokens, its handoff point at 70%, the cache rebuilt, CPU and memory; buttons to hand off, queue work, set a watcher or a budget"></td>
    <td width="50%"><img src="docs/images/cli-activity.png" alt="Runtime, Activity: the turn as a strip colored by look, change, run and failed, five counted lines, Attention with a missing lint script unresolved and a test failure recovered, then What happened, entry by entry, each with the milestone it was for"></td>
  </tr>
  <tr>
    <td>Dashboard: what Claude is doing, what needs you, how much is left.</td>
    <td>Runtime → Activity: where the turn's time went, what failed and whether it was fixed, and what happened in the run.</td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/images/cli-autopilot.png" alt="Context, Autopilot while a written handoff waits: the notes are written, it waits for Render the preview frames and goes on by itself at 20:07 at the latest; the preview server on port 5199 keeps running and is not waited for; buttons Hand off now, Stop and hand off, Keep waiting, Call off"></td>
    <td width="50%"><img src="docs/images/cli-handoff.png" alt="Run, Handoffs after it: what the old context left, six of six, with one background task finished and its result in the notes; what session 2 picked up: the notes read, the run state restored, the milestone under way, the docs; the preview server left running. Below, Ready to resume"></td>
  </tr>
  <tr>
    <td>A handoff that waits for a render and not for a server, with the ways out.</td>
    <td>Run → Handoffs: what one context left and what the next one picked up, counted from its tool calls.</td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/images/cli-analytics.png" alt="Context, Analytics: five incidents of this run, all seen, and one opened: a 21k-token cache rebuild whose cause is not observable from here. Ruled out: the model, the effort, the system prompt and tools, the beta flags and the cache lifetime and markers stayed the same; the earlier conversation was sent exactly as before. Not observable: why the API held no entry. Around it: the message and the background task before it"></td>
    <td width="50%"><img src="docs/images/cli-cache.png" alt="Context, Cache: warm, 506k tokens cached over 9 requests, 86% read from the cache, the switches for Keep warm, the model-switch question and stable policies. Cache health: one rebuild, Model changed, full, 446k sent again, from opus-5-5 to sonnet-5-5, with what would have avoided it and a link to the evidence. Below, the Cold Resume Guard"></td>
  </tr>
  <tr>
    <td>Context → Analytics: a cache rebuild from its evidence: what is known, what is ruled out, what cannot be seen.</td>
    <td>Context → Cache: what it holds, what protects it, and why it was rebuilt.</td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/images/cli-processes.png" alt="Runtime, Processes: two background tasks. Render the preview frames, which a handoff waits up to 20 minutes for; Preview server on port 5199 with its address and 50 MB, which keeps running across a handoff; Output, Copy address and Stop"></td>
    <td width="50%"><img src="docs/images/cli-packs.png" alt="Extensions, Packs: what the Minimal coding pack would change, thirteen skills from Auto to Manual, with a button to use it; below, the packs Everything, Minimal coding, Frontend and more"></td>
  </tr>
  <tr>
    <td>Runtime → Processes: what runs in the background and what a handoff does with it.</td>
    <td>Extensions → Packs: what a pack would change, before it does.</td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/images/cli-security.png" alt="Security, Overview, switched on: one critical finding, a GitHub token shown as ghp_ and dots with its length, told to you; buttons See the findings and Mark all as seen; below, what happens for each kind of finding"></td>
    <td width="50%"><img src="docs/images/cli-operations.png" alt="Run, Operations: no decisions waiting; the Mission Queue with one item that goes into watcher W-1's fresh wake at 21:48; below, the watcher for the S-002 result, in two hours"></td>
  </tr>
  <tr>
    <td>Security, once you turn it on: the value is kept masked.</td>
    <td>Run → Operations: work queued for the fresh context a watcher will start.</td>
  </tr>
</table>

<p align="center">
  <img src="docs/images/cli-status-bar-done.png" alt="The status bar after the turn: All 4 milestones done, Changed 4 files, Ran tests 3 times, passing after a fix, lint once, failing; a red Lint failing chip and the Control Room button; below, WORK 4/4, CONTEXT at 51% with the handoff notch, CACHE rebuilt 446k"><br>
  <img src="docs/images/cli-status-bar-sleeping.png" alt="The status bar while a watcher parks the run: Kit asleep with zZ above it; the headline reads Sleeping until 21:48, S-002 result, fresh wake, no keep-alive; a red GitHub token chip; WATCHER 2h on the right">
</p>

<sub>The 2.0 build in a 150-column Windows console (Claude Code 2.1.348), with the panel docked beside the
conversation, captured 16 December 2026. No model wrote any of it: the first turn is played by the
[demo driver](tools/demo/README.md) and the rest is answered by a stand-in for the API on the same
machine (`tools/stub-api`). Claude Code ran every tool call, the two background tasks, the handoff and
the `/clear` for real. The token counts are scripted, the stand-in never reports a cache read (so
each of its requests counts as a rebuild), and the token Security found is made up.</sub>

## Features

| System | What it does | Default |
| --- | --- | --- |
| **Status bar** | A mission HUD above the prompt. The headline says what the run is doing in words, with a mark for its state: working, thinking, running a check, waiting for you, waiting for a result that comes by itself (a background job, a scheduled wake-up), blocked, handing off, done. On its right, only what needs a look (a failing check, issues, a busy machine, agents), then the Control Room button. Below, the instruments, each its own shape: Work (a track of milestones), Context (a bar with Autopilot's handoff notch), Cache (a clock face, only while it matters) and **5H**, the plan's five-hour usage as Claude Code reports it (a thin bar, the percentage, the time to the window's reset). A handoff that needs you takes a line of its own above, with its buttons, and while subagents run the **agent band** sits above everything: a line per agent saying what it is doing, opening the Agents section. On Desktop the readings sit in a grid of cells and always keep their places. | On |
| **Control Room panel** | Eight sections: Dashboard, Run, Context, Agents, Runtime, Security, Extensions, Settings. A wide panel sets them in a column beside the page and the page's cards in two columns; a narrow one sets them above it. A section with several views has a second level that never looks like a setting: `Run ›  [ Mission ]  Operations  Handoffs`. A section with something waiting says how much (`Context 1`), and Settings finds any setting by name. Color means something: green verified, amber waiting for you or worth a look, red a failure or a blocker, blue what is current or under way, gray the rest. In the terminal: switches, segmented choices, choices that open in place, and − / + steppers. Every control works with a click or with Tab and Enter, and there are no popups to get stuck in. On Claude Desktop the panel has a look of its own: glass in each section's color, dials and rings, and routine explanations behind an ⓘ that opens on hover or by a press. Settings → Display → *Theme* offers four other finishes for it (Obsidian Glass, Frosted Glass, Graphite, Dark Frosted Glass): colors and light only, the same pages. | `/cr` opens it |
| **Autopilot** (Context Autopilot) | At a threshold (a % of the window, or tokens), Claude finishes the step it is on. Then it runs a handoff: it records the run's milestones, updates the project's docs, keeps CLAUDE.md for durable instructions only, runs a minimal validation and writes `NEXT_SESSION_PROMPT.md` in its own words. Project Sentinel then checks that the notes were written for this handoff (wherever they landed: the project root, the working directory or a Desktop worktree, the repository root, or where Claude's editing tool wrote them; proven by Claude's own write, a change since the handoff began, or the time), runs `/clear`, seeds the fresh context with the run's milestones and objective, and Claude continues on its own. The prompts name the exact path. Every step moves on when its turn starts or ends, never on a timer. A handoff turn that ends while finite background work it started still runs (a render, a test run) waits for that work as Claude Code reports it (20 minutes at most by default), takes its result into the notes, then clears and continues by itself; a server or watcher is never waited for, and work left running is handed to the fresh context, which is told what still runs and since which session. Such work stays a dependency of the run, across any number of handoffs, until Claude Code reports its end, and never holds a later handoff. A fresh context that starts close to the threshold gets room to work before it may hand off again. Each context is measured on its own: a new context's size is unknown until Claude Code reports it, and the old context's figure never carries over. After three handoffs into fresh contexts within 30 minutes the next one, or a fresh context at its handoff point within two turns without growing, is refused (*Handoff loop prevented*: Recheck, Continue here, Start fresh, Pause Autopilot). A window that shrinks under a model switch (a 1M model reported as 200k) while the context already holds more than the new handoff point holds the handoff (*Model window changed unexpectedly*) until you take Claude Code's limit, switch back, start fresh or pause Autopilot; Project Sentinel never forces a window Claude Code does not report. Compaction is a choice, or the fallback when clearing is refused (in Desktop and other SDK sessions it runs as `/compact`). A reload of the plugin mid-handoff carries the handoff on; it never starts a second one. A reload during Project Sentinel's own `/clear` lets the next load adopt the run and give the fresh context its continuation once. | On, at 70% (Classic: Off) |
| **Handoff Supervisor** | Looks at a handoff under way every 30 seconds, with no model call and nothing added to the transcript: how long its step has stood and what holds it (finite work worth waiting for, work that outlasted its wait, a server beside it, a question open to you, a step whose event never came), the notes' state, the wait's deadline and what it does next. It shows in Context and on the line above the status bar with the ways out: *Hand off now* (leave the work running for the fresh context), *Stop & hand off*, *Keep waiting*, *Call off*; the same as `/cr handoff now\|stop\|wait\|cancel`, and typing "handoff now" or "don't wait for the server" works too. Only a task nothing recognises is asked about, once, by a small isolated classifier (its command and description only). | With Autopilot |
| **Handoff Health and Continuity** | After each handoff, Run → Handoffs → *Last handoff* shows what it left for the fresh context (run state saved, the milestone under way, the notes, docs updated, validation recorded, whether the verified milestones' evidence is current, what it left running) and, once the fresh context's first turn ends, what it picked up (notes read, run state restored, milestone picked up, docs read, work resumed). Counted from tool calls, never from what Claude says. | With Autopilot |
| **Run progress** | The run's objective and milestones, done of total, counted from Claude's own task list and carried across handoffs, so the work meter keeps climbing while the context meter starts over. A milestone may also be *verifying* (with its evidence) or *blocked* (with what it waits for). Where Claude Code offers no task list (its task tools are off by default in 2.1.29x), Project Sentinel gives Claude a small `milestones` tool to keep one. Open milestones of an earlier context are carried until a later list names them (a reworded title is matched), Claude marks them `dropped`, or new work begins. | On |
| **Milestone evidence** | When a milestone is completed, what it stood on is kept: the checks green during its work, the files its work changed (and outputs Claude names) with Git's blob id of each, and HEAD. Never the whole repository. Later, a changed file makes that verification *stale* (never "wrong"), with what changed and which checks to rerun, in Run progress, Attention, Last handoff and Ready to resume; Claude is told at a handoff and in the fresh context. A later milestone changing the same file is quiet while under way and re-verifies it when its checks pass; a change made outside Claude's tools clears once the checks pass again, or when you accept it (`/cr evidence accept`). | On |
| **Cache Guardian** | The main conversation's prompt cache, from the token counts Claude Code reports for each request: how much is cached, how long it stays warm (the cache's lifetime is learned), the share read from the cache, and why each rebuild happened (a model or effort switch, changed policies, a new tool, compaction, idling past the lifetime), with what would avoid the next. Project Sentinel never switches the main conversation's model: a prompt cache belongs to one model. A switch you make that would re-send 100k+ warm tokens is confirmed first: a `/model` or picker switch in Claude Code's own dialog; a switch from Desktop's model picker, Remote Control or an IDE, which comes with no such dialog, at your next message (*Model switch*: *Switch back*, which runs Claude Code's `/model` and then sends the message; *Send anyway*; *Start fresh*, when the resume state is healthy; *Cancel*, which puts the message back in the prompt box). An effort change is seen at the request it goes with (Claude Code reports none before): Claude Code documents that Fable 5.1 and later, Opus 5.5, Sonnet 5.5 and Haiku 5.5 keep their cache across effort levels, other models likely rebuild, and a rebuild seen on this machine is learned; a large rebuild nobody confirmed is said in a toast. Thinking settings are traced only, never guessed. While the cache is warm, setting changes reach Claude as notes instead of rewriting the cached system prompt. | On |
| **Incidents** | A cache rebuild of 20k tokens or more is explained from what this machine recorded of it: Claude Code's own comparison of the two requests, whether the sign-in was just replaced, the tools just loaded. The verdict says what is confirmed, what is only suspected, what was ruled out and what cannot be known from here. It is kept across `/clear`, handoffs, reloads and restarts, shown on the status bar and the Dashboard, until you mark it as seen; so are a handoff that stopped, a prevented loop and a critical security finding. | On |
| **Analytics & History** | Context → Analytics: counts per context, run, project and for all time (tokens read and written, rebuilds, cost, handoffs, milestones, checks, agents, what Project Sentinel itself cost), with charts and filters. A context's first request is never called a rebuild. What was never recorded is said to be unavailable. Retention you set, an export, a deletion that asks first. Local only: no prompt text. | On |
| **Cache Change Guard** | A setting that would rewrite a large warm prompt cache asks once: at the next fresh context (it costs nothing there), now, or not at all. A profile is one change. What restricts Claude is never held back. | On |
| **Keep warm** | Refreshes the prompt cache shortly before it lapses while you are away, by re-sending the last request once (the transcript never sees it), for up to an idle limit you set. Each refresh costs tokens, mostly cheap cache reads. The refreshes are then checked against the conversation's own next request: *VERIFIED* when it read the cache after an expiry they replaced, *FAILED* (and Keep warm pauses) when it rebuilt with nothing changed. A refresh Claude Code had to retry through a network blip, answered only after the expiry, is not counted against it. `/cr cache` lists them. Two clocks, never mixed: the cache's lifetime, renewed by each request or refresh that reads it, and the idle limit, counted from the end of the last turn, which a refresh never resets. While Claude works, Context → Cache reads *Ready* (the countdown has not started); while you are idle, how long you have been idle, how much Keep warm has left, when it started and stops, the next refresh and when the cache expires without one, the cache's lifetime and where it came from, and the refreshes so far. On a 5-minute cache the limit in force is 45 minutes at most (past that, refreshing costs more than rebuilding), and a watcher can hold the cache past the limit until it wakes; either is shown beside the limit you asked for, with why. Readings only, never estimates. | Off |
| **Mission Queue** | Work you give Claude for later without interrupting it: from Run → Operations (*Add work for later*, with when it goes) or `/cr queue <text>`. Each item goes only at a boundary: the next safe one (the milestone under way completes or the turn ends), after this turn, after the current milestone, or into the next fresh context. Never into a turn's reasoning: an item due mid-turn goes with the next batch of tool results, otherwise as a prompt of its own when the turn ends. Edit, reorder, deliver now or delete; kept with the run across `/clear`, handoffs, reloads and resumed sessions, delivered once. | On |
| **Decision Inbox** | Claude is offered one tool, `decision_request`, for a choice that is yours and need not stop the work (which approach, whether to delete generated files, whether to publish once CI passes). It waits in Run → Operations → *Needs review* with its options and a field for your own words; `/cr decisions` lists them, `/cr decide D-2` asks in Claude Code's own dialog. The answer reaches Claude with its next tool results while it works, as a prompt of its own when the run waits on it, else with your next message. Claude Code's permission prompts and confirmations are never deferred here. | On |
| **Watchers** | Park the run until a time or an event, then wake Claude to check: `/cr watch in 2h S-002 result` (`at 14:00`, `tomorrow at 9am`; an ambiguous `at 2:30` is asked, never guessed), or `/cr watch when file dist/app.zip` (there, and no longer growing), `when port 3000`, `when task b7`, `when usage resets`, each with a latest time (`within 3h`, `by 18:00`). *Keep warm* holds the conversation's cache to the wake, *Fresh* spends nothing and wakes in a fresh context from the handoff notes, *Smart* chooses and says why. Events are looked for a few times a minute at most, and only while the run is parked. A watcher wakes the run once, and never clears a run that moved since it was armed: it says *Watcher due* and offers Check now, Reschedule or Dismiss. | None armed |
| **Cold Resume Guard** | Before a message is sent into a large context (100k tokens by default) whose prompt cache has surely lapsed, Claude Code's own dialog asks first: *Continue full session*, *Start fresh from resume state* (only when Context → *Ready to resume* is ready), *Compact first* (it reads the context once more, then sends the message into the compacted one), or *Cancel* (the message comes back to the prompt box). It says why the cache lapsed and how many tokens would be reprocessed; a price only as Claude Code's own estimate for the model, as a floor (*at least ~$0.46*). It uses the cache lifetime Claude Code is configured for, and counts Claude Code's own requests while you are away (its away summary) as keeping the cache warm. The message goes once: the copy Claude Code puts back in the prompt box is cleared. Only messages a person sends are guarded, never a task notification, a scheduled trigger or a peer's message; the debug log says for every message why it did or did not ask. A lapsed cache on a model you switched to is asked about once, as a cold resume that says the model changed too. | On |
| **Agents** | the Agents section, while agents run or ran lately: each agent under its parent (a workflow's under its run), with its type, model and effort, status, time, what it is doing now (its latest call), its calls, its own plan as a track when it keeps one (never a made-up percent), its own compactions (how many, when, the size left), and its result or failure. An agent shows from its spawn, before Claude Code lists it; one whose spawn was not seen (begun before a reload) from Claude Code's SubagentStart, and an end not otherwise seen from its SubagentStop; workflow agents, which Claude Code never lists, show from their own loop. *Stop* and *Message* are Claude Code's own `TaskStop` and `SendMessage`, offered only for agents that take them; *Resume* sends your message to a subagent this session saw finish, and Claude Code resumes it from its transcript (never a workflow's agent, a fork or a teammate). Each subagent has its own context and compacts it itself; Claude Code reports no context usage per agent, so none is shown. *No subagents in this context* is said only when nothing at all was seen. The agent band above the status bar shows the same at a glance, each agent with its model. | Always |
| **Plan usage** (5H) | The plan's five-hour window as Claude Code reports it (`$.session.usage().rateLimits`): `5H 63% · 2h14m` on the status bar, amber from 80%, `limit` in red at 100% or when a request is refused on the rate limit, `reset · new window` once the window resets until a response reads the new one, `—` before the first reading; nothing on an account with no five-hour window. Context → Now spells out the five-hour and seven-day windows. Never estimated. | On |
| **Run Budget** | Optional limits on the run's cost (as Claude Code reports it), wall-clock time and handoffs. Said once at 80%; at a limit: notify only, ask before Project Sentinel starts more work by itself, or have Claude finish the milestone and pause. Nothing stops a tool call or a turn under way. | Off |
| **Run checkpoints** | Run → Handoffs: how the run stood at each handoff, clear and verified milestone, or when you ask. Opened, one says what differs now; *Continue from here* puts a prompt in the box. It is a record: no file is copied or put back. | On |
| **Run supervision** | Four rules over what already happened: a command failing the same way again and again, one asked for the same answer over and over, a milestone with no word for 45 minutes, a milestone finished over changed code with no check since. Claude is told once, with its next tool results, and the journal keeps it. No turn is started and no model asked. | On |
| **Notifications** | A system notification when the run needs you while you are away: a decision that blocks it, a handoff that waits, a budget reached, a critical finding, a watcher that could not wake it; if you want, the run finished and the plan's limit. Held for a moment, not sent if settled by then, with quiet hours. Needs Claude Code 2.1.295. | On |
| **Activity** | Runtime → Activity: what happened in the run, grouped by rules and kept across contexts (work, checks, troubles, agents, handoffs), by kind, agent and milestone; then this turn's time (a strip colored by reading, editing, running and checking), what needs a look (failures nothing has fixed, with the line of output that says why), and every changed file with its diff. The tool log has every call, and a search. What looks like a credential is masked wherever it is shown. | On |
| **Processes and Services** | Runtime: Claude's background work across contexts with its output, and the ports its servers listen on, each with the evidence that it is the work's. A fresh context is told the addresses, so it does not start them again; a port already taken and a server running twice are said. It looks when a server starts, at a handoff and when you open the page, never by itself. | On |
| **Extensions** | Skills, MCP servers and connectors, plugins and optional tools as Claude Code lists them, with what each is used and costs. For this project: hide one, keep a skill to its name or to yourself, hold a server back, pin one. What is part of the cached prompt counts with the next fresh context unless you say now; tools that wait to be loaded are hidden or back at once. It installs nothing and signs in nowhere. | Nothing hidden |
| **Capability packs and Smart Extensions** | Sets of these for a kind of work (minimal coding, frontend, game development, research, release) or your own, with what would change shown first and one press to take it back. Smart Extensions suggests from what was used here, or, if you turn it on, hides what never was at a fresh context. Rules only. | Suggest |
| **Security** | Local checks of calls before they run, of what tools gave before Claude reads it, and of your own messages: keys and passwords, personal numbers, destructive commands, downloads run unseen, changes to what steers Claude, data sent out, orders written into pages and tools, risky code, and words, patterns, paths and domains of your own. Each kind is written down, told, asked about, masked or refused. Findings are kept masked until you have seen to them; a scan of the changed files or of what steers Claude here runs only when pressed. It is pattern matching, not a sandbox. | Off |
| **Session chain** | Follows a run across context resets: sessions, times, peak context, cost per session as Claude Code reports it, total cost, handoffs. | On |
| **Frontier Max** | Senior-engineer standards in the system prompt (investigate, finish, verify, report honestly). A policy and nothing else: the model and the reasoning effort stay yours, in Claude Code (`/model`, `/effort`), and it does not turn the lazy-exit guard on by itself. It is in the first request of a session, after a `/clear` or a compaction, and when turned on mid-session (a note while the cached system prompt is held). Settings → Behavior → Frontier Max says how it reached Claude, read from the requests themselves; `/cr diagnostics` shows it request by request (fingerprints only). | On (Classic: Off) |
| **Lazy-exit guard** (No-Lazy-Exit Guard) | Continues the turn when Claude stops before the job is done: work handed back to you, "next steps" it could have taken, unverified claims. It leaves genuinely finished work, real blockers, your decisions and optional ideas alone. It has per-turn and per-session caps and stands down during a handoff. | Off |
| **Release check** | A verification-first policy: test before calling work done, and say plainly what was not checked. | Off |
| **Answer styles** | How Claude writes its messages to you: Standard; Brief (the answer first); Plain technical (Simplified Technical English, after the writing rules of ASD-STE100); Mission control (GO, NO-GO and HOLD calls, GO only for what was verified); Quest log. Never code, files or commit messages. A Claude Code output style you chose outranks them. | Standard |
| **Quest log** | A light game layer for the Quest log style: XP only for outcomes Project Sentinel counts (milestones done, checks turning green, finished plans, verified handoffs), never for lines or tool calls, with levels, achievements and the level in the status bar. Claude is told never to state points itself. | With the style |
| **Agent Model Policy** | Which model a subagent runs on, by its kind of work: explore / search, research, planning / architecture, implementation, debugging, review / QA, security, general. Each takes the agent's own model (its definition's, or Claude's choice), the session's model, Haiku, Sonnet, Opus, or Fable (once Fable has been seen answering in the session), with overrides per agent type. The kind comes from the agent type, then the words of its description, with no model call. A model Claude names in its Agent call is kept, a fork runs on its parent's, a workflow's agents keep the script's, and a family Claude Code refused this session is not asked for again. Turned on with nothing chosen, it starts from a suggestion: explore Haiku, research Sonnet, planning Sonnet, implementation the session's model, debugging Opus, review Sonnet, security Opus, general the agent's own. Agents → Policy and `/cr models`. The main conversation's model is never switched (the model router of 1.7 is gone; its subagent choices carry over). | Off |
| **Advisor** | Claude Code's own advisor (`/advisor`): a stronger model Claude consults at key moments. Agents → Policy shows what it is set to (`advisorModel`, read back from Claude Code's settings: the setting, never what was asked) and how often it was consulted in this context, by the main conversation and by subagents. Choosing one there or with `/cr advisor` runs Claude Code's own `/advisor`, which saves it in your user settings. Claude Code does not tell plugins which models this account has, so the documented ones (Fable, Opus, Sonnet) are offered as unconfirmed until `/advisor`'s own reply names them; where Claude Code offers no `/advisor`, it reads *Not available*. It is session-wide: subagents inherit it where Claude Code pairs it with their model, and there is no advisor per subagent. Changing it keeps the cached conversation. | As Claude Code has it |
| **Subagents** | No limit, up to *N* at once, ask each time, or off. Live counts are shown. Agents → Access keeps a server, a skill or a tool from one kind of agent. | No limit |
| **Focus view** | Presentation only. Tool calls become one compact line each, results and inline diffs are hidden, and the spinner reads `Working · 27 tools · 6 files changed · tests running`. Runtime keeps every call (Tool log) and every diff (Activity). Claude still reads everything. | On |
| **Machine load** (Resource Governor) | Advisory CPU and memory ceilings (Low, Medium, High or Custom), from a lightweight machine-wide sampler. Claude is told about pressure mid-task, extra heavy jobs can be held back, and only Claude-started background jobs can be stopped. It is not an OS quota. | Off |
| **Permissions** (Permission Policy) | Default, Ask or Deny per category: package installs, network, downloads, project edits, edits outside the project, deleting files, commits, push, force push and resets, deploy and publish, and dangerous commands. *Default* leaves the action to Claude Code's own permission mode and rules (it is not "allow everything"); *Ask* always asks you first, in Claude Code's own dialogs, even in a permission mode that would not ask; *Deny* refuses. It never answers a permission prompt for you, and never loosens a deny, plan mode or your organisation's settings. Each value says what it means: *Claude Code decides*, or what Project Sentinel adds *on top of Claude Code*. *Use the Guarded set* (or the Guarded profile) adds Project Sentinel's own set: installs, downloads, edits outside the project, deletes, pushes and deploys ask; force pushes, resets and dangerous commands are denied. *All to Default* goes back. | All Default (Guarded: 2 Deny, 6 Ask) |
| **Profiles** | Normal (the fresh-install defaults), Guarded (Normal with Project Sentinel's Ask/Deny set), Frontier Max, Low Resource, Release / QA, Classic (Normal as it was before 1.7) and your own. Settings → Profiles shows exactly what changed since you applied one. | Normal |
| **Kit** (the companion) | A small Claude-orange creature in a lane above the status bar, in the terminal and on Desktop, that shows what Claude is doing: pacing while it thinks, typing while it works, reading in round glasses while it searches, watching a check, a dance with confetti at a green finish, a facepalm at a failure, a question mark when the run needs you, fanning itself on a busy processor, tending a small fire while Keep warm holds the cache (or a watcher holds it to its wake), curled up asleep while a watcher parks the run, dozing as the cache nears its expiry, carrying the notes off at a handoff and walking back in, curled up asleep when nothing happens. What it does comes in short episodes picked at random per mood, never the same twice running, and it walks to where it has not been lately, so it uses the whole status bar. A touch reacts by where it lands: a pat on the head, a boop on the nose, a tail flick, a pet on its body (a purr, a roll for a belly rub, a blush…); a few in a row make it giggle, then dizzy. It never jumps: it walks, turns and sits down. Calm by design; *Reduce motion* holds it still. | Off |
| **Git** (terminal) | The branch, how far it is ahead of or behind its upstream, and the uncommitted files, in the Dashboard and `/cr status`, from one read-only `git status` after a turn. Desktop's Git strip is the app's own; plugins cannot draw, hide or move it. | In a repository |

Cost is shown only as Claude Code reports it, and "—" means it was not reported. Progress is
milestones done of the total Claude listed. The cache's expiry, hit ratio and causes are derived
from the token counts Claude Code reports, and the panel says so. Nothing is estimated.

## Requirements

- Claude Code **2.1.289 or newer** with function-hooks plugins (mods). Check with `claude --version`.
- The terminal CLI, or Claude Desktop's Code tab for **local** sessions.
- Nothing else. Project Sentinel has no runtime dependencies and no build step, because Claude
  Code loads its TypeScript directly.

## Install

### Install it (terminal and Desktop)

Add the repository as a marketplace, then install:

```bash
claude plugin marketplace add Arjun0014/project-sentinel
```

```bash
claude plugin install project-sentinel@control-room
```

The marketplace keeps its name, `control-room`; the plugin in it is `project-sentinel`. Or do
both from inside a session (Claude Code 2.1.275 or newer):
`/plugin install project-sentinel --marketplace Arjun0014/project-sentinel`.

A local clone works too: `claude plugin marketplace add /path/to/project-sentinel`. The terminal
reads an installed folder marketplace straight from the folder, so after you pull changes, run
`/reload-plugins` in a session. Desktop's Code tab may load the copy Claude Code made when you
installed, so it needs `claude plugin update project-sentinel@control-room` after a new version,
then a new session.

### Coming from Control Room

Installed as `control-room@control-room` before 1.4.0? Update the marketplace:

```bash
claude plugin marketplace update control-room
```

The marketplace maps the old name to the new one, so the update moves your install to
`project-sentinel@control-room` (your `enabledPlugins` entry included), and the next session
loads Project Sentinel. When it first loads it reads the store it kept as Control Room once (the
one written last, where Claude Code kept more than one) and copies your settings, runs, Quest log
and what it learned about the prompt cache into its own store; the old file is left as it was.
Sessions that were open during the update keep Control Room until they restart; Project Sentinel
stands by in them, so the two never act at once. Two things changed in behaviour: the *Allow* permission
state is gone (a saved Allow reads as *Default*: in Bypass permissions mode nothing changes,
otherwise prompts it answered come back unless your Claude Code allow rules cover them), and a
click on Kit no longer opens the panel (the status bar's button does).

### Update

Each release raises the version, and Claude Code installs it when you ask:

```bash
claude plugin update project-sentinel@control-room
```

To get releases automatically, open **Marketplaces** in `/plugin`, select `control-room` and
choose **Enable auto-update**. It is off by default for marketplaces you add yourself.

### Try it for one session

```bash
claude --plugin-dir /path/to/project-sentinel/plugins/project-sentinel
```

Nothing is installed. The plugin loads from that folder for that session, and edits to it reload live.

### Claude Desktop (Code tab)

Desktop's local sessions run the same Claude Code engine and load the plugins installed above.
To load a working copy without installing it, name the folder in the `env` block of
`~/.claude/settings.json`. Claude Code reads `CLAUDE_CODE_PLUGIN_DIRS` there for sessions that
the Desktop app starts:

```json
{
  "env": { "CLAUDE_CODE_PLUGIN_DIRS": "/path/to/project-sentinel/plugins/project-sentinel" }
}
```

Use your platform's path-list separator (`;` on Windows, `:` elsewhere) for several folders.
Remote (cloud) sessions have not been tested.

### Uninstall

```bash
claude plugin uninstall project-sentinel@control-room
```

Settings and run history live in Claude Code's per-plugin store (see [Configuration](docs/CONFIGURATION.md#where-settings-live)).
Use `/cr reset confirm` first if you also want the settings cleared.

## Using Project Sentinel

### The status bar

A mission HUD above the prompt: what is happening on top, the run's instruments below. Settings
live in the panel.

```
◎ Linting · step 3 of 4                               ▲ Cache rebuilt 446k    ▲ RAM 83%    ◆ Control Room
  WORK ●━●━◎─○ 2/4    CONTEXT ▇▇▇▇▇▇▇▇▇▇▇▇▇▇▇▇▇▇█▇▇▇▇▇ 47% · hands off 80%    5H ▂▂▂▂▂▂ 63% · 2h14m
```

| Item | Meaning |
| --- | --- |
| `◎ Linting · step 3 of 4` | **The headline**: what the run is doing, with a mark for its state. While a turn runs: the milestone under way in Claude's words, else the running call, else `Thinking`; a check running or a milestone being verified is `◎`; a call past 20 seconds adds its time; `◆ Waiting for you to approve: git push` while a call set to *Ask* waits for your answer. Between turns, what the run waits for comes first: `◷ Waiting for the test run` (a background job), `◷ Waiting to check back · wakes at 06:12` (a scheduled wake-up), `⊘ Blocked: …` (something only you can give), `◆ Waiting for your answer` (Claude asked you something). `◆ Needs you · 1 decision` (a decision Claude left blocks the run), `◆ Watcher due: S-002 result` (a watcher waits for you), `◷ Sleeping until 14:00 · S-002 result` (a watcher parks the run, with whether the cache is held warm or the wake is fresh). Otherwise what the last turn did in counted words (`✓ Changed 4 files · Ran tests 3×, passing after a fix`), `✓ All 6 milestones done`, or before the first turn the run's objective (`○ Ready` without one). A handoff under way reads `↻ Writing the handoff notes`; one whose turn ended while background work still runs reads `↻ Handoff written · waiting for background work` with the task and that it runs (`Render the 16:9 master · running`), then `Handoff complete · checking the notes` and `Handoff complete · starting the fresh context`. |
| `▲ RAM 83%` | **Chips**: only what needs a look, the most pressing first. `✗ Lint failing` (a check failing, by name), `▲ 2 issues` (calls that need a look), `Kept going ×1` (the lazy-exit guard continued the turn), `▲ CPU 91%` or `▲ RAM 92%` near or over a ceiling (the terminal; Desktop has a Machine cell), `▲ Cache rebuilt 446k` for a few minutes after a costly rebuild (pressed, it opens Context → Cache; once the rebuild's incident is kept, its own chip, `▲ 446k-token cache rebuild`, says it until you have seen it), `2 agents`, `★ Lv 4` with the Quest log style. The orchestration layer's chips are buttons that open Run → Operations at their own card, the mark in its color: `▲ Review 2` (an amber mark: decisions waiting for you), `◷ Watcher 1h 42m` (a watcher armed while the run is not asleep), `● Queued 3` (queued work due when the turn ends), `▲ Cost $25.00 of $30` (the run budget near or at a limit). None shows while there is nothing to say. |
| `◆ Control Room` | Opens or closes the panel: a filled button, in Claude orange while the panel is open (`◆ Open` or `◆ Close` when the bar is narrow). |
| `WORK ●━●━◎─○ 2/4` | The run's milestones, done of total, from Claude's own task list: `●` done, `◉` under way, `◎` being verified, `◌` waiting or blocked (amber), `○` to come. It carries across handoffs, so it keeps climbing while Context starts over. |
| `CONTEXT ▇▇▇▇█▇▇ 47% · hands off 80%` | How much of the context window is in use: a solid bar, green, amber near the handoff point and red past it (with Autopilot off, against 90% of the window), and the handoff point as an orange notch. It starts over after a handoff, and a handoff under way says so beside it (`Handoff soon`, `Writing the handoff`, `Waiting for background work`, `Checking the notes`, `Starting fresh`, `Resuming`, `Waiting for you`). A new context reads `—` until Claude Code reports its size (a request made in it answered, or the size a compaction or a resumed session reports): the old context's figure never carries over. After a reload of the plugin, with no context boundary seen, the session's figure is drawn with `~` (`~47%`): provisional, and never acted on. |
| `CACHE ◕ 42m left` | Whether the prompt cache is warm, only while it can matter: when you are away, a clock face emptying as its lifetime runs out and the time left (`◕ 42m left`; `lapsed?` when it may have lapsed), amber near the expiry with no refresh coming. While Claude works its requests keep the cache warm, so the terminal leaves it out (Desktop keeps its cell: `warm · 345k`), and it never reads `lapsed?` during a turn. A rebuild is no state of the cache: the top line's chip says it (since 2.1.1), and the reading's card on Desktop. |
| `5H ▂▂▂▂▂▂ 63% · 2h14m` | The plan's five-hour window, as Claude Code reports it: a thin bar (blue, amber from 80%), the percentage and the time to the window's reset, redrawn each minute while it counts down. `5H —` before the first reading; `5H reset · new window` once the reset time passes, until a response reads the new window; `5H limit · 1h30m` in red at 100% or when Claude Code ends a request on the rate limit (`Rate limited` when no window reads full), until a turn is answered again or the window resets. Nothing on an account with no five-hour window (an API key). The run's cost is on the Dashboard, in Run → Handoffs, `/cr status` and the Run Budget. |
| `WATCHER ◷ 1h 42m` | Only while a watcher parks the run: the time to its wake. On Desktop it takes the Machine cell's place (nothing runs, so the machine is not the story). |

Width decides the detail. The names (`WORK`, `CONTEXT`, `CACHE`) show from 72 columns (`5H` names itself at every width), docked
beside the panel included; the meter and the track shorten before the least important reading
drops. The empty part of the meter and the HUD's top edge are drawn in the theme's quietest gray,
the same in every terminal.

On Desktop the same readings sit in a row of five cells: Work, Context, Cache, **Machine** (CPU and
memory as slim level bars with their percentages, amber near a ceiling and red at it) and the
plan's **5-hour usage** at the right edge (`Plan usage —` on an account with no five-hour window), each a quiet caption over its value.
The columns are weighted by what they hold (Work and Context wider), and the five always keep
their places, a dim word standing in for one with nothing yet (`No milestones yet`, `—`). Width
decides the detail: the labels and what the cache holds in a wide band, `CPU · RAM` in a narrower
one, the bars alone in a compact one. The graphics (the state's mark, the track, the meter, the
level bars, the clock, Kit) are drawn as images.

From Claude Code 2.1.337 the bar is glass over the app's own card, lit in the color of what the run does (blue while it works,
amber while it waits for you, red at a failure, violet while it sleeps). Rest the pointer on a reading, or move the focus to it, and a
card says the rest: how many tokens and where Autopilot hands off, when the cache lapses, what comes next, each plan window.
Pressed, it opens the panel at its place. The app shows twelve lines at most: where there is more to say than that, Kit steps aside
first.

```
(▸) Running tests · step 3 of 10                                           ✗ Lint failing   [ ◆ Control Room ]
Work                       Context · hands off at 70%    Cache              Machine                   5-hour usage
●━●━◉─○─○─○  2 of 10       ▬▬▬▬▬▬▬▬▬┃▬▬▬  24%             ◔ warm · 345k      CPU ▮ 34%  RAM ▮ 85%      ▂▂▂ 63% · 2h14m
```

When a handoff is about to happen, a line above offers **Hand off now** and **Later**; if a
handoff ever waits for you, it offers **Start fresh**. A written handoff waiting for background
work offers **Hand off now** (the work keeps running for the fresh context), **Stop & hand off**,
**Keep waiting** (near the end of its wait, or once it stalled) and **Call off**; one the Handoff
Supervisor finds stuck says what holds it and offers what fits. A handoff loop Project Sentinel
prevented offers **Recheck**, **Continue here**, **Start fresh** and **Pause Autopilot**; a window
change it holds offers **Use Claude Code's limit**, **Switch back** and **Pause Autopilot**. The same line asks about a watcher that waits
for you (**Check now**, **Start fresh** when that is safe, **In 30m**, **Dismiss**), a message the
Cold Resume Guard kept (**Put back**, **Send now**, **Discard**), the run budget holding automation
(**Continue anyway**, **Budget ›**), and the Scout's suggestion (*Claude seems to be waiting for a
future result. Check the leaderboard again in two hours?* **Create watcher**, **Change time**,
**Ignore**). While subagents run, the **agent band** sits above all of it: a line per agent with its
model (`researcher · Sonnet · reading docs · plan 2/4 · 3m`; up to three, more are counted by what
they do, `5 agents · 2 reading · 2 editing · 1 checking`), each opening the Agents section, and gone
when none runs. With the companion on (Settings → Display →
*Companion*, `/cr companion on`), Kit lives in a lane above the headline: in the terminal it
stands on the status bar's top edge, on Desktop it is drawn in finer pixels. Give it a click.

Claude Desktop's Git strip is the app's own: plugins can neither draw, hide nor move it, so
Project Sentinel shows no Git UI on Desktop. In the terminal, the Dashboard and `/cr status` carry the
branch and the uncommitted files.

### The Control Room panel

`/cr` (or `/control-room`) opens or closes it, and so does the status bar's button. In the
fullscreen terminal from 110 columns it docks beside the conversation; otherwise it opens in a
frame above the prompt. From about 100 columns (a wide terminal, or a Desktop pane at full size) the
sections sit beside the page; between, the page keeps to 80 columns, centred. `/cr open context
analytics` opens it at a place. Opened by you, it seats at any width. If it opens on its own (*Open
at session start*), it waits for 144 columns.

Click anything, or move with **Tab**, choose with **Enter**, and return to the prompt with **Esc**.
Choosing a section starts its page at the top, and every page ends with **↑ Sections**.

| Section | Answers |
| --- | --- |
| **Dashboard** | What is Claude doing, and what needs me? Anything that needs you sits on top (a handoff, an incident not seen to yet and, once after a fresh install, a short *Sentinel is on* card). Then the mission (the run, what is happening now, its milestones, its cost), the vital signs (context against its handoff point, cache, plan usage, CPU and memory), open items (failing checks, decisions, queue, watcher, agents, budget), what you may want to do now, and every system with the way to where it is set. Last, the run so far: its contexts as bars against the handoff point, each with its time, size, turns and cost (under the pointer on Claude Desktop, in lines elsewhere). Nothing is set here. |
| **Run** | *Mission*: the objective, the milestones with their evidence, the checks, the Quest card with the Quest log style. *Operations*: Needs review, Mission Queue, Watchers and Run budget (see [Features](#features)). *Handoffs*: the last one (what it left, what the fresh context picked up), **Ready to resume** (what a fresh context would get now), the checkpoints, this run's contexts and earlier runs. |
| **Context** | *Now*: its size, how it grew, plan usage, what is worth a look. *Cache*: how long it stays warm, Keep warm's clocks, what rebuilt it, the **Cold Resume Guard**. *Autopilot*: the handoff, what holds one up, its settings. *Analytics*: what was recorded for this context, the run, the project or all time: incidents with their evidence, figures, charts, why the cache was rebuilt, what Project Sentinel itself cost; how long it is kept, an export, and a way to delete it. |
| **Agents** | *Now*: each agent with its parent, model and effort, status, what it is doing, its own compactions and its result, with *Stop*, *Message* and *Resume* where Claude Code takes them. *Policy*: what Claude may start, the Agent Model Policy, the Advisor; the main conversation's model, which Project Sentinel never switches. *Access*: what one kind of agent may not use. |
| **Runtime** | *Activity*: what happened in the run, the turn as a time strip, what needs a look, the changed files with their diffs. *Processes*: Claude's background work across contexts, its output, with Stop. *Services*: the ports the work's servers listen on. *Machine*: CPU and memory, and the advisory limits. *Tool log*: every call, with a search. |
| **Security** | *Overview*: the local checks' switch, what is open, what each kind of finding does, what can be seen and what cannot. *Findings*: each with its masked value, where it was and what was done; seen, or accepted. *Permissions*: what Claude may do at all (*Claude Code decides*, or what Project Sentinel adds on top), *All to Default* and *Use the Guarded set*. *Rules*: your own, a text to try them on, and the built-in ones. *Exceptions*. *Scans*. |
| **Extensions** | *Overview*: what needs a look, what is suggested and why, what was used. *Skills*, *Servers*, *Plugins*, *Tools*: each with its state, its use and your choice about it. *Packs*: sets of them, with what would change. |
| **Settings** | A search over every setting. *Behavior*: answer style, Frontier Max (and whether it reached Claude in this context), the lazy-exit guard, Release check, milestones. *Profiles*: with what each would change shown before it is applied. *Modules*: every optional part, what it costs, what stops when it is off. *Notifications*: for what, quiet hours, one to try. *Display*: the status bar (one line, standard or expanded), the companion, reduced motion, Focus view. *About*. |

### Commands

Every control is also a command. This is handy over Remote Control, for muscle memory, and on
surfaces without the panel.

| Command | Effect |
| --- | --- |
| `/cr` | Open or close Control Room |
| `/cr status` | Everything at a glance |
| `/cr help` | Command list |
| `/cr open <section> [view]` | Open the panel at a place: `/cr open context analytics` |
| `/cr profile [name]` | List profiles, or switch (`normal`, `guarded`, `frontier`, `low-resource`, `release-qa`, `classic`, or a custom name) |
| `/cr change [later\|now\|cancel]` | A setting that would rewrite a large warm prompt cache waits for your choice: at the next fresh context (recommended), now, or not at all. Alone, it says what waits |
| `/cr autopilot on\|off\|70%\|700k` | Turn Autopilot on or off, or set its threshold (`%` of the window, or tokens with `k`/`m`) |
| `/cr autopilot pause\|resume\|recheck` | For this session only, the saved settings unchanged: pause Autopilot, resume it, or recheck the context after a handoff loop was prevented |
| `/cr handoff` | Hand off now: notes and `NEXT_SESSION_PROMPT.md`, then continue in a fresh context. During a handoff it says what the handoff is doing instead (writing, waiting for named background work, checking the notes, starting fresh) |
| `/cr handoff now` · `/cr handoff wait [30m]` · `/cr handoff stop [id\|all]` · `/cr handoff cancel` | A waiting handoff's ways out: go on now and leave background work running for the fresh context; wait longer; stop the work it waits for, then go on; call it off. Typing "handoff now", "don't wait for the background process", "start the fresh session now", "keep waiting" or "cancel the handoff" while a handoff is under way does the same and never reaches the old context |
| `/cr fresh` | Start the fresh context of a written handoff: waiting for you, or one no event moves on. It starts from notes written in this context, checked first; a server or watcher still running never holds it (it keeps running for the fresh context); finite work does, and it says so |
| `/cr fresh now` | The same, past work that still runs: it keeps running, and its result reaches the fresh context |
| `/cr fresh force` | The same from notes Project Sentinel could not verify, after asking in Claude Code's dialog (*Start fresh anyway* / *Keep this context*). Where no one can be asked, nothing is cleared. Typing "start fresh now" during a handoff does the same |
| `/cr window` · `/cr window accept\|back\|pause` | A window change Autopilot holds: what changed; take Claude Code's limit, switch back to the model before (Claude Code's `/model`), or pause Autopilot for this session |
| `/cr evidence` · `/cr evidence check` · `/cr evidence accept [n\|all]` | What each verified milestone stood on; compare with the workspace now; accept a stale one's files as they are |
| `/cr frontier on\|off` | Frontier Max (the guard is its own switch) |
| `/cr guard on\|off` · `/cr qa on\|off` · `/cr focus on\|off` | Lazy-exit guard, Release check, Focus view |
| `/cr style standard\|brief\|ste\|mission\|quest` | How Claude writes to you (no argument lists them) |
| `/cr resources off\|low\|medium\|high\|<cpu>/<ram>` | Machine load level, or custom ceilings such as `60/80` |
| `/cr agents` | What is running now (the Agents section) |
| `/cr agents unlimited\|off\|ask\|<n>` | What Claude may start: subagents |
| `/cr queue <text>` | Work for later, at the next safe boundary; `--turn`, `--milestone` or `--handoff` first chooses another. Typed while Claude works, it runs when the turn ends and never enters it |
| `/cr queue` · `/cr queue list` · `/cr queue now\|cancel <id>` | Open the queue to type in · list it · deliver one now or delete it |
| `/cr watch in 2h <what>` · `/cr watch at 14:00 <what>` | Park the run until then and wake Claude to check (`--warm` or `--fresh`; Smart by default). An ambiguous time is asked |
| `/cr watch when file <path>` · `when port <n>` · `when task <id>` · `when usage resets` | Wake Claude when it happens; add `within 3h` or `by 18:00` for the latest time (four hours without one), then what it is for |
| `/cr watchers` · `/cr watch now\|pause\|resume\|cancel <id>` | The watchers, and each one's controls |
| `/cr decisions` · `/cr decide <id> [answer]` | What Claude left for you to decide; answer one (in Claude Code's dialog when no answer is typed; an option's number or words pick it) |
| `/cr budget [$30] [6h] [handoffs 5] [notify\|ask\|finish]` · `/cr budget off\|continue` | The run budget: set, show, remove, or let the run go on past a limit |
| `/cr resume` | What a fresh context would get now, and whether a fresh start is offered |
| `/cr checkpoint [words]` · `/cr checkpoints` · `/cr checkpoint C-3 [continue]` | Record how the run stands; the list; one in full, or a prompt that goes on from it |
| `/cr journal` · `/cr services` · `/cr tasks` | What happened in this run; the project's servers and their ports; what runs in the background |
| `/cr extensions` · `/cr extensions hide\|show\|light\|manual\|pin\|unpin\|hold\|unhold <name>` · `now\|drop\|undo` | What Claude has access to here, and your choices for this project |
| `/cr pack [name]` · `/cr pack save <name>` | The capability packs, or use one; save the present choices as one |
| `/cr security [on\|off]` · `/cr security <kind> off\|monitor\|warn\|ask\|mask\|block` · `test <text>` · `rule …` | The local checks: their switch, what each kind of finding does, a text to try (with made-up values: what follows a command is part of the conversation), your own rules |
| `/cr findings [all]` · `seen [n\|all]` · `accept <n> [rule] [reason]` · `/cr scan changed\|setup` | What Security found, and seeing to it; a scan of the changed files, or of what steers Claude here |
| `/cr models` | The main conversation's model (never switched), the model-switch guard, and the Agent Model Policy |
| `/cr models on\|off` · `/cr models <kind> <model>` · `/cr models type <agent-type> <model>\|clear` | The Agent Model Policy: on or off (on with nothing chosen starts from the suggestion); a model for a kind of work (`explore`, `research`, `planning`, `implementation`, `debugging`, `review`, `security`, `general`; `agent`, `session`, `haiku`, `sonnet`, `opus` or `fable`); or one for an agent type |
| `/cr advisor [model\|off]` | Claude Code's advisor: what it is set to and whether it was consulted; with a model or `off`, set through Claude Code's own `/advisor` and read back |
| `/cr router` | Says why the model router was removed (see `/cr models`) |
| `/cr cache` | The prompt cache in words: its state and lifetime, what it holds, Keep warm, and the recent rebuilds with what would have avoided them |
| `/cr cache keep on\|off` · `/cr cache idle 2h` | Keep warm, and how long it holds the cache while you are idle (`45m`, `2h`) |
| `/cr cache guard on\|off` · `/cr cache stable on\|off` | Ask before a model switch; Keep policies stable |
| `/cr diagnostics` | Evidence that the settings reached Claude: each request of this context (the policy section's fingerprint, whether Frontier Max was in it and how it travelled, model and effort), the notes delivered, Keep warm's refreshes and their checks; on Claude Desktop also where the panel stood while it was scrolled last. Fingerprints and counts only, never prompt text |
| `/cr incidents [n\|all]` · `/cr ack [n\|all]` | Costly cache rebuilds and handoffs that stopped, kept until you have seen to them: the list, or one in full with its evidence; mark one or all as seen |
| `/cr history [context\|run\|project\|all]` | What was recorded on this machine, for one of four scopes · `export [all]` saves it as a file · `forget [all]` deletes it, after a confirmation · `keep <days>` · `on\|off` |
| `/cr hud band\|status\|both\|off` | Where the status bar draws: above the prompt, in Claude Code's status line, both, or neither |
| `/cr notify [on\|off\|test]` · `quiet 22-7` · `<event> on\|off` | System notifications for what needs you while you are away |
| `/cr module [name on\|off]` | The parts that can be turned off, what each does, and what stops |
| `/cr companion on\|off` · `/cr motion on\|off` | Kit, the companion; animation (`off` is Reduce motion) |
| `/cr reset confirm` | All settings back to Normal, the fresh-install defaults (custom profiles are kept) |

`/cr` is registered only if no other command already uses the name. `/control-room` always works.

## Profiles

| Profile | What it sets |
| --- | --- |
| **Normal** | The fresh-install defaults: Autopilot on, handing off at 70% into a fresh context that carries on by itself (if the clear fails, the context is kept and it waits for you); Frontier Max's policy; the Decision Inbox, Watchers and run milestones on; Focus view's quieter transcript; every permission category *Default*, so Claude Code's own permission mode and rules decide. The lazy-exit guard and the Agent Model Policy are off. |
| **Guarded** | Normal, with Project Sentinel's own Ask/Deny set on top of Claude Code's permissions (the built-in set of 1.7 and earlier): installs, downloads, edits outside the project, deletes, pushes and deploys ask; force pushes, resets and dangerous commands are denied (6 Ask, 2 Deny). |
| **Frontier Max** | Frontier Max's policy, guard on (standard), Autopilot at 70%, machine load Medium, and the Guarded permission set. |
| **Low Resource** | As Classic, with machine load Low (CPU 50%, memory 75%, hold all heavy jobs), at most 1 subagent and the Guarded permission set. |
| **Release / QA** | As Classic, with Release check on, a strict guard (3 continuations per turn), Autopilot at 70%, at most 2 subagents, inline diffs shown, machine load Medium, and the Guarded permission set with commits set to Ask too. |
| **Classic** | Normal as it was before 1.7: Autopilot and Frontier Max off, everything else as Normal. |

A profile sets everything at once. Change anything afterwards and the profile reads
`Normal · edited`, and Settings → Profiles lists each change (`Machine load  Off › Medium`). Save any setup as
a profile of your own, or go back to the profile in one click.

**New installs and updates.** Only a fresh install gets the opinionated defaults (and one short
*Sentinel is on* card, until *Got it*). An install that saved settings before 1.7 keeps every value;
if it was on Normal, it now reads **Classic**, so it is not "edited" against the new Normal. An
install that used Project Sentinel without ever changing a setting (settings are saved only when
one changes; its runs, cache memory or Quest log show it is not new) is saved as Classic, so nothing
changes for it either. A fresh install reads plain **Normal**.

**Guardrails now defer to Claude Code.** Once, at the first load after the update, an install whose
permissions are still exactly the old built-in Ask/Deny set, under Normal or Classic, moves to
*Default* and says so once; the old set is the **Guarded** profile (Settings → Profiles), if you want it back.
Values you changed, the stricter profiles (Frontier Max, Low Resource, Release / QA) and your own
profiles are kept. A stored value that cannot be read is read as the stricter one, never as a
looser *Default*.

## How the systems interact

Conflicts are resolved in a fixed order (higher wins):

1. **Organisation and engine safety**: managed settings, deny rules, plan mode. Never loosened.
2. **Permissions**: apply to everything, including work the Autopilot or the guard asked for.
3. **Your live actions**: an interrupt cancels pending automation. A prompt you type while a
   handoff is pending is honoured, with a reminder. While a handoff is under way, an instruction about
   it ("handoff now", "keep waiting", "cancel the handoff") is acted on and never sent into the old
   context; any other message while a written handoff waits is asked about: hand off and give it to
   the fresh context, send it here, or keep it in the prompt box.
4. **Autopilot**: once a handoff is pending, the guard stands down, and no new large work is
   encouraged. Keep warm stands down only once the old context is about to be cleared, and while the
   fresh one resumes (a waiting, stuck or checking handoff keeps the cache warm). Queued work,
   answers and watcher wakes wait until the handoff is done (work queued for after the handoff
   rides the fresh context's first message). Autopilot acts only on a context size Claude Code
   reported for the context it is in; a handoff loop it prevented, or a window change it cannot
   explain, holds it until you choose.
5. **Operations**: Project Sentinel starts a turn of its own (queued work, an answer, a watcher's
   wake) only at a boundary, one at a time, and never while a turn runs, a handoff is under way, a
   question is open or background work will bring the turn back. A watcher never clears a run that
   moved since it was armed. At a run budget limit set to Ask or Finish, none of this (nor
   Autopilot's continuation) starts without your yes.
6. **Machine load**: constrains *how* (parallelism, heavy jobs), never *whether*. It applies
   under Frontier Max too.
7. **Subagents**: hard limits that Frontier Max and the Agent Model Policy cannot exceed.
8. **Lazy-exit guard**: subordinate to everything above and to its own caps.
9. **Agent Model Policy**: sets a subagent's model at its start, and nothing else; never where
   Claude named a model in its Agent call, for a fork or for a workflow's agents. Nothing in Project
   Sentinel switches the main conversation's model: a switch is yours, confirmed first while a large
   cache is warm.
10. **Focus view**: presentation only. It never changes what Claude reads.

The Dashboard shows each system's *effective* state, for example "Lazy-exit guard  Paused during the
handoff".

## Security and privacy

Project Sentinel runs entirely inside Claude Code. It makes **no network requests** of its own,
sends **no telemetry**, and nothing leaves your machine through it. It observes session figures
(context, cost, each request's token counts), tool calls as they happen, and machine-wide CPU and
memory totals (while the status bar shows them or a machine-load limit is on), and the plan's
rate-limit windows Claude Code reports. In the terminal it runs one read-only `git status` after a
turn and keeps only the branch and counts. When a milestone is completed it runs `git hash-object
--no-filters` on the files that milestone's work changed (no filters, so no command a repository
configures runs) and `git rev-parse HEAD`, and keeps only the blob ids, sizes and times. At a
handoff it runs the same `git hash-object` on the handoff notes file, to tell whether the notes
changed since the handoff began. It writes only
its own plugin store, and once, after the rename, reads the store it kept as Control Room to
carry your settings over (it reads `CLAUDE_CONFIG_DIR`, `USERPROFILE` and `HOME` only to find it). Claude, not the plugin, writes the handoff file. Where Claude Code has
no task list of its own, Project Sentinel offers Claude one small tool, `milestones`, whose answer
only records the list for run progress; with the Decision Inbox on (the default) it offers
`decision_request`, whose answer only records the question for you. It never answers a permission
prompt for you. It runs Claude Code's `/model` only when you press *Switch back* (after a model
switch over a warm cache, or on a window change Autopilot holds, also `/cr window back`), and
`/advisor` only when you choose an advisor; `/advisor` saves your choice in Claude Code's user settings (`advisorModel`), which Project
Sentinel reads back. With the Agent Model Policy on (off by default) it sets a subagent's model at
its start, and nothing else.

The orchestration layer keeps what you give it with the run, in the same store: queued work in your
words, Claude's decision questions and your answers, watcher labels and times, the run budget, and
Claude Code's own cache-write price per model (for the Cold Resume Guard's figure). It submits
prompts only of fixed kinds, at a boundary: your queued words, your answers, a watcher's wake, the
first prompt of a fresh context it started. When you press them, *Stop* and *Message* on an agent
use Claude Code's own `TaskStop` and `SendMessage`, and the Cold Resume Guard's *Cancel* puts your
message back in the prompt box (Claude Code's `$.prompt.fill`); a message it could not put back is
kept in memory only, never stored.

Three features send requests to your configured model through Claude Code's own client, as every
turn does: the guard's optional smart check (the last request and answer); the Handoff Supervisor's
one question about a background task it cannot recognise (that task's command and description
only, never the conversation); and **Keep warm**,
which is off by default and, when you turn it on, re-sends the conversation's last request with a
one-word reply asked for, so the prompt cache stays warm. Each refresh costs tokens, mostly cache
reads at a tenth of the input price.

With Security on (off as it comes) the text of tool calls, of what they gave and of your own messages is looked through on
this machine by fixed rules, before it runs, is read or is sent. What is found is kept with its value masked, at most 240
findings for 90 days. A scan reads the files that changed, or the ones that steer Claude here, only when you press it. No
model is asked and nothing is sent.

What it observes, what it can change and what it never does is listed in [SECURITY.md](SECURITY.md);
the plugin folder's [README](plugins/project-sentinel/README.md) says it in brief, as Anthropic's
directory shows it.

## Compatibility

| | Status |
| --- | --- |
| Claude Code 2.1.293, terminal CLI (Windows 11) | Verified live with real models (Sonnet 5.5, Opus 5.5): Autopilot end to end (four runs: threshold crossed mid-turn, the handoff turn, notes verified, `/clear`, the fresh session, the continuation, milestones and objective carried, one handoff where a low threshold used to loop); Keep warm on the 1-hour and the 5-minute cache, its self-check verified, its figures identical to Claude Code's own `prompt_cache`; a model switch confirmed first and its rebuild named as Claude Code names it; policy and effort changes while warm. The 1.3.0 status bar with Kit and every panel section in a real console at 80, 100 and 150 columns during a scripted turn from the demo driver. 1.4.0 (Haiku 5.5, a frozen test copy): a live Autopilot handoff whose fresh context received its notes as a context block and finished the task; Kit through a scripted demo turn and answering clicks in a real console; the cache at the plan's one-hour default from the first request. |
| Claude Code 2.1.295, CLI (Windows 11) | 1.5.0 verified live with Sonnet 5.5 through a recording proxy (fingerprints and token counts only): Keep warm on the 5-minute and the 1-hour cache, each refresh then VERIFIED by the conversation's own request, and a control without it rebuilding; Frontier Max with its effort in the first request of a session, turned on and off mid-session, after `/clear`, after a compaction and across a reload; the Autopilot chain with `/clear` and with compaction, a prompt queued mid-handoff, a reload mid-handoff and the guard standing down. A clean install into a throwaway configuration; the update from 1.4.1 and a fresh terminal session as a user (panel, status bar, Kit off and on, a head pat, the model switch asking first). |
| Claude Code 2.1.295, CLI (Windows 11): 1.6.0 and 1.6.1 | The orchestration layer verified live with Sonnet 5.5 through the recording proxy, on a renamed test copy. Mission Queue: `/cr queue` while idle went as a turn of its own; typed during a turn, Claude Code ran the command when the turn ended and the item went once, after it. Decision Inbox: Claude left a blocking decision with `decision_request`, `/cr decisions` listed it, `/cr decide D-1 Spaces` answered it and Claude acted on the answer. Watchers: one woke the run in its context at its minute; one stood down because a turn ran after it was armed (*nothing sent, nothing cleared*); one due while Claude Code was closed waited for the person when the session was resumed; a Fresh wake ran `/clear` and the fresh context, given the run's milestones and notes, finished the check. Cold Resume Guard, in a real console on a resumed 90k-token session whose cache had lapsed: Claude Code's dialog asked before anything was sent; *Cancel* put the message back in the prompt box and no request went; *Continue* sent it. |
| Claude Code 2.1.295, CLI (Windows 11): 1.6.2 | A live pass over each orchestration system with Sonnet 5.5 through the recording proxy, on a renamed test copy, fixing what it found (see the [changelog](CHANGELOG.md)). Cold Resume Guard on a resumed 185k-token session past its 5-minute cache: *Start fresh* sent one fresh request (2 messages) carrying the message once, and the fresh context continued the milestones with the queued work; *Compact first* compacted 185k to 2.9k tokens, then sent the message once. Agents: *Message* reached one background agent and not the other, *Stop* stopped one, and both survived a reload of the plugin. Run budget: *Notify*, *Ask* (queued work held until `/cr budget continue`) and *Finish* (Claude finished the milestone under way and stopped). Watchers: Keep warm held a 145k cache for 12 minutes and the wake read it all from the cache; with the refresh refused by the API, Smart woke fresh and Keep warm waited for the person. One integrated run with all of them, 5 of 5 milestones across a fresh wake. |
| Claude Code 2.1.295, headless `stream-json` (Windows 11): 1.6.3 | A handoff whose turn ended while a background render still ran, driven live with Sonnet 5.5 beside an event probe: 1.6.2 stayed in *writing the handoff* after the render's notification turn ended (reproduced); 1.6.3 waited for the render, took its result into the notes, then checked them, cleared and continued in session 2 by itself, one handoff prompt, one `/clear`, one continuation. `/cr handoff` and `/cr fresh` said what was true at each point. |
| Claude Code 2.1.296, CLI and headless `stream-json` (Windows 11): 1.7.0 | Driven live with Sonnet 5.5 on renamed test copies: a server and a 10-minute render behind a written handoff on a 5-minute cache (the server not waited for, Keep warm refreshing through the wait and verified by the render's turn, standing down only at the notes check); a build past its wait left running and its result recorded in the fresh context; "handoff now" typed while waiting; an unrecognised task sent once to the isolated classifier; a milestone's evidence going stale and re-verified; background agents, a workflow's agents and a reload mid-agent in a real terminal with the band and Activity › Agents; a fresh install's first run; five-hour readings from 46% to 59%. The Desktop app itself was checked through `tools/desktop-preview` only. |
| Claude Code 2.1.325 and 2.1.289: 1.8.0 | The test suite on both engines (654 tests on each locally, type-checked against 2.1.289's own declarations too; in CI on the latest Claude Code for Linux, Windows and macOS and on 2.1.289 for Linux, all passing), with one run across three fresh contexts with everything at once (`tests/chaos.test.ts`) and replays of the long-run failures it fixes (`tests/repro.test.ts`: 18 of its 19 tests fail on 1.7.0; the 19th is a control). Live on 2.1.325, headless, on a renamed copy (Haiku and Sonnet only): `/cr models`, `/cr advisor`, `/cr router`, and the advisor setting read back; an SDK `set_model` switch (as Desktop's picker makes it) reaching the guard as `source: sdk`, and the request-level check before the next request; the Agent Model Policy running a review subagent on Sonnet under a Haiku session, with its effort, result and Resume; a finite background job left running past the handoff's patience across a real `/clear`, its end recorded in the fresh context, with no carried-over size. Not verified live: the Desktop app (its renderer only, through the preview), the model-switch question itself (a headless session has nobody to ask), a Fable session or a real 1M → 200k window change (synthetic only), a multi-hour job, and setting the advisor (it would change your own settings). |
| Claude Code 2.1.351, 2.1.348 and 2.1.289: 2.0.0 | The test suite on all three (930 tests on each), with types, strict validation and the source rules. Extensions, Security's masking, supervision, event watchers and notifications also run in a real Claude Code 2.1.348 and 2.1.289, and every section in a real terminal at 80 to 200 columns, against a stand-in for the Messages API on this machine (no model, no account): the requests it sent were read. Which call works from which version: [CAPABILITIES](docs/CAPABILITIES.md). Not verified live: a rebuild of Anthropic's cache with 2.0 watching, a handoff against a real model, Code Mode, machine load on macOS and Linux. Item by item: [the report](docs/dev/REPORT-2.0.md). |
| Claude Desktop 19.9903.1 (its Claude Code 2.1.345): 2.0.0 | The new look reviewed in the app by the person it is made for, page by page, and the faults found there fixed and confirmed there (a wheel that pulled back, Keep warm paused in a new chat, help text cut off). The bars at the Dashboard's end and the status bar's cards that go with the pointer are newer: seen in the app's own pane code outside the app ([tools/desktop-wire](tools/desktop-wire/README.md)), not yet in its window. |
| Claude Code 2.1.353 and 2.1.348: 2.1.0 | The test suite on both (959 tests), type-checked against 2.1.353's own declarations and against 2.1.289's (the minimum, which CI runs), with strict validation and the source rules. The cache's clocks measured in a real headless Claude Code 2.1.345, 2.1.351 and 2.1.352 against the stand-in for the Messages API (no model, no account): Claude Code's own expiry is the last send plus the lifetime, and a fork moves it. The diagnosis replayed over this machine's recorded history. Not verified live: a refresh against Anthropic's cache with 2.1 watching. |
| Claude Desktop 19.9903.1, its pane code outside the app: 2.1.0 | The five finishes drawn by the app's own pane code ([tools/desktop-wire](tools/desktop-wire/README.md)): every page at 1280 and 560 pixels, the minimized panel, the status bar in each state and hover labels, under the app's light and dark theme, compared with the owner's studies. Not yet seen in the app's window. |
| Claude Code 2.1.348: 2.1.1 | The test suite (966 tests), type-checked, with strict validation and the source rules; CI as below. The finishes' own pickers and the app's text fields drawn by the app's own pane code ([tools/desktop-wire](tools/desktop-wire/README.md)) on the pages that hold them, in the four finishes under the app's light and dark theme, after the faults a first build showed in the app's window (a gray slab under each, a button standing out of its corner). Keep warm live in a real Claude Code 2.1.348 on Haiku with the one-hour cache: its refresh 50 minutes after the last request read the whole cache, and a request 65 minutes after it, past the old expiry, read it again (verified), while a control without Keep warm read nothing at 65 minutes. Not yet seen in the app's window. |
| Claude Code 2.1.289 and 2.1.292 | Verified: the test suite run on their engines, type-checked against their declarations, live headless runs in the Desktop host protocol (1.2.0 and earlier) |
| Continuous integration | On every push and pull request: type-check, strict validation of the plugin and the marketplace, the source rules Anthropic's directory reads, and the tests, on Linux, Windows and macOS with the latest Claude Code, and on Linux with 2.1.289 |
| Claude Desktop Code tab, visual, before 2.0 | 1.0.1 and 1.0.2 reviewed in the app; 1.2.0's status bar seen in the app (its white bar and overflow are what 1.3.0 fixes). 1.3.0 seen in the app (Claude Desktop 2.26454): the person's review of a release candidate, then the status bar's four cells, Kit and Overview captured read-only from the app's window. 1.4.0's release candidates installed in the person's app (Claude Desktop 2.26454, Claude Code 2.1.293) and captured read-only: the update from Control Room (a session open during it keeps Control Room while Project Sentinel stands by; a fresh session runs Project Sentinel alone, with the settings, runs and cache memory carried over and its run continued), Kit animating through a turn, and the five cells with the Machine cell at two widths. Kit's touch was not tried in the app (the app's window is never clicked). Every layout is also checked on the `desktop` surface in the harness and with [tools/desktop-preview](tools/desktop-preview/README.md), which renders with the app's own layout rules. 1.5.0's Kit was refused by the app's page (seen in the app: its image gave no width, which the page requires of a surface module); 1.5.1's Kit trees pass the page's own check, run from the app's bundle. 1.6.0's Operations, its chips and the sleeping status bar are checked on the `desktop` surface and in the preview; they have not been seen in the app yet (1.6.2's live pass could not look at the app either). 1.8.0, before its release, seen in the app by the person (its Claude Code 2.1.325, a narrow docked panel): the Models card, Run progress and the status bar in a session that picked the build up in place; the model cut to `haik…` there is fixed, tested on the `desktop` surface and seen in full in the app (`Haiku 5.5`). A session open through the update kept the version it started with (see [Troubleshooting](docs/TROUBLESHOOTING.md)). |
| The `milestones` tool with a real model | Verified live: Sonnet 5.5 kept outcome-level milestones ("Temperature module", "Index re-exports and README") and carried them, with the objective, across handoffs. Answer styles are tested through the engine only. |
| macOS and Linux machine-load sampling | Implemented and unit-tested against real `top`, `sysctl` and `/proc` output. Not yet run live. |
| Mobile and VS Code surfaces | Draw (mobile opens choices in place, as in the terminal; VS Code shows Kit's pose still). Not reviewed visually. |
| Older Claude Code | Loads with a notice below 2.1.289. Features may not work. |

## Limitations

- **Advisory machine load.** Project Sentinel informs Claude and holds back additional heavy commands.
  It does not and cannot enforce an OS-level CPU or memory quota, and it never stops or changes
  other programs.
- **Pattern-based shell classification.** Permissions narrow what Claude may do. They are not a sandbox.
- **Security is pattern matching.** It sees what Claude Code shows a plugin: a call before it runs, a result before Claude
  reads it, your message before it is sent. It does not see what a program does once it runs, what happens inside an MCP
  server, or the network. It can miss, and a *likely* match can be wrong. What a tool did is done: there it can only mask.
- **Watchers do not ask other services.** A CI run, a release or a web page needs the network, which this plugin does not
  use. Claude can wait for those with a background command of its own; Claude Code reports its end.
- **A notification is a request.** Claude Code hands it to your terminal or the app and cannot say whether it was shown.
- **Extensions narrow, never widen.** A choice works where Claude Code honours it: holding a server from 2.1.323, hiding
  tools from 2.1.331. A plugin's own skills come and go with the plugin.
- **Run progress counts what Claude lists.** With no task list (or Settings → Behavior → *Run progress* off)
  there is no work meter. A check passed when its command did; a command sent to the background has
  no outcome Project Sentinel can see, and says so.
- **Subagent models are aliases.** At a spawn Claude Code takes `haiku`, `sonnet` and `opus` and
  resolves them; Fable is set only once Fable has been seen answering in the session (until then
  the agent keeps its own model). The main conversation's model is never set by Project Sentinel.
- **Model, effort and thinking as Claude Code reports them.** A switch from Desktop's model picker,
  Remote Control or an IDE comes with no dialog Claude Code documents, so it is caught at your next
  message, not before. No event announces an effort change before a request, so effort is seen at
  the request. Thinking settings are not documented either way: traced, never guessed. A model alias
  and an id of the same family may name the same version: never asked about.
- **The advisor's models are Claude Code's to name.** Its command list gives plugins no list of
  models, so the documented ones are offered as unconfirmed, and Claude Code's own `/advisor` says
  if one is not available. A model set for one launch with `--advisor` is not in the settings, so
  it is not seen.
- **The window sanity guard has been tested with synthetic telemetry only.** Claude Code 2.1.323
  changed the window it assumes for a model it does not know from 200K to 1M; an older bundled
  engine likely read Fable 5.2 as 200K, the case the guard is for.
- **Headless runs.** With no one to answer, a call set to **Ask** is refused. In CI or `claude -p`,
  set categories you need to *Default*. A plugin command such as `claude -p "/cr status"` given as
  the *initial* prompt goes to the model, because plugin commands register as the session starts.
  Use an interactive session, stream-json input, or the panel.
- **Managed machines.** Where your organisation seats Claude Code's managed policy guard,
  Project Sentinel's system-prompt section can be skipped. It detects this and delivers its
  policies as prompt context instead.
- **No global sidebar and no pinned header.** There is no API to change the Desktop application's
  own sidebar, or to pin a region inside a pane. The docked panel is the supported equivalent, and
  `↑ Sections` brings the section bar back from the end of a page.
- **The prompt cache is read, not reported.** Claude Code reports how many tokens each request read
  from the cache and wrote to it, but no expiry, hit ratio or miss cause. Project Sentinel derives
  them: the expiry from the last request and the lifetime (as Claude Code is configured, by
  `FORCE_PROMPT_CACHING_5M`, `CLAUDE_CODE_PROMPT_CACHE_TTL`, `promptCacheTtl` or
  `ENABLE_PROMPT_CACHING_1H`; as it reports it at a model switch; or learned; a claude.ai plan
  otherwise starts at its one-hour default), the cause from the change it
  saw before a rebuild, said as proven, likely or unknown. A rebuild with nothing seen before it reads
  *cause unknown*, never put on the server without evidence. Only the main conversation's cache is
  watched; subagents start their own.
- **Git in the terminal only.** Desktop shows Git beside the session, and no plugin API reaches that
  strip, so Project Sentinel does not repeat it there.
- **Watchers live in Claude Code's process.** A watcher is a timer in the running Claude Code: closed
  (or the machine asleep), nothing wakes. It is kept with the run, and when that session is open
  again an overdue watcher waits for you (*Watcher was due 43 minutes ago*, **Wake now**); it does
  not wake by itself then. Project Sentinel installs no daemon, service or scheduled task. Claude
  Code's own `CronCreate` and `ScheduleWakeup` are session-only too; its cloud routines start other
  sessions, not this one.
- **The Cold Resume Guard asks in Claude Code's dialog.** Where no one can be asked (a headless run),
  it does not ask and the message goes. It knows a cache has lapsed from the lifetime it learned, an
  hour of quiet (longer than any lifetime), or Claude Code's own word at a resumed session; a cache
  that may still be warm (Claude Code's own requests while you are away count) is never called
  cold. It leads with tokens; a dollar figure is only Claude Code's estimate for that model (seen at
  a model switch or a resume), said as a floor: the reprocessing has cost more than the estimate.
- **Background work across `/clear`.** Claude Code keeps a background task running across `/clear`
  and hands its result to the fresh context (verified live), so a handoff never waits on a server
  and waits on finite work only so long (20 minutes by default). It cannot know what an unrecognised
  task is: it waits for it, asks a small classifier once, and you can always hand off now.
- **Five-hour usage is Claude Code's last reading.** It moves when a response brings a new one (and
  is read again each minute while a window counts down). Usage from other sessions or devices shows
  only when a response of this one reports it.
- **Milestone evidence watches a milestone's own files.** The files its work changed and the outputs
  Claude named; a file its checks depend on but its work never touched is not watched (that would mean
  hashing the repository). A file changed by a command whose changes Claude Code does not report counts
  as changed outside Claude's tools.
- **Agents as Claude Code reports them.** No cost per agent and no context usage per agent (Claude
  Code reports neither; each subagent compacts its own context, and those compactions are shown);
  *Stop* and *Message* only where Claude Code's `TaskStop` and `SendMessage` take the agent
  (background agents and teammates); *Resume* only for a subagent this session saw finish. Claude
  Code exposes no max-turns flag, so a stop at a turn limit cannot be told from another stop.
  Decisions from subagents are not taken: the inbox is the main conversation's. Project Sentinel never
  runs a handoff inside a subagent.

## Development

```
plugins/project-sentinel/       the plugin, and only the plugin (Anthropic's directory reads every file in it)
  .claude-plugin/plugin.json   manifest; icon.png beside it
  README.md, LICENSE           the directory's listing and disclosure; MIT
  hooks/hooks.json             { "modules": ["./register.tsx"] }
  hooks/register.tsx           the Host adapter and every hook registration (the only file that touches `$`)
  hooks/kit.client.tsx         Kit's surface module, drawn in the terminal and on Desktop
  hooks/app/                   Runtime (composition root), views and status wording, publisher, commands, persistence,
                               monitor, cacheGuardian (the prompt cache and Keep warm), formerStore (the rename),
                               historian (incidents and history), changes (the Cache Change Guard), extensions,
                               security, notifier, services, checkpoints, journal, operations
  hooks/core/                  settings schema and defaults, profiles, policy, answer styles, formatting
  hooks/features/              autopilot, contextEpoch (each context's own size), handoffArtifact (the verdict
                               on the handoff notes), background (what a background task is), dependencies
                               (background work across contexts), supervisor (the Handoff Supervisor), intent
                               (handoff-control words), chain, guard, agentModels (the Agent Model Policy),
                               modelGuard (the model and effort cache guard), advisor, subagents,
                               agents (the agent ledger), activity, plan (run progress), evidence (milestone
                               evidence), planUsage (the five-hour window), validation (checks), digest
                               (Activity's signal), quest (the Quest log), cache (the cache model), handoff
                               (Handoff Health, Continuity), companion (Kit), git, prompts, permissions/, resources/,
                               rebuild (why the cache was rebuilt), history, incidents, cacheChange, contextUse,
                               checkpoints, journal, services (whose a port is), extensions, security/, signals
                               (run supervision), watchEvents
  hooks/ui/                    design system (primitives, theme), status bar, Focus view rows, panel sections
  third-party/                 the licence and notice of what Security's rules were adapted from
  types/index.d.ts             the plugin's $.state contract
tests/                         claude plugin test suites (run on .build/mod: the plugin with tests/ beside hooks/)
tools/
  test/                        mod.mjs (assemble, type-check, test), validate.mjs (validate the plugin as it
                               ships), source.mjs (the directory's source rules), snapshot.mjs (a frozen
                               cr-test copy for live tests)
  stub-api/                    a stand-in for the Messages API, to run a real Claude Code with no model and no account
  replay/                      rebuild evidence over this machine's own past sessions
  desktop-preview/             the status bar and the panel as Desktop lays them out, rendered as HTML
  desktop-wire/                the same drawn by the app's own pane code in a browser of the lab's, and the wheel over it
  console/                     Windows only: drive Claude Code in a real console, read the screen, save a PNG
  demo/                        development only: a scripted turn of real tool calls, no model, for screenshots
```

```bash
npm install
```

```bash
npm run check
```

`npm run check` runs `tsc`, `claude plugin validate --strict` (plugin and marketplace; the plugin
from a copy without the type declarations laid for development, as it ships), the source rules and
the test suites; [CI](.github/workflows/check.yml) runs the same on Linux, Windows and macOS.
Claude Code writes the engine's type declarations into
`plugins/project-sentinel/.claude-plugin/types/` whenever a session loads the folder. Load it once
(`claude --plugin-dir plugins/project-sentinel`, then `/exit`) before running `tsc`. See [CONTRIBUTING.md](CONTRIBUTING.md) for the rules the code follows and
[docs/DESIGN.md](docs/DESIGN.md) for the design system. On Windows,
[tools/console](tools/console/README.md) runs a session in a real console of a given width and
reads the screen back, for checking the terminal UI.

This repository is a Claude Code plugin marketplace (`.claude-plugin/marketplace.json`, named
`control-room`). The plugin folder is laid out for Anthropic's plugin directory (its listing text,
licence and icon inside it); a submission is the maintainer's to make.

## License

[MIT](LICENSE)
