/**
 * The Claude Code these tests run on, written here by the runner (tools/test/mod.mjs) as it assembles them; empty when it
 * was not asked. A test may tell the plugin it runs on a newer one, but what is then drawn is still checked by this one:
 * an older engine refuses a drawing with a prop it does not know, and such a test has nothing to look at there.
 */
export const ENGINE: string = ''

const atLeast = (version: string, floor: string): boolean => {
  const [a, b] = [version, floor].map(v => v.split('.').map(Number))
  for (let i = 0; i < 3; i++) if ((a![i] ?? 0) !== (b![i] ?? 0)) return (a![i] ?? 0) > (b![i] ?? 0)
  return true
}

/** Whether the engine under the tests takes what Claude Desktop's own look is drawn with (2.1.337). */
export const drawsGlass = ENGINE === '' || atLeast(ENGINE, '2.1.337')
