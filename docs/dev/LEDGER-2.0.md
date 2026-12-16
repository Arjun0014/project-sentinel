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

## Not wired yet

`rebuild.ts`, `history.ts` and `incidents.ts` are **not connected to the Runtime**: nothing is recorded or shown yet.

Reference files kept for development (git-ignored): `.build/dev2/docs` (the public mod declarations, the engine interface
read in full, the caching docs, the changelog), `.build/dev2/evidence/store.json` (the plugin's store right after the
incident), `.build/dev2/patchlib.py` (exact-text patch helper). gstack's `/browse` does not start on this machine: it
cannot read the `.gstack` folder it makes, and each try adds a `.gstack/` line to `.gitignore` (undo it). The docs are
served as Markdown: fetch `https://code.claude.com/docs/en/<page>.md` directly.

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
