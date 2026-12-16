// Opens the panel at a card, as a chip of the status bar or a command does, and looks where the page stands then.
//
//   node tools/desktop-wire/cards.mjs [work folder] [plugin folder]
//
// Claude Desktop tells the engine where the panel's controls are and nothing else, so a scroll to a card's own key is refused
// there. Each line names the way in, and how far the card's head and its title are from the top of the view, in pixels.

import { resolve } from 'node:path'

import { openPage } from './chromium.mjs'
import { open, sleep } from './wire.mjs'

const folder = resolve(process.argv[2] ?? '.build/wire')
const w = await open({ folder, plugin: resolve(process.argv[3] ?? 'plugins/project-sentinel') })
const page = await openPage({ w, folder })
let missed = 0
try {
  await sleep(1200)
  await w.attach()
  await w.ask({ subtype: 'ui_panes', surface: 'desktop' })
  await w.say('/cr')
  // Enough on the page that its last card can come to the top.
  for (let i = 0; i < 6; i++) await w.say(`/cr queue item ${i}`)
  await w.say('/cr watch in 2h the build')
  await page.load()
  for (const [way, title] of [['/cr watchers', 'Watchers'], ['/cr decisions', 'Decisions'], ['/cr watchers', 'Watchers']]) {
    await page.press('tab-dashboard')
    await sleep(700)
    await page.run('log.set.length = 0; undefined')
    await w.say(way)
    await sleep(2600)
    // Its head: the nearest Box around the title that holds its sign. A card near the page's foot cannot come to the top.
    const at = await page.run(`(() => {
      const t = [...host.querySelectorAll('span')].find(s => s.textContent === ${JSON.stringify(title)})
      if (t === undefined) return null
      let head = t
      while (head.parentElement && head.querySelector(':scope > div > img') === null) head = head.parentElement
      const view = scroller.getBoundingClientRect()
      return { head: Math.round(head.getBoundingClientRect().top - view.top), title: Math.round(t.getBoundingClientRect().top - view.top), top: Math.round(scroller.scrollTop), end: scroller.scrollHeight - scroller.clientHeight, moves: log.set.length }
    })()`)
    const isThere = at !== null && at.title >= 0 && (Math.abs(at.head) <= 20 || at.top >= at.end - 1)
    if (!isThere) missed += 1
    console.log(`${way}: ${isThere ? 'at the card' : 'MISSED'} ${JSON.stringify(at)}`)
    await page.shot(`cards-${title.toLowerCase()}`)
  }
  if (page.events.length > 0) console.log('page errors:', page.events.slice(0, 3))
} finally {
  page.close()
  await w.close()
  process.exit(missed === 0 ? 0 : 1)
}
