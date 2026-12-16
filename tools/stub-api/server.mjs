// A stand-in for the Messages API on this machine, so a real Claude Code can be run end to end with no model, no account
// and no usage: what it sends is recorded, what it gets back is written here.
//
//   node tools/stub-api/server.mjs <folder> [port]      records each request in <folder>/requests.jsonl
//
// Point Claude Code at it with ANTHROPIC_BASE_URL=http://127.0.0.1:<port> and any ANTHROPIC_API_KEY. The answers come from
// <folder>/script.json, read again for each request: a list of replies, each { text?, thinking?, tools?: [{ name, input }], usage?,
// when?: "words the last user message must hold", waitMs?: how long the answer takes }. A reply with `when` is taken whenever it fits; the others in order, the
// last one for good. With no script every answer is "ok".

import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { join, resolve } from 'node:path'

const folder = resolve(process.argv[2] ?? '.build/stub')
const port = Number(process.argv[3] ?? 8787)
mkdirSync(folder, { recursive: true })
const log = join(folder, 'requests.jsonl')
let served = 0
let taken = 0

const textOf = content => (typeof content === 'string' ? content : (content ?? []).map(b => b.text ?? (typeof b.content === 'string' ? b.content : textOf(b.content))).join('\n'))

function replyFor(body) {
  const file = join(folder, 'script.json')
  const script = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : []
  // Claude Code may end a request with a system message of its own: the words asked about are the last user message's.
  const last = textOf(body.messages?.findLast(m => m.role === 'user')?.content)
  const fits = script.find(r => r.when !== undefined && last.includes(r.when))
  if (fits !== undefined) return fits
  const plain = script.filter(r => r.when === undefined)
  return plain[Math.min(taken++, plain.length - 1)] ?? { text: 'ok' }
}

/** What was sent, as far as the questions asked of it go: names, sizes and where the cache marks are; the prompt itself only with STUB_FULL=1. */
function record(path, body) {
  const system = typeof body.system === 'string' ? [{ text: body.system }] : (body.system ?? [])
  const row = {
    n: ++served,
    at: Date.now(),
    path,
    model: body.model,
    effort: body.output_config?.effort ?? null,
    maxTokens: body.max_tokens,
    tools: (body.tools ?? []).map(t => `${t.name}${t.defer_loading === true ? ' (deferred)' : ''}`),
    system: system.map(s => s.text?.length ?? 0),
    hasPolicy: system.some(s => s.text?.includes('Control Room')),
    messages: (body.messages ?? []).map(m => `${m.role}:${textOf(m.content).length}`),
    last: textOf(body.messages?.at(-1)?.content).slice(-600),
    ...(process.env.STUB_FULL === '1' ? { body } : {}),
  }
  appendFileSync(log, `${JSON.stringify(row)}\n`)
}

const server = createServer((req, res) => {
  let raw = ''
  req.on('data', c => (raw += c))
  req.on('end', async () => {
    const path = (req.url ?? '').split('?')[0]
    let body = {}
    try {
      body = raw === '' ? {} : JSON.parse(raw)
    } catch {
      /* not JSON: nothing asked of it */
    }
    if (path.endsWith('/count_tokens')) {
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end(JSON.stringify({ input_tokens: Math.round(raw.length / 4) }))
      return
    }
    if (!path.endsWith('/v1/messages')) {
      res.writeHead(404, { 'content-type': 'application/json' })
      res.end(JSON.stringify({ type: 'error', error: { type: 'not_found_error', message: 'the stub answers /v1/messages only' } }))
      return
    }
    record(path, body)
    const reply = replyFor(body)
    if (reply.waitMs > 0) await new Promise(done => setTimeout(done, reply.waitMs))
    const input = Math.round(raw.length / 4)
    const usage = { input_tokens: 12, cache_creation_input_tokens: input, cache_read_input_tokens: 0, output_tokens: 20, ...reply.usage }
    const id = `msg_stub_${served}`
    const blocks = [...(reply.thinking === undefined ? [] : [{ type: 'thinking', thinking: reply.thinking, signature: Buffer.from(`stub ${served}`).toString('base64') }]), ...(reply.text === undefined && reply.tools !== undefined ? [] : [{ type: 'text', text: reply.text ?? 'ok' }]), ...(reply.tools ?? []).map((t, i) => ({ type: 'tool_use', id: `toolu_stub_${served}_${i}`, name: t.name, input: t.input ?? {} }))]
    const stop = (reply.tools ?? []).length > 0 ? 'tool_use' : 'end_turn'
    const message = { id, type: 'message', role: 'assistant', model: body.model, content: [], stop_reason: null, stop_sequence: null, usage }
    if (body.stream !== true) {
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end(JSON.stringify({ ...message, content: blocks, stop_reason: stop }))
      return
    }
    res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache' })
    const send = (type, data) => res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`)
    send('message_start', { message })
    blocks.forEach((b, index) => {
      if (b.type === 'text') {
        send('content_block_start', { index, content_block: { type: 'text', text: '' } })
        send('content_block_delta', { index, delta: { type: 'text_delta', text: b.text } })
      } else if (b.type === 'thinking') {
        send('content_block_start', { index, content_block: { type: 'thinking', thinking: '', signature: '' } })
        send('content_block_delta', { index, delta: { type: 'thinking_delta', thinking: b.thinking } })
        send('content_block_delta', { index, delta: { type: 'signature_delta', signature: b.signature } })
      } else {
        send('content_block_start', { index, content_block: { type: 'tool_use', id: b.id, name: b.name, input: {} } })
        send('content_block_delta', { index, delta: { type: 'input_json_delta', partial_json: JSON.stringify(b.input) } })
      }
      send('content_block_stop', { index })
    })
    send('message_delta', { delta: { stop_reason: stop, stop_sequence: null }, usage: { output_tokens: usage.output_tokens } })
    send('message_stop', {})
    res.end()
  })
})

server.listen(port, '127.0.0.1', () => console.log(`stub on http://127.0.0.1:${port}, recording in ${log}`))
