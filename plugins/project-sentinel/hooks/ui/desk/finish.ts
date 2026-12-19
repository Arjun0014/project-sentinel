/**
 * The finishes of Claude Desktop's own look (docs/DESIGN.md "Desktop: finishes"): Obsidian Glass, the default since 2.1.1,
 * Sentinel Glass, the look as it was to 2.1.0, and three more a person may choose under Settings → Display. A finish is colors
 * and light only: the same tree, the same words, places, sizes and controls under each, so a finish is resolved where the
 * colors are made (ink.ts, and the element table's text and fills: `finishUi`) and nowhere else.
 *
 * Sentinel Glass works its colors out from the text's own (`oklch(from currentColor …)`), so it follows the session's
 * theme. The others are fixed palettes, read from the owner's two studies (December 2026): each sets its text too, so it
 * reads the same under a light and a dark theme. Values the studies blur (`backdrop-filter`) are drawn as see-through fills,
 * soft gradients and edges instead: an image cannot blur what lies under it. One thing under them still follows the session's
 * theme: the ground of the app's own pickers and fields (`field`), whose words are the app's.
 *
 * Pure: which finish is in force is set by the drawing that begins (`setFinish`), and every drawing made under it is kept
 * apart from the others' (`ink.ts` once).
 */

import type { Hue } from './ink'

export type FinishId = 'glass' | 'obsidian' | 'frosted' | 'graphite' | 'darkFrost'

/** The finish of an install that has not chosen one. */
export const DEFAULT_FINISH: FinishId = 'obsidian'

/** In the order they are offered: the default first. */
export const FINISHES: readonly { id: FinishId; label: string; note: string }[] = [
  { id: 'obsidian', label: 'Obsidian Glass', note: 'Smoked black glass, copper light' },
  { id: 'glass', label: 'Sentinel Glass', note: 'Vibrant glass in each section’s hue, after your theme' },
  { id: 'frosted', label: 'Frosted Glass', note: 'Light pearl glass, cyan and lilac' },
  { id: 'graphite', label: 'Graphite', note: 'Matte charcoal, crisp edges' },
  { id: 'darkFrost', label: 'Dark Frosted Glass', note: 'Clear navy glass, teal and violet light' },
]

/** A stored value as a finish: anything else, or nothing, is the default. */
export const finishOf = (v: unknown): FinishId => FINISHES.find(f => f.id === v)?.id ?? DEFAULT_FINISH

/** A soft light on the ground: where (in shares of the place), how wide and tall, its color. */
export type Glow = { x: number; y: number; rx: number; ry: number; color: string }

export type Palette = {
  id: Exclude<FinishId, 'glass'>
  isLight: boolean
  /** Text, and text that is secondary (what `dimColor` draws). */
  ink: string
  sub: string
  /**
   * Each hue as a plain color: state (mint, sky, amber, red), the brand and the handoff point (coral), the charts' series (sky,
   * coral, mint). Violet, which marks what is on or under way (a switch that is on, thinking, a handoff), is the studies' blue;
   * purple is the finish's crest. A section's own hue is the finish's accent (`chrome`): one light for the chrome and the page.
   */
  hues: Record<Hue, string>
  /** The finish's own light: the place one is at, the dial's fill, the wave. `crest` is where its light ends. */
  accent: string
  crest: string
  /** What quiet faces (a button that is not the loud one, a pill, a rim) are made of, and how strongly against Sentinel Glass's. */
  neutral: string
  neutralGain: number
  /** The glass's own body (`shade`), a track behind a share, a hairline. */
  surface: string
  track: string
  hair: string
  /** The one loud button: its gradient and its words. */
  primary: [string, string]
  onPrimary: string
  /** The ground under a page: a gradient across it, then lights. `bands`: diagonal streaks of light (Dark Frosted Glass). */
  ground: { from: string; to: string; mid?: string; glows: Glow[]; bands?: { at: number; width: number; color: string }[] }
  /**
   * A card: its body, the light across it from its upper left (stops), its rim and its top edge, its corners; `shine`, an edge
   * that catches the light (0: none). `small`: the corners of what sits in a card (a button, the place one is at).
   */
  card: { body: string; sheen: [string, number][]; rim: string; top: string; radius: number; small: number; shine: number }
  /** The card that leads a page: its body and the light across it, the warm light at its right; the wave's strength. */
  lead: { body: string; sheen: [string, number][]; glow: string | null; wave: number }
  /** A quiet tile (a card's sign): its fill, its rim and its icon. */
  low: { fill: string; rim: string; icon: string }
  /** Project Sentinel's sign: its gradient and the light in it. */
  brand: [string, string, string]
  /** The context's dial: its face, and the light around it. */
  gauge: { face: string; glow: string | null }
  /** The place one is at (the section, the view). */
  chip: { from: string; to: string; rim: string }
  /** A hover label's own surface. */
  tip: { ground: string; rim: string }
  /** The status bar's ground: a gradient, and a light at its left. */
  bar: { from: string; to: string; glow: string }
  /**
   * The ground of the app's own text fields (its pickers the finish draws itself: parts.tsx finishPicker). The app draws a field
   * in its own theme whatever the finish, its words in its own color on a faint fill that lets the glass through, so the ground
   * is worked out from the app's words (`currentColor`): under its dark theme (light words, `night`) and its light one (dark
   * words, `day`), each an OKLCH lightness and an opacity, in the finish's hue and chroma. Under the theme the finish was made
   * for, the opacity is 0: nothing is drawn, and the field stands on the glass as it does under Sentinel Glass. Under the other,
   * a near solid ground its words read on.
   */
  field: { h: number; c: number; night: [number, number]; day: [number, number] }
}

const OBSIDIAN: Palette = {
  id: 'obsidian',
  isLight: false,
  ink: '#f6f6f6',
  sub: '#b9bac3',
  hues: { violet: '#89c7ff', coral: '#ff9877', sky: '#89c7ff', purple: '#ffb897', amber: '#f3bf74', mint: '#75dabb', pink: '#ffa0c8', steel: '#b9bac3', red: '#ff7f7a', accent: '#ff9475', quiet: '#b9bac3' },
  accent: '#ff9475',
  crest: '#ffb897',
  neutral: '#ffffff',
  neutralGain: 0.45,
  surface: '#202126',
  track: '#ffffff1a',
  hair: '#ffffff19',
  primary: ['#ffb08c', '#ff8868'],
  onPrimary: '#281915',
  ground: {
    from: '#141518',
    to: '#111215',
    glows: [
      { x: 0.9, y: -0.18, rx: 0.5, ry: 0.55, color: '#934835a0' },
      { x: 0, y: 0.95, rx: 0.55, ry: 0.5, color: '#32425980' },
    ],
  },
  card: { body: '#20212691', sheen: [['#ffffff0f', 0], ['#ffffff00', 0.5]], rim: '#ffffff20', top: '#ffffff36', radius: 18, small: 10, shine: 0 },
  lead: { body: '#26252987', sheen: [['#ffffff0d', 0], ['#ffffff02', 1]], glow: '#bd624533', wave: 0.32 },
  low: { fill: '#ffffff0b', rim: '#ffffff20', icon: '#b9bac3' },
  brand: ['#ffb08f', '#f0693f', '#ffc9b0'],
  gauge: { face: '#18181df7', glow: '#ff9c7630' },
  chip: { from: '#ff976626', to: '#ff97661a', rim: '#ffffff20' },
  tip: { ground: '#1c1d21', rim: '#ffffff2a' },
  bar: { from: '#202126', to: '#2b2827', glow: '#304052' },
  field: { h: 40, c: 0.008, night: [0.185, 0], day: [0.955, 0.96] },
}

const FROSTED: Palette = {
  id: 'frosted',
  isLight: true,
  ink: '#172137',
  sub: '#46516a',
  hues: { violet: '#165fa1', coral: '#b64029', sky: '#165fa1', purple: '#724bd6', amber: '#955012', mint: '#007760', pink: '#a8306b', steel: '#46516a', red: '#b3261e', accent: '#465acc', quiet: '#46516a' },
  accent: '#465acc',
  crest: '#724bd6',
  neutral: '#ffffff',
  neutralGain: 2.4,
  surface: '#ffffff',
  track: '#40548124',
  hair: '#2b456326',
  primary: ['#6779ee', '#4653cb'],
  onPrimary: '#ffffff',
  ground: {
    from: '#ced8fa',
    mid: '#eff5ff',
    to: '#a0e6ea',
    glows: [
      { x: 0.89, y: -0.08, rx: 0.55, ry: 0.5, color: '#9ca6ffe6' },
      { x: 0.55, y: 0.22, rx: 0.4, ry: 0.35, color: '#ffdfd6cc' },
      { x: 0.09, y: 0.53, rx: 0.55, ry: 0.5, color: '#89d7eae6' },
      { x: 0.9, y: 0.8, rx: 0.5, ry: 0.45, color: '#c3b2fde6' },
    ],
  },
  card: { body: '#ffffff29', sheen: [['#ffffff8c', 0], ['#ffffff38', 1]], rim: '#ffffff99', top: '#fffffff2', radius: 21, small: 12, shine: 0 },
  lead: { body: '#ffffff25', sheen: [['#ffffffb3', 0], ['#ffffff1c', 0.85]], glow: null, wave: 0.4 },
  low: { fill: '#ffffff69', rim: '#ffffff99', icon: '#46516a' },
  brand: ['#d65a3e', '#ad3218', '#ffd2c2'],
  gauge: { face: '#eef3ffed', glow: '#565bd32e' },
  chip: { from: '#ffffff96', to: '#ffffff70', rim: '#ffffff99' },
  tip: { ground: '#f7f9ff', rim: '#2b456333' },
  // Opaque: the app sets the bar on a gray card of its own, dark under its dark theme, which would show through.
  bar: { from: '#d6f0f9', to: '#cad6fb', glow: '#ffffff99' },
  field: { h: 275, c: 0.05, night: [0.34, 0.95], day: [1, 0] },
}

const GRAPHITE: Palette = {
  id: 'graphite',
  isLight: false,
  ink: '#f6f6f6',
  sub: '#b1b3b7',
  hues: { violet: '#98bce7', coral: '#ff9b79', sky: '#98bce7', purple: '#d0d7df', amber: '#f1bf7a', mint: '#8dceae', pink: '#e8a7c4', steel: '#b1b3b7', red: '#f08a85', accent: '#c9d2de', quiet: '#b1b3b7' },
  accent: '#c9d2de',
  crest: '#d0d7df',
  neutral: '#ffffff',
  neutralGain: 0.5,
  surface: '#222326',
  track: '#424448',
  hair: '#ffffff14',
  primary: ['#ff9b79', '#ff9b79'],
  onPrimary: '#281915',
  ground: { from: '#1a1b1d', to: '#1a1b1d', glows: [] },
  card: { body: '#222326', sheen: [], rim: '#393b3e', top: '#404246', radius: 11, small: 7, shine: 0 },
  lead: { body: '#252629', sheen: [], glow: null, wave: 0.13 },
  low: { fill: '#ffffff08', rim: '#393b3e', icon: '#b1b3b7' },
  brand: ['#ffb08f', '#f0693f', '#ffc9b0'],
  gauge: { face: '#1d1e20', glow: null },
  chip: { from: '#35373b', to: '#35373b', rim: '#393b3e' },
  tip: { ground: '#2a2b2e', rim: '#45474b' },
  bar: { from: '#252629', to: '#252629', glow: '#25262900' },
  field: { h: 260, c: 0.004, night: [0.2, 0], day: [0.96, 1] },
}

/** Dark Frosted Glass at the study's own default: transparency 62, reflections 86 (a veil of 38%, an edge light of 86%). */
const VEIL = '#0a142661'
const DARK_FROST: Palette = {
  id: 'darkFrost',
  isLight: false,
  ink: '#f7fbff',
  sub: '#c4d1e4',
  hues: { violet: '#81d9ff', coral: '#ffac93', sky: '#81d9ff', purple: '#aea9ff', amber: '#ffd086', mint: '#79f1cb', pink: '#ffa3d3', steel: '#c4d1e4', red: '#ff8a9b', accent: '#83e5ff', quiet: '#adeaff' },
  accent: '#83e5ff',
  crest: '#aea9ff',
  neutral: '#c8e4ff',
  neutralGain: 0.5,
  surface: '#0a1426',
  track: '#c0d8ff28',
  hair: '#d1ecff22',
  primary: ['#a5f1ff', '#6bcdfe'],
  onPrimary: '#052236',
  ground: {
    from: '#0b1226',
    to: '#090f20',
    glows: [
      { x: 0.02, y: 0.28, rx: 0.45, ry: 0.45, color: '#1f889da1' },
      { x: 0.79, y: -0.1, rx: 0.55, ry: 0.55, color: '#6d63bd96' },
      { x: 1.08, y: 0.55, rx: 0.45, ry: 0.45, color: '#3d55a7a3' },
      { x: 0.34, y: 1.05, rx: 0.5, ry: 0.45, color: '#1e66867d' },
      { x: 0.87, y: 0.44, rx: 0.42, ry: 0.17, color: '#8782ff5c' },
      { x: 0.25, y: 0.34, rx: 0.26, ry: 0.13, color: '#41e1f243' },
    ],
    bands: [
      { at: 0.29, width: 0.05, color: '#4ac9ff33' },
      { at: 0.64, width: 0.07, color: '#6169dc2b' },
    ],
  },
  card: { body: VEIL, sheen: [['#d9faff15', 0], ['#d9faff00', 0.35], ['#aec8fe05', 0.75], ['#cecaff0c', 1]], rim: '#ffffff11', top: '#ffffff36', radius: 21, small: 11, shine: 0.86 },
  lead: { body: VEIL, sheen: [['#b8f5ff19', 0], ['#b8f5ff00', 0.38], ['#748bfc0a', 0.63], ['#e0d9ff1c', 1]], glow: '#748bfc14', wave: 0.52 },
  low: { fill: '#c1dcff10', rim: '#ceeaff22', icon: '#adeaff' },
  brand: ['#ffc2ad', '#ff8f72', '#ffe0d4'],
  gauge: { face: '#09172ac9', glow: '#80ddff33' },
  chip: { from: '#abedff33', to: '#80b6ff14', rim: '#ceeaff40' },
  tip: { ground: '#0e1a2f', rim: '#ceeaff40' },
  bar: { from: '#16263a', to: '#3d4378', glow: '#246575' },
  field: { h: 252, c: 0.045, night: [0.2, 0], day: [0.955, 0.95] },
}

export const PALETTES: Record<Exclude<FinishId, 'glass'>, Palette> = { obsidian: OBSIDIAN, frosted: FROSTED, graphite: GRAPHITE, darkFrost: DARK_FROST }

/** Before any drawing sets one: Sentinel Glass, the drawings every surface but Desktop's own look makes. */
let current: FinishId = 'glass'

/** The finish the drawing that begins is made in: set by the surface's own drawing (register.tsx kitOf), before anything is drawn. */
export function setFinish(id: FinishId): void {
  current = id
}

export const finishId = (): FinishId => current

/** The palette in force; null for Sentinel Glass, which works its colors out from the text's. */
export const palette = (): Palette | null => (current === 'glass' ? null : PALETTES[current])
