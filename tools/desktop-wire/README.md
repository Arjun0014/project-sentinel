# Desktop wire (development only)

Not part of the plugin. A real Claude Code with the panel open, spoken to as Claude Desktop speaks to it, with no app, no model and
no account (the API is the stand-in of [tools/stub-api](../stub-api)). For faults that only Desktop's side of the panel shows.

- `wire.mjs`: attach as a desktop client that docks panes, open the panel, ask for a drawing, press, report a scroll.
- `scroll.mjs`: the app's scroller as a model, over those requests; counts each answer that would move the page back.
- `wheel.mjs` with `page.js`: the app's pane in a real Chromium (its scroller and its swap of the whole tree, written again from
  its bundle), turned with real wheel events; reports every time the page went back while the wheel went on.

```bash
node tools/desktop-wire/scroll.mjs
node tools/desktop-wire/wheel.mjs      # CHROME, COLUMNS_, BODY
```

The requests and the app's logic are read from Claude Desktop 19.9903.1 and are not public API: they may change with any version.
`page.js` leaves out what the app does with the focus. The app itself has the last word.
