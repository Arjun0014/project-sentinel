# Project Sentinel

Project Sentinel keeps long Claude Code runs on track. It adds a calm status bar above the prompt
(what the run is doing, its milestones, how full the context is, the prompt cache, machine load
and the plan's five-hour usage, as Claude Code reports it), the **Control Room** panel beside the
conversation, and a set of switches: **Context Autopilot** hands a run over to a fresh context
before the current one fills up (on for a new install, at 70%), **Frontier Max** asks Claude to
investigate, finish and verify (on for a new install), **Cache Guardian** keeps the
prompt cache in view (and, if you ask, warm while you are away), **permission categories** can ask
before or refuse risky kinds of calls on top of Claude Code's own permissions (a new install leaves
every call to Claude Code), **Operations** orchestrates the run over time (work you queue for
later, decisions Claude leaves for you, **watchers** that park the run until a time or an event and
wake it, a guard before a lapsed cache is re-read, an optional run budget), **Analytics** explains
costly cache rebuilds and keeps what each run used, **Extensions** shows the skills, servers and
tools Claude has in a project and lets you narrow them, **Security** (off until you turn it on) looks
for secrets and risky actions on your machine, the **Agents** section
and a band above the status bar show the subagents running and what each is doing, and **Kit** is
an optional pixel companion that shows what Claude is doing. It works in the terminal and in Claude
Desktop's Code tab, needs Claude Code 2.1.289 or newer, and was called Control Room before 1.4.0.
On Desktop, Settings → Display → *Theme* draws the panel and the status bar in Obsidian Glass (the
default since 2.1.1) or in Sentinel Glass, Frosted Glass, Graphite or Dark Frosted Glass.
An install from before 1.7.0 keeps its own settings. In an existing install, an untouched built-in
Ask/Deny set moves to Claude Code's own permissions once (that set is now the Guarded profile).
Project Sentinel never switches the main conversation's model; the Agent Model Policy (off by
default) can choose a subagent's model by its kind of work.

Install it from a session: `/plugin install project-sentinel --marketplace Arjun0014/project-sentinel`.

Everything stays on your machine. Project Sentinel sends nothing anywhere itself; the only
requests that leave are Claude Code's own model requests, as listed under
[What it does on your machine](#what-it-does-on-your-machine).

## Examples

1. **See a long run at a glance.** Install it and start a session: the status bar shows the run's
   milestones as a track (`2 of 10`), the context as a bar, the cache's state and the plan's
   five-hour usage (`5H 63% · 2h14m`). Type `/cr` (or `/control-room`) to open the panel:
   Dashboard, Run, Context, Agents, Runtime, Security, Extensions and Settings. A new install's Dashboard starts
   with a short card saying what is on and where things live. `/cr status` prints the same summary
   as text, the run's cost included.
2. **Let a run continue past a full context.** On a new install Autopilot is on (`/cr autopilot
   on|off`). When the context reaches the handoff point (70% by default), Project Sentinel asks
   Claude to write handoff notes to `NEXT_SESSION_PROMPT.md`, checks they were written for this
   handoff, runs
   `/clear`, and asks Claude in the fresh context to read the notes and carry on. The run's
   milestones and objective carry across. A dev server Claude left running never holds the
   handoff up; a build or test run is waited for, at most 20 minutes by default; typing "handoff
   now" (or `/cr handoff now`) hands off at once.
3. **Be asked before risky calls.** Out of the box every category is *Default*: Project Sentinel
   adds nothing, and Claude Code's own permission mode and rules decide (not "allow everything").
   `/cr profile guarded` (or *Use the Guarded set* in Security) adds Project Sentinel's set:
   installs, downloads, deletions, edits outside the project, pushes and deploys *Ask*, and force
   pushes, resets and dangerous commands *Deny*. Then before Claude runs `git push` you are asked,
   even in a permission mode that would not ask (Claude Code's question dialog: *Run it* / *Don't
   run it*), and `git push --force` is refused with a reason Claude can read. Change any category
   in Security, which says what each value means; `/cr profile` switches everything at once
   (Normal, Guarded, Classic, Frontier, Low resource, Release QA, or your own).
4. **Keep the cache warm while you step away** (optional, spends usage): `/cr cache keep on`.
   Shortly before the prompt cache would lapse, Project Sentinel re-sends the last request so the
   next one reads from the cache instead of rebuilding it. Off by default; it stops after two idle
   hours (45 minutes at most on a 5-minute cache), counted from the end of the last turn; a refresh
   never resets that count.
5. **Queue work, and let a run sleep until a result is due.** `/cr queue Update the README with the
   findings` gives Claude work for later: it goes when the current turn ends (or the milestone
   under way completes), never into the turn. `/cr watch in 2h S-002 result` parks the run and, two
   hours later, wakes Claude to check the result, in this context or in a fresh one from the
   handoff notes. If the run moved on meanwhile, the watcher only asks you. Claude can also leave
   you a decision (Run → Operations → *Needs review*) and keep working; `/cr decide D-1`
   answers it.
6. **Look for secrets and risky commands** (optional): `/cr security on`. Project Sentinel then tells
   you when a key turns up in what Claude reads, a downloaded script is run unseen, or Claude Code's
   own settings are changed; it stops nothing until you choose *Ask*, *Mask* or *Refuse* for that kind
   in Security. `/cr scan changed` looks through the files that changed, once. It is pattern matching,
   not a sandbox.
7. **Give Claude only what the project needs.** Extensions lists the skills, MCP servers and tools
   with what each costs in every request and how often it was used here. `/cr pack minimal` shows
   what a pack would hide and applies it at the next fresh context; `/cr extensions undo` takes it
   back. Your settings files are not written.
8. **Meet Kit:** `/cr companion on`. Kit paces while Claude thinks, types while it works, reads
   while it searches, celebrates a green finish and walks off with the notes at a handoff, and
   wanders the whole status bar in between. Pat its head, boop its nose or pet it: it reacts to
   where you touch it. `/cr motion off` holds it still.

`/cr help` lists every command.

## What it does on your machine

Project Sentinel is a Claude Code plugin of function hooks. This is everything it does beyond
drawing its status bar and panel. Each part answers one question Anthropic's plugin directory asks
of a plugin like this one.

### Prompts it submits, and what is in them

Prompts go to the model your session already uses, each as if you had typed it, only when nothing
is running, one at a time. They carry the text below, your own words where named, and nothing read
from your files' contents; what they name from the session (milestone titles, file names, check
commands, background tasks) is listed with each.

Context Autopilot (on for a new install; off for an install from before 1.7.0 unless you turned it
on), at most three per handoff:

- **The handoff prompt.** How full the context is (tokens used of the window), the run and session
  numbers, and the request: verify the work; update the run's milestones (with its `milestones`
  tool or Claude Code's task list), the project's own documentation and, for durable instructions
  only, CLAUDE.md; write handoff notes to `NEXT_SESSION_PROMPT.md` at the project root (the prompt
  names the exact path); start no new work; name a server it left running in the notes so the next context reuses it. When a
  completed milestone's files changed since it was verified: those milestones' titles, the changed
  files' names and the checks to rerun (their command lines), asking Claude to rerun them or say
  in the notes that their verification is stale.
- **The retry prompt**, only when the notes file was not written: asks once more for it.
- **The continuation prompt**, in the fresh context after `/clear`: the notes file's path and the
  session number, asking Claude to read the notes and carry on. That first message also carries
  one context block, `contextAutopilot`: the run and session numbers, the notes file's path, the
  names of the policies that are on, the milestones' titles and states, the run's objective (in
  Claude's words, or your latest request's), the background tasks still running from the previous
  context (Claude Code's description and task id: reuse a server, record a result when it arrives),
  any milestones whose verification went stale (as above), and a message you typed while the
  handoff waited and chose to send to the fresh context (your words). If the plugin reloads during
  Project Sentinel's own `/clear`, the next load gives the fresh context this prompt once.

Operations, only for something you set up (work you queued, a decision you answered, a watcher you
or its Scout armed, a fresh start you chose):

- **Queued work** (*Mission Queue ·*): the words you queued, with when you queued them, at the
  boundary you chose.
- **Answers** (*Decision Inbox ·*): Claude's question and your answer, when the run waits on it or
  you press *Send now* (otherwise they ride your next message as context).
- **A watcher's wake** (*Project Sentinel watcher wake*): the watcher's id, what it waits for (its
  label), when it was armed, the milestone under way then, asking Claude to check and continue.
- **A fresh context's first prompt** (*Project Sentinel fresh resume*), after a `/clear` for a
  watcher's fresh wake, or *Start fresh* in the Cold Resume Guard or the model-switch question: why
  it is fresh, the notes file's path, what to do next (with *Start fresh*, your message, so it is
  not lost). Its first message
  carries the same `contextAutopilot` block, plus the watcher's wake, work queued for the fresh
  context and the decisions still open or answered.
- **Write notes first**, only when you press it on a watcher: asks Claude to record its milestones
  and update the notes before a fresh park.
- **Your own message, unchanged**, when the Cold Resume Guard compacted first, you pressed *Send
  now* on a message it kept, or you chose *Switch back* in the model-switch question (sent once the
  model is back).

It also adds short notes for Claude to read, with the next batch of tool results or your next
message (never appended to the transcript), each beginning *Control Room ·* or *Project Sentinel ·*:
that a handoff is near, that machine load is high (and later back to normal), that you changed a
setting, that a policy was held or restored, work you queued for after the milestone just completed,
your answers to its decisions, that a background task's result arrived while the handoff waits for
it (record it in the notes, then end the turn), with a run budget set to *Finish the
milestone*, that the budget is reached, that a command failed the same way again and again or a milestone
was finished with no check since its last change (Run supervision, on by default, once for each cause), and,
with Security on, that text a tool returned was written to instruct Claude and is data, not your request.
In a fresh context it may also name the addresses of servers still running and tools worth loading early.

### Commands it runs

Only `/clear`, and Claude Code's compaction (`/compact` where a session compacts only inside a
turn): at a Context Autopilot handoff, once the notes file is written (compaction if you chose
it), including when you choose *Hand off now* or `/cr fresh now` while a handoff waits; at a
watcher's fresh wake, only while the run is still where the watcher left it and the handoff notes
are newer than its milestones; and when you choose *Start fresh* or *Compact first* in the Cold
Resume Guard, or *Start fresh* in the model-switch question. Claude Code's `/model`, only when you
press *Switch back*: in the model-switch question (back to the model the warm cache was made on),
or on a window change Autopilot holds (*Switch back*, `/cr window back`). Claude Code's
`/advisor`, only when you choose an advisor (Agents → Policy, or `/cr advisor <model|off>`); it
saves your choice in Claude Code's user settings (`advisorModel`), and Project Sentinel reads the
setting back. No other command.

### Tools it calls, and messages to agents

Only `TaskStop`, when you ask: **Stop** on a background job Claude started (Runtime →
Processes, or beside a task a handoff waits for in Context → Autopilot), **Stop & hand off** or `/cr handoff stop`
(only the work the handoff waits for, never a server; asked first when you type it), or **Stop**
on an agent (the Agents section). When you write to an agent there and press **Send**, the text goes
to that agent through Claude Code's own `SendMessage` delivery; on a subagent this session saw
finish, **Resume** sends your text the same way, and Claude Code resumes the agent from its
transcript. No other tool.

### Dialogs and the prompt box

It asks in Claude Code's own question dialog: a call set to **Ask**; before a message re-reads a
large conversation whose prompt cache has lapsed (the Cold Resume Guard); before a message is sent
on another model than the one a large warm cache was made on, after a switch Claude Code's own
dialog did not confirm (*Switch back*, *Send anyway*, *Start fresh*, *Cancel*, which puts the
message back in the prompt box); before `/cr fresh force` starts from notes it could not verify
(*Start fresh anyway* / *Keep this context*); before your next message once a run budget set to
*Ask* is reached; `/cr decide`; a watcher time that reads two ways; a message you type while a
written handoff waits (give it to the fresh context, send it here, or back to the prompt box); and before stopping background work you asked it to stop by typing. Where no
one can be asked (a headless run) it does not ask. While a handoff is under way, a short message
about the handoff itself ("handoff now", "keep waiting", "cancel the handoff") is carried out
instead of being sent to Claude, and the reason shown says what was done. The Cold Resume Guard's *Cancel* puts
your message back in the prompt box (`$.prompt.fill`). After *Start fresh* or *Compact first*, which
send that message themselves, it reads the prompt box (`$.prompt.read`) and empties it only while
it holds just that message, which Claude Code put back there; a draft you typed is left alone.

### What its tool-call hook does with the calls it sees

Every tool call passes through one hook. It reads the tool's name and input, in memory, to sort
the call into the permission categories, to recognise a heavy job (a build, a test suite, an
install) for machine load, to place an edited path inside or outside the project, and to count
activity. Then it does one of three things:

- passes the call on unchanged, which is what happens to nearly every call;
- asks you first, in Claude Code's question dialog, when its category is set to **Ask** and Claude
  Code would not ask anyway (*Run it* / *Don't run it*), then passes it on unchanged;
- refuses it with a reason Claude reads: its category is set to **Deny**; it is a new heavy job
  while machine-load limits are on, the machine is at its ceiling and other heavy jobs are running;
  it is Claude's own call to a skill you keep from it in this project;
  or, should its classifier fail, it is an obviously destructive command.

With **Security** on (off by default) it also looks through the call's text before it runs and through
what the tool gave before Claude reads it, with fixed rules in its own source, on your machine. By your
choice for each kind of finding it writes it down, tells you, asks you, refuses the call, or **masks** the
value in what Claude reads: then, and only then, the tool's result reaches Claude changed (`ghp_••••` in
place of a key), and the transcript keeps that one. It also looks at your own messages for credentials and
personal numbers, and sends them as they are, masked, or not at all, as you choose. What it finds is kept
with its value masked. No model is asked.

It never changes a call's input, never answers a permission check, never allows a call Claude Code
would not, and never loosens a deny. To tell whether Claude Code would ask, it queries Claude
Code's own verdict, a check that runs nothing. The command patterns in its source (a download
piped into a shell, a token sent to a remote host) are there to recognise such commands so it can
ask or refuse; it never runs them.

### The tools it answers itself

- `milestones` (`mcp__project-sentinel__milestones`), offered to Claude only where Claude Code has
  no task list of its own. Its hook answers the call by recording the run's milestones (their
  titles and states) in memory and in the plugin's store.
- `decision_request` (`mcp__project-sentinel__decision_request`), offered while the Decision Inbox
  is on (the default). Its hook answers the call by recording Claude's question (with its context,
  up to four options, whether it blocks, its milestone) for you, and tells Claude to carry on. Its
  description tells Claude not to use it for status updates, for choices Claude can make itself, or
  for permission, safety or destructive-action confirmations, which stay Claude Code's own.

It answers no other tool in that tool's place.

### What Claude is offered

In **Extensions** you can narrow what Claude is offered in one project. Its hooks then leave a skill out of the
list Claude Code gives Claude, or keep it to its name; leave a tool or a server's tools out of the tools offered
(Claude Code 2.1.331), to Claude or to one kind of agent; and keep a server you hold from being connected when a
session starts (2.1.323). With no choice made every question is passed on as it came. It only narrows, writes no
settings file, installs nothing and never sees a sign-in. *Connect now* on a server you held has Claude Code
connect it, with its own checks.

### Notifications

Claude Code's own system notification (`$.ui.notify`, 2.1.295), through the channel you chose for Claude Code, when
the run needs you while you are away: a decision that blocks it, a handoff that waits, a run budget reached, a
critical security finding, a watcher that could not wake the run. One for each, at most eight an hour, none in the
quiet hours you set; Settings → Notifications turns them off.

### Subagents

Its hook on starting a subagent does one of three things. With subagent limits on (off by default)
it refuses a new subagent while subagents are turned off, past your limit, or when you decline it
in the **Ask** dialog. With the Agent Model Policy on (off by default) it sets the **model** of the
subagent being started, by its kind of work (from its agent type and the words of its description,
with no model call), and nothing else; a model Claude named in its Agent call, a fork and a
workflow's agents are left as they are. Otherwise it passes the start on unchanged. It never
changes a subagent's permission mode, tools, prompt or description, and never starts one itself.

### Programs it runs

Each is one program, named with fixed arguments written out where it is started; none is handed to a shell to
interpret, and the one PowerShell program is a fixed script that reads and prints;
nothing from your session is passed to it except, to `git hash-object`, the paths of a completed
milestone's own files and of the handoff notes. What it prints stays in memory, except those
milestones' blob ids:

- **Windows:** `typeperf "\Processor(_Total)\% Processor Time" "\Memory\Available Bytes" -si 2`
  (Windows' own performance-counter reader, one process while live load is on) and, once,
  `systeminfo /fo csv /nh` for the machine's total memory.
- **macOS:** `top -l 0 -s 2 -n 0` (one process while live load is on) and
  `sysctl -n kern.memorystatus_level` at each reading.
- **Linux:** no program; it reads `/proc/stat` and `/proc/meminfo`.
- **In the terminal only:** `git status --porcelain=v1 --branch --untracked-files=normal` in the
  project, for the branch and the count of uncommitted files.
- **For milestone evidence, on every surface:** `git hash-object --no-filters -- <files>` (read-only:
  it prints each file's Git blob id and writes nothing) for the files a completed milestone's work
  changed, and `git rev-parse --verify -q HEAD` for the commit. Run when a milestone is completed,
  then to compare (at a handoff, a session's start, and at most once a minute after a turn), and only
  for files whose size or time moved. Never the whole repository. The ids are kept in the run
  record, to say later that a milestone's verification is stale, never that it is wrong.
- **For the handoff notes, on every surface:** the same `git hash-object` on the notes file, when a
  handoff begins and again while its size and time have not moved, to tell whether the notes
  changed since the handoff began. The id stays in memory.

- **For Services & Ports** (on by default; Settings → Modules turns it off), to find the ports the work's servers
  listen on: a few seconds after Claude starts a server in the background, before a fresh context is told what
  runs, when a command failed on a port already taken, when you open the page, and while a watcher you set waits
  for a port. Each ends by itself or by a timeout. **Windows:** `powershell.exe -NoProfile -NonInteractive
  -Command <one fixed script>`, which runs `netstat -ano` and reads `Win32_Process` (number, parent, name, start
  time, memory, command line) for the programs that listen. **macOS:** `lsof -nP -iTCP -sTCP:LISTEN -Fpn` and
  `ps`. **Linux:** `ss -H -ltnp` and `ps`. What is not the work's is counted and dropped; nothing is stored, and
  no program is ever stopped.

Live load (machine-wide CPU and memory, every few seconds) is on by default; Settings → Display turns it off.
On a Windows installed in a language other than English the counters have other names, so
`typeperf` finds none and the readings show as unavailable.

### What it reads

The session's usage and model from Claude Code, including the plan's rate-limit windows (percent
used and reset time of the five-hour and seven-day windows) and whether a request ended on the rate
limit; the session's model again at each message you send, to compare it with the model the warm
cache was made on; each request's model and effort, and how many times it ran Claude Code's advisor
(its server tool uses named `advisor`); your prompts and tool calls in memory, to show activity and
progress (and, while a handoff is under way, whether a short message is about the handoff); file
status (never contents) of the handoff notes (wherever they may be: the project root now and at
load, the working directory, the repository root, where Claude's editing tool wrote them), of
paths Claude edits, to place them inside or outside the project, and of a completed milestone's
files, to tell whether they changed; Claude Code's managed policy settings, to know whether its
policy section can be added; the `advisorModel` setting, to show the advisor as Claude Code has it;
Claude Code's list of commands (for `/advisor`, its name, description and source) and `/advisor`'s
reply when you choose an advisor, to learn which models it offers; Claude Code's list of the
session's agents (id, type, description, status, parent, name), each agent's start (its type,
description, model, parent, a workflow run), Claude Code's SubagentStart and SubagentStop for an
agent (its id and type, and at its stop its last message), and its own tool calls, requests' model
and effort, compactions, task list and end; the background tasks Claude
Code lists when a turn stops (their description and command), to tell a server from work worth
waiting for; what Claude Code says of a resumed session's cache (seconds
since the last answer, context size, whether the cache likely expired, its own estimate of
re-caching) and its estimate at a model switch; the cache lifetime Claude Code is set to use (the
environment variables `FORCE_PROMPT_CACHING_5M`, `CLAUDE_CODE_PROMPT_CACHE_TTL` and
`ENABLE_PROMPT_CACHING_1H`, and the `promptCacheTtl` setting); Claude's last message as a turn ends, in memory,
for the Watcher Scout to see whether Claude said it will check back at a time; the skills, tools, MCP servers and
plugins Claude Code lists, with its own size estimates, for Extensions; the end (at most 12 KB) of a background
task's own output file, for the address a server printed or when you press *Output*; the size and time (never the
content) of a file you set a watcher for; after a costly cache rebuild only, the end of this conversation's own
transcript (at most 4 MB), for Claude Code's records of the requests involved, and the time (never the content) of
Claude Code's sign-in file, to see whether a new sign-in explains it; and the output of
the programs above. When you press a **Security** scan, and only then, it reads project files: the ones Git lists as
changed and the ones Claude edited, or `CLAUDE.md`, `AGENTS.md`, `.mcp.json`, Claude Code's settings files,
`.git/config`, `.npmrc` and `.env.example`; at most 300 files of 600 KB, and it keeps none of their text. In a session that
still runs Control Room it reads Control Room's status bar, and stands by until the session
restarts.

### Credentials

It reads no login files and looks for no credentials of yours to use. (With Security on, credentials that turn up in
the text it looks through are recognised so they can be masked or reported; the value is never kept. Of Claude Code's
sign-in file it reads the time it was last written, never the content.) Once, after its rename,
it reads the store it kept when it was called Control Room (its own settings and run records, a
JSON file in Claude Code's plugin store) and copies them into its new store; it never writes,
moves or deletes that file. The environment variables `CLAUDE_CONFIG_DIR`, `USERPROFILE` and `HOME`
are read only to find it.

### What it sends, and where

Nothing it reads leaves your machine through the plugin. It makes no network requests of its own,
the programs above get only their fixed arguments, and its records stay in Claude Code's plugin
store on this machine. What leaves goes through Claude Code's own model requests, to the model
your session uses:

- the prompts and notes above;
- **Keep warm** (off by default; it spends usage): shortly before the prompt cache would lapse
  while you are away, one request of the conversation so far plus a *keep-alive* line asking for a
  one-word reply, so Anthropic's prompt cache stays warm; it stops after two idle hours (by default);
- the **lazy-exit guard** (off by default): when Claude stops with work plainly unfinished it asks
  Claude to continue, at most twice a turn; with its model check on, it first asks Claude Code's
  small model whether the stop was premature, sending your request and the end of Claude's answer;
- the **Handoff Supervisor** (with Autopilot): when a written handoff has waited a minute for a
  background task that fixed patterns do not recognise, it asks Claude Code's small model once
  whether that task is a server or a job that ends, sending only the task's command and Claude
  Code's description of it (never the conversation).

### What it adds to Claude's instructions

A section of plain-language policies for the features you turned on (Frontier Max, answer styles,
subagent limits, machine load, milestones), readable in the panel. It never hides instructions.
Frontier Max (on for a new install) is such a policy and nothing else. Project Sentinel never sets
the model or the reasoning effort of a request: each one goes on as Claude Code made it. The
Agent Model Policy (off by default) sets only a subagent's model, at its start.

### What it stores

In Claude Code's own plugin store on your machine: your settings, run records (the objective, in
Claude's words or your latest request's, milestone titles and states, session and handoff counts,
token and cost totals, the project folder, how the run stood at its boundaries and what happened in it, in
one line each) and, with them, the run's operations: work you queued
(in your words), Claude's decision questions with their context and options and your answers,
watchers (what each waits for, when it wakes, its strategy, and the run's fingerprint when it was
armed: a turn count and a digest of the milestones), the run budget, and a short log of what the
layer did; each completed milestone's evidence (its files' paths, Git blob ids, sizes and times,
the commit, and the checks that passed with their command lines); the background tasks a handoff
left running (description, task id), kept as the run's dependencies until Claude Code reports
their end (with the session that left each running and the one its end arrived in); while
Project Sentinel's own `/clear` is in flight, `handoff.pending.v1` (the run, the session it leaves,
the project folder, and the first prompt the fresh context is owed), deleted once the clear is seen
through or the next load adopts it; the Quest log's XP; the cache's lifetime once learned, and
Claude Code's own cache-write price per model from its estimates; counts per context, run, day and project
(tokens, cost, rebuilds, handoffs, checks, names of tools and servers used; never a prompt), and the incidents
you have not seen to; your extension choices for each project; what Security found, masked, at most 240 findings
for 90 days; on a new install, when its
first-run card was shown and dismissed. In the session's own state (gone when the session ends):
when the cache was last written, a handoff under way, and the agents seen. Delete the store file to
remove them.

### Files it ships

Its hooks as readable TypeScript, its type declarations, this README, `LICENSE`, and
`.claude-plugin/icon.png`, the directory listing's icon: no code reads, loads or runs that image.

**Privacy.** No telemetry, no analytics, no network calls of its own. Nothing leaves your machine
except through Claude Code's own model requests named above.

## More

Full documentation, configuration, troubleshooting and the source:
[github.com/Arjun0014/project-sentinel](https://github.com/Arjun0014/project-sentinel). MIT
licensed (see `LICENSE`). The engine's function-hooks API ("mods") is early access and may change
between Claude Code releases.
