// The status bar's cards, in Claude Desktop's own place for it: does each open under the pointer, stay while the bar is drawn
// again under it, and go when the pointer goes, whenever that falls?
//
//   node tools/desktop-wire/barcards.mjs [plugin folder]      WIDTH, TIMES; exits with 1 when a card stays or is lost
//
// What made one stay (the owner's app, 17 December 2026): the app closes a card 150 ms after the pointer has left. Drawn again
// within them it finds the card open, and opens the one of the same number in the new drawing, with no pointer there to leave it.
// So the bar is drawn again here at set times around the pointer's leaving, with a change in it each time, as while Claude works.
// And a pressed reading keeps the focus, for which the app opens its card at every drawing too. Given a plugin folder of before
// 2.0's release it fails on most readings.

import { resolve } from 'node:path'

import { openApp } from './app.mjs'
import { open, sleep } from './wire.mjs'

const [plugin = 'plugins/project-sentinel'] = process.argv.slice(2)
const WIDTH = Number(process.env.WIDTH ?? 1000)
const TIMES = Number(process.env.TIMES ?? 3)
const ONLY = process.env.ONLY
const HEIGHT = 420
const folder = resolve('.build/wire')
const w = await open({ folder, plugin: resolve(plugin), script: [{ text: 'hello', usage: { cache_read_input_tokens: 0, cache_creation_input_tokens: 95_000 } }] })
const p = await openApp({ w, folder, width: WIDTH, height: HEIGHT, scale: 1.25, isBand: true })
let faults = 0
try {
  await sleep(1200)
  await w.attach()
  for (const line of ['/cr queue one thing for later', 'Testing reply']) await w.say(line)
  await p.load()
  await p.run(`
    window.cards = () => [...host.querySelectorAll('[data-hover-card]')]
    window.openCards = () => cards().filter(c => c.matches(':popover-open')).map(c => c.textContent.slice(0, 24))
    window.spots = () => cards().map(c => { const b = c.parentElement.closest('[data-hover-box="' + c.getAttribute('data-hover-card') + '"]').getBoundingClientRect(); return { name: c.textContent.slice(0, 12), x: b.x + b.width / 2, y: b.y + b.height / 2 } })
    window.frames = []
    window.record = ms => { frames.length = 0; const end = performance.now() + ms; const f = () => { frames.push(openCards().length); if (performance.now() < end) requestAnimationFrame(f) }; requestAnimationFrame(f) }; undefined`)
  const spots = JSON.parse(await p.run('JSON.stringify(spots())'))
  console.log(`${spots.length} readings with a card: ${spots.map(s => s.name).join(' | ')}`)
  const away = { x: 20, y: 40 }
  let n = 0
  const change = () => w.say(`/cr queue thing ${++n}`)
  for (const s of ONLY === 'press' ? [] : spots) {
    for (const before of [-60, 0, 30, 60, 90, 120, 200]) {
      for (let i = 0; i < TIMES; i++) {
        await p.move(away.x, away.y)
        await sleep(260)
        await p.move(s.x, s.y)
        await sleep(160)
        let opened = JSON.parse(await p.run('JSON.stringify(openCards())'))
        // Drawn again this very frame, it opens with the next one.
        if (opened.length === 0) { await sleep(60); opened = JSON.parse(await p.run('JSON.stringify(openCards())')) }
        if (opened.length !== 1) { faults += 1; console.log(`  FAULT ${s.name}: ${opened.length} cards open under the pointer (${opened.join(', ')})`) }
        const draws = await p.run('seen.draws')
        // The pointer leaves, and the bar is drawn again `before` ms after it (or before it).
        if (before < 0) { void change(); await sleep(-before); await p.move(away.x, away.y) } else { await p.move(away.x, away.y); await sleep(before); void change() }
        await sleep(700)
        const left = JSON.parse(await p.run('JSON.stringify(openCards())'))
        const drawn = (await p.run('seen.draws')) - draws
        if (left.length > 0) { faults += 1; console.log(`  FAULT ${s.name}: still open 0.7 s after the pointer left, drawn again ${before} ms after (${drawn} times): ${left.join(', ')}`); await p.move(s.x, s.y); await sleep(60) }
      }
    }
  }
  // A reading that was pressed keeps the focus, and the app opens a card for the focus too: with the pointer gone it has to go as well.
  for (const s of spots) {
    await p.move(away.x, away.y)
    await sleep(260)
    await p.clickAt(s.x, s.y)
    await sleep(250)
    await p.move(away.x, away.y)
    await sleep(400)
    const before = JSON.parse(await p.run('JSON.stringify(openCards())'))
    for (let i = 0; i < 3; i++) { void change(); await sleep(300) }
    await sleep(500)
    const left = JSON.parse(await p.run('JSON.stringify(openCards())'))
    const held = await p.run("host.activeElement?.dataset.pressKey ?? null")
    console.log(`  pressed ${s.name}: ${before.length} open once the pointer left, ${left.length} after three more drawings; the focus is on ${held}`)
    if (left.length > 0) { faults += 1; console.log(`  FAULT pressed ${s.name}: ${left.join(', ')}`) }
  }
  // The panel goes elsewhere, and closes, with whatever still has the focus: the card of the last one pressed must not come back for that.
  await w.say('/cr open settings')
  await w.say('/cr close')
  // The pointer at rest on a reading while the bar changes under it: how many frames go without the card.
  for (const s of spots) {
    await p.move(away.x, away.y)
    await sleep(300)
    await p.move(s.x, s.y)
    await sleep(200)
    const draws = await p.run('seen.draws')
    await p.run('record(1500); undefined')
    for (let i = 0; i < 4; i++) { void change(); await sleep(330) }
    await sleep(350)
    const f = JSON.parse(await p.run('JSON.stringify(frames)'))
    const drawn = (await p.run('seen.draws')) - draws
    const without = f.filter(x => x === 0).length
    const two = f.filter(x => x > 1).length
    console.log(`  at rest on ${s.name}: drawn ${drawn} times in ${f.length} frames, ${without} without the card, ${two} with two`)
    if (f.at(-1) !== 1 || two > 0) { faults += 1; console.log(`  FAULT ${s.name}: ${f.at(-1)} cards at the end`) }
  }
  if (p.events.length > 0) console.log('page errors:', p.events.slice(0, 3))
  console.log(`${faults} faults`)
} finally {
  p.close()
  await w.close()
  process.exit(faults === 0 ? 0 : 1)
}
