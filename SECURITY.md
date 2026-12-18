# Security and privacy

Claude Code plugins with function hooks ("mods") are highly privileged: they see what Claude
does and can change it. Project Sentinel (called Control Room until 1.4.0; its panel still is) is
written to be conservative. This page lists everything it can observe, everything it can change,
what it never does, and how it fails.

## In one paragraph

Project Sentinel runs inside Claude Code's plugin environment. It has no DOM, no Node.js and no
direct filesystem or network APIs; every action goes through Claude Code's plugin interface
(`$`), which validates and logs it. It makes **no network requests** of its own and sends **no
telemetry**. It hooks none of Claude Code's telemetry streams and collects no analytics. It never
reads the contents of your project's files, unless you press a Security scan (below), and of the environment it reads only what
sets the prompt cache's lifetime (`FORCE_PROMPT_CACHING_5M`, `CLAUDE_CODE_PROMPT_CACHE_TTL`,
`ENABLE_PROMPT_CACHING_1H`) and, once after the rename, `CLAUDE_CONFIG_DIR`, `USERPROFILE` and
`HOME` to find the store it kept as Control Room: for a completed
milestone's own files it asks Git for their blob ids (`git hash-object`), so it can tell later
whether they changed, and keeps only those ids; at a handoff it asks the same of the handoff notes
file, and keeps that id in memory. It persists only its own settings, run records
(with the run's operations: work you queued, decisions and your answers, watchers, a run budget;
and its milestones' evidence: file paths, blob ids, sizes, times, the checks that passed), what
it learned about the prompt cache and, while its own `/clear` is in flight, the prompt the fresh
context is owed, in Claude Code's per-plugin store. Three features ask Claude Code
to send a request to a model, and each is visible: the guard's optional smart check, **Keep warm**
(off by default), which re-sends the conversation's last request so the prompt cache stays warm,
and the Handoff Supervisor's one-off question about a background task it cannot recognise (its
command and description only, never the conversation). Run
`npm run validate` (or `claude plugin validate` on the plugin folder as it ships, without the
type declarations Claude Code lays beside it for development) to see every engine call the code
can make.

## Privacy

Project Sentinel collects nothing for anyone but you. It has no server, no account and no telemetry
(its Analytics & History are counts kept on your machine, for you), and makes no network request of its own: the only requests that leave your
machine are Claude Code's own model requests, including the ones it asks Claude Code to make
(listed under [What it can change](#what-it-can-change): Autopilot's prompts, the guard's optional
check, Keep warm's refreshes, the Handoff Supervisor's question about a background task). What it
reads stays in memory, and what it keeps (your settings and
run records, [Data at rest](#data-at-rest)) stays in Claude Code's plugin store on your machine
until you delete it. It is not directed at children. Questions: open an issue on the repository.

## What it observes

| Data | Used for | Kept |
| --- | --- | --- |
| **At a cache rebuild of 20k tokens or more only:** the last 512 KB of this conversation's transcript (4 MB if that is not enough), for Claude Code's own record of each request: hashes, the model, beta flags, effort and cache markers; and, from the rebuilt request's answer line (2.1), the API's own cache diagnosis: its kind (`tools_changed`, `previous_message_not_found`, …) and the token count it names | Saying why the cache was rebuilt, with evidence | Fingerprints, the diagnosis's kind and the verdict, with the incident. The other lines pass through memory during that one look and are dropped: no message text is kept |
| **At the same moment:** when Claude Code's saved sign-in file (`.credentials.json`) last changed. Its time only: the file is never opened | Telling whether a `/login` or a token renewal came just before the rebuild | The words "changed N s before this request", with the incident |
| Counts of what happens (requests and their tokens, cost as Claude Code reports it, turns, handoffs, tool calls by MCP server or skill name, checks, agents, machine load once a minute when the sampler already runs) | Analytics & History | In the plugin store, per project, under the folder's name and a fingerprint of its path; `/cr history off` stops it, `/cr history forget` deletes it |
| Session figures: context tokens, window and percent, cost in USD *as Claude Code reports it*, the model id (read again at each message you send), the session id, the Claude Code version, the attached surfaces | HUD, Context Autopilot threshold (each context's own size: a figure from before a context boundary is set aside), Session Chain, the context window sanity guard, the model-switch guard (the session's model against the model the warm cache was made on) | Run records (see [Data at rest](#data-at-rest)) |
| The plan's rate-limit windows as Claude Code reports them (`$.session.usage().rateLimits`, `session.measure`: each window's kind, percent used and reset time), and whether Claude Code ended a request on the rate limit (`classic.StopFailure`: only its error kind) | The status bar's five-hour usage (`5H`), Context → Run | Memory only (a reload reads them again) |
| The prompts you submit, and Claude's final message when a turn stops | No-Lazy-Exit Guard comparison of the request with the final answer. The first sentence of your latest substantial request is the run's *objective* in Run → Mission. While a handoff is under way, whether a short message is an instruction about the handoff ("handoff now", "keep waiting"; a fixed pattern match) | The objective: in the run record. The rest: memory only, for the current turn |
| Tool calls as they happen: tool name, and input such as a shell command or file path; whether each succeeded, and for a failed or refused call the first line of its answer | Permission Policy classification, the heavy-command check, Activity (Attention, Validation), Focus View rows | Memory only (last 300 calls) |
| Edit/Write results (the structured patch Claude Code returns; for a file written whole, its content as the added lines) | The Changes view's per-file diffs | Memory only (200 files, hunks capped) |
| Claude's own task list: the inputs and results of TodoWrite, TaskCreate, TaskUpdate and TaskList, or of Project Sentinel's `milestones` tool where it is offered (subjects, statuses, the "doing" form) | Run progress in Run → Mission and the status bar; after a handoff, the open milestones are named in the fresh context so its task list carries on | In the run record (at most 60 tasks) |
| The names of the tools Claude is offered (`$.tool.list`), at session start and at the start of each turn | To see whether Claude Code offers a task list, so the `milestones` tool is added only where none exists; and to see a tool added or removed, which rebuilds the prompt cache | Nothing |
| Each main-conversation request's token counts as Claude Code reports them (sent uncached, read from the cache, written to it), its model and its effort, and how many times the request ran Claude Code's advisor (its `serverToolUses` named `advisor`; a subagent's requests counted too); the name of Claude Code's output style | Cache Guardian: what the cache holds, how long it stays warm, why it was rebuilt; the model and effort guard (a request's model or effort against the last one's, traced); the Advisor's count of consults in this context | Memory only, for the current context (totals and the last 20 rebuilds). In `cache.v1`: the cache's lifetime and the short names of models on which an effort change rebuilt it |
| A model switch as Claude Code reports it (`classic.PreModelSwitch`, `classic.PostModelSwitch`): from and to which model, who made it (its `source`: `/model`, the picker, or `sdk` for Desktop's picker, Remote Control or an IDE), whether the cache is warm, its lifetime, the context's tokens, Claude Code's estimate of the cost of re-caching | *Ask before a model switch*; the cache's lifetime | The lifetime, in `cache.v1` |
| In the terminal only: whether the project is a Git repository (`$.session.repo`) and the output of `git status --porcelain=v1 --branch` | The branch, how far it is ahead or behind, and how many files are uncommitted, in the Dashboard and `/cr status` | Memory only: the branch name and the counts. The file paths in the output are not kept |
| From the tool calls above: which documentation files the handoff turn changed and the fresh context read, whether the notes and CLAUDE.md were written, which checks ran | Handoff Health and Continuity (Context → *Last handoff*) | In the run record (`lastHandoff`): at most two file names per item (more as a count) and the subject of the milestone under way, as the run's plan already holds it |
| File *metadata* only (`stat`): the handoff notes' size and modification time in each place they may be (the configured root now and at load, the working directory, the repository root, wherever Claude's editing tool wrote them); the real path of a file Claude is about to edit; the size and modification time of each file a completed milestone's work changed | Verifying that the handoff notes were written for this handoff (a stat error other than "no such file" reads as *could not be inspected*, never *missing*); detecting edits outside the project, including through links; milestone evidence | The milestone files' sizes and times, in the run record (`evidence`). The notes' readings: memory only |
| The handoff notes file's Git blob id (`git hash-object --no-filters -- <file>`), when a handoff begins and when the notes are judged while their size and time have not moved since. Project Sentinel receives only the id | Whether the notes changed since the handoff began, when their size and time say nothing | Memory only |
| For a completed milestone's own files only (those Claude's editing tools changed while it was under way, at most 12, and outputs Claude named in the `milestones` tool, at most 10; never generated or temporary files, never the handoff notes, never the repository as a whole): Git's blob id of each (`git hash-object --no-filters -- <files>`, files up to 8 MiB) and the commit HEAD points at (`git rev-parse --verify -q HEAD`). Project Sentinel receives only the ids: Git reads the files, Project Sentinel does not | Milestone evidence: whether a verified milestone's files changed since (*verification stale*), shown in Run and Ready to resume, and told to Claude at a handoff | The ids, with the files' paths, sizes and times and the milestone's subject, in the run record (`evidence`) |
| The session's agents as Claude Code lists them (`$.agent.list`: id, type, description, status, parent, name, a teammate's address); an agent's start as Claude Code reports it (`agent.spawn`: its type, description, model, whether it runs in the background or is a fork, its parent, a workflow run's id and place); its loop's tool calls (counted, and the latest one's label), its requests' model and effort, and the task list or milestones it keeps (subjects and statuses); its end (`turn.complete`: the first line of its answer, or why it stopped); Claude Code's `classic.SubagentStart` (the agent's id and type: a row for an agent whose spawn this load never saw) and `classic.SubagentStop` (its id, type and last message: an end not otherwise seen); its own compactions (`session.compact` with its id: when, and the size left) | Subagent counts and limits; the Agent Model Policy (the spawn's agent type and description, to tell its kind of work; the models Claude Code was seen answering on, and a family it refused this session); the Agents section and the agent band | In `$.state` (`agents`), which a reload of the plugin keeps and the session's end removes; an ended agent stays shown ten minutes |
| When a session is resumed (`classic.SessionStart`, source `resume` or `fork`): seconds since the last answer, the context's tokens, whether the prompt cache likely expired, Claude Code's estimate of re-caching it; at a model switch, that estimate and how it was priced (`configured`, `catalog` or `default`) | The Cold Resume Guard: whether the cache surely lapsed, and its dollar figure | The price per token per model (from a `configured` or `catalog` estimate only, at most 30 days old), in `cache.v1`; the rest in memory |
| Claude's final message when a turn stops (already read for the guard) | The Watcher Scout: whether Claude said it will check back at a time (a fixed pattern match, no model call) | Memory only; a watcher armed from it keeps its label (a few of Claude's words, at most 80 characters) in the run record |
| Your answers in Run → Operations or `/cr decide`, the work you queue, the labels and times of watchers you arm, a run budget | The orchestration layer | In the run record (see [Data at rest](#data-at-rest)) |
| When a turn stops (`classic.Stop`): the background jobs still running (their id, type, description, else their command, cut to 80 characters, and the command itself, cut to 200) and the scheduled wake-ups (their schedule and whether they recur), and whether Claude's final message ends with a question | The status bar's headline between turns: *Waiting for the test run*, *Waiting to check back · wakes at 06:12*, *Waiting for your answer*; whether a handoff waits for a job (a server or watcher, recognised by fixed patterns over its command and description, never; a test, build or render, within the wait's limit) | Memory only, until the next turn (at most 8 of each). While a handoff waits: in `$.state` (`autopilot`). A job a handoff left running: its id, description and class in the run record (`lastHandoff`, at most 8), with its end once Claude Code reports it |
| The names of registered slash commands (`$.command.list`; for `/advisor`, its name, description and source) | So as not to take `/cr` if something else uses it; whether Claude Code offers `/advisor` in this session | Nothing |
| Whether managed (organisation) policy settings exist (only whether any key is set) | Choosing how to deliver policies (system prompt, or prompt context where a managed guard skips user plugins' prompt sections) | Nothing |
| Claude Code's `advisorModel` setting (`$.settings.read`), at load, when the panel or `/cr advisor` asks, and after `/advisor` runs; `/advisor`'s reply when Project Sentinel runs it at your choice (only the models it names, as in "Usage: /advisor <…>") | Agents → Policy → Advisor: the setting as it reads back (never what was asked), and which models `/advisor` offers this account | Memory only |
| Claude Code's own verdict on a call set to *Ask* (`$.tool.check`: allow, ask or deny, from your rules and the permission mode; the check runs nothing) | Asking you itself only where Claude Code would not | Nothing |
| Once, when it first loads after the rename: the store file it kept as Control Room (`plugins/store/control-room_<source>-<id>.json` in Claude Code's configuration folder, found from the environment variables `CLAUDE_CONFIG_DIR`, `USERPROFILE` or `HOME`, or from the session's transcript path; of several, the one written last, by its modification time) | Carrying your settings, runs, Quest log and cache memory over | What it copied, in its own store; the old file is never changed |
| When it loads: whether Control Room (the former name) published its status bar in this session (`$.state`, `control-room` `hud`) | Standing by, passing every event on, while Control Room still runs in the session | Nothing |
| With Kit on: where you click in Kit's lane (the cell, in the lane's own coordinates) | Kit's reaction | Nothing |
| **Services & Ports** (a module, on by default, off in Settings → Modules), at four moments only: a few seconds after a background command started, before a fresh context is told what runs, when a command failed on a port already taken, and when you open Runtime or run `/cr services`. The TCP ports programs listen on, and for each the process behind it and what started that one (number, parent, name, start time, memory, command line) | Which servers belong to the work, so a fresh context reuses them | Memory only. A program that is not the work's is counted and dropped; its name is shown only when it holds a port Claude's command could not take. Command lines shown are cut and masked |
| The end (at most 12 KB) of a background task's own output file, as Claude Code names it when the command starts: at the moments above for a running task, and when you press *Output* | The address a server printed; the lines you asked to see | Memory only; masked when shown |
| While a watcher you set waits for an event, and only while no turn runs: the size and modification time of the file it names, or the machine's list of listening ports (as Services & Ports reads it), a few times a minute at first, then once or twice in two minutes | Waking the run when the file is there and no longer grows, or the port is taken | The file's size and time when the watcher was armed, with the run; the rest in memory |
| How a command of the main conversation ended and the last 6,000 characters of what it printed, as a fingerprint; the milestones' changes (*Run supervision*, on by default) | Telling Claude once that it fails the same way again and again, asks for the same answer, left a milestone without a word, or finished one with no check | Memory only, for this context; the signal's one line in the run's journal |
| The local ports Claude's commands and addresses name (`localhost:5173`) | Whether a listener is one the work uses | Memory only |
| The length of each tool result in the main conversation, with the file or command it came from; Claude Code's own estimate of what every request carries (`$.session.usage` with its local summary) | Context → Now: what fills the context | Memory only, for this context |
| What Claude Code lists as offered: tools, commands, skills with their estimated size, MCP servers and plugins with their state (`$.tool.list`, `$.command.list`, `$.state` under `engine`), and `skillOverrides` in your settings files | Extensions | Memory only; your choices are kept (below) |
| Machine-wide CPU busy % and memory used % (while *Live CPU and memory* or a machine-load limit is on) | Pressure levels, meters, notices | Memory only (a short sliding window) |

**How the machine metrics are read.** One long-lived sampler process runs only while the
status bar shows live CPU and memory (Settings → Display → *Live CPU and memory*, on by default) or a
machine-load limit is set. It stops when both are off or the session ends. Each program is started
by name with fixed arguments, written out in `hooks/register.tsx`, never through a shell:

- **Windows:** `typeperf "\Processor(_Total)\% Processor Time" "\Memory\Available Bytes" -si 2`
  (`$.process.spawn`), Windows' own performance-counter reader, and once `systeminfo /fo csv /nh`
  (`$.process.run`, 30-second timeout) for the total memory. The counter names are those of an
  English Windows; on a Windows installed in another language `typeperf` finds no counters and
  the readings show as unavailable.
- **macOS:** `top -l 0 -s 2 -n 0` (`$.process.spawn`; its CPU line, and its memory line when the
  kernel's level cannot be read) and `sysctl -n kern.memorystatus_level` (`$.process.run`,
  5-second timeout) at each reading.
- **Linux:** no process. It reads `/proc/stat` and `/proc/meminfo`.

It reads totals only: no per-process data, no process names, nothing about other users.

## What it can change

| Change | When |
| --- | --- |
| Add a section to the system prompt (or, on managed machines, prompt context) with the active policies | Frontier Max, Release check, machine load, subagent limits or Autopilot are on, the `milestones` tool is offered ("Run progress": record the run's steps with it), or an answer style other than Standard is chosen (how to write messages to you, never code, files or commit messages; it stands down while you use one of Claude Code's own output styles) |
| Offer Claude one tool, `milestones` (`mcp__project-sentinel__milestones`, `$.tool.register`). Its answer only records the list in the run plan; it reads and writes nothing else | Only where Claude Code offers no task list of its own (TodoWrite or the Task tools) and Behavior → *Run progress* is on (the default) |
| Offer Claude one more tool, `decision_request` (`mcp__project-sentinel__decision_request`). Its answer only records Claude's question (at most 300 characters, its context at most 800, up to four options of 80) in the run record and tells Claude to carry on; a subagent's call is answered that the inbox is the main conversation's. Its description tells Claude never to route permission, safety or destructive-action confirmations through it | While the Decision Inbox is on (Run → Operations → *Needs review*; on by default). Turned off mid-session, the tool stays until the session ends and answers that the inbox is off |
| Add short notes for Claude, with the next batch of tool results (`classic.PostToolBatch`) or the next prompt's context; nothing is appended to the transcript | Autopilot pending, resource pressure, or you changed a setting mid-session (while *Keep policies stable* holds a warm cache, the note carries the policies now in force); work you queued for after a milestone that just completed; your answers to Claude's decisions while it works or with your next message; a run budget set to *Finish the milestone* reached mid-turn |
| Keep its own system-prompt section as it was while the prompt cache is warm | *Keep policies stable* (on by default): a setting changed mid-context reaches Claude as a note instead of rebuilding the cache |
| Ask Claude Code to re-send the main conversation's last request with one short message, `Control Room cache keep-alive (automatic, not from the user): reply with the single word ok and nothing else.` (`$.model.fork`). The request and its answer are never added to the transcript | Only with *Keep warm* on (off by default), while you are away, shortly before the cache would lapse, up to the idle limit you set. Each refresh costs tokens, mostly cache reads. The panel shows the next refresh and how many were made. Before and after each one it reads Claude Code's own figures again (`$.session.usage()`, local: its cache expiry and lifetime), which can only delay a refresh |
| Ask you to confirm a model switch, with the reason (answers Claude Code's model-switch check with *ask*) | A `/model` or picker switch you make that would re-send 100k or more warm tokens, while *Ask before a model switch* is on (the default). A switch with no dialog Claude Code documents (`sdk`: Desktop's picker, Remote Control, an IDE) is left to the next row. It never refuses one |
| Ask before a message is sent on another model than the one the warm cache was made on (`prompt.submit` answered with `drop`, then Claude Code's question dialog, *Model switch*: *Switch back*, *Send anyway*, *Start fresh*, *Cancel*) | At a message you send, while *Ask before a model switch* is on, a cache of 100k tokens or more is warm on another model, and nobody confirmed that switch (in Claude Code's dialog or with *Send anyway*); never when an alias and an id of the same family may name the same version. *Cancel* puts the message back in the prompt box; *Start fresh* only with healthy resume state |
| Run Claude Code's `/model <model>` (`$.command.run`) | Only when you press *Switch back*: in the model-switch question (back to the warm cache's model; your message is then sent once, as yours, or put back in the prompt box if the switch fails), or on a window change Autopilot holds (*Switch back*, `/cr window back`) |
| Run Claude Code's `/advisor <model\|off>` (`$.command.run`), which saves `advisorModel` in your user settings | Only when you choose an advisor (Agents → Policy → Advisor, or `/cr advisor <model\|off>`); the setting is then read back and shown as it reads |
| Run `git status --porcelain=v1 --branch --untracked-files=normal` (`$.process.run`, read-only, 10-second timeout) | In the terminal, inside a Git repository: at session start and after a turn, at most every 15 seconds |
| Run `git hash-object --no-filters -- <files>` (`$.process.run`, read-only: without `-w` Git writes nothing, 10-second timeout, at most 50 files a call) and `git rev-parse --verify -q HEAD` (read-only, 5-second timeout); by name with fixed arguments, never through a shell | For milestone evidence, only while the run has a completed milestone with files: when a milestone is completed (its files, and HEAD); then, to compare, at a handoff, at a session's start, at each completion and at most once a minute after a turn, hashing only files whose size or modification time moved since. For the handoff notes (no HEAD): the notes file in each place it is found, when a handoff begins, and when the notes are judged while their size and time have not moved. Never the whole repository |
| Ask a separate small model one question about a background task (`$.model.classify`: the task's command and Claude Code's description of it, and three labels: a service that keeps running, a job that ends, unclear). It sees nothing of the conversation, and its answer is not added to the transcript | Only while a written handoff waits for a background task that the fixed patterns do not recognise, after a minute of waiting, once per task. Its verdict shows beside the task in Context; a failed or unclear answer leaves the task waited for, within the wait's limit |
| Draw Kit with a surface module (`hooks/kit.client.tsx`), which runs on the surface's drawing thread (in the terminal, and in Desktop's own page) with no access to `$`: it gets only Kit's mood, a caption, the calm switches, the local hour, when the context began, and four counts or times (milestones done, a green finish, failed checks, a Keep warm refresh); a click on it is only a reaction; it posts only `{ fault }` if it cannot draw, which leaves Kit out | Only with the companion on (off by default). VS Code, which draws no surface module, gets a still image instead |
| Submit prompts in the session: the handoff prompt, one corrective retry, the continuation prompt | Only with the Context Autopilot on, or when you ask for a handoff. After a reload during its own `/clear`, the load that adopts the run gives the continuation once |
| Submit the orchestration layer's prompts (`$.prompt.submit`), one at a time, only while nothing runs: work you queued (your words), your answers to Claude's decisions, a watcher's wake (its id, label, when it was armed, the milestone then), a fresh context's first prompt (why it is fresh, the notes' path, what to do; with *Start fresh* in the Cold Resume Guard or the model-switch question, your message), *Write notes first* when you press it on a watcher | Only for what you set up: an item you queued reaching its boundary, an answer the run waits on (or *Send now*), a watcher you or its Scout armed reaching its time with the run still where it left it. At a run budget limit set to *Ask* or *Finish*, none goes without your yes |
| Submit your own message unchanged, as yours (`$.prompt.submit` with `asUser`) | After the Cold Resume Guard's *Compact first*, once Claude Code has compacted; when you press *Send now* on a message it kept; or after *Switch back* in the model-switch question, once Claude Code's `/model` has run |
| Ask before a message is sent (`prompt.submit` answered with `drop`: the message does not enter; the reason is shown) | The Cold Resume Guard: before a message re-reads a context of at least its threshold (100k tokens by default) whose cache has surely lapsed, in Claude Code's question dialog (*Continue full session*, *Start fresh from resume state*, *Compact first*, *Cancel*); the Run Budget at a limit set to *Ask*. Never for a prompt typed while Claude works, never for its own prompts, never where no one can be asked |
| Act on a short instruction about a handoff instead of sending it (`drop`, with what was done as the reason), or ask where a message goes while a handoff waits | Only with Autopilot on and a handoff under way. "handoff now", "don't wait for the background process", "start the fresh session now", "keep waiting", "stop the server and hand off" (asked first), "cancel the handoff" are carried out; any other message, once the handoff is written or being written, is asked about in Claude Code's question dialog: give it to the fresh context (it waits in the Mission Queue), send it here, or back to the prompt box. Where no one can be asked, it goes as it would have |
| Put a message back in the prompt box (`$.prompt.fill`) | The Cold Resume Guard's *Cancel*, the model-switch question's *Cancel* (or a *Switch back* that failed), and the Run Budget's *Not now*. Where the box cannot take it, the message is kept in memory only (Operations: *Put back*, *Send now*, *Discard*), never stored |
| Add one block to a fresh context's first message (`prompt.context`, named `contextAutopilot`): the run and session numbers, the handoff notes' path, the run's milestones and its objective; for a fresh context the orchestration layer started, also why (a watcher's wake), the work you queued for it, and the decisions still open or answered | Only once, in a fresh context after its own handoff, a watcher's fresh wake, or *Start fresh* in the Cold Resume Guard or the model-switch question |
| Run `/clear`; run `/compact` as a fallback | After a handoff whose notes were verified as written for it (`/compact` only if `/clear` fails and the fallback is allowed), or from notes it could not verify only once you confirm it in Claude Code's dialog (`/cr fresh force`, "start fresh now"; where no one can be asked, nothing is cleared); never by itself for a fourth handoff into fresh contexts within 30 minutes, or for a fresh context at its handoff point within two turns without growing (*Handoff loop prevented*: it waits for you); for a watcher's fresh wake, only while the run is still at the watcher's checkpoint (no turn, no change of milestones or context since it was armed) and the resume state is healthy (milestones, handoff notes of 200 bytes or more written since the milestones last changed, no failed pickup since); when you choose *Start fresh* (healthy resume state only) or *Compact first* in the Cold Resume Guard, or *Start fresh* in the model-switch question (healthy resume state only) |
| Set timers (`$.clock.after`, `$.clock.every`) for watchers | While a watcher is armed: they live in Claude Code's process only, and die with it. No daemon, service or scheduled task is installed |
| Read the model and effort of each request | Never set: every request goes on exactly as Claude Code made it (2.0 removed Frontier Max's effort setting). They are compared with the last request's, for the model and effort cache guard |
| Set the model of a subagent as it starts (`agent.spawn`), and nothing else of the spawn | Only with the Agent Model Policy on (off by default): the model set for its kind of work (from its agent type, then the words of its description; no model call) or for its agent type; never where Claude named a model in its Agent call, for a fork, or for a workflow's agents; never a family Claude Code refused this session |
| Refuse a tool call; or, before a call set to *Ask* goes on, ask you in Claude Code's question dialog (`$.ui.ask`, *Run it* / *Don't run it*) | Permission Policy and heavy-job gating (see the rules below). It never answers a permission check |
| Hide, refuse or ask about a subagent | Subagent Control |
| Continue a turn that stopped early, with a short message | No-Lazy-Exit Guard (capped per turn and per session) |
| Stop a background job that Claude started (`TaskStop`, through `$.tool.call`) | Only when you ask: *Stop* in Runtime → Processes or beside a task in Context → Autopilot; *Stop & hand off*, `/cr handoff stop [id\|all]`, or "stop the server and hand off" (confirmed in Claude Code's question dialog first). *Stop & hand off* stops only the work the handoff waits for, never a server |
| Stop an agent (`TaskStop`, through `$.tool.call`), or send it a message (Claude Code's own `SendMessage` delivery, `$.session.send`); to a subagent that finished, that message resumes it (Claude Code resumes it from its transcript) | Only when you press *Stop*, *Send* or *Resume* on that agent in the Agents section, offered only where Claude Code takes them (background agents and teammates; *Resume* for a subagent this session saw finish, never a workflow's agent, a fork or a teammate). The text is yours. Claude Code's refusal is shown as it words it |
| Keep in `$.state` (`ops`, `cacheMemo`, `agents`) the Operations view, the cache's last request (when, its size, model and lifetime) and the agent ledger | So a reload of the plugin keeps knowing when the cache lapses and which agents run; gone when the session ends |
| Draw UI: the status bar above the prompt, the panel, compact tool rows, spinner text, status line, toasts; scroll its own pane back to the top (`$.ui.scroll`) | Always (Focus view and the status bar can be turned off). The scroll happens when you change section or press *↑ Sections* |
| Write a line to Claude Code's debug log (`$.ui.log` with `to: 'debug'`): each turn's start and end and whose turn it is (yours, the handoff, the continuation), each Autopilot step and the Handoff Supervisor's diagnosis, where the handoff notes stand (each place looked at, and what was found there), each context boundary and the figures set aside, each background task waited for or not, agents started and the Agent Model Policy's choice for each, why the model-switch guard and the Cold Resume Guard did or did not ask at each message, the advisor's setting, milestone evidence verdicts, five-hour readings. Never on screen: the log exists only when you start Claude Code with `--debug` or `--debug-file` | At those moments. A line holds no answer text and no prompt text, except the first 60 characters of a short message read as an instruction about a handoff (`handoff guard: "handoff now" read as …`); otherwise turn ids, step names, the handoff file's path, its size and age, a task's id and description (60 characters), an agent's type and description (60 characters), a milestone's subject and its files' names |
| Keep the Autopilot step under way in `$.state` (`autopilot`) | While a handoff is under way or waiting, so a reload of the plugin carries it on instead of starting a second one |
| Keep in `$.state` (`standby`) whether it told you it stands by | In a session that still runs Control Room, so the note shows once per session, not at every reload |
| Write its own store | Settings changes, run records; once, what it carried over from the store it kept as Control Room (never over what its own store holds), with a marker, `migrated.v1`; once, at the first load of 1.7.0: a fresh install's defaults and `onboarding.v1`, Classic for an install used before without saved settings, or, for settings saved before 1.7.0, the `defaults` marker (a profile named Normal relabelled Classic; no value changed); once, at the first load after the Guardrails moved to Claude Code's own permissions: the `defaults` marker to 3, and permissions set to *Default* only where they were still exactly the old built-in Ask/Deny set under Normal or Classic; while its own `/clear` is in flight, `handoff.pending.v1`, deleted once the clear is seen through or the next load adopts it |
| Show a toast and a first-run card | Once, on a fresh install: what is on (Autopilot at 70%, Frontier Max's policy) and where things live, until you press *Got it*. Once, after the Guardrails moved to *Default*: that they did, and that the old set is the Guarded profile |

**Permission rules that always hold:**

- A deny is never loosened, whether it comes from your rules, your organisation's managed
  settings or Claude Code.
- Plan mode is never overridden.
- It never answers a permission check, and there is no *Allow* (removed in 1.4.0): only Claude
  Code and you approve a call. A saved *Allow* reads as *Default*; a toast says so once, and Guardrails for that session.
- *Default* (every category on a fresh install, Normal and Classic) adds nothing: Claude Code's own
  permission mode and rules decide the call. It is not "allow everything". The stricter set (*Ask*
  for installs, downloads, edits outside the project, deletes, pushes and deploys; *Deny* for force
  pushes, resets and dangerous commands) is the Guarded profile, and Frontier Max, Low Resource and
  Release / QA keep it. A stored value that cannot be read is read as that stricter value, never as
  a looser *Default*.
- *Ask* always asks. Where Claude Code would ask anyway, its own prompt does. Where it would not
  (an allow rule, auto mode, Bypass permissions), Project Sentinel asks in Claude Code's question
  dialog first and passes the call on only after *Run it*, so your rules and other hooks still
  apply to it. Which case it is comes from Claude Code's own verdict (`$.tool.check`).
- Shell commands are tokenised and each segment is classified. The strictest finding wins. This
  is pattern-based and narrows what Claude may do. It is not a sandbox.

**Extensions: what Claude is offered.** With no choice made, each of these passes Claude Code's question on as it came.
A choice only ever narrows; nothing is installed, signed in, allowed or written to a settings file.

- `prompt.attachment`, for the list of skills alone (`type: 'skill_listing'`): an entry you hid is left out, one you made
  light keeps its name. No other text Claude Code gives Claude is read or changed. Claude's own call to a skill it was not
  given is refused.
- `settings.read`: a skill you turned off joins `skillOverrides` in the merged settings Claude Code reads, never looser
  than what the settings say. A read of one source alone is left as it is.
- `mcp.connect`: a server you hold in this project is not connected at a session's start (`/mcp` says who holds it).
- `tool.offer`: a tool or a server's tools you hid are not offered, to Claude or to one kind of agent.
- `$.mcp.connect`: only when you press *Connect now* on a server you held; Claude Code makes the connection with its own
  checks and sign-in. Project Sentinel never sees a credential.

- `$.ui.notify` / `$.ui.cancelNotify` (Claude Code 2.1.295): a system notification through your own channel, for what needs
  you while you are away (Settings → Notifications lists for what). Its text names the decision, the watcher, the budget or the
  rule that matched, with any value masked.

**Programs Services & Ports starts**, by name with fixed arguments, each read-only and ended by a timeout: on Windows
`powershell.exe -NoProfile -NonInteractive -Command <one fixed script>` (it runs `netstat -ano` and reads
`Win32_Process`); on macOS `lsof -nP -iTCP -sTCP:LISTEN -Fpn` and `ps`; on Linux `ss -H -ltnp` and `ps`.

**Security's local checks**, off until you turn them on (Security → Overview, `/cr security on`). While they are off no rule
is built and no text is looked at. While they are on:

| It looks at | When | What it may do, by your choice for each kind |
| --- | --- | --- |
| A tool call's input: the command, the file about to be written, the address, what goes to an MCP server | Before it runs | Write it down, tell you, ask you, refuse the call |
| What a tool gave: files Claude reads, command output, web pages, MCP answers | Before Claude reads it | Write it down, tell you, mask the value (*Ask* and *Refuse* mask here: the tool has run already) |
| Your own message | Before it is sent | Write it down, tell you, mask the value, ask you, or put the message back in the prompt box |
| A scan's files | Only when you press it, or run `/cr scan` | Report |

- A masked result replaces what the tool gave: it is what Claude reads and what the transcript keeps (seen in the requests
  Claude Code sent, on 2.1.348 and 2.1.289, for a file read, a command, a failed command and an MCP answer). A failed
  call's masked words are given back as the call's error. A result that Claude asks to write back with the mask still in it
  is refused, so a mask never overwrites the real value in a file.
- A masked message is changed before anything else keeps it. On older versions Claude Code's own transcript on this machine
  still notes the message as it was typed (seen on 2.1.289, not on 2.1.348).
- Text from outside that is written to instruct Claude is told to Claude as data, in one note beside that batch of results.
- It allows nothing: Claude Code's permissions and your own rules apply after it, and where Claude Code is about to ask you
  itself, that question is the question.
- A scan reads `CLAUDE.md`, `AGENTS.md`, `.mcp.json`, Claude Code's settings files, `.git/config`, `.npmrc` and
  `.env.example`; or the files Git lists as changed and the ones Claude edited. At most 300 files of 600 KB, 8 MB in all. The
  text is looked at and let go.

**What it cannot see.** It matches patterns over what Claude Code shows a plugin. It does not see what a program does once it
runs, what a script it starts runs, what happens inside an MCP server, or the network. A result longer than 240,000 characters,
or a text longer than the engine reads in one look, is read at its start and its end only (counted on the Overview). A rule can
miss, and a *likely* match can be wrong. It is a second pair of eyes, not a sandbox and not a guarantee.

**What it costs**, measured in the plugin's own runtime on this repository's test machine (Windows, Claude Code 2.1.348;
2.1.289 was alike): off, nothing measurable. On, as it comes: about 0.4 ms for a command, 0.1 ms for a 2 KB file, 0.4 to 0.7 ms
for 20 KB, 2 to 5 ms for 200 KB. With every kind on and ten rules of your own: 0.4 ms for a command, about 2 ms for 20 KB, 16 to
25 ms for 200 KB.

Part of the rules is adapted from [AI Traffic Control](https://github.com/akasecurity/ai-tc) (Apache License 2.0, Copyright
2026 AKA Security, commit `bf619053`): see [its licence and notice](plugins/project-sentinel/third-party/ai-traffic-control).
Nothing of its control plane, database or reporting is used.

## What it never does

- No network requests of its own, no telemetry or analytics, and no model calls you cannot see.
  The guard's optional check is one small classification through Claude Code's own client, made
  only when the heuristics are unsure. Turn it off in Settings → Behavior → *Smart check*, or with every small check in Settings → Modules. Keep warm's
  refreshes go through Claude Code's own client too, only while you turned it on, and the panel
  lists them. The Handoff Supervisor's question about an unrecognised background task is one small
  classification of its command and description, once per task, its verdict shown beside the task.
- It never reads your project's file contents by itself (a Security scan does, only when you press it), and no environment variable but the cache-lifetime
  ones and the configuration folder's (above). The one Claude Code file it reads is the end of this
  conversation's own transcript, at a costly cache rebuild. `git status` says which
  files changed, not what is in them, and Project Sentinel keeps only the counts. For a completed
  milestone's own files, `git hash-object` reads them and hands back only Git's blob id of each;
  Project Sentinel keeps those ids, never the content.
- It never adds anything to the transcript to watch a handoff: the Handoff Supervisor reads the
  facts Claude Code already reports (the background tasks at a Stop, the notes' file times).
- It never writes your project's files. Claude writes `NEXT_SESSION_PROMPT.md` with its normal,
  permission-checked tools. The one file Project Sentinel writes is an export of its own history,
  in `project-sentinel` under Claude Code's configuration folder, when you run `/cr history export`.
- It never switches the main conversation's model by itself: Claude Code's `/model` runs only when
  you press *Switch back* (or run `/cr window back`). It never changes Claude Code's settings itself: the advisor is set by
  Claude Code's own `/advisor`, only when you choose one.
- It never terminates or modifies programs other than its own sampler, and never stops a task
  you did not ask it to stop. A program outside Claude Code's own tasks is shown, never stopped, whatever port it holds.
- It never puts a file back or changes Git for a checkpoint: continuing from one is a prompt for you to read and send.
- It never bypasses organisation or managed restrictions.
- It never defers, answers or reroutes a permission prompt, a confirmation Claude Code requires, or
  its own *Ask* approvals into the Decision Inbox; an approval waiting for you holds every delivery
  of the orchestration layer back.
- It never clears a context a watcher did not leave untouched: a run that moved since the watcher
  was armed is only reported (*Watcher due*), and nothing is sent or cleared until you choose.
- It never prices a cold resume itself: the dollar figure is Claude Code's own estimate, or none.
- It never estimates or invents costs ("—" means Claude Code did not report one).
- It never claims or attempts an OS-level CPU or RAM quota.

## How it fails

- Every gating hook has a fallback. If Project Sentinel's tool-call check itself fails, obviously
  dangerous shell commands are still refused, and everything else falls back to Claude Code's own
  behaviour. If Claude Code's verdict cannot be read for a call set to *Ask*, it asks you; if the
  question cannot be shown or is not answered, the call is refused. A failed subagent check refuses
  the subagent while subagents are set to Off.
- A look of Security's that fails is said once in the session, and the call goes on under Claude Code's own permissions: a
  fault there neither stops the work nor passes for a look that found nothing. A pattern of yours that could run away
  (nested repetition, a back-reference) is refused when you add it, and one look has a time limit.
- A corrupt or hand-edited store falls back to defaults or repaired values, with a one-time notice.
- If the sampler fails, machine load shows "Readings unavailable", restarts up to twice, and the
  static policy still applies.
- The Autopilot never clears a context by itself without handoff notes verified as written for
  this handoff. If they are missing it asks once more (notes written then are checked at once),
  then waits for you; a fresh start from notes it could not verify happens only once you confirm
  it. A notes file that cannot be inspected (a stat error other than "no such file") is never read
  as missing. If `git hash-object` cannot run on the notes, Claude's own write, a change of size or
  time, and the time still prove them.
- A switch back that fails puts your message back in the prompt box: it is sent once or not at all.
  A choice `/advisor` does not take is said, and the panel shows the setting as it reads.
- A Keep warm refresh that fails is tried again in two minutes while the cache can still be
  saved. If refreshes do not hold the cache, Keep warm says so and stops itself until you turn it
  on again.
- A prompt of the orchestration layer that Claude Code refuses goes back to waiting and is logged;
  one on its way when the plugin reloads reads *Sent before a reload* and is never sent again by
  itself. A watcher whose time passed while Claude Code was closed waits for you when the session
  is open again.
- If `git status` fails or takes longer than 10 seconds, the Git line is left out. If Kit's module
  fails to draw, it says so and Kit is left out until the plugin reloads; the status bar draws
  without it.
- If the store it kept as Control Room cannot be found or read, nothing is carried over and it
  starts from defaults; it does not try again.
- If `git hash-object` cannot run or fails, a milestone's evidence keeps the files' sizes and times
  instead of their ids, and says so in the debug log. If the Handoff Supervisor's classifier fails
  or cannot tell, the task stays waited for, within the wait's limit. If Claude Code reports no
  rate-limit windows, the status bar shows `5H —` (or nothing, with no five-hour window), never a
  guess.

## Data at rest

Claude Code keeps each plugin's store as JSON under `~/.claude/plugins/store/`, one file per
plugin name and source (`project-sentinel_<source>-<id>.json`). Project Sentinel uses:

- `settings.v1`: your settings and custom profiles (the Agent Model Policy, `agentModels`, in place
  of the model router's `router`, whose subagent choices it carried over), and `defaults`, the
  generation of defaults they were saved under (3 since the Guardrails default to Claude Code's own
  permissions).
- `security.findings.v1`: what Security found, for every project: the rule, its weight, the tool and the file, command or host
  (masked), when, how often, what was done, and the value's first characters with its length. Never the value: a 24-bit
  fingerprint tells the same one seen again. At most 240 findings and 90 days; Security → Findings deletes them.
- `handoff.pending.v1`, only while Project Sentinel's own `/clear` is in flight: the run's id, the
  session it leaves, the project root, when, and the first prompt the fresh context is owed, so a
  load after a reload during the clear can adopt the run and give that prompt once. Deleted once the
  clear is seen through or the next load adopts it.
- `onboarding.v1`, on a fresh install only: when the first-run card first showed and when you
  dismissed it.
- `run.v1.<id>`, `runs.index.v1`, `runs.counter.v1`: run records. Each holds the project root
  path, session ids, start and end times, peak and last context, reported cost, turn counts, model
  ids, end reasons and transitions, and for run progress the run's objective (Claude's statement
  of it through the `milestones` tool, or the first sentence of your latest substantial request; at
  most 140 characters) and Claude's task list (subjects and statuses, at most 60). With the Quest
  log style, a run also keeps its XP and the milestones already paid for (their subjects in lower
  case, at most 200). At most 30 runs and 60 sessions per run are kept; older ones are pruned.
- In a run record, `checkpoints` (2.0, at most 12: the objective, milestone titles and states, the branch, commit and
  count of uncommitted files, the notes' path, open decisions' questions, what ran) and `journal` (2.0, at most 90
  entries: titles such as "Changed 3 files in src/ui" or "Tests failed", short file names, the first line of a failure).
  A week after a run ended it keeps 4 and 24 of them.
- `ext.p.v1.<project>` (2.0): the names hidden, shortened, held or pinned in Extensions, what the last eight sessions'
  contexts were given (session ids and those names), what the last pack changed, and the suggestions you turned down. Your
  own packs are in `settings.v1`.
- `quest.v1`, only once the Quest log style has earned something: the total XP, when each
  achievement was unlocked, and the last 8 award lines, which may name a milestone ("Milestone:
  Fix orbitalSpeed") or a kind of check ("Tests pass").
- `cache.v1`, once the prompt cache taught it something: the cache's lifetime (`5m` or `1h`) and
  how it was learned, Keep warm's verdict on itself and when it was reached, and the short names
  of models on which an effort change rebuilt the cache (`opus-5-5`; at most 12), and Claude Code's
  own cache-write price per model and lifetime, from its estimates (at most 8, kept 30 days).
- `keepwarm.v1` (2.0), only once Keep warm paused itself: the chats it did so in, at most two, none
  older than a week when the next is added (the session id, when, and the reason in words and token counts). A
  chat that shows it works, or you turning it on again, empties it.
- In a run record, `ops` (1.6.0): the Mission Queue (your queued words, at most 4,000 characters
  each, their targets and states), the Decision Inbox (Claude's questions with their context and
  options, your answers, at most 2,000 characters, and when each was delivered), watchers (their
  label, at most 80 characters, times, strategy, Smart's reason, and the run's fingerprint when
  armed: the session id, a count of your turns and a digest of the milestones' keys and states),
  the run budget (its limits and which were said), and the layer's log (its last 30 lines, such as
  "W-1 woke the run in this context"). At most 30 open and 10 finished queue items, 20 open and 10
  finished decisions, 10 open and 10 finished watchers.
- In a run record, `lastHandoff` after a handoff: when it happened, from and to which session, and
  the Handoff Health and Continuity items with a short detail each, which may name up to two
  documentation files ("README.md, DESIGN.md +1"), the handoff file, a check's outcome ("Tests
  passed"), and the milestone under way then (its subject, as the run's plan already holds it);
  the background tasks it left running (their id, description of at most 120 characters, class, and
  their end once reported; at most 8).
- In a run record, `dependencies`: background work a handoff left running, kept across any number
  of handoffs until Claude Code reports its end (its task id, description of at most 120
  characters, class, the session that left it running and when, and its end, status and the session
  that end arrived in; at most 20, an ended one kept a day).
- In a run record, `evidence` (1.7.0): for each milestone under way, when it began and the paths of
  the files its work changed (at most 12) and outputs Claude named (at most 10); for each completed
  milestone (at most 30), its subject, when and in which session it was verified, the checks that
  passed during its work (their kind and command line, at most 160 characters, at most 6), each
  file's path, Git blob id, size and modification time, the commit id HEAD pointed at, and the
  last comparison's verdict (which files changed, by which milestone, since when).

- `migrated.v1`: when it looked for the store it kept as Control Room, which file it read, and
  how many keys it copied. That old file (`control-room_<source>-<id>.json`) stays as it was;
  delete it once you no longer want Control Room's copy.

Beyond that objective, the task subjects, those award lines, those handoff details, the operations
you gave it (your queued words, decision questions and your answers, watcher labels) and the
milestone evidence (file paths and the command lines of passing checks), and the first prompt it
owes a fresh context while its own `/clear` is in flight, no prompt text, answer
text, tool input, diff or file content is persisted. `/cr reset confirm` clears the
settings; deleting the store file removes everything; uninstalling the plugin removes the plugin
itself.

## Reporting a vulnerability

Please report security issues privately with GitHub's *Report a vulnerability* (the repository's
Security tab), not in a public issue. Include the Claude Code version (`claude --version`), your
platform, and steps to reproduce. You will get an acknowledgement, and a fix or mitigation plan
will be tracked in the advisory.
