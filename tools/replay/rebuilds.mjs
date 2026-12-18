// Replays the prompt cache rebuilds recorded in this machine's Claude Code transcripts through the plugin's own
// analysis (hooks/features/rebuild.ts), so its verdicts are checked against real history and not only against
// fixtures. It reads files and prints counts, times and verdicts: no prompt text, no model call, nothing written
// but a transpiled copy under .build/replay.
//
//   node tools/replay/rebuilds.mjs                     every transcript under ~/.claude/projects
//   node tools/replay/rebuilds.mjs --min 100000        only rebuilds of at least that many tokens
//   node tools/replay/rebuilds.mjs --session c7e41303  only transcripts whose name starts so
//   node tools/replay/rebuilds.mjs --list              each rebuild with its whole verdict
//
// What it cannot replay: Claude Code's own cause (a live reading, not in the transcript), the sign-in's time (only the
// latest is on disk) and Keep warm's refreshes (a fork is never written to the transcript), so a real session has more
// evidence than this shows. The API's own diagnosis is on the answer's line, and is read as the plugin reads it.

import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { basename, join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import ts from '../../node_modules/typescript/lib/typescript.js'

const REPO = resolve(import.meta.dirname, '..', '..')
const HOOKS = join(REPO, 'plugins', 'project-sentinel', 'hooks')
const OUT = join(REPO, '.build', 'replay')

function load(rel) {
  const js = ts.transpileModule(readFileSync(join(HOOKS, rel), 'utf8'), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText
  const to = join(OUT, rel.replace(/\.ts$/, '.mjs'))
  mkdirSync(join(to, '..'), { recursive: true })
  writeFileSync(to, js.replace(/from '(\.[^']*)'/g, "from '$1.mjs'"))
  return pathToFileURL(to).href
}

load('core/hash.ts')
const Rebuild = await import(load('features/rebuild.ts'))

const arg = name => {
  const i = process.argv.indexOf(`--${name}`)
  return i < 0 ? null : (process.argv[i + 1] ?? '')
}
const MIN = Number(arg('min') ?? 20_000)
const ONLY = arg('session')
const IS_LIST = process.argv.includes('--list')
/** What the plugin reads at a rebuild: the transcript's last bytes, in these steps (hooks/app/incidents.ts). */
const STEPS = [512 * 1024, 4 * 1024 * 1024]

const root = join(process.env.CLAUDE_CONFIG_DIR ?? join(homedir(), '.claude'), 'projects')
const files = []
for (const p of readdirSync(root, { withFileTypes: true })) {
  if (!p.isDirectory()) continue
  for (const n of readdirSync(join(root, p.name))) if (n.endsWith('.jsonl') && (ONLY === null || n.startsWith(ONLY))) files.push(join(root, p.name, n))
}

const stamp = ms => new Date(ms).toLocaleString('sv-SE').slice(0, 19)
const tally = new Map()
const count = key => tally.set(key, (tally.get(key) ?? 0) + 1)
/** Loads of each tool through ToolSearch, and how many were followed by a rebuild: what the plugin learns as it goes. */
const toolLoads = new Map()
let requests = 0
let rebuilds = 0
const readSteps = new Map()

for (const file of files) {
  const text = readFileSync(file, 'utf8')
  let pos = 0
  let last = null
  let sentAt = null
  let compactedSince = false
  let seen = ''
  let loaded = []
  for (const line of text.split('\n')) {
    const at = pos
    pos += line.length + 1
    if (line.startsWith('{"type":"api-request"')) {
      const f = Rebuild.requestFactOf(line)
      if (f !== null && !f.isAgent && sentAt === null) sentAt = f.at
      continue
    }
    if (line.includes('"subtype":"compact_boundary"')) compactedSince = true
    // Tools a ToolSearch call loaded, as the plugin sees them in its result.
    if (line.includes('"tool_reference"') && line.includes('"type":"user"')) loaded.push(...[...line.matchAll(/"type":"tool_reference","tool_name":"([^"]+)"/g)].map(m => m[1]))
    if (!line.includes('"type":"assistant"') || !line.includes('"usage"')) continue
    let e
    try {
      e = JSON.parse(line)
    } catch {
      continue
    }
    const u = e.message?.usage
    if (e.type !== 'assistant' || u === undefined || e.isSidechain === true || e.message.id === seen) continue
    seen = e.message.id
    const read = u.cache_read_input_tokens ?? 0
    const written = u.cache_creation_input_tokens ?? 0
    const input = u.input_tokens ?? 0
    if (read + written + input === 0) continue
    requests += 1
    const answeredAt = Date.parse(e.timestamp)
    const prompt = read + written + input
    const now = { answeredAt, sentAt: sentAt ?? answeredAt, prompt, ttl: (u.cache_creation?.ephemeral_1h_input_tokens ?? 0) > 0 ? 3_600_000 : (last?.ttl ?? null), model: e.message.model }
    const tools = [...new Set(loaded)]
    const known = tools.map(t => toolLoads.get(t)).filter(x => x !== undefined).sort((a, b) => b.rebuilt / b.loads - a.rebuilt / a.loads)[0] ?? null
    const recached = last === null ? 0 : Math.max(0, last.prompt - read)
    if (last !== null && recached >= Math.max(MIN, Math.round(last.prompt * 0.05)) && sentAt !== null) {
      rebuilds += 1
      const gapMs = now.sentAt - last.sentAt
      let pair = null
      let step = 0
      for (const size of STEPS) {
        step += 1
        // The plugin reads as the answer arrives: the file then ends about here.
        pair = Rebuild.pairFor(Rebuild.requestFacts(text.slice(Math.max(0, at - size), at)), { sentAt: now.sentAt, answeredAt })
        if (pair !== null) break
      }
      readSteps.set(pair === null ? 'not found' : `${STEPS[step - 1] / 1024} KB`, (readSteps.get(pair === null ? 'not found' : `${STEPS[step - 1] / 1024} KB`) ?? 0) + 1)
      const isExpired = last.ttl !== null && gapMs > last.ttl
      const own = compactedSince
        ? { cause: 'compact', certainty: 'proven', detail: 'The conversation was compacted' }
        : last.model !== now.model
          ? { cause: 'model', certainty: 'proven', detail: `Model changed: ${last.model} → ${now.model}` }
          : isExpired
            ? { cause: 'expired', certainty: 'proven', detail: `Idle ${Math.round(gapMs / 60_000)} min, past the cache's lifetime` }
            : { cause: 'unexplained', certainty: 'unknown', detail: 'Nothing Project Sentinel can see changed' }
      // The API's own diagnosis rides on the answer's line (2.1.330 and later): this line, as the plugin finds it by the record's id.
      const diagnosis = pair === null ? Rebuild.diagnosisOf(line) : Rebuild.diagnosisFor(line, pair.sends.at(-1).id)
      if (diagnosis !== null) count(`api diagnosis ${diagnosis.type}`)
      const v = Rebuild.judgeRebuild({ read, prefix: last.prompt, toolsLoaded: tools.length === 0 ? null : { names: tools, before: known === null ? null : { ...known } }, at: now.sentAt, gapMs, ttlMs: last.ttl, own, native: null, pair, pairMissing: pair === null ? 'its record is not in the part of the transcript that was read' : null, signInAt: null, isRefresh: false, diagnosis })
      count(`${v.level.padEnd(12)} ${v.causes.map(c => c.id).join(' + ') || '(no cause)'}`)
      if (IS_LIST || (own.cause === 'unexplained' && recached >= 100_000)) {
        console.log(`${stamp(now.sentAt)}  ${basename(file).slice(0, 8)}  ${Math.round(recached / 1000)}k of ${Math.round(last.prompt / 1000)}k  ${own.cause === 'unexplained' ? '[1.8 said: cause unknown]' : ''}`)
        for (const l of Rebuild.verdictLines(v)) console.log(`    ${l}`)
      }
    }
    // What the plugin learns about each load: only from a context large enough to tell.
    if (last !== null && last.prompt >= 60_000) {
      const isRebuilt = recached >= Math.max(20_000, last.prompt * 0.05)
      for (const t of tools) {
        const k = toolLoads.get(t) ?? { loads: 0, rebuilt: 0 }
        toolLoads.set(t, { loads: k.loads + 1, rebuilt: k.rebuilt + (isRebuilt ? 1 : 0) })
      }
    }
    last = now
    sentAt = null
    compactedSince = false
    loaded = []
  }
}

console.log(`\n${files.length} transcripts, ${requests} answered requests, ${rebuilds} rebuilds of at least ${MIN} tokens`)
console.log(`how far back the plugin would have read: ${[...readSteps].map(([k, v]) => `${k}: ${v}`).join(' · ')}`)
const costly = [...toolLoads].filter(([, k]) => k.rebuilt > 0)
console.log(`tools whose load was followed by a rebuild: ${costly.length === 0 ? 'none' : costly.map(([t, k]) => `${t} ${k.rebuilt}/${k.loads}`).slice(0, 12).join(' · ')}`)
for (const [key, n] of [...tally].sort((a, b) => b[1] - a[1])) console.log(`${String(n).padStart(5)}  ${key}`)
