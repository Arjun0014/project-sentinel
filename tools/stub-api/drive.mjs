// One running conversation of a real Claude Code against the stand-in (server.mjs), as a host such as Desktop holds one: a
// single process that reads one message at a time (stream-json) and goes on across /clear. No model, no account, no usage.
//
//   node tools/stub-api/drive.mjs <work folder> <plugin folder> "<message>" ["<message>" ...]
//
// The work folder holds what a run is given and leaves behind:
//   project/       the folder Claude Code runs in (made when absent; put .claude/skills or files there first)
//   script.json    the stand-in's answers (server.mjs says how they are written)
//   mcp.json       MCP servers, when there is one
//   cfg/           Claude Code's configuration, fresh for every run unless KEEP_CFG=1
//   requests.jsonl, debug.txt, events.jsonl    what was sent, Claude Code's debug log, what it answered
// CLAUDE_BIN names another Claude Code; STUB_PORT another port. "@wait 5000" in place of a message waits that long.

import { execFileSync, spawn } from 'node:child_process'
import { appendFileSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'

const [folderArg, pluginArg, ...messages] = process.argv.slice(2)
if (folderArg === undefined || pluginArg === undefined || messages.length === 0) {
  console.error('usage: node tools/stub-api/drive.mjs <work folder> <plugin folder> "<message>" ...')
  process.exit(2)
}
const folder = resolve(folderArg)
const port = Number(process.env.STUB_PORT ?? 8791)
const here = dirname(fileURLToPath(import.meta.url))
const cfg = join(folder, 'cfg')
if (process.env.KEEP_CFG !== '1') rmSync(cfg, { recursive: true, force: true })
for (const d of [cfg, join(folder, 'project')]) mkdirSync(d, { recursive: true })
for (const f of ['requests.jsonl', 'debug.txt', 'events.jsonl']) rmSync(join(folder, f), { force: true })

const stub = spawn(process.execPath, [join(here, 'server.mjs'), folder, String(port)], { stdio: ['ignore', 'pipe', 'inherit'], env: { ...process.env, STUB_FULL: '1' } })
await new Promise(done => stub.stdout.once('data', done))

const args = ['-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose', '--model', process.env.MODEL ?? 'claude-opus-5-5', '--debug-file', join(folder, 'debug.txt'), '--plugin-dir', resolve(pluginArg)]
if (existsSync(join(folder, 'mcp.json'))) args.push('--mcp-config', join(folder, 'mcp.json'))
if (process.env.PERMISSION_MODE !== undefined) args.push('--permission-mode', process.env.PERMISSION_MODE)
const env = { ...process.env, CLAUDE_CONFIG_DIR: cfg, ANTHROPIC_BASE_URL: `http://127.0.0.1:${port}`, ANTHROPIC_API_KEY: 'stub-key-not-real', DISABLE_TELEMETRY: '1', DISABLE_AUTOUPDATER: '1', CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1' }
// This process may itself run inside Claude Code: nothing of that session is handed on.
for (const k of Object.keys(env)) if (/^(CLAUDECODE|CLAUDE_CODE_(ENTRYPOINT|SESSION|SSE|OAUTH|CHILD)|CLAUDE_AGENT)/.test(k)) delete env[k]
// npm's claude on Windows is a script that only a shell starts, and a shell splits paths at their spaces: quoted for it.
const bin = process.env.CLAUDE_BIN ?? (process.platform === 'win32' ? (execFileSync('where.exe', ['claude'], { encoding: 'utf8' }).split(/\r?\n/).find(l => /\.(exe|cmd)$/i.test(l)) ?? 'claude') : 'claude')
const isScript = /\.cmd$/i.test(bin)
const quoted = s => (isScript ? `"${s}"` : s)
const claude = spawn(quoted(bin), args.map(quoted), { cwd: join(folder, 'project'), env, stdio: ['pipe', 'pipe', 'inherit'], shell: isScript })

let next = 0
let isDone = false
const limit = setTimeout(() => finish('timed out'), Number(process.env.LIMIT_MS ?? 180_000))
function finish(why) {
  if (isDone) return
  isDone = true
  clearTimeout(limit)
  console.log(`— ${why}`)
  claude.stdin.end()
  setTimeout(() => {
    stub.kill()
    process.exit(why === 'timed out' ? 1 : 0)
  }, 1500)
}
function send() {
  const text = messages[next++]
  if (text === undefined) return finish('all messages answered')
  const wait = /^@wait (\d+)$/.exec(text)
  if (wait !== null) return void setTimeout(send, Number(wait[1]))
  console.log(`> ${text}`)
  claude.stdin.write(`${JSON.stringify({ type: 'user', message: { role: 'user', content: text } })}\n`)
}
createInterface({ input: claude.stdout }).on('line', line => {
  appendFileSync(join(folder, 'events.jsonl'), `${line}\n`)
  let e
  try {
    e = JSON.parse(line)
  } catch {
    return
  }
  if (e.type !== 'result') return
  console.log(`  ${e.session_id?.slice(0, 8) ?? ''} ${String(e.result ?? e.subtype).slice(0, 400)}`)
  setTimeout(send, 400)
})
claude.on('exit', code => finish(`Claude Code exited (${code})`))
writeFileSync(join(folder, 'started.txt'), '')
send()
