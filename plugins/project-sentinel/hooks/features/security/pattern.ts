/**
 * The person's own rules, made safe to run.
 *
 * A backtracking pattern can take longer than the session lives: a repeat inside a repeat, or two ways through one repeat.
 * Nothing here can stop a pattern once it runs, so none that could is ever built. A pattern is read piece by piece: what is
 * refused is refused with the reason, every open repeat is cut to MAX_REPEAT, and the ways through all of them together may
 * not pass MAX_WAYS. What is left costs at most that many steps per character, over one line at a time, until a deadline.
 *
 * Paths and hosts are matched without a pattern at all.
 */

const MAX_PATTERN = 300
/** An open repeat (`*`, `+`, `{3,}`) goes this far and no further. */
export const MAX_REPEAT = 120
/** How many ways there may be through all the repeats of one pattern: two open ones, or a few short ones. */
const MAX_WAYS = 15_000
/** Lines are cut here before a pattern of the person's sees them. */
export const MAX_LINE = 1_000

export type Checked = { ok: true; source: string } | { ok: false; why: string }

/** A pattern as it will be run, or why it will not be. */
export function checkedPattern(source: string): Checked {
  if (source.trim() === '') return { ok: false, why: 'It is empty.' }
  if (source.length > MAX_PATTERN) return { ok: false, why: `It is longer than ${MAX_PATTERN} characters.` }
  let out = ''
  let ways = 1
  /** For each group being read: whether something in it repeats, or offers another way. */
  const groups: { repeats: boolean; chooses: boolean }[] = []
  /** What a repeat would apply to: nothing yet, one character, or a group as it ended. */
  let last: 'none' | 'atom' | { repeats: boolean; chooses: boolean } = 'none'
  const no = (why: string): Checked => ({ ok: false, why })
  for (let i = 0; i < source.length; ) {
    const c = source[i]!
    if (c === '\\') {
      const n = source[i + 1]
      if (n === undefined) return no('It ends in a lone backslash.')
      if (/[1-9]/.test(n) || n === 'k') return no('It refers back to an earlier part: that can take without end.')
      out += c + n
      i += 2
      last = n === 'b' || n === 'B' ? 'none' : 'atom'
      continue
    }
    if (c === '[') {
      let j = i + 1
      if (source[j] === '^') j++
      if (source[j] === ']') j++
      while (j < source.length && source[j] !== ']') j += source[j] === '\\' ? 2 : 1
      if (j >= source.length) return no('A [ is not closed.')
      out += source.slice(i, j + 1)
      i = j + 1
      last = 'atom'
      continue
    }
    if (c === '(') {
      const isPlain = source.startsWith('(?:', i)
      if (source[i + 1] === '?' && !isPlain) return no('Looking ahead or behind, and named groups, are not taken: write (…) or (?:…).')
      groups.push({ repeats: false, chooses: false })
      out += '(?:'
      i += isPlain ? 3 : 1
      last = 'none'
      continue
    }
    if (c === ')') {
      const g = groups.pop()
      if (g === undefined) return no('A ) has no (.')
      const outer = groups.at(-1)
      if (outer !== undefined) {
        outer.repeats ||= g.repeats
        outer.chooses ||= g.chooses
      }
      out += c
      i++
      last = g
      continue
    }
    if (c === '|') {
      const g = groups.at(-1)
      if (g !== undefined) g.chooses = true
      out += c
      i++
      last = 'none'
      continue
    }
    const braces = c === '{' ? /^\{(\d{1,4})(?:(,)(\d{1,4})?)?\}/.exec(source.slice(i)) : null
    if (c === '*' || c === '+' || c === '?' || braces !== null) {
      if (last === 'none') return no(`There is nothing for the ${c} to repeat.`)
      const isOpen = c === '*' || c === '+' || (braces !== null && braces[2] === ',' && braces[3] === undefined)
      const min = braces === null ? (c === '+' ? 1 : 0) : Number(braces[1])
      const max = c === '?' ? 1 : isOpen ? min + MAX_REPEAT : braces === null ? MAX_REPEAT : braces[2] === ',' ? Number(braces[3]) : min
      if (max > 2 * MAX_REPEAT || max < min) return no(`A repeat goes up to ${MAX_REPEAT} times here.`)
      if (max > 1 && typeof last === 'object') {
        if (last.repeats) return no('A repeated group holds a repeat of its own: that can take without end.')
        if (last.chooses) return no('A repeated group offers a choice: that can take without end. Repeat a [set] instead.')
      }
      ways *= max - min + 1
      if (ways > MAX_WAYS) return no('It has too many repeats that may be long or short: two open ones (* or +) are the most.')
      const g = groups.at(-1)
      if (g !== undefined && max > 1) g.repeats = true
      out += c === '?' ? '?' : min === max ? `{${min}}` : `{${min},${max}}`
      i += braces === null ? 1 : braces[0].length
      if (source[i] === '?') {
        out += '?'
        i++
      }
      last = 'none'
      continue
    }
    out += c === '{' || c === '}' ? `\\${c}` : c
    i++
    last = c === '^' || c === '$' ? 'none' : 'atom'
  }
  if (groups.length > 0) return no('A ( is not closed.')
  try {
    if (new RegExp(out, 'gi').test('')) return no('It matches nothing at all, so it would match everywhere.')
  } catch {
    return no('It is not a pattern JavaScript reads.')
  }
  return { ok: true, source: out }
}

/** Where a checked pattern matches: line by line, long lines cut, and no further once `isLate` says so. */
export function matchesIn(text: string, source: string, isLate: () => boolean = () => false, max = 10): { start: number; end: number }[] {
  const re = new RegExp(source, 'gi')
  const out: { start: number; end: number }[] = []
  let at = 0
  for (const line of text.split('\n')) {
    if (isLate()) break
    re.lastIndex = 0
    const cut = line.slice(0, MAX_LINE)
    for (let m = re.exec(cut); m !== null && out.length < max; m = re.exec(cut)) {
      if (m[0] === '') {
        re.lastIndex++
        continue
      }
      out.push({ start: at + m.index, end: at + m.index + m[0].length })
    }
    if (out.length >= max) break
    at += line.length + 1
  }
  return out
}

/**
 * Whether a path fits a path rule: `*` stands for anything within a folder or file name, `**` for any folders, `?` for one
 * character. A rule with no slash is about the file's name or any folder on the way. Read from the left with one way back,
 * so it takes no longer than the two lengths multiplied.
 */
export function pathFits(path: string, rule: string): boolean {
  const p = path.replace(/\\/g, '/').toLowerCase()
  const r = rule.trim().replace(/\\/g, '/').toLowerCase().replace(/^\.\//, '')
  if (r === '') return false
  if (!r.includes('/')) return p.split('/').some(name => nameFits(name, r))
  const names = p.split('/').filter(x => x !== '')
  const want = (r.startsWith('/') || /^[a-z]:/.test(r) ? r : `**/${r}`).split('/').filter(x => x !== '')
  let i = 0
  let j = 0
  let star = -1
  let from = 0
  while (i < names.length) {
    if (want[j] === '**') {
      star = j++
      from = i
    } else if (j < want.length && nameFits(names[i]!, want[j]!)) {
      i++
      j++
      // The whole rule fits a folder on the way: what is in it is meant too.
      if (j === want.length) return true
    } else if (star >= 0) {
      j = star + 1
      i = ++from
    } else return false
  }
  while (want[j] === '**') j++
  return j === want.length
}

function nameFits(name: string, rule: string): boolean {
  let i = 0
  let j = 0
  let star = -1
  let from = 0
  while (i < name.length) {
    if (rule[j] === '*') {
      star = j++
      from = i
    } else if (j < rule.length && (rule[j] === '?' || rule[j] === name[i])) {
      i++
      j++
    } else if (star >= 0) {
      j = star + 1
      i = ++from
    } else return false
  }
  while (rule[j] === '*') j++
  return j === rule.length
}

/** Whether a host is a rule's domain or one beneath it. */
export function hostFits(host: string, rule: string): boolean {
  const want = rule.trim().toLowerCase().replace(/^\w+:\/\//, '').replace(/^\*\./, '').replace(/[/:].*$/, '')
  return want !== '' && (host === want || host.endsWith(`.${want}`))
}
