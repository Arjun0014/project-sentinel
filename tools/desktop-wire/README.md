# Desktop wire (development only)

Not part of the plugin. A real Claude Code with the panel open, spoken to as Claude Desktop speaks to it, with no app, no model and
no account (the API is the stand-in of [tools/stub-api](../stub-api)). For faults that only Desktop's side of the panel shows.

- `wire.mjs`: attach as a desktop client that docks panes, open the panel, ask for a drawing, press, report a scroll.
- `scroll.mjs`: the app's scroller as a model, over those requests; counts each answer that would move the page back.
- `cards.mjs`: opens the panel at a card, as a chip or a command does, and says whether the page stands at it then.
- `app.mjs`: **the app's own pane**, its code and its styles, in a Chromium of the lab's own. The files are read out of the installed
  package while it runs and served to that page; nothing of the app is copied, changed or touched. It is the nearest one gets to the app
  without the app, whose own window no session can be given control of.
- `look.mjs`: a picture of the panel as `app.mjs` draws it, a run under way; with `--band` the status bar in its place above the prompt (Kit's
  moving module is the one thing the lab cannot load). `turns.mjs`: a real wheel over it in many ways, each move back
  told apart (set by the app's code, the page became shorter, neither).
- `gallery.mjs`: pictures of any page with the preview's made-up data (`tools/desktop-preview/preview.py` draws it first), by the app's own
  pane and whole, whatever their height; `--band` for the status bar's scenes. No Claude Code runs meanwhile.
- `pull.mjs`: **the wheel that pulled back**, with what made it do so: something in the window that measures the page when a control loses
  the focus. Every page's height with and without its pictures, then the wheel, the scrollbar and a deep link, hands off at the end. Exits
  with 1 when a page moved by itself. Given a plugin folder of before 17 December 2026 it fails on most pages.
- `tips.mjs`: the pointer on every help mark, icon and figure of every page at four places: is the whole label in view, is nothing over it,
  does the page stay put. `WIDTH`, `HEIGHT`, `ONLY=settings/behavior`.
- `barcards.mjs`: the pointer on each reading of the status bar, and off it, with the bar drawn again at set times around that, then each
  pressed: does its card open, go with the pointer, and stay while the pointer rests? Given 2.0 as it was before its release it finds some 30 faults.
- `bars.mjs`: the pointer on each bar of the run's contexts, on the preview's made-up run (`preview.py` draws it first).
- `places.mjs`: where the plugin works out that its controls stand (`ui/desk/measure.ts`) beside where the app puts them.
- `wheel.mjs` with `page.js`: the app's pane in a real Chromium (its scroller and its swap of the whole tree, written again from
  its bundle), turned with real wheel events (`chromium.mjs` starts it); reports every time the page went back while the wheel went on.

```bash
node tools/desktop-wire/scroll.mjs
node tools/desktop-wire/wheel.mjs      # CHROME, COLUMNS_, BODY
node tools/desktop-wire/cards.mjs      # exits with 1 when a card was missed
node tools/desktop-wire/look.mjs .build/dashboard.png 690 1400 dashboard --light
node tools/desktop-wire/turns.mjs plugins/project-sentinel 1.25 6
node tools/desktop-wire/pull.mjs
node tools/desktop-wire/tips.mjs
node tools/desktop-wire/barcards.mjs   # WIDTH, TIMES, ONLY=press
node tools/desktop-wire/bars.mjs .build/gal/bars
node --experimental-strip-types tools/desktop-wire/places.mjs 641,1400
```

They start `claude` from the path. The app runs an engine of its own, often another version: `CLAUDE_BIN` names it
(`%LOCALAPPDATA%/Claude-Data/<package>/claude-code/<version>/…/claude.exe`).

The requests and the app's logic are read from Claude Desktop 19.9903.1 and are not public API: they may change with any version.
`app.mjs` names the bundle's files and exports by their minified names: for a new version of the app they are to be found again
(`$O` is the pane, `NB` the status bar's place, `Iw` the pane's scroll and focus link, `iq` the list of panes). `page.js` leaves out what the app does with the focus. The app itself
has the last word: its window, its graphics card and a person's own mouse are in none of these.
