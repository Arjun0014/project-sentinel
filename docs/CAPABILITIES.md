# What Claude Code offers, and what Project Sentinel uses

Which engine calls and events Project Sentinel 2.0 relies on, where each works, and what happens where it does not.
"Seen" means run on this repository's test machine (Windows, 16 December 2026) with Claude Code 2.1.348 (CLI) and 2.1.289
(the oldest version supported), headless and with no model call, unless a row says otherwise. "Documented" means read in the
public declarations only. macOS, Linux and remote sessions were not run: see each row's fallback.

## How a newer feature is used without breaking an older engine

- **A hook on an event the engine does not know stops the whole plugin from loading.** Seen on 2.1.289 with
  `session.state`. So events newer than 2.1.289 are never hooked by name.
- **A namespace pattern with a matcher does load**, and reaches only events that carry the matched field. `tool.*` with
  `for` is `tool.offer`; no older tool event has that field. Seen on both versions: it reaches `tool.offer` on 2.1.348 and
  nothing on 2.1.289.
- **A call the engine does not know rejects**; every one is caught, and the older way is used.
- **An option the engine does not know is ignored**: a versioned store read gives back the bare value, which is told apart
  by its shape.

## Calls and events

| Feature | Since | CLI | Desktop | Headless / SDK | Used for | Without it |
| --- | --- | --- | --- | --- | --- | --- |
| `$.session.usage().promptCache` (warm, expiry, lifetime, causes of the last miss) | 2.1.333 | Documented | Documented | Documented; absent before the first request (seen) | Evidence for a rebuild; Claude Code's own reading beside Sentinel's | Sentinel's derived figures alone |
| `$.session.info()` (transcript path, platform) | 2.1.333 | Seen | Documented | Seen | Finding the request records at a rebuild | The path from the session's start |
| `$.store` with versions (`isVersioned`, `ifVersion`) | 2.1.333 | Seen | Documented | Seen | Sessions adding to one history | Plain read and write |
| `$.fs.read` by range | after 2.1.289 | Documented | Documented | Documented | The transcript's last 512 KB | The whole file, up to 4 MiB |
| `$.state` `engine`: servers, plugins, mode, rules | 2.1.333 | Seen | Documented | Seen | The Extensions inventory | Names from the tool and command lists |
| `tool.offer` | 2.1.331 | Seen | Documented | Seen: a hidden server's tools are in no request | Hiding tools from Claude or from one kind of agent | The choice says the version it needs |
| `mcp.connect` (holding a server back) | 2.1.323 | Seen | Documented | Seen: a held server's program is never started | Holding MCP servers for a project | The choice says the version it needs |
| `settings.read` (answering Claude Code's own read) | 2.1.304 | Seen | Documented | Seen: `off` leaves a skill out of the request, `name-only` leaves its description out | Skill visibility for a project, without writing settings files | The choice says the version it needs |
| `$.agent.limits()` | after 2.1.289 | Seen | Documented | Seen | The limits shown in Agents | Not shown |
| `$.ui.notify()` / `cancelNotify()` | `notify` 2.1.295 (not in the 2.1.289 declarations) | Documented | Documented | Seen: `no-surface` | Notifications for a few important events | A toast in the session |
| `$.session.redact()` | 2.1.333 | Seen | Documented | Seen | A second mask over evidence that is kept | Sentinel's own masking alone |
| `session.load` | 2.1.33x | Documented | Rejects outside the terminal (documented) | Rejects from a command (seen) | Not used: see below | `/clear` |
| `$.agent.call()` | after 2.1.289 | Documented | Documented | Documented | Not used: nothing needs a tool run as an agent | n/a |

**How the three rows marked with a request were seen (16 December 2026).** A real Claude Code ran headless against
`tools/stub-api` (a stand-in for the Messages API on this machine: no model, no account, no usage), with four test skills
and three test servers, and the request it sent was read. Versions 2.1.289 to 2.1.348 were tried until each first version
was found. Not tried yet: the same choices across a `/clear`, *Apply now* in a running conversation, and Desktop.

## Drawing: what each version accepts

Seen with `claude plugin test` on both versions (terminal and Desktop trees; the app itself was not opened).

- **2.1.289 refuses the whole drawing for one prop it does not know**, and Claude Code draws its own instead. A newer prop
  is used only where the running version is known to take it.
- `Text` `size`, `weight`, `mono`, `tabular`, and named spacing (`gap="md"`): from 2.1.299.
- `Box` `overflowY="scroll"` (a header that stays while the rest scrolls): from 2.1.337, in the terminal. Desktop drops it.
- A `Button` holding elements instead of a label: refused on 2.1.289.
- `Progress`: not in the 2.1.289 element table.
- `backgroundColor` (a theme key or `#rrggbb`), `hover` on a keyed `Box` and rounded borders: both versions.

## Decisions that follow

**Handoffs stay on `/clear`.** `$.session.load({})` would give the new session's id at once, but it works in the terminal
only, not from a command, and not under a turn or a dialog. Desktop, where most long runs are, could not use it, so it would
be a second path to keep reliable rather than a better one. The boundary is proven the same way on every surface: Claude
Code's own report that a fresh session started, then the first request answered in it.

**Skill visibility is an overlay.** The native `skillOverrides` setting takes `on`, `name-only`, `user-invocable-only` and
`off`, and the `/skills` menu writes it to `.claude/settings.local.json`. Project Sentinel answers the settings read with the
project's choices added, writes no file, only ever restricts, and never overrides a managed value. Plugin skills are not
affected by `skillOverrides` (Claude Code's own rule): they are managed per plugin.

**Tools hidden mid-conversation stay in the cached list.** Claude Code's own default for `tool.offer`: a tool hidden while a
conversation runs stays listed until a fresh context or a compaction, and calls to it are refused. Sending the shorter list
at once rewrites the whole prompt cache, so Sentinel does that only on the person's choice, with the token count said first.

**No new model calls.** None of the above calls a model. The only auxiliary calls are the two that 1.8 had (the Lazy Exit
Guard's check and the background task classifier), both counted in Analytics.
