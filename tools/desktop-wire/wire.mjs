// A real Claude Code with the panel open, spoken to as Claude Desktop speaks to it: attach as a desktop client, ask for the
// panel's drawing, report a scroll, read the answer. No app, no model, no account: the API is the stand-in's (tools/stub-api).
//
//   import { open } from './wire.mjs'      const w = await open({ folder, plugin })
//   await w.say('/cr')                     what a person types
//   await w.ask({ subtype: 'ui_render', … })   one control request, its answer
//   w.pushes                               what the engine sent by itself (ui_invalidate, ui_scroll, …)
//
// The requests are the app's own (read from its bundle, Claude Desktop 19.9903.1). Their names and fields are not public API:
// this is a lab for finding faults, never part of the plugin.

import { execFileSync, spawn } from 'node:child_process'
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
export const PANE = { component: 'Pane', instance_id: 'control-room' }
const CLIENT = 'lab'

export const sleep = ms => new Promise(done => setTimeout(done, ms))

export async function open({ folder, plugin, port = 8799, bin = process.env.CLAUDE_BIN, script = [] }) {
  const cfg = join(folder, 'cfg')
  rmSync(cfg, { recursive: true, force: true })
  for (const d of [cfg, join(folder, 'project')]) mkdirSync(d, { recursive: true })
  writeFileSync(join(folder, 'script.json'), JSON.stringify(script))
  const stub = spawn(process.execPath, [join(HERE, '..', 'stub-api', 'server.mjs'), folder, String(port)], { stdio: ['ignore', 'pipe', 'inherit'] })
  await new Promise(done => stub.stdout.once('data', done))
  const env = { ...process.env, CLAUDE_CONFIG_DIR: cfg, ANTHROPIC_BASE_URL: `http://127.0.0.1:${port}`, ANTHROPIC_API_KEY: 'stub-key-not-real', DISABLE_TELEMETRY: '1', DISABLE_AUTOUPDATER: '1', CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1' }
  // This process may itself run inside Claude Code: nothing of that session is handed on.
  for (const k of Object.keys(env)) if (/^(CLAUDECODE|CLAUDE_CODE_(ENTRYPOINT|SESSION|SSE|OAUTH|CHILD)|CLAUDE_AGENT)/.test(k)) delete env[k]
  const program = bin ?? (process.platform === 'win32' ? execFileSync('where.exe', ['claude'], { encoding: 'utf8' }).split(/\r?\n/).find(l => /\.exe$/i.test(l)) : 'claude')
  const args = ['-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose', '--model', 'claude-opus-5-5', '--debug-file', join(folder, 'debug.txt'), '--plugin-dir', resolve(plugin)]
  const claude = spawn(program, args, { cwd: join(folder, 'project'), env, stdio: ['pipe', 'pipe', 'inherit'] })
  const waiting = new Map()
  const pushes = []
  const listeners = new Set()
  let results = 0
  let last = ''
  createInterface({ input: claude.stdout }).on('line', line => {
    let m
    try {
      m = JSON.parse(line)
    } catch {
      return
    }
    if (m.type === 'control_response') {
      const r = m.response ?? {}
      waiting.get(r.request_id)?.(r)
      waiting.delete(r.request_id)
    } else if (m.type === 'result') {
      results += 1
      last = String(m.result ?? '')
    }
    else if (m.type === 'control_request' || (m.type === 'system' && String(m.subtype).startsWith('ui_'))) {
      const body = m.request ?? m
      pushes.push({ at: performance.now(), ...body })
      for (const l of listeners) l(body)
      if (m.type === 'control_request') claude.stdin.write(`${JSON.stringify({ type: 'control_response', response: { subtype: 'success', request_id: m.request_id, response: {} } })}\n`)
    }
  })
  let n = 0
  const ask = (request, limitMs = 15_000) =>
    new Promise(done => {
      const id = `lab-${++n}`
      const timer = setTimeout(() => (waiting.delete(id), done({ subtype: 'timeout' })), limitMs)
      waiting.set(id, r => (clearTimeout(timer), done(r)))
      claude.stdin.write(`${JSON.stringify({ type: 'control_request', request_id: id, request: { client_id: CLIENT, ...request } })}\n`)
    })
  const say = async text => {
    const before = results
    claude.stdin.write(`${JSON.stringify({ type: 'user', message: { role: 'user', content: text } })}\n`)
    for (let i = 0; i < 200 && results === before; i++) await sleep(50)
    return last
  }
  return {
    ask,
    say,
    /** A message whose turn is not waited for. */
    begin: text => void claude.stdin.write(`${JSON.stringify({ type: 'user', message: { role: 'user', content: text } })}\n`),
    pushes,
    onPush: l => void listeners.add(l),
    attach: () => ask({ subtype: 'ui_attach', surface: 'desktop', viewport: { columns: 170, rows: 50, isFullscreen: true }, draws: ['Theme', 'ClientFocus', 'PartCell', 'Placed'], later_answers: true }),
    render: (columns, offset, bodyRows, more = {}) =>
      ask({ subtype: 'ui_render', surface: 'desktop', ...PANE, props: { title: 'Control Room', isFocused: false, bodyColumns: columns, placement: 'dock', scroll: { offset, bodyRows }, view: {} }, viewport: { columns: 170, rows: 50, isFullscreen: true }, ...more }),
    close: async () => {
      claude.stdin.end()
      await sleep(800)
      claude.kill()
      stub.kill()
    },
  }
}
