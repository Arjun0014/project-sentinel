# Project Sentinel 2.0: the regression matrix

The areas of the specification's section 13.2, what covers each, and what does not. Written 16 December 2026.

- **Tests** run with `npm run check` on Claude Code 2.1.348, and the same build on 2.1.289, the oldest version supported. They are
  simulated: a made-up host, a clock the test moves, requests and figures that were written down. A test file is named without
  `tests/` and `.test.ts`.
- **Real CLI** means a real Claude Code ran the 2.0 build on Windows 11 against a stand-in for the Messages API on the same
  machine (`tools/stub-api`): real tool calls, hooks, `/clear`, background tasks, drawing. No model, no account, no usage. The
  token counts were written by the stand-in, so nothing here says what Anthropic's own service does.
- **Desktop** means the app itself. Nothing of 2.0 was seen there: only the preview's drawing of it (`tools/desktop-preview`).

| Area | Tests | Real CLI, 2.1.348 unless said | Not verified |
| --- | --- | --- | --- |
| **Handoff notes** | `epoch` (paths on both systems, nested repositories, the three proofs, missing apart from not inspectable), `repro` (a worktree, notes elsewhere), `autopilot` (one retry, a later write taken), `handoffwait` (the wait says *written* at once) | Written, found, read by the fresh context, three times. A stale *missing* beside *Handoff written* was found here and fixed | A network share; a macOS or Linux disk |
| **Context epochs** | `epoch`, `repro` (the 701k figure after a clear; late and repeated readings; a reload), `autopilot` (room for a fresh context), `chaos`, `chaos2` | After each clear the size was unknown until the first answer, then 2%. The loop breaker stopped a context that began at its handoff point | A context that is really large |
| **Model and window change** | `repro` (1M to 200k under 500k: held for the person), `models`, `compactpoint` (Claude Code's own compaction point as it moves), `register` (effort never changed, four profiles, main and agents) | The model-switch question, with its figure; the compaction point raised from 367k to 819k and back at `/clear`, followed by the handoff point | A real switch of models on a large cache |
| **Fresh-first** | `settings`, `defaults` (defaults, every stock profile, the migration once), `runtime`, `chaos2` (a refused clear keeps the context, and no compaction), `autopilot` (compaction only where allowed) | Autopilot handed off by itself at 327k, before Claude Code's own 367k; no compaction in any session | A `/clear` that Claude Code refuses |
| **Background work** | `blockers`, `background`, `handoffwait`, `chaos`, `events` | A preview server was not waited for, kept running and answered after the clear; a 60-second job was waited for and its result recorded | Agents and workflows across a real clear; a job of hours |
| **Handoff recovery** | `autopilot`, `handoffwait`, `background` (commands, panel and state say the same; never into the old context), `supervisor` | `/cr handoff`; the panel's and the bar's ways out were drawn; the loop breaker's line | Each way out pressed in a real session |
| **Keep warm** | `keepwarm`, `cache`, `guardian`, `keepwarmscope` (the owner's two cases replayed with a clock: a new chat, a partial refresh; a pause through turns, a reload, a clear, two chats in a row; toggles, a late timer; the page's words for a pause on the terminal, VS Code, a phone and Desktop, 40 to 160 columns), `repro` (while a handoff waits), `changes` | Not run, by the owner's rule; read from the records of 28 refreshes of theirs | Nothing more: the owner tried both in their app on 17 December. `features/cache.ts` and `app/cacheGuardian.ts` are as they were |
| **Cold Resume Guard** | `operations`, `opsui` (Continue, Start fresh, Cancel, Compact; the words put back), `models` (why it did or did not ask) | The same dialog was used by the model-switch question | A cache that has really lapsed; Desktop; macOS |
| **Run continuity** | `chain`, `plan`, `evidence`, `operate` (checkpoints), `chaos`, `chaos2` (three contexts, a refused clear, a reload) | Milestones, the objective, checkpoints and the handoff's record carried across four contexts | Many hours |
| **Agents** | `agents`, `agentsplus`, `agentmodels`, `repro` (nothing is called *no subagents* on thin evidence) | One background agent: its line above the bar, its task and tool; *Stop* stopped it, *Resume* with a message made it finish, its result in *Earlier* | Workflows, teammates and nested agents on 2.0; *Message* to one that runs |
| **Permissions** | `permissions`, `opsui`, `register`, `codemode` (a call made by a script) | Every page drawn; nothing asked on top of Claude Code at *Default* | Managed settings of an organization |
| **Extensions** | `extensions`, `foundation`, `register` | Hide, light, manual, off, now, drop, packs, across `/clear` and a new session, request by request, on 2.1.348 and 2.1.289 | A real sign-in; a remote connector; whether the provider's cache keeps a conversation whose deferred tools changed |
| **Security** | `security`, `securityrun`, `securityui`, `overhead` (off: nothing looked at, loaded or timed) | A key masked in a read, a command, a failed command and an MCP answer, on both versions; a finding on the bar and the pages | Beside AI Traffic Control itself; false alarms over weeks of real work |
| **Runtime** | `operate` (ports for three systems, a port only on evidence, the same server twice, a taken port), `resources` | The server found on its port with its process and memory; *Processes* and *Services* | macOS, Linux, WSL, Docker, a remote session. No process outside Claude Code's own tasks is ever stopped, so a reused process number cannot be hit |
| **Supervisor** | `changes` (the one gate, the allowance, the count across a handoff), `signals`, `guard`, `blockers`, `chaos2` (no model asked) | A signal on both versions; *Model checks 0* in every session above | The two small checks of 1.x asking a real model |
| **UI** | `ui`, `opsui`, `analytics`, `signal`, `headline`, `companion`, `operate`, `extensions`, `securityui`, `glass`, `tips` (hover labels in view on every page at four places, three widths; where things stand, against the app's own pane), `sessions` (the run's contexts on the Dashboard, four surfaces at three widths; the status bar's cards), `scrolltrace` (every view narrow and wide, terminal, Desktop and mobile trees) | Every section at 150 columns, the main ones at 80, 100 and 200; the wheel; clicks; pickers; the three sizes of the bar; Kit | The Desktop app: wheel, trackpad, scrollbar, focus, the light theme in the app; a screen reader |
| **Desktop, in the app's own pane outside the app** | `tools/desktop-wire`: `pull.mjs` (34 pages with and without pictures, 53 turns of the wheel and the bar), `tips.mjs` (every label, by a real pointer), `barcards.mjs` (the status bar's cards, drawn again around the pointer's leaving), `bars.mjs`, `places.mjs` | The app's engine, 2.1.345; the wheel, Keep warm and the hover labels tried by the owner in the app on 17 December | The Dashboard's bars and the status bar's cards in the app's window |
| **Operations** | `operations`, `ops`, `events`, `notify` | A queued item, a watcher that parks the run; a file watcher that woke it once (both versions) | A notification seen to appear (this console has no channel for one, and the page said so); a watcher that fires after hours |
| **Performance** | `overhead` (an idle hour, every module off, no timer left), `historian` (two sessions at once), `history`, `ui` (an idle panel is not redrawn) | 2.4 to 3.5 ms per event in the sessions above, as the plugin timed itself (composing its part of the system prompt, each request and its answer, the end of each tool call; drawing is not timed); about 0.35 ms per tool call in a test of the hooks alone | Several real sessions for a day |
| **Code Mode** | `codemode`, from the documentation | Cannot run against a stand-in | A real Code Mode session |

## Found by the real CLI in this round, and fixed

None of these had failed a test; each has one now.

1. The point where Claude Code compacts by itself was read once, at load. It moves (at `/clear`, with the model, raised
   mid-conversation), so a handoff could come far too early or after Claude Code had compacted. `compactpoint`
2. The status bar ignored the rows Claude Code leaves it, so with a floating panel its readings were scrolled out of sight. `ui`
3. A rebuild on the last request before a handoff lost its evidence: the fresh context's transcript was read instead. `historian`
4. *Notes: missing* stayed on the page while a written handoff waited. `handoffwait`
5. A turn of plain commands read *Replied, no tools used*. `signal`
6. A finished run was told it had failed to hand over its milestones. `handoff`
7. The Dashboard named the handoff point that was set beside the one in force. `compactpoint`
8. After a click on *Resume*, the words typed for the agent went to Claude: the keyboard had stayed with the prompt box.
   `operations`
9. Pages: a rebuild's cause said twice, captions that touched, one sentence repeated down a list, a detail cut to one letter.
