/**
 * Extensions: what Claude has access to, and what of it is used.
 */

import type { RenderElement } from 'claude-code'

import type { HistoryView } from '../../../types'
import * as fmt from '../../core/format'
import { barList } from '../charts'
import type { Kit } from '../kit'
import { card, emptyState, listItem, note } from '../primitives'
import { G } from '../theme'

export function extensionsPage(kit: Kit, hist: HistoryView | undefined): RenderElement {
  const { Box } = kit.ui
  if (hist === undefined) return note(kit, 'Loading…', 'extensions-loading')
  return (
    <Box flexDirection="column">
      {card(kit, {
        key: 'used',
        title: 'What Claude used',
        footer: 'Calls to MCP servers and skills, counted as they happen.',
        rows: k => (hist.extensions.length === 0 ? [emptyState(k, 'No server or skill used yet in this scope.', 'used-none')] : [barList(k, { key: 'used', bars: hist.extensions.map(x => ({ key: x.key, label: x.name, value: x.n, words: String(x.n) })) })]),
      })}
      {hist.costlyTools.length === 0
        ? null
        : card(kit, {
            key: 'costly',
            title: 'Costly to load late',
            rows: k => hist.costlyTools.map(t => listItem(k, { key: `costly-${t.name}`, glyph: G.warn, tone: 'warn', text: t.name, detail: `Loading it rebuilt the cache ${t.rebuilt} of ${fmt.plural(t.loads, 'time')}: a fresh context loads it early` })),
          })}
    </Box>
  )
}
