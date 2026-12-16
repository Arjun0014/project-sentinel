# Incident: an 844k-token cache rebuild with no visible cause

16 December 2026, 13:03 IST. Claude Desktop (engine 2.1.345), Opus 5.5 at Extra High, one-hour cache, Project
Sentinel 1.8.0 with Keep warm on, Claude working. Sentinel said: "Cause unknown: Nothing Project Sentinel can see
changed."

All of this comes from files already on the machine. No request was sent to reproduce it.

## What happened

| Time (IST) | Event | Source |
| --- | --- | --- |
| 13:03:16 | Request answered: read 839,327, wrote 3,256 | transcript `usage` |
| 13:03:23 | `/login` typed in another Claude Code process (the CLI, 2.1.325) | `history.jsonl` |
| 13:03:27.940 | Request sent, `thread: continue`; read 842,583, wrote 1,064 | `api-request`, `usage` |
| 13:03:38.755 | The saved sign-in file is rewritten (its time only; never opened) | file time |
| 13:03:42.233 | Next request sent, `thread: continue` | `api-request` |
| 13:03:42.844 | The same request sent again, `thread: create` (611 ms later) | `api-request` |
| 13:03:43.051 | A background task's notification is queued (after both sends) | `queue-operation` |
| 13:03:47.926 | "Login successful" in the other process | its transcript |
| 13:03:51.401 | Answered: **read 0, wrote 844,503** (one-hour cache) | `usage` |
| 13:04:13 | Next request: read 844,503. The cache is whole again | `usage` |

## Confirmed

- **The rebuild was real.** The API itself reported 0 read and 844,503 written, against 843,649 tokens cached by the
  request before. Sentinel's detection was right.
- **The prompt did not change.** The two sends of 13:03:42 carry the same `requestDigest`, the same `shapeHash`, model,
  betas, effort, thinking, context management and cache markers (one-hour, same scope). The conversation's earlier 234
  messages were kept as they were, with the last reply and the tool result added.
- **It was not the cache's lifetime**: 12 seconds after the request before it.
- **It was not Sentinel**: none of its features had changed the request (that would change the digest or the shape),
  and Keep warm sends nothing while Claude works. The task notification came after the send.

## Suspected

- **The sign-in was replaced while the session ran.** The first request after the new sign-in was saved is the one that
  had to be sent twice, and the one that found no cache. A refused old token is the simplest reading of the resend.

Why this is not called proven:

- Nothing on the machine records why the first send was dropped.
- Anthropic documents caches as separated by organization and workspace, not by sign-in, and the account was the same.
- Of 304 identical requests re-sent once within 1.2 s in this machine's transcripts, 302 read their cache as usual. The other miss
  (10 November, 545k) has the same shape: one identical resend after 740 ms, then 0 read. No `/login` is recorded near it.
- On 9 September another running session read its cache normally five minutes after a `/login` (whether that login was
  completed is not recorded).

## Not observable from this machine

Why the API had no entry for an unchanged prompt: which server answered, whether the entry was evicted, and what
opening a new message thread does to the lookup. Opening one does not by itself lose the cache: 107 requests opened a
thread in mid-conversation and read their cache as usual.

## What Sentinel missed

- Claude Code has classified its own misses for plugins since 2.1.333 (`$.session.usage().promptCache.lastMissCauses`:
  `tools_changed`, `cache_scope_or_ttl_changed`, `messages_rewritten`, `likely_server_side`, …). 1.8 never reads it.
- Claude Code writes a content-free record of each request to the transcript (`api-request`: hashes, the model, betas,
  effort, the cache markers, the thread). 1.8 never looks at it.
- 1.8 compares model, effort, tool names, its own policy section and the output style. It does not know fast mode, beta
  flags, the thinking configuration, the thread, a resend, or a change of sign-in.
- The warning lived in the context that had it, so the automatic `/clear` three minutes later erased it.

## What replaying this machine's history showed

`node tools/replay/rebuilds.mjs` runs the plugin's own analysis over every transcript on the machine (619 transcripts,
168,735 answered requests, 48 rebuilds of at least 20k tokens). It reads only and sends nothing.

- 12 of the 48 are ones 1.8 would have called "cause unknown".
- **Loading `mcp__computer-use__zoom` through ToolSearch was followed by a rebuild of the conversation's cache every time**
  (7 of 7 in contexts over 60k tokens, 173k to 777k tokens each, Claude Code 2.1.308 to 2.1.335), alone or in a batch.
  The system prompt and tools were still read (about 52k); everything after them was not. Why is not known.
- **No other tool did.** Over 550 other loads kept the cache, 223 of them of Project Sentinel's own tools, so its tools are
  cleared by the record. Batch size is not the cause: batches of 16 tools kept it.
- The documented 20-block lookback limit was a candidate and did not hold: 47 requests added more than 20 blocks and none
  lost its cache.

A changed prompt "shape" is therefore weak evidence by itself (most are harmless tool loads). The analysis calls a change
confirmed only when it fits how much was lost, and names a tool load together with what earlier loads of it did here.

## Rule for people

Do not run `/login` while another session with a large context is working: let it finish, or hand off first. Have Claude
load the computer-use tools at the start of a context, not in the middle of a large one.
