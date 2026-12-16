# Project Sentinel 2.0: development ledger

Branch `sentinel-2.0`, from 1.8.0 (`1c245c6`). Specification: [PROJECT_SENTINEL_2_0_SPEC.md](../../PROJECT_SENTINEL_2_0_SPEC.md),
plus the owner's two requests of 16 December 2026 (the unexplained rebuild; persistent Analytics & History). No tag,
publish or release without the owner's review. Each line here is done and tested, or says it is not.

## Done

| What | Where | Proven by |
| --- | --- | --- |
| Frontier Max is its policy only: no effort setting, profile effort or per-request override; `turn.step` passes every request on unchanged | `register.tsx`, `core/settings.ts`, `core/policy.ts` | `register.test.ts` (four profiles, main and agent requests) |
| Compact fallback off in the defaults and every stock profile; a refused clear keeps the context and waits | `core/settings.ts`, `core/profiles.ts` | `runtime.test.ts`, `settings.test.ts` |
| Migrations as one pure, once-only step (generation 4) | `core/migrations.ts` | `defaults.test.ts` |
| The 844k rebuild explained as far as the evidence goes | [INCIDENT-2026-12-16](INCIDENT-2026-12-16-cache-rebuild.md) | the machine's own records |
| Rebuild evidence, as a pure module: confirmed, suspected, ruled out, not observable | `features/rebuild.ts` | `rebuild.test.ts`; `tools/replay/rebuilds.mjs` over real history |
| History and incident models, as pure modules (bounded, mergeable, retention) | `features/history.ts`, `features/incidents.ts` | `history.test.ts` |
| The three wired: counted when it happens, explained 1.5 s later, kept as an incident across `/clear`, reload and restart | `app/historian.ts`, `app/runtime.ts` (`onCacheMiss`, `noteAnswered`) | `historian.test.ts` (the 844k case end to end; races, replays, stale cost, reload, Analytics off) |
| `/cr incidents`, `/cr ack`, `/cr history` (export, forget, keep, on/off) | `app/historyCommands.ts` | `historian.test.ts`; export, forget and the list run headless in the real CLI 2.1.348 |
| The plugin's own overhead measured (hook time, notes, auxiliary calls) | `Runtime.measured`, `Historian.hookTime` | `historian.test.ts` (counts); figures not looked at yet |
| The Cache Change Guard wired: one question per change, staged in the store, applied once at a fresh context (a clear, a compaction, a session that starts fresh) before the first request | `app/changes.ts`, `Runtime.request`, `applyQuietly`, `ui/pane/frame.tsx` (`changeCards`), `/cr change` | `changes.test.ts`, `ui.test.ts` (terminal and desktop) |
| One gate for the two small model checks (`supervisor.calls`, `perRun`, counted on the run as `run.aux`) | `Runtime.mayAskModel` | `changes.test.ts` |
| Claude Code's own cache reading kept beside ours (`rt.nativeCache`, `CacheView.native`); tools worth loading early told to a fresh context | `runtime.ts`, `views.ts`, `prompts.ts` | `changes.test.ts` |
| The panel rebuilt: eight sections and their views, beside the page when wide, cards in two columns | `ui/nav.ts`, `ui/primitives.tsx`, `ui/pane/*` | `ui.test.ts`, `opsui.test.ts` (terminal, desktop, mobile; every view narrow and wide); looked at in `tools/desktop-preview`, dark, not light |
| Context → Analytics, its charts, an incident from the status bar to its evidence to "seen" | `ui/pane/analytics.tsx`, `ui/charts.tsx` | `analytics.test.ts`, over a synthetic record |
| The panel reads only what it draws, with no running clock | `app/panelViews.ts`, `app/publisher.ts`, `register.tsx` | `ui.test.ts` (two idle minutes of machine readings publish nothing to it) |
| The status bar's three sizes, chips that open what they are about; settings search, profile preview, Modules | `ui/hud.tsx`, `ui/pane/settings.tsx`, `ui/settingsIndex.ts` | `ui.test.ts`, `analytics.test.ts` |
| Run checkpoints; the run's journal; Runtime → Processes, Services, the tool log's search; what fills the context; the mask over what is shown | `features/checkpoints.ts`, `journal.ts`, `services.ts`, `contextUse.ts`, `core/mask.ts`, `app/checkpoints.ts`, `journal.ts`, `services.ts`, `runtimeCommands.ts` | `operate.test.ts` (made-up machines for three systems, the Runtime, the pages); the Windows script run once on this machine (about 1 s); pages looked at in the preview |
| Extensions: the list of skills, held servers and offered tools answered by the project's choices; packs, suggestions, Automatic, per-agent access. Choices are written as changes to what the store holds, so sessions open at once never undo each other's; what a context was given is kept for its reload or resume; tools that wait to be loaded change at once, with the cache kept | `app/extensions.ts`, `features/extensions.ts`, `register.tsx`, `ui/pane/extensions.tsx`, `agentPolicy.tsx` | `extensions.test.ts` (25: the class, the commands, the pages on both surfaces); real CLI 2.1.348 and 2.1.289 in running conversations against `tools/stub-api` (hide, light, manual, off, now, drop, packs, `/clear`, a new session), each request compared with the one before; the pages in the preview |
| Security's engine and its class, **not reachable yet**: rules over text (credentials, personal numbers, instructions from outside, code), calls read by the shell tokenizer, the person's own patterns made safe by construction, findings kept masked, scans on request | `features/security/*`, `app/security.ts`, `Runtime.askPerson`; attribution in `third-party/ai-traffic-control` | `security.test.ts` (23), `securityrun.test.ts` (7: off does nothing, told, masked, asked, refused, scanned); measured against upstream's own fixtures (`.build/dev2/seceval.cjs`, development only) |
| API capability matrix | [CAPABILITIES.md](../CAPABILITIES.md) | scratch probes on 2.1.348 and 2.1.289, headless |

## Switches with nothing behind them yet

`security`, `supervisor.signals` and `notify` in `core/modules.ts` are settings nothing reads: each gets its switch (leaves
`PENDING_MODULES` in `ui/pane/settings.tsx`) with its feature.

## Not done

- **Security, still to do (in this order).** (1) Call it: `rt.security.before` in `Runtime.beforeTool` after the Deny check
  (`isApproved` skips `askFirst`), `after` in `register.tsx`'s `tool.call` hook (answer `{ result, isError? }` without `ref` and
  `text` when it masks), `prompt` in `prompt.submit` after the guards (use its text from there on), `takeAgentNote` in
  `classic.PostToolBatch` for an agent's batch, `load` at the session's start when on, `settingsChanged` in `reconfigure`,
  `flush` at a turn's and the session's end, `stop` in `stopTimers`. (2) See in a real request, on both versions, that a masked
  result is what Claude reads (`tools/stub-api/drive.mjs`, a scripted `Bash` or `Read` call), and time it off and on.
  (3) Pages: Overview, Findings, Permissions (there), Rules, Exceptions, Scans: `ui/nav.ts` (atom key `security`),
  `register.tsx` (`securityAtom`), `frame.tsx`, `kit.ts` and `actions.ts`, the section's badge (`openWeighty`), the settings
  search; take `security` out of `PENDING_MODULES`. `ACTION_WORDS` and `isActionOf` are in `app/security.ts`. (4) Commands:
  `/cr security [on|off|test <text>|rule …]`, `/cr findings [seen|accept]`, `/cr scan [changed|setup]`. (5) SECURITY.md (what is
  read, kept and changed; what it cannot see), CONTRIBUTING's rule on project-file reads (a scan reads them, only when
  pressed), CONFIGURATION, README, CHANGELOG.

- **Nothing of the new panel was seen in the Desktop app or a real terminal.** To look at there: the section column and its
  filled row (`backgroundColor` corners), the pressable status bar cells (`Button` holding a `Box`, only from 2.1.337), the
  section icons, figures a size larger, charts stretched to their place, the light theme. In the preview a long headline wraps
  in a narrow status bar (its inner texts carry no `wrap`), worst in the one-line size: check whether the app does it too.
- The scroll bug: the needless redraws are gone; its cause is not traced (below).
- A task's output path is known to the runtime that saw it start: after a reload *Output* is not offered for it.
- No page draws `run.aux` (small model checks used of the run's allowance); Analytics counts them.
- `PENDING_MODULES` in `ui/pane/settings.tsx` hides the switches of modules with nothing behind them (`security`,
  `supervisor`, `notify`): take each out with its feature, and give a new place its entry in `ui/nav.ts`, `ui/pane/frame.tsx`
  and `ui/settingsIndex.ts`.
- **README and `docs/CONFIGURATION.md` do not describe milestones 5 and 6 yet** (checkpoints, Runtime's pages, the journal, the
  four kinds of skill choice, holding a server, packs, Smart Extensions, Agents → Access). CAPABILITIES, SECURITY and the
  changelog do.
- Never exercised live: the evidence read after a real rebuild (the engine's calls for it were probed one by one, ranged
  `$.fs.read` excepted: the probe's transcript was not on disk yet).
- CI has not run on this branch. `session.load` was not tried interactively; it rejects from a command and outside the
  terminal, and the decision is to stay on `/clear`.
- The README's pictures are 1.x's, and say so.

Reference files kept for development (git-ignored, `.build/dev2`): `docs` (the public mod declarations, the engine
interface read in full, the caching docs, the changelog), `evidence/store.json` (the plugin's store right after the
incident), `patchlib.py` (exact-text patches), `probes` (scratch plugins that try engine calls, event patterns and, in `ui`, drawing props),
`asar.py` and `slice.py` (search the Desktop app's bundle, print a stretch of one file; both only read),
`aitc` (AI Traffic Control at `bf619053`: licence, file tree, its rules in `rules/` and their samples in `fixtures/`),
`secrelax.sh [relax]` then `seceval.cjs [pack or rule] [n]` (our Security rules over those samples; `relax` takes the placeholder
check off, as most of their keys are alphabet runs), `floor.sh` (strict validation and every test on 2.1.289). `.build/types348`
holds the 2.1.348 declarations; the ones laid beside the plugin are 2.1.325's. gstack's `/browse` does not start on this
machine (and adds a `.gstack/` line to `.gitignore`: undo it). `gh` is not installed. The docs are served as Markdown: fetch
`https://code.claude.com/docs/en/<page>.md`.

## The Desktop scroll bug: what the app's code shows (Claude Desktop 19.9903, read only)

Read from `ion-dist.asar` in the app's folder, file `assets/v1/c2719cf1b-CKJmFd9k.js`, around byte 191,300 to 197,600. Not
reproduced yet, so none of this is a proven cause.

- The pane is a native scroll box. On each animation frame with a scroll it sends the engine the new row offset
  (`round(scrollTop / cell height)`) with `bodyRows` and `contentRows`, which raises `ui.scroll`. **When the latest reply
  names another offset than the one sent, the app sets `scrollTop` to that row.** That is a way for a wheel scroll to be
  pulled back; dragging the scrollbar takes the same path.
- The offset is rounded up or down while the engine clamps to `contentRows - bodyRows`, so at the bottom edge the two may
  differ by a row and pull back. A guess from the arithmetic, to be checked.
- `scroll.offset` is part of the pane's props, so **every row scrolled asks our hook to draw the whole page again**. Until
  `96b531e` the pane's hook also read the status bar's model, whose load series change every two seconds, and its own model
  carried the load's words and milliseconds: it was drawn again every two seconds on every page. Each such answer may name an
  offset the wheel has already left. That is gone; whether it was the cause is not shown.
- The app does not reset the scroll on a redraw by itself. It does follow the end after a reply with `follow_end`.

Next: in a disposable Desktop chat, trace `ui.scroll` (offset sent, the answer, `bodyRows`, `contentRows`) with a hook that
only passes it on, scroll at the top, middle and bottom, idle and during a turn.

## What the panel may draw on each engine (probed with `claude plugin test` on both)

- **2.1.289 refuses the whole drawing for one prop it does not know.** So a newer prop is drawn only when the engine is new
  enough: `size`, `weight`, `mono`, `tabular` on `Text` and named spacing from 2.1.299; `overflowY="scroll"` (a pinned header,
  terminal only; Desktop drops it) and cards inside a `Button` from 2.1.337. A `Button` with element children is refused on
  2.1.289. `Progress` is missing from the 2.1.289 table. `$.ui.notify` came in 2.1.295, `isDeferred` on a tool in 2.1.293.
- Both accept `backgroundColor` (theme key or `#rrggbb`), `hover` on a keyed `Box`, `position: "absolute"`, rounded borders.
- `on('ui.render', …)` must be a direct statement in `register`: wrapped in a helper, the module does not load.

## The panel, as built

`ui/nav.ts` is the one list of places: give a new view its models there, its page in `frame.tsx`, its words in the settings
search. Views still to come: Security → Overview, Findings, Rules, Exceptions, Scans; Settings → Notifications. In a `.tsx` file never name a local `h`: JSX
compiles to it and the page is then skipped at run time. The type check does not notice; `npm run source` does.

## Decided

- Incidents are always kept. Extended analytics is a module the person can turn off. No timer of its own: writes ride
  turn ends and requests, batched, through compare-and-set where the engine has it (2.1.333), else read-modify-write.
- One store key per project (`history.p.v1.<key>`), plus the incident list and the learned tool loads. The store holds 4 MiB
  for the whole plugin: keep all history under about 1.2 MB.
- Evidence is read only when a large rebuild has happened: the transcript's last 512 KB, then 4 MB, for Claude Code's
  `api-request` lines. No `http.fetch` hook (it would pass every prompt through the plugin) and no telemetry hook.
- The sign-in evidence is the file's time only, never its content. Say so in SECURITY.md, and to the owner: a directory
  reviewer may ask about it.
- Keep warm is untouched. Its log is read for the counts; `features/cache.ts` and `app/cacheGuardian.ts` keep their behaviour.
- The floor stays 2.1.289. A hook on an event the engine does not know stops the whole module from loading, so newer events
  are reached by a namespace pattern with a matcher: `on('tool.*', { for: ['list', 'call'] }, …)` is `tool.offer`,
  `on('session.*', { status: /./ }, …)` is `session.state`. Both load and stay silent on 2.1.289.
- Skill visibility: answer Claude Code’s questions, never write the settings. Claude Code reads the settings only at a
  session’s start, so the list of skills itself is answered
  (`prompt.attachment`, both versions) and `skillOverrides` carries `off` alone.
  Servers: hold them at `mcp.connect`. Seen in real requests from 2.1.304 and 2.1.323. Tools (from 2.1.331): `tool.offer`, which the engine itself defers to the next fresh context unless
  the answer says `breakPromptCache`.
- Auxiliary model calls: only the two from 1.8, to go through one gate (`supervisor.calls`, `perRun`). No new ones.
- AI Traffic Control is Apache-2.0 (Copyright 2026 AKA Security), `bf619053ce80f72b3d65922ed6e4ee5f531e19cc`. Rules live in
  `rules/<pack>/<rule>.json`. Adapt selectively; ship its LICENSE text and a NOTICE that marks what was changed.
- Security is off by default. New optional intelligence makes no model call by default.
- Eight destinations: Dashboard, Run, Context (Now, Cache, Autopilot, Analytics), Agents, Runtime, Security, Extensions, Settings.

- Project Sentinel stops no program outside Claude Code's own tasks, so nothing has to verify a process before a stop.
- Checkpoints and the journal live in the run record (bounded), not under keys of their own.

## Facts about the engine

- Claude Code merges the settings when a session starts and when a settings file or the loaded plugins change, not at
  `/clear`. The skill list is asked about (`prompt.attachment`, `skill_listing`) at each context's start, on 2.1.289 too.
- `tool.offer` without `breakPromptCache` changes nothing in a running conversation but the calls. With it, hiding or showing
  tools that wait to be loaded adds one line and keeps every byte before it, thinking included; a changed skill list rewrites
  the conversation from its first message. Seen against the stand-in, not against the real service.
- A hook on `tool.call` may answer another `result` after the tool ran: Claude Code checks it against the tool's output shape,
  renders it for Claude and records that one (read in the declarations; not seen yet).
- In a test, one event may be answered twice only where one of the two has a matcher; `state.get` and `tool.list` are free.

- Claude Code names a background command's output file in the result's text (`Output is being written to: <path>.output`).
- `$.process.run`'s parent is the Claude Code process itself: that is how a listener is told to be this session's.

- Installed: CLI 2.1.348, Desktop's engine 2.1.345. Floor: 2.1.289. The public declarations type-check the plugin cleanly;
  only test fixtures need the newer `AgentInfo` fields.
- `$.session.usage().promptCache` (2.1.333): `isWarm`, `expiresAt`, `ttl`, `lastMissCauses`, `recacheTokens`.
- `$.session.info().transcriptPath`; `$.fs.read(path, { offset, length })`, at most 4 MiB; `$.session.redact(text)`.
- `$.state` under `plugin: 'engine'` (2.1.333): MCP servers, loaded plugins, permission mode.
- `$.session.load` works in the terminal only, so Desktop handoffs stay on `/clear`.
- Effort changes keep the cache on Opus, Sonnet and Haiku 5.5 and Fable 5.1 and later; output styles keep it everywhere.
  Fast mode, dropping old images and an automatic model fallback do not.
