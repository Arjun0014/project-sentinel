/**
 * Extensions on Claude Desktop. Overview: how many of each kind Claude has and what they take in every request, what needs a
 * look, what is suggested and why, what was used. The lists: a line a thing, two columns of them where there is room, each with
 * its light, what is known of it, its choice and its pin. Packs: a grid to choose from, what one would change beside it.
 *
 * The facts, the words and the actions are the plain look's (ui/pane/extensions.tsx).
 */

import type { RenderElement } from 'claude-code'

import type { ExtensionRowView, ExtensionsView, HistoryView } from '../../../types'
import * as fmt from '../../core/format'
import { barList } from '../charts'
import type { Kit } from '../kit'
import { ABOUT_EXTENSIONS, ABOUT_PACKS, type ListInput, SMART, SMART_WORDS, STATE_LOOK, factsOf, offeredChoice, pendingCard, readAside, smartNone, stateWords, suggestionActions } from '../pane/extensions'
import { buttons, card, clip, emptyState, listItem, metrics, note, row, segmented, twoUp } from '../primitives'
import { G, toneProps } from '../theme'
import { glassUi } from './elements'
import * as figures from './figures'
import * as draw from './ink'
import { lead } from './lead'
import { actions, art, calm, lamp, more } from './parts'
import { NONE, kept } from './shared'

const loading = (kit: Kit): RenderElement => note(kit, 'Loading…', 'extensions-loading')

// ---------------------------------------------------------------------------
// Overview

export function glassExtensions(kit: Kit, x: ExtensionsView | undefined, hist: HistoryView | undefined): RenderElement {
  if (x === undefined || hist === undefined) return loading(kit)
  const { Box } = glassUi(kit)
  const px = kit.columns >= 84 ? 120 : 100
  // What a suggestion below is about is said there.
  const looks = x.attention.filter(a => !x.recommendations.some(s => s.id === `fix:${a.id}`))
  const attention = (k: Kit) =>
    looks.length === 0
      ? null
      : card(k, {
          key: 'ext-attention',
          title: 'Needs a look',
          icon: 'alert',
          hue: 'amber',
          aside: String(looks.length),
          rows: r => looks.map(a => listItem(r, { key: `attn-${a.id}`, glyph: G.warn, tone: a.state === 'failed' ? 'bad' : 'warn', text: `${a.name} ${a.state === 'failed' ? 'could not connect' : 'waits for you to sign in'}`, detail: a.note, isWrapped: true })),
        })
  const smart = (k: Kit) =>
    card(k, {
      key: 'smart',
      title: 'Smart Extensions',
      aside: x.recommendations.length === 0 ? undefined : fmt.plural(x.recommendations.length, 'suggestion'),
      footer: 'Rules over what was used in this project. No model is asked, nothing is installed, signed in or allowed.',
      rows: r => [
        row(r, { key: 'smart-mode', label: 'Suggestions', subtitle: SMART_WORDS[x.smart], control: segmented(r, { key: 'smart-mode', value: x.smart, options: SMART, onSelect: v => r.actions.update(d => void (d.extensions.smart = v === 'auto' ? 'auto' : v === 'manual' ? 'manual' : 'suggest')) }) }),
        ...x.recommendations.map(s => suggestion(r, s)),
        x.smart !== 'manual' && x.recommendations.length === 0 ? emptyState(r, smartNone(x), 'smart-none') : null,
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
      : card(k, { key: 'costly', title: 'Costly to load late', rows: r => hist.costlyTools.map(t => listItem(r, { key: `costly-${t.name}`, glyph: G.warn, tone: 'warn', text: t.name, detail: `Loading it rebuilt the cache ${t.rebuilt} of ${fmt.plural(t.loads, 'time')}: a fresh context loads it early`, isWrapped: true })) })
  return (
    <Box key="extensions-overview" flexDirection="column" gap="sm">
      {pendingCard(kit, x)}
      {lead(kit, {
        key: 'ext-numbers',
        section: 'extensions',
        hue: 'pink',
        figure: { element: art(kit, figures.beacon('extensions', 'pink', true, px), px, px), px },
        title: 'What Claude can use here',
        text: x.recurring === null ? null : `About ${fmt.tokens(x.recurring)} tokens of every request tell Claude of it.`,
        meta: x.isReading ? 'Reading…' : x.at === null ? null : `As of ${fmt.clock(x.at)}`,
        help: { about: 'these figures', text: ABOUT_EXTENSIONS },
        side: {
          width: 46,
          rows: k => [
            metrics(k, 'ext-figures', [
              { key: 'ext-servers', label: 'Servers', value: String(x.counts.mcp) },
              { key: 'ext-skills', label: 'Skills', value: String(x.counts.skill) },
              { key: 'ext-plugins', label: 'Plugins', value: String(x.counts.plugin) },
            ]),
          ],
        },
      })}
      {twoUp(
        kit,
        'extensions-cards',
        k => [attention(k), smart(k)],
        k => [used(k), costly(k)],
        k => [attention(k), smart(k), costly(k), used(k)],
      )}
    </Box>
  )
}

/** A suggestion: what it would do and why, and its two answers. */
function suggestion(k: Kit, s: ExtensionsView['recommendations'][number]): RenderElement {
  const { Box } = glassUi(k)
  return kept(
    'row',
    <Box key={`smart-${s.id}`} flexDirection="column" paddingY="xs" gap="xs">
      {listItem(k, { key: `smart-${s.id}-line`, glyph: s.action === 'fix' ? G.warn : G.arrow, tone: s.action === 'fix' ? 'warn' : 'info', text: s.text, detail: s.why, isWrapped: true })}
      <Box paddingLeft={3.6}>{buttons(k, suggestionActions(k, s), `smart-${s.id}-actions`, true)}</Box>
    </Box>,
  )
}

// ---------------------------------------------------------------------------
// The lists

const LIGHT: Record<string, draw.Hue> = { good: 'mint', info: 'sky', bad: 'red', warn: 'amber' }

/** One extension on a line: its light, its name, what is known of it, the choice; what else can be done with it under that. */
function line(k: Kit, r: ExtensionRowView, input: ReturnType<ListInput['each']>): RenderElement {
  const { Box, Text } = glassUi(k)
  const look = r.state === null ? null : STATE_LOOK[r.state]
  const choice = offeredChoice(k, r, input)
  const said = stateWords(r)
  const isOff = r.visibility === 'off' || r.state === 'held' || r.state === 'disabled'
  const small = choice === null ? [] : [...(input.beside === undefined ? [] : [input.beside]), ...(input.extra ?? [])].filter(b => (b as { isHidden?: boolean }).isHidden !== true)
  const word = r.isManaged ? 'Managed' : r.kind === 'plugin' ? (look?.word ?? '') : 'With its plugin'
  return kept(
    'row',
    <Box key={`ext-${r.id}`} flexDirection="column" paddingY="xs" gap="xs">
      <Box flexDirection="row" alignItems="center" columnGap={1.2}>
        {lamp(k, look === null ? 'pink' : (LIGHT[look.tone] ?? 'steel'), !isOff)}
        <Box flexDirection="column" flexGrow={1} flexShrink={1} {...clip(k)}>
          <Box flexDirection="row" alignItems="center" columnGap={1}>
            {r.isPinned ? (
              <Text size="caption" color={draw.flat('amber', 1)}>
                {G.star}
              </Text>
            ) : null}
            <Box flexShrink={1} {...clip(k)}>
              <Text dimColor={isOff ? true : undefined} weight="medium" wrap="truncate-end">{`${r.kind === 'skill' ? '/' : ''}${r.name}`}</Text>
            </Box>
          </Box>
          <Text size="footnote" dimColor wrap="truncate-end">
            {factsOf(r)}
          </Text>
          {said === null || look === null ? null : (
            <Text size="footnote" {...toneProps(look.tone === 'good' ? 'muted' : look.tone)} wrap="truncate-end">
              {said}
            </Text>
          )}
        </Box>
        {small.length !== 1 ? null : <Box flexShrink={0}>{actions(k, `ext-${r.id}-pin`, small.map(b => ({ ...b, size: 'small' as const })))}</Box>}
        <Box flexShrink={0}>
          {choice !== null ? (
            choice.element
          ) : (
            <Text size="footnote" {...toneProps(r.kind === 'plugin' ? (look?.tone ?? 'muted') : 'muted')}>
              {word}
            </Text>
          )}
        </Box>
      </Box>
      {r.note === null || (said !== null && said.includes(r.note)) ? null : <Box paddingLeft={2.6}>{note(k, r.note, `ext-${r.id}-note`, r.state === 'failed' ? 'warn' : 'muted')}</Box>}
      {small.length < 2 ? null : <Box paddingLeft={2.6}>{buttons(k, small, `ext-${r.id}-extra`, true)}</Box>}
    </Box>,
  )
}

/** A list of one kind, its search over it, in two columns where the page is wide. */
export function glassList(kit: Kit, x: ExtensionsView, input: ListInput): RenderElement {
  const { Box } = glassUi(kit)
  return (
    <Box key={`${input.key}-page`} flexDirection="column" gap="sm">
      {pendingCard(kit, x)}
      {card(kit, {
        key: input.key,
        title: input.title,
        aside: readAside(x, input.total),
        footer: input.footer,
        rows: k => {
          const { Input } = glassUi(k)
          const isTwo = k.columns >= 100 && input.rows.length > 3
          const half = Math.ceil(input.rows.length / 2)
          const inner: Kit = isTwo ? { ...k, columns: Math.floor(k.columns / 2) - 2 } : k
          const lines = input.rows.map(r => line(inner, r, input.each(inner, r)))
          return [
            ...(input.head?.(k) ?? []),
            (input.total > 6 || x.search !== '') && Input !== undefined ? (
              <Box key="ext-bar" flexDirection="row" flexWrap="wrap" alignItems="center" gap="xs">
                <Input key="ext-search" value={x.search} placeholder="Find one by its name" submitLabel="Find" onSubmit={text => k.actions.extensionsSearch(text)} />
                {x.search === '' ? null : buttons(k, [{ key: 'ext-search-clear', label: 'Show all', onPress: () => k.actions.extensionsSearch('') }], `${input.key}-clear`, true)}
              </Box>
            ) : null,
            ...(isTwo
              ? [
                  <Box key={`${input.key}-columns`} flexDirection="row" alignItems="flex-start" columnGap={4}>
                    {[lines.slice(0, half), lines.slice(half)].map((part, i) => (
                      <Box key={`${input.key}-column-${i}`} flexDirection="column" width="0%" flexGrow={1} minWidth={0}>
                        {part.flatMap((l, n) => (n === 0 ? [l] : [<Box key={`rule-${n}`} height={0.05} backgroundColor={draw.flat('steel', 0.2)} />, l]))}
                      </Box>
                    ))}
                  </Box>,
                ]
              : lines),
            input.rows.length === 0 ? emptyState(k, x.at === null ? 'Reading what Claude Code lists…' : x.search !== '' ? `Nothing here is named “${x.search}”.` : input.empty, `${input.key}-none`) : null,
            input.more > 0 ? note(k, `${input.more} more: find one by its name.`, `${input.key}-more`) : null,
          ]
        },
      })}
    </Box>
  )
}

// ---------------------------------------------------------------------------
// Packs

type Pack = ExtensionsView['packs'][number]

/** One pack to choose: lit while it is in use, its changes a press away. */
function tileOf(k: Kit, q: Pack, isShown: boolean): RenderElement {
  const { Box, Text } = glassUi(k)
  const isLit = q.isActive || isShown
  return (
    <Box key={`pack-${q.id}`} width="0%" flexGrow={1} flexDirection="column" justifyContent="space-between" borderStyle="round" paddingX="md" paddingY="sm" rowGap={0.8} borderColor={draw.flat(isShown ? 'violet' : q.isActive ? 'pink' : 'steel', isLit ? 0.6 : 0.2)} backgroundColor={draw.flat(isShown ? 'violet' : q.isActive ? 'pink' : 'steel', isLit ? 0.16 : 0.07)} {...clip(k)}>
      <Box flexDirection="column">
        <Box flexDirection="row" alignItems="center" columnGap={1}>
          <Box flexShrink={1} {...clip(k)}>
            <Text weight="semibold" wrap="truncate-end">
              {q.name}
            </Text>
          </Box>
          {q.isActive || q.isSuggested ? (
            <Text size="caption" {...(q.isActive ? { color: 'success' } : { dimColor: true })}>
              {q.isActive ? 'in use' : 'fits this run'}
            </Text>
          ) : null}
        </Box>
        <Text size="footnote" dimColor maxLines={3}>
          {q.tagline}
        </Text>
      </Box>
      <Box flexDirection="row" alignItems="center" justifyContent="space-between" columnGap={1}>
        {more(k, { key: `pack-look-${q.id}`, label: isShown ? 'Close' : 'What changes', onPress: () => k.actions.packPreview(isShown ? null : q.id) })}
        {q.isCustom ? more(k, { key: `pack-delete-${q.id}`, label: 'Delete', onPress: () => k.actions.packDelete(q.id) }) : null}
      </Box>
    </Box>
  )
}

export function glassPacks(kit: Kit, x: ExtensionsView | undefined): RenderElement {
  if (x === undefined) return loading(kit)
  const { Box } = glassUi(kit)
  const p = x.preview
  const grid = (k: Kit): RenderElement[] => {
    const perRow = k.columns >= 100 ? 4 : k.columns >= 50 ? 2 : 1
    const rows: (Pack | null)[][] = []
    for (let i = 0; i < x.packs.length; i += perRow) rows.push([...x.packs.slice(i, i + perRow), ...Array.from({ length: Math.max(0, i + perRow - x.packs.length) }, () => null)])
    return rows.map((r, i) => (
      <Box key={`packs-${i}`} flexDirection="row" alignItems="stretch" gap="xs">
        {r.map((q, n) => (q === null ? <Box key={`gap-${n}`} width="0%" flexGrow={1} borderStyle="round" borderColor={NONE} paddingX="md" paddingY={0} /> : tileOf({ ...k, columns: Math.floor(k.columns / perRow) - 3 }, q, p?.id === q.id)))}
      </Box>
    ))
  }
  const packs = (k: Kit) =>
    card(k, {
      key: 'packs',
      title: 'Capability packs',
      footer: ABOUT_PACKS,
      rows: r => [!x.can.tools ? note(r, `On this Claude Code a pack covers skills alone; servers and tools need ${x.since.tools} or newer.`, 'pack-partly', 'warn') : null, ...grid(r)],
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
            p.diff.length === 0 ? calm(r, 'pack-same', 'Nothing here would change') : buttons(r, [{ key: 'pack-apply', label: `Use ${p.name}`, isPrimary: true, onPress: () => r.actions.packApply(p.id) }], 'pack-apply-wrap'),
          ],
        })
  const save = (k: Kit) =>
    card(k, {
      key: 'pack-save',
      title: 'Your own pack',
      rows: r => {
        const { Input, Text } = glassUi(r)
        return [
          <Text dimColor wrap="wrap">
            Save what is hidden and kept now as a pack.
          </Text>,
          Input === undefined ? note(r, '/cr pack save <name>', 'pack-save-note') : <Input key="pack-name" value="" placeholder="a name" submitLabel="Save" onSubmit={text => r.actions.packSave(text)} />,
        ]
      },
    })
  return (
    <Box key="packs-page" flexDirection="column" gap="sm">
      {pendingCard(kit, x)}
      {packs(kit)}
      {p === null ? save(kit) : twoUp(kit, 'packs-cards', k => [preview(k)], k => [save(k)])}
    </Box>
  )
}
