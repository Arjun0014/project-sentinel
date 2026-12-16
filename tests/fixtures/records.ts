/** One of Claude Code's own records of a request, as 2.1.345 writes it to the transcript: hashes and settings only. */
export function record(over: {
  id: string
  base: string
  at: number
  keep: number
  added?: number
  digest?: string
  thread?: 'create' | 'continue'
  shape?: string
  model?: string
  effort?: string
  betas?: string[]
  ttl?: string
  account?: string
  agentId?: string
}): string {
  return JSON.stringify({
    type: 'api-request',
    sessionId: 'S1',
    id: over.id,
    timestamp: new Date(over.at).toISOString(),
    version: '2.1.345',
    querySource: 'sdk',
    shapeHash: over.shape ?? 'shape-a',
    params: { model: over.model ?? 'claude-opus-5-5', betas: over.betas ?? ['b1', 'b2'], max_tokens: 128_000, thinking: { type: 'adaptive' }, context_management: {}, output_config: { effort: over.effort ?? 'xhigh' } },
    ...(over.thread === undefined ? {} : { thread: { type: over.thread } }),
    base: over.base,
    keep: over.keep,
    tail: Array.from({ length: over.added ?? 2 }, (_, i) => `t${i}`),
    account: over.account ?? 'acct',
    cacheControl: [{ path: ['system', 1], value: { type: 'ephemeral', ttl: over.ttl ?? '1h', scope: 'global' } }, { path: ['messages', 235], value: { type: 'ephemeral', ttl: over.ttl ?? '1h' } }],
    requestDigest: over.digest ?? `digest-${over.id}`,
    ...(over.agentId === undefined ? {} : { agentId: over.agentId }),
  })
}
