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
| `prompt.attachment` with `type: 'skill_listing'` (the list of skills a context is given) | 2.1.289 | Seen | Documented | Seen on both versions: asked at a session's start and again after `/clear`; an entry left out or kept to its name is so in the request | Skill visibility for a project, from the next fresh context | n/a |
| `settings.read` (answering Claude Code's own read) | 2.1.304 | Seen | Documented | Seen: `off` in `skillOverrides` leaves a skill out of the request. **Read when a session starts, not at `/clear`** | A skill turned off leaves the person's `/` menu too, from the next session | The skill is only kept from Claude |
| `$.agent.limits()` | after 2.1.289 | Seen | Documented | Seen | The limits shown in Agents | Not shown |
| `$.ui.notify()` / `cancelNotify()` | `notify` 2.1.295 | Documented | Documented | Seen: `no-surface` on 2.1.348, a rejection on 2.1.289 | Notifications for a few important events | A toast in the session |
| A hook's own `result` after a tool ran (`tool.call`) | 2.1.289 | Seen | Documented | Seen on both versions: the masked one is in the request, and only it. A failed call takes a `deny` with its words; `{ isError, result }` is refused by the shape check | Security's *Mask* | n/a |
| A changed `text` in `prompt.submit` | 2.1.289 | Seen | Documented | Seen on both versions. Not applied when the message runs a slash command (documented) | Security's *Mask* for a message | It is asked about instead |
| `context.breakdown.autoCompactThreshold` (where Claude Code compacts by itself) | 2.1.289 | Seen: near 400k on a 1M model; raised to 819k mid-conversation, back at `/clear` | Documented | Seen | The handoff comes before it. Read in each context, after a model change and before it is acted on | The point that was set |
| `maxRows` of the status bar's place | 2.1.289 | Seen: three rows beside a floating panel in a terminal of 46 | Documented | n/a | The bar draws what fits; Claude Code scrolls a taller one | Drawn whole |
| `$.session.redact()` | 2.1.333 | Seen | Documented | Seen | A second mask over evidence that is kept | Sentinel's own masking alone |
| `session.load` | 2.1.33x | Documented | Rejects outside the terminal (documented) | Rejects from a command (seen) | Not used: see below | `/clear` |
| `$.agent.call()` | after 2.1.289 | Documented | Documented | Documented | Not used: nothing needs a tool run as an agent | n/a |

**How the rows marked with a request were seen (16 December 2026).** A real Claude Code ran headless against
`tools/stub-api` (a stand-in for the Messages API on this machine: no model, no account, no usage), with four test skills
and three test servers, and the request it sent was read. Versions 2.1.289 to 2.1.348 were tried until each first version
was found. Running conversations (`tools/stub-api/drive.mjs`: one process, stream-json, as a host holds it) were taken across
`/clear`, *Apply now* and a new session on 2.1.348 and 2.1.289. Not tried: Desktop.

**What a choice does to a cached prompt** (each request compared with the one before it, cache marks aside, with thinking in
the conversation):

| Choice, applied at once | Tools and system prompt | Conversation so far |
| --- | --- | --- |
| Hide or show a server or tool that waits to be loaded (deferred) | Same | Same: Claude Code adds one line saying the tools are gone, or back |
| Hide a server Claude had loaded a tool of through ToolSearch | The deferred definitions change places; whether the provider's cache minds was not measured | Same |
| Show, shorten or hide a skill | Same | Rewritten from the first message, where the list stands |

So the first kind applies at once and says the cache is kept; the others wait for a fresh context unless the person says now.

## Code Mode

Experimental in Claude Code (from 2.1.323, in the terminal, off by default): Claude writes a script and the `REPL` tool runs
it. Project Sentinel does not turn it on or off. **Read in the documentation and tested with made-up events only**: Code Mode
does not start against a stand-in for the API, and turning it on for a real account is the person's choice.

- Each call a script makes is raised under its usual tool name, with an id starting `repl_` or `toolu_cc_`. So permissions,
  Security's rules, the Resource Governor, checks, changed files and milestone evidence hold for it as for any other call, also
  past the `cd '<folder>' &&` Claude Code puts before a command.
- What those calls give back goes to the script: it is not counted as filling the context. The script's own output is, and
  Security looks at it (and masks it, when set to).
- The script itself is one entry in the tool log. It is never called slow or long-running beside the call it waits for.
- In auto mode Claude Code's classifier reviews the script, not each call. Security does not read the script's source: only
  what its calls ask for and what comes back.

## Drawing: what each version accepts

Seen with `claude plugin test` on both versions (terminal and Desktop trees; the app itself was not opened).

- **2.1.289 refuses the whole drawing for one prop it does not know**, and Claude Code draws its own instead. A newer prop
  is used only where the running version is known to take it.
- `Text` `size`, `weight`, `mono`, `tabular`, and named spacing (`gap="md"`): from 2.1.299.
- `Box` `overflowY="scroll"` (a header that stays while the rest scrolls): from 2.1.337, in the terminal. Desktop drops it.
- A `Button` holding elements instead of a label: refused on 2.1.289.
- `Progress`: not in the 2.1.289 element table.
- `backgroundColor` (a theme key or `#rrggbb`), `hover` on a keyed `Box` and rounded borders: both versions.
- Desktop's finishes (2.1, Settings → Display → *Theme*) use nothing Desktop's own look does not already use, and are offered only
  where that look is drawn (2.1.337 and newer, `caps.card`).

## Decisions that follow

**Handoffs stay on `/clear`.** `$.session.load({})` would give the new session's id at once, but it works in the terminal
only, not from a command, and not under a turn or a dialog. Desktop, where most long runs are, could not use it, so it would
be a second path to keep reliable rather than a better one. The boundary is proven the same way on every surface: Claude
Code's own report that a fresh session started, then the first request answered in it.

**Skill visibility is carried out in the list itself.** The native `skillOverrides` setting takes `on`, `name-only`,
`user-invocable-only` and `off`, and the `/skills` menu writes it to `.claude/settings.local.json`. Claude Code reads the
settings when a session starts, so answering that read alone would leave a choice without effect until then, across any number
of `/clear`s. Project Sentinel therefore answers the list each context is given, and refuses Claude's own call to a skill it
was not given. Only a skill turned *off* also joins `skillOverrides`, which takes it from the person's menu. It writes no
file, only ever restricts, and never overrides a managed value. Plugin skills are not affected by `skillOverrides` (Claude
Code's own rule): they are managed per plugin.

**Tools hidden mid-conversation.** Claude Code's own default for `tool.offer`: a tool hidden while a conversation runs stays
listed until a fresh context or a compaction, and calls to it are refused. A changed list is sent at once only with
`breakPromptCache`. Sentinel answers so where the tools wait to be loaded (the table above: nothing is lost), where there is
no large warm cache, and on the person's choice with the token count said first.

**No new model calls.** None of the above calls a model. The only auxiliary calls are the two that 1.8 had (the Lazy Exit
Guard's check and the background task classifier), both counted in Analytics.
