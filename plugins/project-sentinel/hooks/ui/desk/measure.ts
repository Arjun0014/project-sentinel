/**
 * Where things stand on a page in Claude Desktop, worked out from the drawing itself: the app tells a plugin how many lines
 * show and which comes first, never where a control is, and a hover label has to know that to stay in view (desk/tips.tsx).
 *
 * The app's drawing is plain CSS flexbox with few rules of its own (read from its renderer, 19.9903.1): a Box is a flex
 * container, a Text a block of lines, sizes count in lines of 20 px and columns of 8.4, vertical gaps and paddings in half
 * lines, and named spaces are its own tokens. This is that much of flexbox, over the same tree. It need not be exact to be of
 * use, and it is close: `tools/desktop-wire/places.mjs` compares it with the app's own pane on every page.
 */

export type Rect = { x: number; y: number; width: number; height: number }

export const LINE = 20
export const CELL = 8.4
/** A number counts half lines down a page, in gaps, margins and paddings. */
const HALF = LINE / 2

const GAP: Record<string, number> = { xs: 8, sm: 12, md: 16, lg: 28, xl: 40 }
const PAD: Record<string, number> = { xs: 6, sm: 8, md: 12, lg: 16, xl: 24 }
const FONT: Record<string, { size: number; line: number }> = { caption: { size: 12, line: 17 }, footnote: { size: 13, line: 17 }, body: { size: 14, line: 20 }, heading: { size: 15, line: 20 }, title: { size: 22, line: 28 } }
const WEIGHT: Record<string, number> = { regular: 1, medium: 1.012, semibold: 1.024, bold: 1.026 }
/** A field of one line, the app's pop-up, and a Button that is its label: all as tall. */
const CONTROL = 28

/** How wide each character from the space to `~` is at 1 px, in thousandths; what is beyond them stands at a column's width or its own. */
const WIDTHS = [280, 283, 487, 640, 600, 1015, 702, 283, 423, 423, 560, 600, 283, 450, 283, 371, 632, 414, 623, 612, 662, 612, 612, 575, 612, 612, 283, 283, 600, 600, 600, 545, 901, 732, 671, 759, 739, 623, 604, 792, 754, 286, 550, 683, 570, 899, 754, 814, 624, 814, 655, 599, 606, 743, 732, 1017, 662, 665, 642, 423, 371, 423, 600, 529, 500, 543, 623, 568, 623, 587, 375, 624, 582, 247, 247, 552, 247, 865, 582, 600, 623, 623, 397, 515, 375, 577, 546, 813, 548, 560, 493, 423, 283, 423, 600]
const OTHERS: Record<string, number> = { '·': 283, '›': 229, '—': 1000, '…': 1000, '’': 283, '‘': 283, '“': 487, '”': 487, 'ⓘ': 1029 }

type Node = { type?: unknown; props?: Record<string, unknown>; children?: readonly unknown[] }
const isNode = (n: unknown): n is Node => typeof n === 'object' && n !== null && !Array.isArray(n)
const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined)

type Font = { size: number; line: number; weight: number }
const BODY: Font = { size: 14, line: 20, weight: 1 }
function fontOf(props: Record<string, unknown>, from: Font): Font {
  const size = FONT[String(props.size)]
  const weight = typeof props.weight === 'string' ? WEIGHT[props.weight] : props.bold === true ? WEIGHT.semibold : undefined
  return { size: size?.size ?? from.size, line: size?.line ?? from.line, weight: weight ?? from.weight }
}

const charWidth = (c: string): number => (WIDTHS[c.charCodeAt(0) - 32] ?? OTHERS[c] ?? 600) / 1000

/** A Text as its words, each with its width; a break in it starts a line. `fits`: whether a line may end after the word. */
type Word = { width: number; space: number; isBreak: boolean }
function wordsOf(n: Node, from: Font, out: Word[] = [], open = { width: 0 }): Word[] {
  const font = fontOf(n.props ?? {}, from)
  const px = font.size * font.weight
  const close = (space: number, isBreak: boolean): void => {
    out.push({ width: open.width, space, isBreak })
    open.width = 0
  }
  for (const c of n.children ?? []) {
    if (isNode(c)) wordsOf(c, font, out, open)
    else
      for (const ch of String(c)) {
        if (ch === '\n') close(0, true)
        else if (ch === ' ') close(charWidth(ch) * px, false)
        else {
          open.width += charWidth(ch) * px
          if (ch === '-' || ch === '—' || ch === '–') close(0, false)
        }
      }
  }
  return out
}

/** A Text's words, and the widest it would be on lines of its own. */
function measured(n: Node, from: Font): { words: Word[]; widest: number; breaks: number } {
  const open = { width: 0 }
  const words = wordsOf(n, from, [], open)
  if (open.width > 0) words.push({ width: open.width, space: 0, isBreak: false })
  let widest = 0
  let line = 0
  let space = 0
  for (const w of words) {
    line += space + w.width
    space = w.space
    widest = Math.max(widest, line)
    if (w.isBreak) line = space = 0
  }
  return { words, widest, breaks: words.filter(w => w.isBreak).length }
}

/** How many lines the words take at a width: as a browser fills them, a word longer than a line broken anywhere. */
export function linesAt(words: readonly { width: number; space: number; isBreak: boolean }[], width: number): number {
  const room = Math.max(1, width) + 0.5
  let lines = 1
  let used = 0
  let space = 0
  for (const w of words) {
    if (used > 0 && used + space + w.width > room) {
      lines += 1
      used = 0
      space = 0
    }
    if (w.width > room) {
      const more = Math.ceil((used + w.width) / room) - 1
      lines += more
      used = used + w.width - more * room
    } else used += space + w.width
    space = w.space
    if (w.isBreak) {
      lines += 1
      used = space = 0
    }
  }
  return lines
}

/** The lines a plain text takes in a size at a width in pixels, and how wide it is on one. */
export function textAt(text: string, size: keyof typeof FONT, width: number): { lines: number; widest: number; height: number } {
  const font = { ...BODY, size: FONT[size]!.size, line: FONT[size]!.line }
  const m = measured({ type: 'Text', children: [text] }, font)
  const lines = linesAt(m.words, width)
  return { lines, widest: m.widest, height: lines * font.line }
}

type Edges = { top: number; right: number; bottom: number; left: number }
const spaceOf = (v: unknown, named: Record<string, number>, unit: number): number | undefined => (typeof v === 'string' ? named[v] : num(v) === undefined ? undefined : num(v)! * unit)

function paddingOf(p: Record<string, unknown>): Edges {
  const isFramed = typeof p.borderStyle === 'string' && p.borderStyle !== ''
  const line = isFramed ? 1 : 0
  const all = { down: spaceOf(p.padding, PAD, HALF) ?? (isFramed ? PAD.md! : 0), across: spaceOf(p.padding, PAD, CELL) ?? (isFramed ? PAD.lg! : 0) }
  const side = (own: string, both: string, isDown: boolean): number => spaceOf(p[own], PAD, isDown ? HALF : CELL) ?? spaceOf(p[both], PAD, isDown ? HALF : CELL) ?? (isDown ? all.down : all.across)
  return { top: line + side('paddingTop', 'paddingY', true), bottom: line + side('paddingBottom', 'paddingY', true), left: line + side('paddingLeft', 'paddingX', false), right: line + side('paddingRight', 'paddingX', false) }
}
function marginOf(p: Record<string, unknown>): Edges {
  const side = (own: string, both: string, isDown: boolean): number => spaceOf(p[own], GAP, isDown ? HALF : CELL) ?? spaceOf(p[both], GAP, isDown ? HALF : CELL) ?? spaceOf(p.margin, GAP, isDown ? HALF : CELL) ?? 0
  return { top: side('marginTop', 'marginY', true), bottom: side('marginBottom', 'marginY', true), left: side('marginLeft', 'marginX', false), right: side('marginRight', 'marginX', false) }
}

/** A Box, or a Button around one: a flex container. A Button without anything in it is its label. */
const isContainer = (n: Node): boolean => n.type === 'Box' || (n.type === 'Button' && (n.children ?? []).some(isNode))
const inFlow = (n: Node): Node[] => (n.children ?? []).filter((c): c is Node => isNode(c) && c.props?.position !== 'absolute' && c.props?.display !== 'none')
const isRow = (n: Node): boolean => n.type === 'Box' && (n.props?.flexDirection ?? 'row') !== 'column'
const gapsOf = (p: Record<string, unknown>): { across: number; down: number } => ({ across: spaceOf(p.columnGap, GAP, CELL) ?? spaceOf(p.gap, GAP, CELL) ?? 0, down: spaceOf(p.rowGap, GAP, HALF) ?? spaceOf(p.gap, GAP, HALF) ?? 0 })
/** A width or height as it is given: a share of the place, or in columns or lines. */
const given = (v: unknown, whole: number, unit: number): number | undefined => (typeof v === 'string' && v.endsWith('%') ? (whole * Number.parseFloat(v)) / 100 : num(v) === undefined ? undefined : num(v)! * unit)

class Page {
  private readonly widths = new WeakMap<object, { most: number; least: number }>()
  private readonly heights = new WeakMap<object, Map<number, number>>()
  readonly rects = new Map<string, Rect>()

  /** The widest a node is by itself, and the narrowest it gets. */
  private widthOf(n: Node): { most: number; least: number } {
    const known = this.widths.get(n)
    if (known !== undefined) return known
    const made = this.widthOfNew(n)
    this.widths.set(n, made)
    return made
  }

  private widthOfNew(n: Node): { most: number; least: number } {
    const p = n.props ?? {}
    if (n.type === 'Text') {
      const { widest } = measured(n, BODY)
      return { most: widest, least: (p.wrap ?? 'wrap') === 'wrap' ? Math.min(widest, 9) : widest }
    }
    if (n.type === 'Svg') {
      const w = num(p.width) ?? 300
      return { most: w, least: num(p.width) === undefined ? 0 : w }
    }
    if (n.type === 'Select' || n.type === 'Input') {
      const options = Array.isArray(p.options) ? p.options : []
      const chosen = options.find(o => isNode(o) && (o as Record<string, unknown>).value === p.value) as Record<string, unknown> | undefined
      const w = n.type === 'Select' ? textAt(String(chosen?.label ?? p.value ?? ''), 'body', 4000).widest + 48 : 280
      return { most: w, least: Math.min(w, 60) }
    }
    if (!isContainer(n)) {
      const w = textAt(String(p.label ?? ''), 'body', 4000).widest + 24
      return { most: w, least: w }
    }
    const pad = n.type === 'Box' ? paddingOf(p) : { left: 0, right: 0, top: 0, bottom: 0 }
    const extra = pad.left + pad.right
    const fixed = num(p.width)
    if (fixed !== undefined) return { most: fixed * CELL, least: fixed * CELL }
    const kids = inFlow(n).map(c => ({ ...this.widthOf(c), m: marginOf(c.props ?? {}) }))
    const gap = gapsOf(p).across * Math.max(0, kids.length - 1)
    const sum = (pick: (k: (typeof kids)[number]) => number): number => (isRow(n) ? kids.reduce((s, k) => s + pick(k) + k.m.left + k.m.right, gap) : kids.reduce((s, k) => Math.max(s, pick(k) + k.m.left + k.m.right), 0))
    const min = num(p.minWidth) === undefined ? 0 : num(p.minWidth)! * CELL
    return { most: Math.max(min, sum(k => k.most) + extra), least: Math.max(min, (isRow(n) && p.flexWrap === 'wrap' ? kids.reduce((s, k) => Math.max(s, k.least), 0) : sum(k => k.least)) + extra) }
  }

  /** The least a child of a row is squeezed to: what it says, nothing where it hides what leaves it, else its content's least. */
  private floorOf(n: Node): number {
    const p = n.props ?? {}
    if (num(p.minWidth) !== undefined) return num(p.minWidth)! * CELL
    if (p.overflow === 'hidden' || n.type === 'Text' || n.type === 'Button') return 0
    return this.widthOf(n).least
  }

  /** A row's children in their lines, each with the width it ends up with. */
  private linesOf(n: Node, inner: number): { node: Node; width: number }[][] {
    const p = n.props ?? {}
    const gap = gapsOf(p).across
    const items = inFlow(n).map(node => {
      const q = node.props ?? {}
      const m = marginOf(q)
      const base = given(q.width, inner, CELL) ?? this.widthOf(node).most
      return { node, base, outer: m.left + m.right, floor: Math.min(this.floorOf(node), base), grow: num(q.flexGrow) ?? 0, shrink: num(q.flexShrink) ?? (node.type === 'Svg' ? 0 : 1) }
    })
    const lines: (typeof items)[] = [[]]
    let used = 0
    for (const item of items) {
      const line = lines.at(-1)!
      const need = item.base + item.outer + (line.length === 0 ? 0 : gap)
      if (p.flexWrap === 'wrap' && line.length > 0 && used + need > inner + 0.5) {
        lines.push([item])
        used = item.base + item.outer
      } else {
        line.push(item)
        used += need
      }
    }
    return lines.map(line => {
      const widths = line.map(i => i.base)
      let free = inner - gap * Math.max(0, line.length - 1) - line.reduce((s, i) => s + i.base + i.outer, 0)
      const grow = line.reduce((s, i) => s + i.grow, 0)
      if (free > 0 && grow > 0) line.forEach((i, k) => (widths[k] = i.base + (free * i.grow) / Math.max(1, grow)))
      // Too wide: each gives way by its share, until it is as narrow as it gets.
      const isFrozen = line.map(i => i.shrink === 0)
      for (let turn = 0; free < -0.01 && turn < 8; turn++) {
        const weight = line.reduce((s, i, k) => s + (isFrozen[k] ? 0 : i.shrink * i.base), 0)
        if (weight <= 0) break
        let left = 0
        line.forEach((i, k) => {
          if (isFrozen[k]) return
          const want = widths[k]! + (free * i.shrink * i.base) / weight
          widths[k] = Math.max(i.floor, want)
          if (want < i.floor) {
            isFrozen[k] = true
            left += want - i.floor
          }
        })
        free = left
      }
      return line.map((i, k) => ({ node: i.node, width: Math.min(widths[k]!, Math.max(inner, i.floor)) }))
    })
  }

  /** A child of a column takes its whole width, unless the column sets its children at one end or in the middle. */
  private columnWidth(n: Node, child: Node, inner: number): number {
    const q = child.props ?? {}
    const m = marginOf(q)
    const room = inner - m.left - m.right
    const own = given(q.width, inner, CELL)
    if (own !== undefined) return own
    const align = q.alignSelf ?? n.props?.alignItems ?? 'stretch'
    return align === 'stretch' ? room : Math.min(this.widthOf(child).most, room)
  }

  heightOf(n: Node, width: number): number {
    const at = Math.round(width * 4) / 4
    const known = this.heights.get(n) ?? new Map<number, number>()
    const was = known.get(at)
    if (was !== undefined) return was
    const made = this.heightOfNew(n, width)
    known.set(at, made)
    this.heights.set(n, known)
    return made
  }

  private heightOfNew(n: Node, width: number): number {
    const p = n.props ?? {}
    if (n.type === 'Text') {
      const font = fontOf(p, BODY)
      const { words, breaks } = measured(n, BODY)
      if (words.length === 0) return 0
      const lines = (p.wrap ?? 'wrap') === 'wrap' ? linesAt(words, width) : breaks + 1
      return Math.min(lines, num(p.maxLines) ?? lines) * font.line
    }
    if (n.type === 'Svg') return num(p.height) ?? 150
    if (n.type === 'Input') return (num(p.rows) ?? 1) > 1 ? num(p.rows)! * LINE + 16 : CONTROL
    if (!isContainer(n)) return CONTROL
    const pad = n.type === 'Box' ? paddingOf(p) : { left: 0, right: 0, top: 0, bottom: 0 }
    const fixed = given(p.height, 0, LINE)
    if (fixed !== undefined && typeof p.height === 'number') return fixed
    const inner = Math.max(0, width - pad.left - pad.right)
    const gap = gapsOf(p).down
    let content = 0
    if (isRow(n)) {
      const lines = this.linesOf(n, inner)
      content = lines.reduce((s, line) => s + line.reduce((h, i) => Math.max(h, this.outerHeight(i.node, i.width)), 0), gap * Math.max(0, lines.length - 1))
    } else {
      const kids = inFlow(n)
      content = kids.reduce((s, c) => s + this.outerHeight(c, this.columnWidth(n, c, inner)), gap * Math.max(0, kids.length - 1))
    }
    return Math.max(content + pad.top + pad.bottom, (num(p.minHeight) ?? 0) * LINE)
  }

  private outerHeight(n: Node, width: number): number {
    const m = marginOf(n.props ?? {})
    return this.heightOf(n, width) + m.top + m.bottom
  }

  /** Sets a node and all in it, and notes where each keyed one came to stand. */
  place(n: Node, x: number, y: number, width: number, height: number): void {
    const p = n.props ?? {}
    if (typeof p.key === 'string' && p.key !== '') this.rects.set(p.key, { x, y, width, height })
    if (!isContainer(n)) return
    const pad = n.type === 'Box' ? paddingOf(p) : { left: 0, right: 0, top: 0, bottom: 0 }
    const inner = { x: x + pad.left, y: y + pad.top, width: Math.max(0, width - pad.left - pad.right), height: Math.max(0, height - pad.top - pad.bottom) }
    const gap = gapsOf(p)
    const justify = String(p.justifyContent ?? 'flex-start')
    const spread = (free: number, count: number): { start: number; between: number } =>
      free <= 0 ? { start: justify === 'flex-end' ? free : justify === 'center' ? free / 2 : 0, between: 0 } : justify === 'flex-end' ? { start: free, between: 0 } : justify === 'center' ? { start: free / 2, between: 0 } : justify === 'space-between' && count > 1 ? { start: 0, between: free / (count - 1) } : { start: 0, between: 0 }
    if (isRow(n)) {
      const lines = this.linesOf(n, inner.width)
      let top = inner.y
      for (const line of lines) {
        const tallest = lines.length === 1 ? inner.height : line.reduce((h, i) => Math.max(h, this.outerHeight(i.node, i.width)), 0)
        const used = line.reduce((s, i) => s + i.width + marginOf(i.node.props ?? {}).left + marginOf(i.node.props ?? {}).right, gap.across * Math.max(0, line.length - 1))
        const s = spread(inner.width - used, line.length)
        let left = inner.x + s.start
        for (const i of line) {
          const q = i.node.props ?? {}
          const m = marginOf(q)
          const align = String(q.alignSelf ?? p.alignItems ?? 'stretch')
          const own = this.heightOf(i.node, i.width)
          const room = tallest - m.top - m.bottom
          const isStretched = align === 'stretch' && i.node.type !== 'Text' && num(q.height) === undefined
          const h = isStretched ? Math.max(own, room) : own
          const dy = align === 'center' ? (room - own) / 2 : align === 'flex-end' ? room - own : 0
          left += m.left
          this.place(i.node, left, top + m.top + dy, i.width, h)
          left += i.width + m.right + gap.across + s.between
        }
        top += tallest + gap.down
      }
      return
    }
    const kids = inFlow(n).map(node => ({ node, width: this.columnWidth(n, node, inner.width), m: marginOf(node.props ?? {}) }))
    const heights = kids.map(k => this.heightOf(k.node, k.width))
    let free = inner.height - heights.reduce((s, h, i) => s + h + kids[i]!.m.top + kids[i]!.m.bottom, gap.down * Math.max(0, kids.length - 1))
    const grow = kids.reduce((s, k) => s + (num(k.node.props?.flexGrow) ?? (n.type === 'Button' && kids.length === 1 ? 1 : 0)), 0)
    if (free > 0 && grow > 0) {
      kids.forEach((k, i) => (heights[i] = heights[i]! + (free * (num(k.node.props?.flexGrow) ?? (n.type === 'Button' && kids.length === 1 ? 1 : 0))) / grow))
      free = 0
    }
    const s = spread(free, kids.length)
    let top = inner.y + s.start
    kids.forEach((k, i) => {
      const align = String(k.node.props?.alignSelf ?? p.alignItems ?? 'stretch')
      const room = inner.width - k.m.left - k.m.right
      const dx = align === 'center' ? (room - k.width) / 2 : align === 'flex-end' ? room - k.width : 0
      top += k.m.top
      this.place(k.node, inner.x + k.m.left + dx, top, k.width, heights[i]!)
      top += heights[i]! + k.m.bottom + gap.down + s.between
    })
  }
}

/** Every keyed Box and control of a page `width` pixels wide, where it stands, in pixels from the page's own corner; and the page's height. */
export function measure(tree: unknown, width: number): { rects: Map<string, Rect>; height: number } {
  if (!isNode(tree)) return { rects: new Map(), height: 0 }
  const page = new Page()
  const height = page.heightOf(tree, width)
  page.place(tree, 0, 0, width, height)
  return { rects: page.rects, height }
}
