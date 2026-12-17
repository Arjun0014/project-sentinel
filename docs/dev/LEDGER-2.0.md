# Project Sentinel 2.0: development ledger

**Released as 2.0.0 on 17 December 2026**, on the owner's word after they had tried the three fixes of session 13 in their app ("all
looks good, the scroll issue is also fixed"). Branch `sentinel-2.0`, from 1.8.0 (`1c245c6`). Specification: [PROJECT_SENTINEL_2_0_SPEC.md](../../PROJECT_SENTINEL_2_0_SPEC.md),
plus the owner's two requests of 16 December 2026 (the unexplained rebuild; persistent Analytics & History).  Each line here is done and tested, or says it is not.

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
| Security, reachable: hooks on messages, calls and results; pages Overview, Findings, Rules, Exceptions, Scans; `/cr security`, `/cr findings`, `/cr scan`; attribution in `third-party/ai-traffic-control` | `app/security.ts`, `securityCommands.ts`, `features/security/*`, `Runtime.lookedAt`, `lookedAtPrompt` | `security`, `securityrun`, `securityui.test.ts`; a masked file read, command, failed command and MCP answer seen in the requests of a real CLI on 2.1.348 and 2.1.289; cost measured (`.build/dev2/bench.sh`, figures in SECURITY.md); pages seen in the preview |
| Event watchers: a file, a port, a background task, the usage window, each with a latest time | `features/watchEvents.ts`, `app/operations.ts` (`armWhen`, `armLooks`) | `events.test.ts`; a file watcher woke a real CLI once on both versions |
| Run supervision by rules; system notifications; `/cr module`, `/cr notify` | `features/signals.ts`, `app/notifier.ts`, Settings → Notifications | `signals.test.ts`, `notify.test.ts`; a signal and the notify answers seen in the real CLI on both versions (headless: `no-surface`; 2.1.289: not available) |
| The 2.0 chaos test and the overhead tests (an idle hour, every module off, no timer left at the end) | `tests/chaos2.test.ts`, `tests/overhead.test.ts` | themselves; hook time per call measured: about 0.2 ms with every module off, 0.35 ms as it comes, 0.8 ms with every module on (2.1.348) |
| README, the plugin's own README (the directory's disclosure), CONFIGURATION, ORCHESTRATION, ARCHITECTURE §11, DESIGN, TROUBLESHOOTING, SECURITY brought up to milestones 5 to 8, then to the sections' present names | `docs/`, `SECURITY.md` | read against the code; every link and anchor checked |
| Claude Code's compaction point followed as it moves; the bar in the rows it is given; a rebuild's evidence across a handoff; the waiting page; commands counted; Code Mode scripts | `Autopilot.isCompactPointDue`, `Runtime.noteBreakdown`, `refreshFill`, `autopilotContext`; `partsLeftOut` in `ui/hud.tsx`; `Historian.explain`; `features/activity.ts` | `compactpoint`, `ui`, `historian`, `handoffwait`, `signal`, `handoff`, `codemode.test.ts`; all but the last found and seen fixed in the real CLI |
| The real terminal: every section at 150 columns, the main ones at 80, 100 and 200, the wheel, clicks, pickers, the three bar sizes, Kit, an agent, a finding, the cache question, handoffs by hand and by itself | `.build/desk` (scripts below) | pictures in `docs/images`, the rest in `.build/desk/walk` |
| The regression matrix | [REGRESSION-2.0.md](REGRESSION-2.0.md) | read against the tests |
| The final report; going back to 1.8 | [REPORT-2.0.md](REPORT-2.0.md) | 1.8.0's own code run over a store 2.0 wrote |
| Desktop's own look on every page of the panel, the status bar and the minimized panel | `ui/desk/*`; facts shared through the pages in `ui/pane/` | `glass.test.ts`; every page and the bar by the app's own pane code, in both themes; every page on the other surfaces the same before and after. On 17 December, after session 13's fixes, the pages were drawn again for the terminal, VS Code and the phones and compared with those of before the look (`feb212a`): 677 drawings each, none missing; but for the clock's own drawings and Kit, one sentence differs, changed on purpose (what a blocked run does next, `features/resume.ts`). **The owner tried the whole look in the app on 17 December and approved it** |
| The wheel that pulled back; a pause of Keep warm's kept to its chat, the lifetime from Claude Code; hover labels in view | `ui/desk/parts.tsx` (`art`, `span`), `app/keepWarm.ts`, `features/keepWarmScope.ts`, `ui/desk/tips.tsx`, `ui/desk/measure.ts` | `glass.test.ts`, `keepwarmscope.test.ts` (also what the page says of a pause, on all four surfaces), `tips.test.ts`; `tools/desktop-wire/pull.mjs`, `tips.mjs`, `places.mjs` in the app's own pane |
| The run's contexts at the Dashboard's end, each bar with its own facts under the pointer; the status bar's cards that stayed open (both asked for by the owner on 17 December, after the three fixes) | `ui/desk/contexts.tsx`, `sessionFacts` in `ui/pane/run.tsx`, `CardNumbers` and `readingKey` in `ui/desk/bar.tsx` | `sessions.test.ts`; `tools/desktop-wire/bars.mjs`, `barcards.mjs` in the app's own pane: the old build fails some 30 times, the new one never. **Not yet seen in the app's window** |
| The Desktop side without the app | `tools/desktop-wire` | a real CLI 2.1.348 attached to as the app attaches; the app's own pane code and styles in a Chromium; a real wheel |
| API capability matrix | [CAPABILITIES.md](../CAPABILITIES.md) | scratch probes on 2.1.348 and 2.1.289, headless |

## Not done

- **The Desktop look is approved** and tried in full by the owner (17 December: *preserve it*), the three fixes of session 13 as well. What
  came after them, the Dashboard's bars and the status bar's cards, they have still to see in the app. The installed app (19.9903.1) never asks for the minimized panel, so that one is drawn in the lab only.
- **The owner's Desktop loads `plugins/project-sentinel` of this folder** (the marketplace is this directory), over their real store:
  build in a worktree of its own. A conversation keeps the version it was started with: on 17 December this one, open since the 16th at
  13:12, still ran 1.8.0 (its policy text names an effort, which 2.0 does not), while a newer one had written 2.0's entries to the store.
  So what the owner sees in a long conversation may be 1.8.0.
- Seen in the app through their screenshots: every section draws, the section column's active row is a hard-edged block (no rounded
  corners), fields are narrower than their placeholders. Not seen: the light theme, figures on real long runs.
- The scroll bug: found, reproduced and put right in the lab on 17 December (below), and gone in the owner's app.
- **No session can be given control of the Claude app's window** (asked on 17 December: refused for good, by design). What only the app
  itself can show is the owner's to look at.
- A task's output path is known to the runtime that saw it start: after a reload *Output* is not offered for it.
- No page draws `run.aux` (small model checks used of the run's allowance); Analytics counts them.
- The evidence of a rebuild was read live, from a real Claude Code's own request records, but every rebuild was the stand-in's
  (it reports no cache read). One on Anthropic's service has not happened with 2.0 running.
- Code Mode was not run: it does not start against a stand-in, and turning it on for a real account is the person's choice.
- Security was not run beside AI Traffic Control itself (only its rules and samples are here).
- A notification was never seen to appear: headless sessions answer `no-surface`, and the Windows console has no channel Claude Code
  knows (the page says so).
- `session.load` was not tried interactively; it rejects from a command and outside the
  terminal, and the decision is to stay on `/clear`.
- The README's Desktop pictures are made-up data drawn by the app's own pane code outside the app, and say so (`.build/dev2/readme.sh`).

Reference files kept for development (git-ignored, `.build/dev2`): `docs` (the public mod declarations, the engine
interface read in full, the caching docs, the changelog), `evidence/store.json` (the plugin's store right after the
incident), `patchlib.py` (exact-text patches), `probes` (scratch plugins that try engine calls, event patterns and, in `ui`, drawing props),
`asar.py` and `slice.py` (search the Desktop app's bundle, print a stretch of one file; both only read), `exegrep.py` (the same for
Claude Code's own program: its words for each request are in it),
`aitc` (AI Traffic Control at `bf619053`: licence, file tree, its rules in `rules/` and their samples in `fixtures/`),
`secrelax.sh [relax]` then `seceval.cjs [pack or rule] [n]` (our Security rules over those samples; `relax` takes the placeholder
check off, as most of their keys are alphabet runs), `floor.sh` (strict validation and every test on 2.1.289). `.build/types348`
holds the 2.1.348 declarations; the ones laid beside the plugin are 2.1.325's. gstack's `/browse` does not start on this
machine (and adds a `.gstack/` line to `.gitignore`: undo it). `gh` is not installed. The docs are served as Markdown: fetch
`https://code.claude.com/docs/en/<page>.md`.

## The Desktop scroll bug: found (17 December 2026, session 13)

**What happens** (Claude Desktop 19.9903.1, engine 2.1.345; read in its pane's code, seen in its own pane in the lab):

1. Each row scrolled asks for the page again, and each answer replaces the panel's whole tree.
2. To keep pictures from loading anew, the app first takes every `<img>` of the page on show that the next one has too, and puts it
   into the next one (`t9`: `n.forEach((e, t) => t.replaceWith(e))`), and only then swaps the trees.
3. While a control of the panel has the focus, the swap removes it, and the browser sends `focusout` at once, the old page still there
   without its pictures. Any listener that measures the page then makes the browser lay it out, shorter, and set the scroll back to that end.
4. The pictures come back, the place does not. The next turn of the wheel does it again.

**How it fits the owner's traces** (their geometry: 641 px, 36 rows, scale 1.25): what a page loses without its pictures is 32 px on
Operations (their rows 12 > 10), 70 on Display (13 > 10), 40 on Behavior (15 > 13), 32 on Handoffs (19 > 17), 88 on Context → Now (15 > 10), 82
on the Dashboard (14 > 10). Dragging the scrollbar helped for a while because a press there takes the focus off the control.

**Not shown**: which listener in the app's window measures. Its page has over a hundred for `focusout` and `blur`; the lab has none, which is
why some 350 turns of the wheel before never moved it. With one that measures, the old build fails 48 times in 53 turns
(`tools/desktop-wire/pull.mjs "<folder of the old plugin>"`), the new one never. The app is the version its code was read from on
16 December, so no update since is the cause.

**Put right on our side**: every picture in the flow sits in a `Box` that keeps its size (`art`, `span` in `ui/desk/parts.tsx`), so the page is as
tall without them, whoever measures. 34 pages at 641 and 1400 px: none changes. `tests/glass.test.ts` refuses a picture without such a place. The
plain look on an older Desktop engine (before 2.1.337) is not covered: 2.1.289 refuses sizes with a fraction.

Also found: a scroll of ours the app refused left its name on the person's next move in the trace (*by itself*), and a deep link that was
still trying could pull a person who had moved on. Both put right (`ScrollTrace.stayed`, `Runtime.onceDrawn`).

## The status bar's cards that stayed open (17 December 2026)

The owner's screenshot: the cards of the machine and of the plan's use, open at once, the pointer on neither. Two causes, both read in the
app's code (19.9903.1, its chunk of the pane: `Kx`, `ME`, `$h`) and reproduced in it with a real pointer (`barcards.mjs`):

1. The app closes a card 150 ms after `pointerleave`. At each new drawing it notes which cards are open (`drop`), and in the new one opens
   those whose box has the same id (`bind`), or where `:hover` or `:focus-within` holds. The id is a count of the keyed Boxes so far (`b12`),
   not their key. Drawn within the 150 ms the card opens again; its box never had the pointer, so no `pointerleave` ever closes it.
2. A reading that was pressed keeps the focus, which the app puts back after each drawing: `:focus-within` opens its card every time.

Put right on our side: no card has an id one had in the last three drawings (`CardNumbers`, a few empty keyed Boxes at the bar's start, only
when the drawing differs), and a press gives a reading's button another key (`readingKey`), so the app finds nobody to hand the focus to. (A
first try left the pressed reading without a card while its page was open; the card was back as soon as the panel went elsewhere with the focus
still there, and `barcards.mjs` said so.) What it costs: under a
pointer at rest the card may be away for one frame when the bar is drawn. The panel's own hover labels work through the app's hover groups,
which forget at each drawing: they never had this fault.

## Keep warm: two faults around it (17 December 2026, session 13)

From what session `48f2756c` recorded, and from every refresh on this machine (`.build/dev2/forks.py`; figures only). `features/cache.ts` and
`app/cacheGuardian.ts` are unchanged; the fixes are `features/keepWarmScope.ts` and `app/keepWarm.ts`.

- **Paused in a new chat until toggled.** On 16 December a refresh at 21:51 read all 733,339 tokens; the conversation's request at 22:03
  read 53,442 and wrote 703,377 with nothing seen changed. That chat paused, by its rule, and `cache.v1` kept the verdict for every later
  chat. The cause of that rebuild is not known: the one field of the request that changed, `thread` from `continue` to `create`, does so
  routinely (175 of 182 such requests read their cache). The "stopped 11:33" was the time of day, not of a stop.
- **Gone cold after twenty minutes away.** It had not: Anthropic's answer wrote all 94,873 tokens to the one-hour cache, and Claude Code
  said warm until 13:17. The refresh at 12:17 read 57,054 and wrote 37,822, and one partial read was taken as proof of the five-minute cache.
- Refreshes do hold the cache: of 28 on record 23 were answered and 22 read all of it, up to 746,939 tokens and hours apart. Why the one of 12:17 read only the
  front part is not known (the first request of a chat, on Haiku). The engine marks a fork's parts for five minutes though the
  conversation's are for an hour; that did not keep the hour from being renewed in any other.
- Left as it is, for the owner to decide: on a Claude Code before 2.1.333, which reports no lifetime, a partial read still counts as proof
  of five minutes. The smallest change is in `observeRequest` (`features/cache.ts`): `&& req.read < MIN_PREFIX` where a miss sets `5m`.

## The Desktop scroll bug, before it was found: what the app's code shows (Claude Desktop 19.9903, read only)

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

**Looked into further on 16 December (2.0, branch `sentinel-2.0-desktop`), still not reproduced.** With `tools/desktop-wire`, against a
real Claude Code 2.1.348:

- `Pane` is not among the sites whose page is kept on a redraw (the set `E$`): **each row scrolled asks for a redraw, and each redraw
  replaces the panel's whole tree.** While a pointer is down in the pane the app holds its redraws, which fits the owner's words that
  dragging the scrollbar helps for a while. That this is the cause is not shown.
- The engine answers a wheel's report with the row it was sent, also for reports that overlap, that come late or that start from a row it
  does not hold. It names another row only past the end of the page as reported, or after a plugin's own scroll.
- In a real Chromium with the app's scroller and its full swap: never pulled back at 0 to 400 ms of delay, on the Dashboard and on
  Operations. **It went back where the page became shorter under the wheel near its end** (623 to 594 px, figures changing meanwhile).
- `$.ui.scroll({ to: { key } })` lands on Desktop only for what the app lists, its buttons (`data-press-key`): our scroll to a card's
  key (`cardKey`) is refused there each time, three tries. A card's information mark (`help-<card>`) is a button and would do.
- The app keeps a focused control in view after each redraw while `focusRequestedId` names the pane (it was opened with `focus`) and no
  wheel has moved it since. Not modelled in the lab: the next thing to look at, with the app itself.

**Looked for in the app's own pane on 17 December, still not reproduced.** `tools/desktop-wire/app.mjs` loads the pane's own code and
styles from the installed app into a Chromium of the lab's, over a real Claude Code 2.1.348, with a real wheel. Every move of the page is
recorded with the code that made it. 1.8.0, 2.0 and the pilot, some 350 turns of the wheel in all:

| Suspect | What was done | Found |
| --- | --- | --- |
| The app keeps a focused control in view | Opened with `focus`, sections pressed, a mark in the page pressed, a card opened; the code read | The first turn of the wheel ends it; never again true by itself |
| The engine answers with another row | Reports with a control holding the focus, 60 at once, while commands run, up to 900 ms late | Always the row it was sent |
| The app's main process reorders or joins reports | Its code read | It passes each one on |
| Text fields that take the wheel, hover, pictures that load late | Fields measured at three scales, the pointer anywhere, each frame's height over a turn | None changes the page's height or holds the wheel |
| A slow machine | The page's thread slowed 4 and 6 times | The picture scrolls at once (the compositor does it); the page's script learns of it late, by seconds at worst. Nothing goes back |

**The one way it goes back**: the page became shorter than where it stood (a queue delivered while one scrolls near the end), in every version.
That is the browser's own doing and is over in one frame.

Not covered: the app's window and everything around the pane in it, its graphics card, the owner's mouse, a session of days. So the panel now
remembers where it stood on Desktop (`features/scrollTrace.ts`: what the app sends with each redraw, in memory, the last 80 places), and
`/cr diagnostics` shows it. How to read a trace: rows that go back in small steps between the wheel's are a pull, *by itself* is our own
scroll, a fall to one same row is a control held in view, a fall near the end is the page grown shorter.

**Two viewers of one session** (a second window, a phone) were the last suspect nobody had tried: both scrolled at once, pages of unlike
height, 40 reports each, then a short page beside a long one (session 12, `.build/dev2/twoviews.mjs`, 2.1.348). Claude Code keeps each viewer's
place apart: no answer named another row, and nothing was sent to the other.

Since session 12 the trace keeps a pull by itself (`ScrollTrace.caught`: three turns within three seconds), so it is there when the owner gets
to it, not only right after.

Next: the owner's trace. The version in the answer's first line tells nothing (both manifests say 1.8.0 until
the release); *Panel scrolled* is there only where the pilot's code runs, so its absence says the conversation is an older one.

## What the panel may draw on each engine (probed with `claude plugin test` on both)

- **2.1.289 refuses the whole drawing for one prop it does not know.** So a newer prop is drawn only when the engine is new
  enough: `size`, `weight`, `mono`, `tabular` on `Text` and named spacing from 2.1.299; `overflowY="scroll"` (a pinned header,
  terminal only; Desktop drops it) and cards inside a `Button` from 2.1.337. A `Button` with element children is refused on
  2.1.289. `Progress` is missing from the 2.1.289 table. `$.ui.notify` came in 2.1.295, `isDeferred` on a tool in 2.1.293.
- Both accept `backgroundColor` (theme key or `#rrggbb`), `hover` on a keyed `Box`, `position: "absolute"`, rounded borders.
- `on('ui.render', …)` must be a direct statement in `register`: wrapped in a helper, the module does not load.

## The panel, as built

`ui/nav.ts` is the one list of places: give a new view its models there, its page in `frame.tsx`, its words in the settings
search. In a `.tsx` file never name a local `h`: JSX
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

## Looking at it in a real terminal (`.build/desk`, git-ignored)

`node tools/stub-api/server.mjs .build/desk/api 8796` first, then `restart.sh <columns> <lines> <font size>`: a clean session of a
frozen copy (`cr-test`, its own store and configuration), with the demo driver. `con.sh send|read|shot`, `click.sh "<text>" [nth]`,
`walk.sh <tag> <x> <y> "<section view>"...` (every page top to bottom), `pic.sh <name> <cells>`, `montage.py`. The stand-in's answers
are in `api/script.json` (`when`: words of the last user message; `usage` sets the context's size). After a new snapshot the plugin
takes about ten seconds to load again: a `/cr` before that gets no answer. A server a scripted turn starts outlives the console.

## Facts about the engine

- Auto-compaction: near 400k tokens on most 1M models (rolling out; Claude Code's changelog), per model, `/autocompact` sets it. Claude Code
  raises a conversation's own when what every request carries fills more than half of it. `usage({ breakdown: 'summary' })` gives the
  point (`autoCompactThreshold`); it is raised with the request after the answer that showed the size.
- `AbovePrompt` gets `maxRows`; a taller tree scrolls in a window with a *more* row. Beside a floating pane in 46 rows it is three.
- `/clear` changes the transcript's path: note the path when something happens, not when its record is read.
- `$.ui.focus` works only while the pane holds the keyboard, and a click on a pane's button does not give it: `$.ui.open` with
  `focus` first (`Runtime.focusField`).

- Claude Code merges the settings when a session starts and when a settings file or the loaded plugins change, not at
  `/clear`. The skill list is asked about (`prompt.attachment`, `skill_listing`) at each context's start, on 2.1.289 too.
- `tool.offer` without `breakPromptCache` changes nothing in a running conversation but the calls. With it, hiding or showing
  tools that wait to be loaded adds one line and keeps every byte before it, thinking included; a changed skill list rewrites
  the conversation from its first message. Seen against the stand-in, not against the real service.
- A hook on `tool.call` may answer another `result` after the tool ran: Claude Code checks it against the tool's output shape,
  renders it for Claude and records that one (seen on both versions). For a failed call it accepts only a `deny`, whose words Claude
  reads as the call's error; `{ isError, result }` fails its shape check.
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
