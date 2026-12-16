/**
 * Extensions: what Claude has access to in this project, as Claude Code lists it, and the person's choices about it.
 *
 *   Overview   what needs a look, what is suggested and why, what was used, how much of it suggests by itself
 *   Skills     each skill: offered, listed by name only, for the person to call, or hidden
 *   Servers    each MCP server and connector: how it stands, its tools, hidden here or not connected at all
 *   Plugins    what is installed and how it stands; Claude Code's own /plugin turns them on and off
 *   Tools      Claude Code's optional tools
 *   Packs      sets of these for a kind of work, with what each would change before it does
 *
 * Every choice only narrows, and counts with the next fresh context unless the person says now: what is offered is part
 * of the cached prompt. The cards say so where it matters, and what this Claude Code does not honour is not offered.
 */

import type { RenderElement } from 'claude-code'

import type { ExtensionRowView, ExtensionsView, HistoryView, Tone } from '../../../types'
import * as fmt from '../../core/format'
import { barList } from '../charts'
import type { Kit } from '../kit'
import { type Control, buttons, callout, card, clip, emptyState, isNative, listItem, metrics, note, picker, row, segmented, spaced, twoUp, withButton } from '../primitives'
import { G, toneProps } from '../theme'

export const VISIBILITY = {
  skill: [
    { value: 'auto', label: 'Auto', hint: 'Claude sees it and may use it' },
    { value: 'light', label: 'Light', hint: 'listed by its name, without its description' },
    { value: 'manual', label: 'Manual', hint: 'only you can call it' },
    { value: 'off', label: 'Off', hint: 'hidden from Claude, and from / next session' },
  ],
  other: [
    { value: 'auto', label: 'Auto', hint: 'offered as Claude Code does' },
    { value: 'off', label: 'Off', hint: 'hidden from Claude in this project' },
  ],
} as const

export const STATE_LOOK: Record<NonNullable<ExtensionRowView['state']>, { word: string; tone: Tone }> = {
  connected: { word: 'Connected', tone: 'good' },
  enabled: { word: 'On', tone: 'good' },
  pending: { word: 'Connecting', tone: 'info' },
  failed: { word: 'Failed', tone: 'bad' },
  'needs-auth': { word: 'Needs sign-in', tone: 'warn' },
  disabled: { word: 'Off', tone: 'muted' },
  held: { word: 'Held by you', tone: 'muted' },
}

// ---------------------------------------------------------------------------
// What every view shows first: choices that wait

/** The choices that wait for a fresh context, with what applying them now would cost; or what the last one did. */
export function pendingCard(kit: Kit, x: ExtensionsView): RenderElement | null {
  const p = x.pending
  if (p.items.length === 0) return null
  return callout(kit, {
    key: 'ext-pending',
    tone: 'info',
    title: `${fmt.plural(p.items.length, 'choice')} wait${p.items.length === 1 ? 's' : ''} for the next fresh context`,
    text: `${p.items.slice(0, 6).map(i => `${i.label}: ${i.from} ${G.chevron} ${i.to}`).join('; ')}${p.items.length > 6 ? `; ${p.items.length - 6} more` : ''}. What Claude is offered is part of its cached prompt: ${p.tokens > 0 ? `now would write about ${fmt.tokens(p.tokens)} tokens again.` : 'now rebuilds it.'}`,
    actions: [
      { key: 'ext-now', label: 'Apply now', onPress: kit.actions.extensionsNow },
      { key: 'ext-drop', label: 'Drop', onPress: kit.actions.extensionsDrop },
    ],
  })
}

function searchRow(k: Kit, x: ExtensionsView): RenderElement | null {
  const { Input } = k.ui
  if (Input === undefined) return null
  return row(k, {
    key: 'ext-search',
    label: 'Find',
    control: { element: <Input key="ext-search" value={x.search} placeholder="a name" submitLabel={isNative(k) ? 'Find' : 'find'} onSubmit={text => k.actions.extensionsSearch(text)} />, width: isNative(k) ? 30 : 24 },
  })
}

export const readAside = (x: ExtensionsView, n: number): string | undefined => (x.isReading && x.at === null ? 'reading…' : n === 0 ? undefined : String(n))

/** "built-in · ~482 tokens · used 12×". Claude Code's own tools, all alike, say only what one has been used for or costs. */
export function factsOf(r: ExtensionRowView): string {
  const isOwnTool = r.kind === 'tool'
  return [
    isOwnTool ? null : r.origin,
    r.tools === null ? null : `${fmt.plural(r.tools, 'tool')}${r.loaded === null ? '' : r.loaded === 0 ? ', loaded when needed' : `, ${r.loaded} in every request`}`,
    r.tokens === null || r.tokens === 0 ? null : `~${fmt.tokens(r.tokens)} tokens`,
    r.uses > 0 ? `used ${r.uses}× here` : isOwnTool ? null : 'not used here yet',
  ]
    .filter((s): s is string => s !== null && s !== '')
    .join(' · ')
}

/** What a list offers about each of its extensions. */
export type Offer = {
  isOffered: boolean
  options: readonly { value: string; label: string; hint: string }[]
  /** One small button on the row itself. */
  beside?: { key: string; label: string; onPress: () => void }
  extra?: readonly { key: string; label: string; onPress: () => void; isHidden?: boolean }[]
}

/** The choice about an extension; null where there is none to make here. */
export const offeredChoice = (k: Kit, r: ExtensionRowView, input: Offer): Control | null =>
  input.isOffered && !r.isManaged && !(r.kind === 'skill' && r.isWholePlugin) && r.kind !== 'plugin' ? picker(k, { key: `ext-${r.id}`, value: r.visibility, options: input.options, onSelect: v => k.actions.extensionSet(r.id, v as ExtensionRowView['visibility']) }) : null

/** What the state means is said beside it. */
const isStated = (r: ExtensionRowView): boolean => r.kind === 'mcp' && (r.state === 'failed' || r.state === 'needs-auth' || r.state === 'held')

/** How it stands, in words; null for a plugin, whose word stands in the choice's place, and for what has no state. */
export const stateWords = (r: ExtensionRowView): string | null =>
  r.kind === 'plugin' || r.state === null ? null : [STATE_LOOK[r.state].word, isStated(r) ? r.note : null, r.isHeldNext && r.state !== 'held' ? 'not connected from the next session on' : null].filter(Boolean).join(' · ')

/** One extension: its name and how it stands, what is known of it, and the choice about it. */
function extensionRow(k: Kit, r: ExtensionRowView, input: Offer): RenderElement {
  const { Box, Text } = k.ui
  const look = r.state === null ? null : STATE_LOOK[r.state]
  const choice = offeredChoice(k, r, input)
  const said = stateWords(r)
  return (
    <Box key={`ext-${r.id}`} flexDirection="column">
      {row(k, {
        key: `ext-${r.id}`,
        label: `${r.isPinned ? `${G.star} ` : ''}${r.kind === 'skill' ? '/' : ''}${r.name}`,
        subtitle: factsOf(r),
        ...(choice !== null
          ? { control: input.beside === undefined ? choice : withButton(k, choice, input.beside) }
          : { value: r.isManaged ? 'Managed' : r.kind === 'plugin' ? (look?.word ?? '') : 'With its plugin', valueTone: r.kind === 'plugin' ? (look?.tone ?? 'muted') : 'muted' }),
      })}
      {said === null || look === null ? null : (
        <Box flexShrink={1} {...clip(k)}>
          <Text {...toneProps(look.tone)} dimColor={look.tone === 'muted' ? true : undefined} wrap="truncate-end">
            {said}
          </Text>
        </Box>
      )}
      {r.note === null || isStated(r) ? null : note(k, r.note, `ext-${r.id}-note`, r.state === 'failed' ? 'warn' : 'muted')}
      {choice !== null && input.extra !== undefined ? buttons(k, input.extra, `ext-${r.id}-extra`, true) : null}
    </Box>
  )
}

const pinButton = (k: Kit, r: ExtensionRowView) => ({ key: `pin-${r.id}`, label: r.isPinned ? 'Unpin' : 'Pin', onPress: () => k.actions.extensionPin(r.id, !r.isPinned) })

/** A note in place of the choices where this Claude Code does not honour them. */
const tooOld = (k: Kit, what: string, since: string): RenderElement => note(k, `${what} needs Claude Code ${since} or newer. The list is shown as it stands.`, 'ext-old', 'warn')

const loading = (kit: Kit): RenderElement => note(kit, 'Loading…', 'extensions-loading')

// ---------------------------------------------------------------------------
// Overview

export const SMART = [
  { value: 'manual', label: 'Manual' },
  { value: 'suggest', label: 'Suggest' },
  { value: 'auto', label: 'Automatic' },
] as const

export const SMART_WORDS = {
  manual: 'Nothing is suggested and nothing changes by itself',
  suggest: 'Suggests from what was used here; you decide',
  auto: 'Hides what was never used here, at a fresh context; pinned and chosen ones are left alone',
} as const

export const ABOUT_EXTENSIONS = 'As Claude Code lists them. Each request carries the skills’ descriptions and the tools already loaded, by its own estimate; a server’s tools usually stay out until Claude loads them.'

/** Why nothing is suggested. */
export const smartNone = (x: ExtensionsView): string =>
  x.contexts.counted < x.contexts.enough ? `Nothing yet: “not used” means something after ${x.contexts.enough} contexts here, and ${x.contexts.counted === 0 ? 'none is' : `${x.contexts.counted} ${x.contexts.counted === 1 ? 'is' : 'are'}`} counted.` : 'Nothing to suggest: what is offered is used.'

export function extensionsPage(kit: Kit, x: ExtensionsView | undefined, hist: HistoryView | undefined): RenderElement {
  const { Box } = kit.ui
  if (x === undefined || hist === undefined) return loading(kit)
  const inNumbers = (k: Kit) =>
    card(k, {
      key: 'ext-numbers',
      title: 'What Claude has',
      aside: x.isReading ? 'reading…' : x.at === null ? undefined : `as of ${fmt.clock(x.at)}`,
      footer: ABOUT_EXTENSIONS,
      rows: r => [
        metrics(r, 'ext-figures', [
          { key: 'ext-servers', label: 'Servers', value: String(x.counts.mcp) },
          { key: 'ext-skills', label: 'Skills', value: String(x.counts.skill) },
          { key: 'ext-plugins', label: 'Plugins', value: String(x.counts.plugin) },
          x.recurring === null ? null : { key: 'ext-recurring', label: 'Each request', value: `~${fmt.tokens(x.recurring)}`, sub: 'tokens' },
        ]),
        // What a suggestion below is about is said there.
        ...x.attention.filter(a => !x.recommendations.some(s => s.id === `fix:${a.id}`)).map(a => listItem(r, { key: `attn-${a.id}`, glyph: G.warn, tone: a.state === 'failed' ? 'bad' : 'warn', text: `${a.name} ${a.state === 'failed' ? 'could not connect' : 'waits for you to sign in'}`, detail: a.note, isWrapped: true })),
      ],
    })
  const smart = (k: Kit) =>
    card(k, {
      key: 'smart',
      title: 'Smart Extensions',
      footer: 'Rules over what was used in this project. No model is asked, nothing is installed, signed in or allowed.',
      rows: r => [
        row(r, { key: 'smart-mode', label: 'Suggestions', subtitle: SMART_WORDS[x.smart], control: segmented(r, { key: 'smart-mode', value: x.smart, options: SMART, onSelect: v => r.actions.update(d => void (d.extensions.smart = v === 'auto' ? 'auto' : v === 'manual' ? 'manual' : 'suggest')) }) }),
        ...x.recommendations.map(s => suggestion(r, s)),
        x.smart !== 'manual' && x.recommendations.length === 0
          ? emptyState(r, smartNone(x), 'smart-none')
          : null,
        x.undo === null ? null : row(r, { key: 'ext-undo', label: 'Last change', subtitle: x.undo.what, control: { element: buttons(r, [{ key: 'ext-undo', label: 'Take it back', onPress: r.actions.extensionsUndo }], 'ext-undo-wrap', true)!, width: 14 } }),
      ],
    })
  const used = (k: Kit) =>
    card(k, {
      key: 'used',
      title: 'What Claude used',
      footer: 'Calls to MCP servers and skills, counted as they happen.',
      rows: r => (hist.extensions.length === 0 ? [emptyState(r, 'No server or skill used yet in this scope.', 'used-none')] : [barList(r, { key: 'used', bars: hist.extensions.map(e => ({ key: e.key, label: e.name, value: e.n, words: String(e.n) })) })]),
    })
  const costly = (k: Kit) =>
    hist.costlyTools.length === 0
      ? null
      : card(k, {
          key: 'costly',
          title: 'Costly to load late',
          rows: r => hist.costlyTools.map(t => listItem(r, { key: `costly-${t.name}`, glyph: G.warn, tone: 'warn', text: t.name, detail: `Loading it rebuilt the cache ${t.rebuilt} of ${fmt.plural(t.loads, 'time')}: a fresh context loads it early`, isWrapped: true })),
        })
  return (
    <Box flexDirection="column">
      {pendingCard(kit, x)}
      {twoUp(
        kit,
        'extensions-overview',
        k => [inNumbers(k), smart(k)],
        k => [used(k), costly(k)],
      )}
    </Box>
  )
}

/** A suggestion's two answers. */
export const suggestionActions = (k: Kit, s: ExtensionsView['recommendations'][number]): { key: string; label: string; onPress: () => void }[] => [
  { key: `smart-take-${s.id}`, label: s.action === 'fix' ? 'Hold it' : s.action === 'pin' ? 'Pin it' : s.action === 'light' ? 'Light' : 'Hide it', onPress: () => k.actions.suggestionTake(s.id) },
  { key: `smart-no-${s.id}`, label: 'Not this one', onPress: () => k.actions.suggestionDismiss(s.id) },
]

function suggestion(k: Kit, s: ExtensionsView['recommendations'][number]): RenderElement {
  const { Box } = k.ui
  return (
    <Box key={`smart-${s.id}`} flexDirection="column">
      {listItem(k, { key: `smart-${s.id}-line`, glyph: s.action === 'fix' ? G.warn : G.arrow, tone: s.action === 'fix' ? 'warn' : 'info', text: s.text, detail: s.why, isWrapped: true })}
      <Box marginLeft={3}>
        {buttons(
          k,
          suggestionActions(k, s),
          `smart-${s.id}-actions`,
          true,
        )}
      </Box>
    </Box>
  )
}

// ---------------------------------------------------------------------------
// The lists

/** How a list is drawn where it is not drawn here: Claude Desktop's own look (ui/desk/extensions.tsx). */
export type ListDraw = (kit: Kit, x: ExtensionsView, input: ListInput) => RenderElement

/** A list of one kind: its words, its extensions, what it offers about each. */
export type ListInput = {
  key: string
  title: string
  footer: string
  rows: readonly ExtensionRowView[]
  total: number
  more: number
  empty: string
  head?: (k: Kit) => readonly (RenderElement | null)[]
  each: (k: Kit, r: ExtensionRowView) => Offer
}

function listPage(kit: Kit, x: ExtensionsView, input: ListInput, draw: ListDraw | undefined): RenderElement {
  if (draw !== undefined) return draw(kit, x, input)
  const { Box } = kit.ui
  return (
    <Box flexDirection="column">
      {pendingCard(kit, x)}
      {card(kit, {
        key: input.key,
        title: input.title,
        aside: readAside(x, input.total),
        footer: input.footer,
        rows: k => [
          ...(input.head?.(k) ?? []),
          input.total > 6 || x.search !== '' ? searchRow(k, x) : null,
          ...input.rows.map(r => extensionRow(k, r, input.each(k, r))),
          input.rows.length === 0 ? emptyState(k, x.at === null ? 'Reading what Claude Code lists…' : x.search !== '' ? `Nothing here is named “${x.search}”.` : input.empty, `${input.key}-none`) : null,
          input.more > 0 ? note(k, `${input.more} more: find one by its name.`, `${input.key}-more`) : null,
          x.search === '' ? null : buttons(k, [{ key: 'ext-search-clear', label: 'Show all', onPress: () => k.actions.extensionsSearch('') }], `${input.key}-clear`),
        ],
      })}
    </Box>
  )
}

export function skillsPage(kit: Kit, x: ExtensionsView | undefined, draw?: ListDraw): RenderElement {
  if (x === undefined) return loading(kit)
  return listPage(kit, x, {
    key: 'skills',
    title: 'Skills',
    footer: 'For this project; your settings files are not written, and a stricter setting of yours or your organization’s stands. The tokens are what a skill takes in every request. Light keeps a skill’s name and leaves its description out of every request; Manual keeps it for you alone to call. A plugin’s skills come and go with the plugin.',
    rows: x.skills,
    total: x.counts.skill,
    more: x.more.skill,
    empty: 'Claude Code lists no skills in this session.',
    each: (k, r) => ({ isOffered: x.can.skills, options: VISIBILITY.skill, beside: pinButton(k, r) }),
  }, draw)
}

export function serversPage(kit: Kit, x: ExtensionsView | undefined, draw?: ListDraw): RenderElement {
  if (x === undefined) return loading(kit)
  return listPage(kit, x, {
    key: 'servers',
    title: 'MCP servers and connectors',
    footer: 'Off hides a server’s tools from Claude here; the server still runs. Hold keeps it from being connected at all, from the next session on. Adding, signing in and removing are Claude Code’s own: /mcp. Project Sentinel never sees a sign-in.',
    rows: x.servers,
    total: x.counts.mcp,
    more: x.more.mcp,
    empty: 'No MCP server in this session. Add one with Claude Code’s claude mcp add.',
    head: k => [x.can.tools ? null : tooOld(k, 'Hiding a server’s tools', x.since.tools), x.can.servers ? null : tooOld(k, 'Holding a server back', x.since.servers)],
    each: (k, r) => ({
      isOffered: x.can.tools || x.can.servers,
      options: x.can.tools ? VISIBILITY.other : VISIBILITY.other.slice(0, 1),
      extra: [
        pinButton(k, r),
        { key: `hold-${r.id}`, label: r.isHeldNext ? 'Connect from the next session' : 'Hold', isHidden: !x.can.servers, onPress: () => k.actions.extensionHold(r.id, !r.isHeldNext) },
        { key: `connect-${r.id}`, label: 'Connect now', isHidden: r.state !== 'held', onPress: () => k.actions.extensionConnect(r.id) },
      ],
    }),
  }, draw)
}

export function pluginsPage(kit: Kit, x: ExtensionsView | undefined, draw?: ListDraw): RenderElement {
  if (x === undefined) return loading(kit)
  return listPage(kit, x, {
    key: 'plugins',
    title: 'Plugins',
    footer: 'Claude Code’s own /plugin installs, updates and turns them on and off; Project Sentinel only shows how they stand.',
    rows: x.plugins,
    total: x.counts.plugin,
    more: x.more.plugin,
    empty: 'This Claude Code does not tell plugins which others are loaded (from 2.1.333).',
    each: (k, r) => ({ isOffered: false, options: VISIBILITY.other }),
  }, draw)
}

export function toolsPage(kit: Kit, x: ExtensionsView | undefined, draw?: ListDraw): RenderElement {
  if (x === undefined) return loading(kit)
  return listPage(kit, x, {
    key: 'tools',
    title: 'Claude Code’s optional tools',
    footer: 'The tools Claude works with (reading, editing, commands, search, skills, questions) are always offered and are not listed. Whether a tool may act is Security’s; this is whether Claude sees it.',
    rows: x.tools,
    total: x.counts.tool,
    more: x.more.tool,
    empty: 'Claude Code offers no optional tool here.',
    head: k => [x.can.tools ? null : tooOld(k, 'Hiding a tool', x.since.tools)],
    each: (k, r) => ({ isOffered: x.can.tools, options: VISIBILITY.other }),
  }, draw)
}

// ---------------------------------------------------------------------------
// Packs

export const ABOUT_PACKS = 'A pack is what Claude has access to; a profile (Settings) is how it works. A pack keeps what fits it by name, and what you pinned; you can still call a skill it takes from Claude. It installs nothing.'

export function packsPage(kit: Kit, x: ExtensionsView | undefined): RenderElement {
  const { Box, Input } = kit.ui
  if (x === undefined) return loading(kit)
  const p = x.preview
  const packs = (k: Kit) =>
    card(k, {
      key: 'packs',
      title: 'Capability packs',
      footer: ABOUT_PACKS,
      rows: r => [
        !x.can.tools ? note(r, `On this Claude Code a pack covers skills alone; servers and tools need ${x.since.tools} or newer.`, 'pack-partly', 'warn') : null,
        ...x.packs.map(q =>
          row(r, {
            key: `pack-${q.id}`,
            label: spaced(r, [q.name, q.isActive ? '(in use)' : q.isSuggested ? '(fits this run)' : null]),
            subtitle: q.tagline,
            control: {
              element: buttons(
                r,
                [
                  { key: `pack-look-${q.id}`, label: p?.id === q.id ? 'Close' : 'What changes', onPress: () => r.actions.packPreview(p?.id === q.id ? null : q.id) },
                  { key: `pack-delete-${q.id}`, label: 'Delete', isHidden: !q.isCustom, onPress: () => r.actions.packDelete(q.id) },
                ],
                `pack-${q.id}-actions`,
                true,
              )!,
              width: q.isCustom ? 28 : 16,
            },
          }),
        ),
      ],
    })
  const preview = (k: Kit) =>
    p === null
      ? null
      : card(k, {
            key: 'pack-preview',
            title: p.name,
            aside: fmt.plural(p.diff.length, 'change'),
            rows: r => [
              ...p.diff.slice(0, 24).map(d => listItem(r, { key: `pack-diff-${d.id}`, glyph: d.to === 'Off' || d.to === 'Manual' ? G.minus : G.plus, tone: d.to === 'Off' || d.to === 'Manual' ? 'muted' : 'good', text: d.label, right: `${d.from} ${G.chevron} ${d.to}` })),
              p.diff.length > 24 ? note(r, `${p.diff.length - 24} more`, 'pack-diff-more') : null,
              p.diff.length === 0 ? emptyState(r, 'Nothing here would change.', 'pack-same') : null,
              p.diff.length === 0 ? null : buttons(r, [{ key: 'pack-apply', label: `Use ${p.name}`, isPrimary: true, onPress: () => r.actions.packApply(p.id) }], 'pack-apply-wrap'),
            ],
          })
  const save = (k: Kit) =>
    card(k, {
      key: 'pack-save',
      title: 'Your own pack',
      rows: r => [
        Input === undefined
          ? note(r, 'Save the choices as they are: /cr pack save <name>.', 'pack-save-note')
          : row(r, {
              key: 'pack-name',
              label: 'Save what is hidden and kept now as',
              control: { element: <Input key="pack-name" value="" placeholder="a name" submitLabel={isNative(r) ? 'Save' : 'save'} onSubmit={text => r.actions.packSave(text)} />, width: isNative(r) ? 30 : 24 },
            }),
      ],
    })
  return (
    <Box flexDirection="column">
      {pendingCard(kit, x)}
      {twoUp(
        kit,
        'packs-page',
        k => [packs(k)],
        k => [preview(k), save(k)],
        // One under another, what a pack would change comes first: it is what was just asked for.
        k => [preview(k), packs(k), save(k)],
      )}
    </Box>
  )
}
