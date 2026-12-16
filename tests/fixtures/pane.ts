import type { TabId } from '../../types'

/** The panel as a test drives it: its sections and views by name, as a person presses them. */
type Panel = { press: (target: { key: string }) => Promise<unknown> }
type Clock = { clock: { advance: (ms: number) => Promise<unknown> } }

/** Opens a section, and one of its views when named, and lets the panel publish what it needs. */
export async function go(ui: Panel, w: Clock, tab: TabId, view?: string): Promise<void> {
  await ui.press({ key: `tab-${tab}` })
  await w.clock.advance(300)
  if (view === undefined) return
  await ui.press({ key: `view:${view}` })
  await w.clock.advance(300)
}
