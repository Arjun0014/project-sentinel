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
| API capability matrix | [CAPABILITIES.md](../CAPABILITIES.md) | scratch probes on 2.1.348 and 2.1.289, headless |

## Built as pure modules, not wired

Tested in `foundation.test.ts`; the Runtime does not call them, so they do nothing yet.

- `core/modules.ts`: the module table. Only `analytics`, `load`, `watchers`, `decisions` and `companion` have working
  switches behind them. `security`, `services`, `supervisor.signals`, `supervisor.calls`/`perRun` and `notify` are settings
  with nothing reading them.
- `features/cacheChange.ts`: the Cache Change Guard. Wiring: one `Runtime.request(change)` that every control and command
  uses instead of `update`; `STORE_ENTRIES.staged`; apply in `onClassicSessionStart` (clear) and at a session's start, before
  the first `prompt.compose`.
- `features/extensions.ts`: inventory, choices per project (`STORE_ENTRIES.extensionsPrefix`), packs, recommendations.

`HistoryView` (the `history` atom) and `HudModel.incidents` are published, and no page or chip draws them yet.

## Not done

- The panel and status bar are still 1.8's. The native cache reading is used as evidence but not shown.
- Never exercised live: the evidence read after a real rebuild (the engine's calls for it were probed one by one, ranged
  `$.fs.read` excepted: the probe's transcript was not on disk yet). Desktop has not been looked at since 1.8.
- CI has not run on this branch. `session.load` was not tried interactively; it rejects from a command and outside the
  terminal, and the decision is to stay on `/clear`.

Reference files kept for development (git-ignored, `.build/dev2`): `docs` (the public mod declarations, the engine
interface read in full, the caching docs, the changelog), `evidence/store.json` (the plugin's store right after the
incident), `patchlib.py` (exact-text patches), `probes` (two scratch plugins that try engine calls and event patterns), and
`aitc` (AI Traffic Control at `bf619053`: licence, file tree, masking, entropy, Luhn and ReDoS helpers). `.build/types348`
holds the 2.1.348 declarations; the ones laid beside the plugin are the floor's. gstack's `/browse` does not start on this
machine (and adds a `.gstack/` line to `.gitignore`: undo it). `gh` is not installed. The docs are served as Markdown: fetch
`https://code.claude.com/docs/en/<page>.md`.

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
- Skill visibility: answer `settings.read` with a stricter `skillOverrides` (`withSkillOverrides`), never write the settings.
  Servers: hold them at `mcp.connect`. Neither was tried live: prove each on both engines before the UI promises it. Tools: `tool.offer`, which the engine itself defers to the next fresh context unless
  the answer says `breakPromptCache`.
- Auxiliary model calls: only the two from 1.8, to go through one gate (`supervisor.calls`, `perRun`). No new ones.
- AI Traffic Control is Apache-2.0 (Copyright 2026 AKA Security), `bf619053ce80f72b3d65922ed6e4ee5f531e19cc`. Rules live in
  `rules/<pack>/<rule>.json`. Adapt selectively; ship its LICENSE text and a NOTICE that marks what was changed.
- Security is off by default. New optional intelligence makes no model call by default.
- Eight destinations: Dashboard, Run, Context (Now, Cache, Autopilot, Analytics), Agents, Runtime, Security, Extensions, Settings.

## Facts about the engine

- Installed: CLI 2.1.348, Desktop's engine 2.1.345. Floor: 2.1.289. The public declarations type-check the plugin cleanly;
  only test fixtures need the newer `AgentInfo` fields.
- `$.session.usage().promptCache` (2.1.333): `isWarm`, `expiresAt`, `ttl`, `lastMissCauses`, `recacheTokens`.
- `$.session.info().transcriptPath`; `$.fs.read(path, { offset, length })`, at most 4 MiB; `$.session.redact(text)`.
- `$.state` under `plugin: 'engine'` (2.1.333): MCP servers, loaded plugins, permission mode.
- `$.session.load` works in the terminal only, so Desktop handoffs stay on `/clear`.
- Effort changes keep the cache on Opus, Sonnet and Haiku 5.5 and Fable 5.1 and later; output styles keep it everywhere.
  Fast mode, dropping old images and an automatic model fallback do not.
