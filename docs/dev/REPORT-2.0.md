# Project Sentinel 2.0: final report for review

16 December 2026, brought up to date on the 17th, when the owner had it released as **2.0.0**. On top of 1.8.0 (`1c245c6`; `git log 1c245c6..`
lists the commits). Specification: [PROJECT_SENTINEL_2_0_SPEC.md](../../PROJECT_SENTINEL_2_0_SPEC.md).

## In short

2.0 is built, and everything that can be checked without the Desktop app or a paid model has been. What was open when this was written, and
how it stands:

1. **The Desktop app.** The owner did not approve the first design there, then **approved the new one** (Sentinel Glass), and after trying all
   of it on 17 December: *the new visual direction looks good, preserve it*. They named three faults: the wheel that pulled back, Keep warm
   paused in a new chat or gone cold, hover labels cut off. Each has its cause and its fix, tested and seen in the app's own pane code
   outside the app ([LEDGER-2.0.md](LEDGER-2.0.md)), **and confirmed by the owner in the app.** They then asked for the run's contexts as bars at
   the Dashboard's end and named a fourth fault, cards over the status bar that stayed open: both done, and seen in the app's own pane code
   only.
2. **CI.** It runs on Linux, macOS and Windows with the latest Claude Code, and on Linux with 2.1.289, when this is pushed to `main`; the tag
   follows once it is green.
3. **A real model.** Every live session was answered by a stand-in for the API. What Anthropic's service does with the cache was
   never tested, on purpose.
4. **The release**, on the owner's word.

## What each label means

**T** tests with a made-up host and clock (930, on Claude Code 2.1.351, 2.1.348 and 2.1.289, the oldest version supported).
**C** seen in a real Claude Code on Windows, with the stand-in: real tools, hooks, `/clear`, drawing; no model.
**P** drawn by the Desktop preview, or by the app's own pane code outside the app. **D** seen in the Desktop app by the owner: the new
look, tried as a whole on 17 December, and the three fixes after it.

## The scope, item by item

| Spec | Item | State | Evidence | What is missing |
| --- | --- | --- | --- | --- |
| request | The 844k rebuild explained | Done as far as the evidence goes | [The incident](INCIDENT-2026-12-16-cache-rebuild.md), from the machine's records | The cause stays *suspected* |
| request | Rebuild diagnostics: confirmed, suspected, ruled out, not observable | Done | T, C (read from Claude Code's own records, also across a handoff) | One on Anthropic's service |
| request | Persistent Analytics & History, four views, incidents until seen | Done | T, C, P | D |
| 2.1 | The handoff: notes, check, clear, one continuation | Done | T, C (by command and by itself) | A long real run |
| 2.2 | `session.load` instead of `/clear` | Not adopted | Declarations; refused from a command (C, headless) | Never tried by hand in a terminal |
| 2.3 | Fresh-first, compaction only when chosen | Done | T, C | A `/clear` that is refused, live |
| 2.4 | Background work and the supervisor | Done | T, C (a server left running, a job waited for) | Agents and workflows across a real clear |
| 2.5 | Run checkpoints | Done | T, C | Continuing from one, live |
| 3.1 | Claude Code's own cache reading, beside ours | Done, read only | T | Its values on a real cache |
| 3.2 | Cache Change Guard | Done | T, C (asked at 248k, staged, applied at the clear) | |
| 3.3 | Frontier Max without effort | Done | T, C | |
| 4.1–4.3 | Eight sections, the design system, the Dashboard, the status bar in three sizes | Done | T, C (80 to 200 columns), P (dark and light), D | Cards of one's own choice on the Dashboard were not built |
| 4.4 | The wheel that pulls back on Desktop | **Done, confirmed by the owner in the app** | Reproduced in the app's own pane with the owner's engine and geometry, its cause found and put right: 48 faults in 53 turns before, none after (`tools/desktop-wire/pull.mjs`, T) | Which listener in the app measures the page |
| 5 | Context Intelligence, Activity | Done | T, C, P | Tokens per milestone are not shown: no figure there would be honest |
| 6.1 | Skills: Auto, Light, Manual, Off, pins | Done | T, C on both versions | |
| 6.2 | MCP servers and connectors | Partly, by decision | T, C | Hide and hold are built. Adding, signing in and removing stay Claude Code's `/mcp`; *always loaded* is not offered |
| 6.3 | Plugins, single tools | Partly, by decision | T, C | Plugins are shown; Claude Code's `/plugin` turns them on and off |
| 6.4 | Capability packs, Smart Extensions | Done | T, C | |
| 7 | Agent Command Center, per-agent models and access | Done | T, C (one agent: run, stop, resume) | Workflow recovery was not built. Claude Code gives no cost per agent and no progress |
| 8 | Runtime Manager | Done | T, C (Windows) | macOS, Linux, WSL, Docker, remote. It stops only Claude Code's own tasks |
| 9 | Sentinel Security, off by default | Done | T, C on both versions | Beside AI Traffic Control itself |
| 10 | Supervision by rules, one gate for model calls | Done | T, C | No optional AI check was added, by decision |
| 11 | Watchers for files, ports, tasks, the usage window | Done | T, C (a file) | CI and MCP events were not built: they need the network or another service |
| 11 | System notifications | Done | T, C (the refusals, in words) | None was seen to appear |
| 12 | Modules with real Off switches | Done | T | Several sessions for a day |
| 12 | Code Mode | Handled, from its documentation | T | No real Code Mode session |
| 13 | The regression matrix, the chaos test | Done | [REGRESSION-2.0.md](REGRESSION-2.0.md) | What its last column lists |

## What the specification asks to be confirmed

- **Frontier Max no longer changes the effort.** Its setting, the profiles' and the per-request override are gone. A test sends
  main and agent requests through four profiles: each goes on exactly as Claude Code made it.
- **The compact fallback is off** in the defaults and in every stock profile. No session in this work compacted.
- **Fresh transitions do not loop.** Three handoffs within 30 minutes, or a fresh context at its handoff point within two turns,
  stop Autopilot. The second was seen live.
- **Keep Warm has not been changed.** `features/cache.ts` is identical to 1.8.0's. `app/cacheGuardian.ts` gained two fields that
  start as `null` and are read by the panel only. Its logic, timing, forks and limits are the same, and its tests pass.
- **No new model calls.** The only ones are the two of 1.x (an unclear early stop, an unknown background task). They can be turned
  off, and a run makes at most 24. Analytics counts them; every live session here shows 0.

## Found late, by the real terminal

The last session ran the build in a real Claude Code and found faults no test had caught. All are fixed, with tests; the list is
in the matrix. Two matter most:

- **Claude Code now compacts by itself near 400k tokens on most 1M models** (rolling out). Project Sentinel read that point once, at
  load, and it moves. A handoff could come far too early, or after Claude Code had already compacted. It is now followed.
  **For the owner:** with a threshold of 70 or 80 percent, handoffs will come at about 317k unless you raise Claude Code's point
  with `/autocompact`. The panel says so when it happens. 1.8.0, which is installed now, still has this fault.
- **Words typed after pressing *Resume* on an agent went to Claude.** The field now takes the keyboard.

## Figures

| | |
| --- | --- |
| Code since 1.8.0 | 115 files of the plugin: 23,499 lines added, 2,799 removed; tests: 6,564 added |
| Tests | 930 pass on 2.1.351, 2.1.348 and 2.1.289, with types, strict validation and the source rules |
| Hook time per tool call | about 0.2 ms with every module off, 0.35 ms as installed, 0.8 ms with every module on |
| Per event, as the plugin timed itself live | 2.4 to 3.5 ms |
| Security, off | nothing is looked at, loaded or timed |
| Security, on | 0.35 ms per command; 0.4 ms for 20 KB read; 2.6 ms for 200 KB; with every rule on, 2 ms and 18 ms |
| An idle hour (simulated) | nothing is written, started or asked, and no model is called; no timer is left after the end |

Figures are from this one Windows machine.

## Updating from 1.8

- Settings move once, in one step that is safe to repeat. The effort fields go and the person is told. The compact fallback goes
  off for installs on a stock profile; a profile the person saved keeps what it had.
- Runs, history, the Quest log and the cache memory are kept. Security starts off. Notifications, run supervision, Services & Ports
  and Analytics start on; each has a switch in Settings → Modules.
- **Going back to 1.8.0** was tried with its own code over a store 2.0 had written: it loads, and the threshold, Keep warm,
  permissions and profile stay. **One catch: 1.8.0 finds no effort for Frontier Max and takes its own default, `max`**, so every
  request would go out at that effort. Set it in 1.8.0's Behavior page, or turn Frontier Max off before going back. The switches
  2.0 added are lost at the first change saved there; history, incidents and extension choices have keys of their own and stay.

## For the owner to know

- 2.0 reads more than 1.8 did: the time (never the content) of the sign-in file, the end of the transcript after a costly rebuild, a
  background task's output file when its page is opened. On Windows it runs one fixed script that lists the listening ports.
  A Security scan reads project files, only when pressed. `SECURITY.md` and the plugin's README say all of it; a reviewer of the
  plugin directory may ask.
- With Security set to *Mask*, what Claude reads is changed. The skill list Claude Code sends is narrowed by your choices.
- Settings are shared by all projects: one that waits for a fresh context is taken by the next session that starts, wherever it is.
  Extension choices belong to the project.

## The release

1. The owner's check of the three fixes in the app: done, 17 December.
2. CI on Linux, macOS and Windows: on the push to `main`, before the tag.
3. The version in both manifests and `VERSION`, the changelog's date, the tag `project-sentinel--v2.0.0`.

Left for later, and said so in the README: several days of real work on it, a run on macOS or Linux by a person, a Code Mode session.
