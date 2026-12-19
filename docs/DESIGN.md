# Design

Project Sentinel sits beside someone's work, all day. It has to be glanceable, quiet and obvious.
This page records the decisions behind the UI, so later changes keep it that way.

**There are two presentation systems over the same models** (the owner's decision of 16 December 2026). The *terminal's* is compact,
calm and drawn in characters; everything on this page is about it unless a paragraph says otherwise. *Claude Desktop's* is its own:
vibrant, layered glass with section colors and drawn figures ([Desktop: Sentinel Glass](#desktop-sentinel-glass)), drawn in one of five
finishes, Obsidian Glass by default ([Desktop: finishes](#desktop-finishes)). They share every model,
action, word helper and control key, never their drawing: a change of looks on one side does not touch the other.

## Principles

1. **Calm by default.** Show what is happening, not every switch. The status bar carries the run
   at a glance and states only while they matter; settings live in the panel. Color appears only
   when something needs a look, and always means the same thing: green verified, amber waiting for
   the person or worth a look, red a failure or a blocker, blue what is current or under way, gray
   the default, the inactive and the past. Never a rainbow: structure (card titles) is gray.
2. **Attention, then now, then controls, then history.** Each page leads with what needs the
   person, then what is happening, then its settings, then what already happened. A state that is
   simply how things begin ("not ready yet", "nothing yet") stays quiet.
3. **Plain words.** "Hands off at 70%", "Watching for early stops", "Memory 91%". No internal
   names, codes or all-caps labels in the UI. The same helpers (`app/views.ts`) give the status
   bar, the panel, the status line and `/cr status` one voice.
4. **One question per section, one home per setting.** Dashboard: what is Claude doing, and what
   needs me? Run: how far is it, and what is planned? Context: how full is it, what did the cache
   do, what did it cost? Agents: who else works? Runtime: what happened, what runs? Security: what
   may Claude do? Extensions: what has it access to? Settings: how does it work? Everywhere else
   links to a setting's home; it is never set in two places.
5. **Progressive disclosure.** A system is one switch; its finer settings appear only while it is
   on. A choice shows its value, and its options open in place, each with one line on what it means.
   On Desktop routine guidance is not on the page at all: it waits behind an information mark.
   Warnings, costs, errors and consequences are always in sight.
6. **Direct manipulation.** Every control takes one click or one Enter. There are no popups in the
   terminal: Claude Code's terminal Select cannot be picked or closed with the pointer, so choices
   open in place instead.
7. **Same models, a look for each surface.** A view's facts and actions are worked out once. The terminal, VS Code and
   the phones draw one tree natively; Desktop draws its own from the same facts.
8. **Counted, never guessed.** Progress is milestones done of the total Claude listed, cost is
   what Claude Code reports, a check passed when its command did. A fact that cannot be known (a
   background command's outcome, a diff no tool reported) says so in words. A figure derived from
   reported ones (the cache's expiry, its hit ratio, why it was rebuilt) is named as derived
   where it is shown. An agent is shown only from Claude Code's own evidence of it (its spawn,
   its agent list, its SubagentStart and SubagentStop hooks, its own calls), and what Claude Code
   does not report (a subagent's context usage, its cost, a percent complete) is not shown: the
   view says so. A context figure not yet proven to belong to this context is never acted on,
   and is drawn with `~` where it is shown.
9. **One long context, one main model, one stable cache.** A prompt cache belongs to one model:
   switching the main conversation's model re-sends its whole context uncached, and a long run
   lives on one large cache that Keep warm holds. So Project Sentinel never switches the main
   conversation's model: it is Claude Code's, chosen with `/model`. 1.8 removed the main-loop
   router for that reason (each of its switches rebuilt the cache Cache Guardian was keeping
   warm). A switch the person makes over a large warm cache is asked about first, however it was
   made. A model choice lives where it costs the main cache nothing: a subagent, which starts a
   fresh context of its own (the Agent Model Policy, off by default).
10. **Claude Code decides first.** Guardrails default to Claude Code's own permissions:
   *Default* means Project Sentinel does not override the action, and Claude Code's permission
   mode and rules decide; it never means "allow everything". A stricter choice (Ask, Deny, the
   Guarded profile) is the person's, said as what Project Sentinel adds on top, in plain text: a
   choice, not a problem, so never amber.

## Desktop: Sentinel Glass

Used on Claude Desktop from Claude Code 2.1.337 (`caps.card`). An older engine refuses a whole drawing for one prop it does not know, so
below that version, in VS Code and on the phones the panel keeps the plain native look described further down. Every page of
the panel, the status bar and the minimized panel are drawn in it since 17 December (the owner's words and the state are in
[DESKTOP-REDESIGN.md](dev/DESKTOP-REDESIGN.md)).

A page is written once where it can be: `Kit.glass` carries the shared parts (`ui/desk/shared.tsx`), and each part of
`ui/primitives.tsx` and `ui/charts.tsx` hands itself over when it is there. A page with a layout of its own has it in `ui/desk/`,
from the facts, words and actions its plain page exports. `ui/desk/lead.tsx` draws the card that leads a page, its section's sign
in lines of light, and a path of stops; `ui/desk/cards.ts` gives each card its sign and hue by its key.

**Rules**

1. **Color says where you are.** Each section has one hue (Dashboard violet, Run coral, Context sky, Agents purple, Runtime amber,
   Security mint, Extensions pink, Settings steel): its icon, the light on the ground, the tint of its glass. State keeps its own words and
   marks: green, amber and red are never the only sign of anything.
2. **Glass is light, not gray.** A surface is a tinted, see-through fill over a lit ground, a brighter edge at the top left, and a glow
   in its hue. No gray box with a gray line around it.
3. **One loud thing.** A page has at most one primary (coral) button: what one would most likely do next. The others are quiet glass.
4. **Figures are drawn.** A share of something is a dial or a bar with its limit marked, its number large and its unit small.
5. **A page is full or it is short, never half empty.** Wide: the run across the top, then tiles, then columns of equal height. Narrow: the
   same order in one column. A card with nothing in it says so in a line and stays small.
6. **Guidance waits.** A routine explanation sits behind an information mark: it shows while the pointer rests on it, and a press (or Enter)
   opens it in place, for the keyboard, touch and screen readers. What costs tokens, refuses, deletes or went wrong is never behind one.
7. **The person's appearance is theirs.** Nothing sets the session's theme (`$.theme.set` changes the whole app and stands alone). The panel
   draws its own ground, and follows the theme in force: see the ink below.
8. **Still unless it lives.** The only motion is a pulse on what is under way, gone with *Reduce motion* and when nothing runs.

**How it is drawn** (`ui/desk/`; read from the app's renderer, measured in Chrome)

- *The layer.* A `Box` has no gradient and one radius, so glass is an `Svg`. An absolute `Box` on all four edges, a row that stretches its
  children, holds an `Svg` wider than any pane (`width={4096}`): the app limits an image to its box's width and the row stretches its
  height, so the drawing fills the card exactly, whatever its size. The drawing has no `viewBox`: its units are pixels, its shapes are in
  percent, and what belongs at the right edge sits in a nested `<svg x="100%">`.
- *Above the layer.* In CSS an absolute box paints over what is not positioned, wherever it comes in the tree. The app positions a `Box`
  that has an absolute child, so the content beside a layer holds an empty one (`raised`).
- *The ink.* The app gives each `Svg` the text's color. Every color is worked out from it (`oklch(from currentColor …)`): the same drawing is
  night glass under light text and frosted glass under dark text. Text keeps theme keys. Nothing asks which theme is on.
- *Quiet faces* (a button that is not the loud one, a pill, a hairline) need no layer: a `Box` with a see-through fill and border
  (`face`, `flat`).
- *Pressable things* are a plain `Button` around a `Box`, so the drawing is ours and the focus ring, the keyboard and the press are the app's.
  Such a `Button` may hold nothing absolute: its layer is beside it, under it.
- *Hover labels* go where they can be read (`desk/tips.tsx`): over their mark while there is room between it and the top of what is in
  view, else under it; 8 pixels inside both sides, 12 clear of the window's top and foot, never past the page's end, which would make the
  page longer. With room on neither side: the roomier one, as wide as the panel, cut to whole lines; a press on the mark opens the whole
  text in the page. What comes later in the tree paints over what came before, so a label beside its mark is covered by the next card it
  reaches, below it or at its side: all of them lie in one layer drawn after the page, each opened with its mark by a hover group
  (`hover.scope`; the mark's own `hover` must change something, a see-through ground, or the app leaves it out of the group). A label is
  made with `hang`, never by hand; one for a thing with facts of its own has a line of title over them. The app tells a plugin which lines are in view but not where a control stands, so that is worked out
  from the drawing (`desk/measure.ts`, flexbox as the app sets it): within 4 pixels of the app's own pane on every page from 640 pixels on, one line of text at 380.
- *A chart whose parts speak* is one picture under as many places as it has parts, each a keyed `Box` in the flow that lights up under the
  pointer and opens its own label (`desk/contexts.tsx`): the run's contexts, at the Dashboard's end and at the head of Run → Handoffs. The
  label is hung on the bar's own head, not on its place, so it stands beside what it tells about. Where nothing hovers (the terminal, VS
  Code, a phone) the same facts are lines under the chart.
- *A picture's place keeps its size.* At each redraw the app takes the pictures out of the page on show to use them in the next one, and
  something in its window may measure the page in that moment. Were it shorter without them, the browser would set the scroll back to that
  shorter page's end: the wheel that pulled back. So a picture in the flow sits alone in a `Box` with its size as `minWidth` and
  `minHeight` (`art`, `span`); a layer, which is out of the flow, needs none. A test holds every page to it.
- *Wide fields.* The app draws a one-line field as wide as a browser's default, whatever its place; one of two lines or more takes the whole row.
- *Few pictures.* The app asks for the page again at each row scrolled, and then reads every picture in it anew, whatever its size. So icons
  that stand together are one drawing under their buttons (`strip`, `sectionIcons`), and what a `Box` can draw is no picture: a state's
  light, a hover label (`TIP`, the app's own raised surface), a hairline. A source is kept short too (a card's under 1 KB). A test holds
  both pages under 50. Measured in the app's own pane on 17 December: a redraw of Operations takes about 45 ms, 60 before this rule, 12 in
  the plain look.
- *A button that is its icon alone* holds something to show, a see-through dot: where a `Button` holds nothing, or white space, its label is
  shown instead.

**The status bar** (`ui/desk/bar.tsx`, its drawings in `gauges.ts`)

- *The ground.* The app sets the bar on a gray card of its own, with 10 pixels above and below and 8 at the sides. The glass goes that far
  out, so the card is the glass. Its hue is what the run does (`STATE_HUE`); red, which may stand for hours, is a glow at the sign.
- *The readings*, each a shape of its own: the work a bar of its milestones, the context its dial with the handoff point in coral, the
  cache a ring that runs out, the machine two levels, the plan's use a ring with its window's name in it. The same cells, words, keys
  and places as the plain bar's (`hudCells`, `CELL_PLACE`). Narrow (under 62 columns) the work has a row of its own.
- *The rest is on a card.* In this one place the app lifts what a hover shows above everything, opens it for the keyboard too, and gives
  it a ground of its own. So each reading has such a card (a hidden absolute `Box` beside its button, never in it) and the bar stays short.
- *A card goes when the pointer goes*, which takes two rules of ours (`tools/desktop-wire/barcards.mjs` holds them). The app closes a card
  150 ms after the pointer left, and at each new drawing opens again what it finds open: the card of the keyed `Box` with the same number,
  counted from the top of the drawing, whoever's that is now. Drawn again within those 150 ms, a card stood open with no pointer to leave it.
  So a drawing that differs from the one before starts with a few empty keyed Boxes (`CardNumbers`) and no card has a number one had in the
  last three; the app then asks where the pointer is. Under a pointer at rest the card is away for one frame at most. And a reading that was
  pressed keeps the focus, for which the app opens the card too, at every drawing, handing the focus on to the button of the same key: so a
  press gives the button another key (`readingKey`). The one place where a control does not keep its key.
- *What needs the person* stands over it in its tone, its words whole at every width, its first way on the one loud button. The panel's
  own button is coral glass: there to be found, not to compete.
- *Twelve lines.* The app shows no more and scrolls the rest, so the bar leaves out Kit, then its last line, then the agents, then the
  readings; never the headline or what needs the person.
- *Few and short drawings, one that moves.* At most ten pictures, none over 4 KB, and shares drawn to the hundredth, so a token more is
  no new picture. Only the sign of what is under way breathes. Measured in the lab: a redraw takes 16 ms of the page's time, 11 in the
  plain look.
- *Another plugin's bar.* Claude Code puts the bars together, each a part of its own, with 12 pixels between two; the glass ends inside them.

**The minimized panel** is a glance in the same glass: what needs the person, what the run does, the context's dial, the work's bar. It
holds no control, for a click may not reach it. Claude Desktop 19.9903 does not ask for it yet.

### Desktop: finishes

Since 2.1, Settings → Display → *Theme* (`ui.desktopTheme`) sets the finish Desktop's own look is drawn in. **Obsidian Glass** is the
default since 2.1.1 (the owner's call); **Sentinel Glass**, all of the above, was the default to 2.1.0 and is offered second. The four
besides it follow the owner's studies of December 2026: **Obsidian Glass** (smoked black glass,
copper light, a coral action), **Frosted Glass** (light pearl glass on a cyan and lilac ground, dark ink, an indigo action),
**Graphite** (matte charcoal, crisp hairlines, neutral controls, a coral action) and **Dark Frosted Glass** (clear navy glass, teal and
violet light, edge highlights, an ice-blue action), at the study's default of transparency 62 and reflections 86.

- *Colors and light only.* Every finish draws the same tree (but its pickers, below): the same words, controls and keys, places and sizes, icons, wave, dials,
  charts, hover labels, pulse and Kit. A test draws every page at two widths and the status bar at three in all five finishes and
  compares them with their colors taken out.
- *Resolved at one boundary.* `register.tsx kitOf`, where each drawing of Desktop's own look begins, sets the finish
  (`ui/desk/finish.ts`) and wraps the element table (`finishUi`, `ui/desk/elements.ts`): a text's theme key or `dimColor` becomes the
  finish's ink or hue, a text that names no color takes its ink (inside a text with a color, that color, as before), a hover label's
  raised ground is the finish's own. `ui/desk/ink.ts` makes each drawing's colors from the finish's palette instead of
  `currentColor`, and keeps each finish's drawings apart (`once`). Under Sentinel Glass the table and the drawings are the ones it
  always had, byte for byte (tested). Nothing else asks which finish is on.
- *Fixed palettes.* Sentinel Glass follows the session's theme through `currentColor`. The four others set their text as well, so each
  reads the same under the app's light and dark theme: words keep 4.5:1 and secondary text 3:1 on the finish's own glass (tested).
- *One light.* Where Sentinel Glass says where you are in a section's or a card's own hue, another finish has one light, as the
  studies draw it: the place one is at and the page's own parts (its links, the chosen view, switches, charts, the card that leads it)
  take the finish's accent, the rest of the navigation a quiet neutral, a card's sign a neutral tile (`chrome`, `shell.tsx`, `card`,
  `lead`). State keeps its colors and its words: a hue given for a state, a card whose sign is an alert, a lead in amber or red (a
  trace of it on the glass). What is on or under way, violet in Sentinel Glass, is the studies' blue.
- *Approximations.* The studies blur what lies under the glass (`backdrop-filter`); an image cannot, so the glass is a see-through
  fill over the finish's own drawn ground, with SVG gradients, alpha, a brighter top rim and, in Dark Frosted Glass, a directional
  edge light. The app's text fields, its focus ring and Code blocks keep the app's own look; the pane's own edges around the page
  and its scroll bar are the app's.
- *Pickers in the finish's glass.* The app draws its picker in its own theme whatever the finish, and takes no color from a
  plugin: a dark pill on Frosted Glass under its dark theme, a gray one on smoked glass. Under the four finishes a picker is drawn
  here instead (`parts.tsx finishPicker`, through `primitives.picker` and `choice`): what is chosen and a chevron on the finish's
  quiet face, the app's height, the same key; a press opens the options under the row in a sunken well, the chosen one marked,
  and a pick or a second press closes them, as the terminal's picker does. Sentinel Glass keeps the app's own popup.
- *Text fields stay readable.* There is no other way to type, so a field stays the app's: its words in the app's color on a faint
  tint that lets what is under it through. Under the four finishes each stands in a Box of its own (`groundOf`) holding one drawing
  (`ink.ts controlGround`), the one drawing of those finishes that works its colors out from the app's words (`currentColor`), as
  Sentinel Glass does. Under the app theme the finish was made for it draws nothing (`Palette.field`, opacity 0): the field stands
  on the glass as under Sentinel Glass. Under the other, a near solid rounded well in the finish's hue, its words at 4.5:1 and more
  (tested), reaching 3 pixels past the field and its button (`CONTROL_OUTSET`) so that button stands inside it; a field of one line
  is as wide as itself and its button, never stretched to the column's edge. No border, so nothing moves: the one thing a finish
  adds to the tree; the tests compare pages without it. To 2.1.0 every native control stood on a flat square of the app's own
  surface, a gray box on the glass. In the same way the status bar's reading cards, which the app lifts onto a ground of its own in
  its theme, keep the app's own text colors (`hostUi`).
- *Outside every profile and request.* Like the rest of Display it is no part of a profile, adds nothing to the system prompt, sends
  no note to Claude and leaves the cache alone. A change redraws at once and is kept with the other settings. An absent or unknown
  value is Obsidian Glass; settings saved by 2.1.0 holding Sentinel Glass, then the default whether chosen or not, move to it once
  (`core/migrations.ts`), unannounced, for it changes colors only. Only Desktop's own look offers it: the terminal, VS Code, the
  phones, an older engine's Desktop and the transcript's rows (Focus) keep theirs.
- *Four Desktop labels* changed with it: Runtime's *Activity log* (was *What happened*), Security's *Priority findings* (*The
  gravest*) and *Detection rules* (*What happens when it finds one*), and a security kind's *Notify* (*Tell me*). The terminal, the
  commands and every stored value keep their words.

## Hierarchy and rhythm

| Level | Terminal | Use |
| --- | --- | --- |
| Title | bold | the panel's name |
| Card title | bold small caps, gray | `NETWORK`, `HANDOFF`: structure, never a color |
| Value | default color | what a row says or is set to |
| Secondary | dim | details, footnotes, units |
| Brand | Claude orange | the brand mark, the Control Room button, the context meter's handoff point, the Quest log |
| Section accent | one theme key per section (`ui/theme.ts` `ACCENT`) | the current tab's underline and, inside a section with several views, the breadcrumb's section name and the current view's brackets; nothing else |
| Status | green verified, amber waiting for you / worth a look, red failure / blocker, blue current / under way | only state; gray for the rest |

A page is a stack of cards. A card is a small-caps title (with an optional aside or *Open ›* link),
a rounded box of rows, and at most a short footnote under it. Rows that need a group's name get a
card of their own (Guardrails' Project, Network, Git, External and Safety), never a heading inside
a box: on Desktop a heading among rows reads as one more row. What a run of such cards shares (an
action, a footnote) follows the last of them (`footnote`). A row reads like a settings list:
the label, with a one-line dim description under it, on the left; the control on the right edge,
at every width. A wide control (a segmented choice) moves under the label when it would take over
half the row, or when the label or description would no longer fit beside it, so text never wraps
into a narrow column. Switches, steppers and pickers always stay on the right. On Desktop rows are
spaced so native buttons never touch.

A row never repeats its card's title. The title names the system ("FRONTIER MAX"); the first row
says what it does ("Hold Claude to senior-engineer standards") and holds its switch. A card with
nothing in it yet (only an empty-state line: "Claude has not changed any files yet.") draws the
line alone, aligned with a box's inside, not a box around one line. Live readings are not rows: they are
fields, a dim label in a fixed column and the reading after it, so a block of them reads as one
calm table (Run → Mission).

In the terminal an action row (`[ Hand off now ]`) keeps a blank line above it, so it never sits
flush under text. A page is at most 80 columns wide: in a wider frame (the frame above the prompt
in a wide terminal, a Desktop pane at full size) it is centred, because a label and its control
drift apart past that. The frame above the prompt is short, so its tabs sit right under the
title.

Desktop lays the tree out in CSS (read from the app's own renderer): a `Box` is a flex box whose
widths, column gaps and horizontal spacing are `ch` and whose heights are `lh`, while row gaps and
vertical spacing count half lines; a `Text` wraps unless it truncates. A row box that sets no
alignment centers its texts, buttons and images on the row, so a mark beside a block of two lines
sits between them: a mark that belongs to the first line aligns its row to the top and is drawn
one line tall (`stateLine`). Its picker is the app's own, as wide as the value it shows, with no
width to set: pickers in a column line up on the right, as pop-up menus do in a settings list.

On Desktop a line that cuts short (a tool call, a file name, a card's aside) sits in a box allowed
to narrow below its text (`clip`). A browser keeps a flex item at least as wide as its content, so
without it the line pushes past its card instead of ending in an ellipsis. Native controls are
wider than their labels: a text field moves under its label sooner than the terminal's does.

Desktop draws a text in a monospace face, as if it were a table or a diagram, when its strings
hold box-drawing characters (U+2500 to U+259F), a rule such as `---`, two or more runs of two
spaces, or any run of three. So on Desktop the parts of one line are never set apart with
padding: `spaced()` joins them with three spaces in the terminal and ` · ` elsewhere, and layout
gaps come from boxes (`columnGap`), never from blanks inside a text. A test walks every page and
the status bar on the `desktop` surface and fails on any text that would trip the rule.

Section accents (`ACCENT` in `ui/theme.ts`) mark where you are (the section column, the view row) and
nothing else. Card titles are structure and stay gray.

**Two levels of navigation never look alike** (`ui/nav.ts` is the one list of sections and views).
The first is the eight sections: from 100 columns a column beside the page, with an icon on Desktop;
below that one row of names when all fit, else equal cells in rows of four (three under 44 columns),
so nothing moves as the panel narrows. The current one is the page's one primary button on Desktop and
a filled chip in the terminal; what waits in a section is counted beside its name. The second is
`subNav`, the section's views on one line after its name in its accent: the current one bracketed in
the terminal, a gray button on Desktop. Neither is ever drawn with a setting's marks (`● A  ○ B`).

**Two columns of cards** (`twoUp`) from 98 columns of page: each card is built for the width it gets.
Narrower, they stack in an order given for that, the most telling first.

**The panel stays still while nothing it shows changes.** A page names the models it draws from
(`needs` in `ui/nav.ts`), and the panel's models carry no running clock (`app/panelViews.ts`): times
are cut to the minute, the machine's load comes a few times a minute, and only Runtime → Machine reads
it live. Until 2.0 every section was drawn again at each reading of the machine, every two seconds.

**Charts** (`ui/charts.tsx`) have one scale each, and their figures in words beside them. Three hues
tell kinds apart (`SERIES`), because no fourth stays apart from them for every kind of color vision;
amber and red mean what they mean everywhere else. A day nobody recorded is left empty and said to be.

## Components (`hooks/ui/primitives.tsx`)

| Component | Terminal | Desktop / VS Code | Mobile |
| --- | --- | --- | --- |
| `switchControl` | `● On` / `○ Off` | native button, primary when on | native button |
| `segmented` | `● Standard  ○ Strict` | native buttons, the chosen one primary | native buttons |
| `picker` | `Ask ▾`, options open in place with hints | native popup (Select), as wide as its value | options open in place |
| `stepper` | `−  70%  +` | native − and + buttons | native buttons |
| `link` | `No limit ›`, goes to the section that owns it | native button | native button |
| `meterBar` | thin line `━━━━──┃──` with the threshold tick | SVG bar | SVG bar |
| `spark` | `▁▂▄▆█` | SVG area chart with a dashed ceiling | SVG |
| `subNav` | `Run ›  [ Mission ]   Operations   Handoffs` on one line, the current view bracketed in the section's accent, the others dim | the same line, the current view a gray button, the others plain names | same as Desktop |
| `navBar` | the section names, the current one a filled chip; equal cells in rows of four where one row is too narrow | plain names, the current one a primary button; the same cells | same as Desktop |
| `sideNav` | the sections in a column beside a wide page, the current one filled with its accent at the edge | the same, each with its icon | same |
| `twoUp`, `metrics` | cards in two columns where there is room; figures side by side, as many to a row as fit | the same; a figure a size larger where Claude Code draws sizes | same |
| `dayChart`, `growthChart`, `barList` | block glyphs in rows | SVG | SVG |
| `workTrack` | a track of milestones, one stop each: `●` done (blue), `◉` the one under way (bold), `○` to come, joined by `─`; scaled past its width, with `4 of 7` beside it. A track of stops, never a filling bar, so it cannot be read as the context meter | SVG circles on a line, the current one pulsing unless *Reduce motion* is on | SVG |
| `cacheClock` | the prompt cache's state as a status line: a dot emptying as its time runs out (`●` `◕` `◑` `◔` `○`) in blue, and its words beside it | the same glyph, as Context's own status reads (a drawn clock face read as a selected radio button there) | same |
| `stateLine` | what the run is doing with its state's mark (the status bar's glyph), wrapping, a dim detail line under it | the status bar's 16-pixel icon, set on the first line | same as Desktop |
| `footnote` | what a run of cards shares, after the last of them: its actions, then a dim note | same, native buttons | same |
| `callout` | rounded border in the status color, title, line, actions | same, drawn natively | same |
| `gauge` | label and %, line meter with ceiling tick, sparkline | label and %, SVG bar | SVG bar |
| `steps` | numbered lines in the accent | same | same |
| `field` | dim label in a 10-cell column, the reading after it | same | same |
| `listItem` | glyph, text, a note at the right edge, and an optional dim second line (why it failed, which command ran) | same | same |
| `timelineStrip` | the turn across the row: `▅` per cell in the color of the kind of work (read, edit, run, check, web, agent), red where a call failed, `▁` where Claude was thinking | SVG strip | SVG strip |
| `legend` | a colored `■` and a dim word per kind, set apart by gaps | a square drawn in the exact color the strip uses (a theme key and an SVG fill are two palettes there) | same as Desktop |
| `columns` | one pair of block glyphs per value (a run's sessions, each its peak context), amber past the handoff line, the current one bright | SVG columns with a dashed handoff line | SVG |
| `diffSquares` | five squares per file, green for lines added and red for removed, dim for the rest | rounded SVG squares | SVG |
| `dots` | one `●` per run of a check, oldest first, in its outcome's color | same | same |
| `levelBadge` | `★ Level 3` | an SVG ring of the way to the next level, and the level | SVG |
| `apart` | a row set a blank line apart from the readings above it, so a switch never sits flush under a meter's figures | no gap (native rows are spaced already) | same as Desktop |
| `card`, `row`, `pair`, `note`, `textRuns`, `spaced` | layout | layout | layout |

The status bar draws its graphics from the same theme (`ui/theme.ts`): `meterCells` and
`svgContextMeter` for Context, `scaleTrack`, `STOP_LOOK` and `svgWorkTrack` for Work, `clockGlyph`
and `svgClock` for Cache, `STATE_MARK` and `svgStateIcon` for the headline's mark.

Every control has a stable `key`. A picker's options are keyed `<picker>:<value>`, a stepper's
buttons `<stepper>-dec` and `<stepper>-inc`. Tests press those keys on every surface.

## The status bar

A mission HUD: one line says what is happening, the line under it carries the run's instruments.

In the terminal (150 columns):

```
◎ Linting · step 3 of 4                               ▲ Cache rebuilt 446k    ▲ RAM 83%    ◆ Control Room
  WORK ●━●━◎─○ 2/4    CONTEXT ▇▇▇▇▇▇▇▇▇▇▇▇▇▇▇▇▇▇█▇▇▇▇▇ 47% · hands off 80%    5H ▂▂▂▂▂▂ 63% · 2h14m
```

On Desktop:

```
(▸) Running tests · step 3 of 10                                           ✗ Lint failing   [ ◆ Control Room ]
Work                       Context · hands off at 70%    Cache              Machine                   5-hour usage
●━●━◉─○─○─○  2 of 10       ▬▬▬▬▬▬▬▬▬┃▬▬▬  24%             ◔ warm · 345k      CPU ▮ 34%  RAM ▮ 85%      ▂▂▂ 63% · 2h14m
```

**Its height** is the size the person chose (one line, the two above, or a third line with what comes next, the checks and, in
the terminal, the machine) and does not change by itself. Claude Code gives the bar a number of rows (`maxRows`: three beside a
floating panel in a terminal of 46) and scrolls a taller one, so in the terminal the bar leaves out, in this order, Kit, the top
edge, the third line, the agents and the readings; never the headline or what needs the person. A detail that would be cut to a few
letters is left out whole.

**The headline** says what the run is doing in words a person would use, with a mark for its
state (`app/headline.ts`), so it never says one thing while another is true:

| State | Mark | Says |
| --- | --- | --- |
| working | `▸` blue | the milestone under way in Claude's words (`Rewriting the scheduler · step 3 of 8`), else the call running; a call past 20 seconds adds its time |
| thinking | `◌` dim | `Thinking`: a turn runs and no call does |
| validating | `◎` blue | a check running (`Running tests`), or a milestone being verified |
| handoff | `↻` blue | Autopilot's step: writing the notes, waiting for background work, starting fresh, resuming |
| waiting for a result | `◷` blue | a background job, a scheduled wake-up, a milestone marked *waiting*: `Waiting for the test run · 2 more running`, `Waiting to check back · wakes at 06:12` |
| blocked | `⊘` red | `Blocked:` what only the person can give |
| waiting for you | `◆` amber | Claude asked something, a handoff waits to start fresh, a call set to *Ask* waits for your answer (`Waiting for you to approve: git push`, the command beside it), a decision Claude left blocks the run (`Needs you · 1 decision`, its question beside it), or a watcher waits for you (`Watcher due: S-002 result`, why beside it) |
| sleeping | `◷` blue, a crescent on Desktop | a watcher parks the run: `Sleeping until 14:00 · S-002 result`, with `cache held warm`, `fresh wake · no keep-alive` or `Smart decides at the wake` beside it |
| done, complete | `✓` green | what the last turn did in counted words; `All 6 milestones done` |
| failing | `✗` red | the same, after a turn that left a check failing; the words stay plain, the mark and a chip carry the color |
| ready | `○` dim | before the first turn: the run's objective as Claude stated it, else `Ready` |

The milestone under way is the one in progress; one being verified counts only when nothing is in
progress.

**On the right, only what needs a look**, as chips, the most pressing first: a failing check by
name (`✗ Lint failing`, red; not counted again as an issue), calls that need a look
(`▲ 2 issues`), the guard keeping Claude going, a busy machine in the terminal (`▲ RAM 92%`, amber
near a ceiling, red at it; Desktop has its Machine cell instead), a costly cache rebuild of the last
five minutes (`▲ Cache rebuilt 446k`, opening Context → Cache, until the rebuild's own incident chip says it),
running agents, the Quest log's level. The orchestration layer adds four, each only while it has something to say, each a control
that opens what it is about: Operations at its own card, the agents, an incident's evidence, Runtime: its mark in its tone, then its words as the button's label (Claude
Code 2.1.289 takes a button's label only; a button with styled text inside is refused there, and the
whole status bar with it). `▲ Review 2` (an amber mark: decisions waiting for the person; when one
blocks the run the headline says it instead), the run budget near or at a limit, `◷ Watcher 1h 42m`
(a watcher armed while the run is not asleep: Claude works, or the person does), and `● Queued 3`
(queued work due when the turn ends, shown only while Claude works). There is no constant count:
an empty queue, no watcher and no budget draw nothing. Then the **Control Room** button: in the
terminal a filled chip in the theme's quiet gray, brand orange while the panel is open; on
Desktop the native primary button, the panel open or closed (the secondary one, gray on the bar's
gray, read as a tag rather than a button). Desktop's glass draws it in coral, brighter while the panel is open.

**The instruments**, each its own shape so they cannot be confused:

- **Work** is a track of milestones with `done/total`: `●` done, `◉` under way, `◎` being
  verified, `◌` waiting or blocked (amber), `○` to come. It carries across handoffs, so it keeps
  climbing while Context saws up and down.
- **Context** is a solid bar: cells filled in its tone (green, amber near the handoff point, red
  past it) over a track in the theme's quietest gray, and the handoff point as a full-height orange
  cell that stands a little proud of the bar. Then the percentage, and Autopilot's point or the
  step under way (`· hands off 80%`, `· Writing the handoff`). The percentage is this context's
  own: after a handoff or a `/clear` it reads `—` until a request made in the fresh context is
  answered, never the old context's figure (1.8); after a plugin reload a figure not yet proven
  for this context is drawn with `~` (`~47%`), and Autopilot does not act on it.
- **Cache** is a clock face emptying as the prompt cache's lifetime runs out (`◕ 42m left`): what
  the cache is, warm or cold, and nothing else. In the terminal it shows only while it can matter,
  when you are away; while Claude works, its requests keep the cache warm. On Desktop it keeps its
  cell: `warm` while Claude works (with what it holds where there is room, `warm · 345k`), the time
  left while you are away, `—` before anything is cached. While a turn runs it never reads
  `lapsed?`: Claude Code's own requests keep it warm. A rebuild is an event, not a state: the top
  line's chip says it (to 2.1.0 the reading itself said `rebuilt 446k` for five minutes, in place of
  warm or cold), and the reading's card adds a line on it.
- **Machine** (Desktop) is CPU and memory as two slim level bars with their percentages
  (`CPU ▮ 34%  RAM ▮ 85%`), amber near a ceiling and red at it; in a narrower band the caption reads
  `CPU · RAM` and the labels go, and in a compact one the bars go too.
- **5H** is the plan's five-hour window on the right edge, as Claude Code reports it
  (`$.session.usage().rateLimits`, and `session.measure` when a window moves a point): a thin bar
  (`▂`, the used part blue, amber from 80%; on Desktop a 4-pixel bar), the percentage and the time to
  the window's reset (`5H ▂▂▂▂▂▂ 63% · 2h14m`), redrawn once a minute only while it counts down. Thin,
  so it never reads as the context meter, the work track or the cache's clock. `5H —` before the
  first reading; `5H reset · new window` once the reset time passes (or the window leaves the list)
  until a response reads the new window, never the old number; `5H limit · 1h30m` in red at 100% or
  when Claude Code ends a request on the rate limit, the one reading that never drops for room.
  Nothing in the terminal on an account with no five-hour window (Desktop: `Plan usage —`). It
  replaced the run's cost there (1.7.0): the cost is a history figure, kept in Overview, Context →
  Run and the Run Budget; the five-hour window is what decides whether the person can keep working.
- **Watcher**, only while a watcher parks the run: `WATCHER ◷ 1h 42m`, the time to its wake (the
  headline says until when, and why). On Desktop it takes the Machine cell's place, a crescent and
  `1h 42m · 14:00`: nothing runs, so the machine is not the story.

Settings (a profile, the threshold) are never shown. What needs the person takes a line of its own
above, one at a time, the most pressing first, with its buttons: a handoff (**Hand off now** and
**Later**, or **Start fresh**), the machine at its limit, a watcher that waits for the person
(**Check now**, **Start fresh** when that is safe, **In 30m**, **Dismiss**), a message the Cold
Resume Guard kept (**Put back**, **Send now**, **Discard**), the run budget holding automation
(**Continue anyway**, **Budget ›**), the Watcher Scout's suggestion (**Create watcher**, **Change
time**, **Ignore**), a written handoff waiting for background work (**Hand off now**, **Stop & hand
off**, **Keep waiting** near its end or once stalled, **Call off**), a handoff the supervisor found
stuck (what holds it, and what fits), a handoff loop the breaker stopped (*Handoff loop
prevented*: **Recheck**, **Continue here**, **Start fresh**, **Pause Autopilot**), a context window
that changed under a model switch (*Model window changed unexpectedly*: **Use Claude Code's
limit**, **Switch back**, **Pause Autopilot**). None of them while a turn runs, except the handoff's.

**The agent band**, above all of it and only while subagents run: one line per agent (its name,
its model, what it is doing in a few words, its own plan's count when it keeps one, for how long:
`researcher · Sonnet · reading docs · plan 2/4 · 3m`), up to three; past
three, one line counting them by what they do (`5 agents · 2 reading · 2 editing · 1 checking`).
Each line is a control that opens the Agents section. It is gone the moment no agent runs.

**Quiet grays are theme colors, not dim text.** Terminals draw dim text very differently (one
draws it as plain gray), and a dim block reads as a slab. The empty part of a graphic and the
HUD's top edge use the theme's `subtle` gray, which every terminal draws as the same quiet color.

**Width decides the detail in the terminal.** The instruments take the richest tier that shows
every reading: names (`WORK`, `CONTEXT`, `CACHE`; `5H` names itself at every width) from 72 columns, so they do not come and go as
readings appear, the meter from 24 cells down to 6, the track from 16 stops down to 5 (scaled,
the count beside it exact), the notes only with room. Only then does the least important reading
drop. Docked beside the panel (about 80 columns) the whole line still fits.

**On Desktop the surface lays the row out, not counted cells.** Each reading is a column weighted
by what it holds (Work and Context 3, Cache and Machine 2, on a zero basis, so a column never
drifts as its value changes): a quiet caption over its graphic and value, the caption starting where
its reading starts. The five-hour reading takes what it needs at the right edge (its caption is not
pushed to the end: flush right, it sat apart from its wider reading, seen in the app). The five readings always keep their cells, a dim word standing in for
one with nothing yet (`No milestones yet`, `—`): a row that dropped them collapsed to two readings
with a wide empty middle (a release candidate of 1.3.0, seen in the app). Width decides the detail
in three tiers, each sized so every cell fits: wide from 110 columns, medium from 80, compact below
(fewer stops, a shorter meter, `2/10`, `None`). The track's stops and the meter take their size
from the band's width alone. So the row never overflows, nothing drifts and its rhythm holds, from
500 pixels to a full window. Every
graphic is an image of a fixed size (`Svg` with `width` and `height`), never an interactive
frame: Desktop sizes a frame on its own (300 pixels without a width) and may paint it opaque,
which drew 1.2.0's work track as a white bar.

**Git is Claude Desktop's own.** The Git strip on Desktop belongs to the app. The mod API's render
components (`AskUserQuestion`, `UserMessage`, `AssistantMessage`, `ToolUse`, `ToolResult`,
`ToolGroup`, `ToolProgress`, `CommandOutput`, `Spinner`, `TurnDuration`, `InfoNotice`,
`SessionMode`, `PromptHint`, `AbovePrompt`, `Pane`) include nothing for it, so a plugin can
neither hide nor move it. Project Sentinel draws no Git UI on Desktop; its Git line is
terminal-only (the Dashboard and `/cr status`).

## Kit, the companion

Off by default: a status bar is calm first. Turned on (Settings → Display → *Companion*), Kit, a small
Claude-orange creature with pointed ears, a tail, a cream belly and big eyes, shows by what it does
what the headline says in words. It never carries information the bar does not; it is company, not
a reading.

**What it does.** Fifteen moods, each a small program of acts Kit chooses among (never the same
twice running): sitting by and stretching, yawning, grooming, scratching an ear, swishing its
tail, looking around or down at the headline, now and then a short stroll, rarely a butterfly to
paw at, a leaf to pounce on, a sneeze (idle; more yawns at night); pacing with thought dots
(thinking); typing on a tiny keyboard, sparks now and then (working); reading a book in round
glasses, or walking with a magnifier (searching); sitting up, tail twitching, a spinner beside it
(a check running); a dance with confetti, then happy (a green finish); a start, then a facepalm and
sweat (a failure); facing you with a question mark (the run needs you); fanning itself (a busy
processor or a nearly full context); tending a small fire (Keep warm); dozing, faded (the cache
about to lapse); nodding off, then curled up asleep with rising Zzz and now and then a dream
bubble. Moments get their own act: a flag planted when a milestone is done, the dance at a green
finish (never beside a failing check), a facepalm when a check fails, a poke at the fire when Keep
warm refreshes. At a handoff it picks up the notes and carries them off to the right; when the
fresh context begins it walks back in from the left. It walks in once per context, never again on
a redraw.

**Episodes, not a loop.** In the moods it spends longest in (idle, thinking, working, searching, a
check running, waiting for you) Kit plays episodes: short runs of two to five acts that read as
one thing done (a stroll to somewhere it has not been, a look round, then a sit; typing, a look at
the notes, more typing; a dash across the lane to read there). They are picked at random by
weight, none comes again within its cooldown and none twice running, and its walks go where it has
been least lately, so over a few minutes it uses the whole lane and never settles into a pattern.
Every episode ends calm: a sit, a hold.

**Never a jump.** Kit's place changes only by walking, its facing only through a frame that faces
you, and it sits, stands and lies down only through a crouch or a lie-down frame; a mood change
starts from where Kit is. A new mood applies once it has held for 1.2 seconds, and a mood holds at
least 2.5 seconds, so a flicker between tool calls restarts nothing; a handoff, a finish, a
failure, a question and a fresh context apply at once. (Checked by a test that runs every mood at
random moments with touches, and by thousands of fuzzed runs.)

**A touch.** A click on Kit is a reaction to where it lands. On the head, a pat: it shuts its eyes,
lays its ears back and leans into it, hearts rising (a second pat soon after, a purr). On the nose
(the front of its face), a boop. On the tail, a flick and a look round. On the body, a pet: a purr
with hearts, a roll for a belly rub, a blush and a wiggle, a high five, a hop, a spin; every one
before any repeats, never the same twice in a row. At most one reaction in 0.9 seconds; three
clicks in a few seconds are a giggling twirl, five make it dizzy, and then it ignores clicks for
four seconds. Asleep, it is startled (and dozes off again); while Claude works, it only looks up
with a `!`. A click beside it while it idles turns its head there, and sometimes it walks over. Kit
never opens anything: the status bar's button does.

**Calm rules.** Most acts sit still and only blink, breathe or swish a tail; walks are slow. On a
busy processor it draws two frames a second at most and never walks, at the processor's limit one;
only *Reduce motion* holds one still pose for the mood, with at most one mark (a `?`, a `z`).
Switched on, it moves within a second whatever the load. Memory merely high changes nothing.

**How it is drawn.** One surface module, `hooks/kit.client.tsx`, plays Kit on the surface's own
clock in the terminal and on Desktop (the plugin does no work between frames; a frame that changes
nothing draws nothing). In the terminal Kit is 20 × 10 pixels in five rows of half blocks, standing
on the HUD's top edge, with glyphs every terminal font has (`♥ * ? z ♪`). On Desktop it is an image
per frame in a lane above the headline, as wide as the status bar and 84 pixels high: 40 × 24 art
pixels at 3 pixels each, shaded from the top left and outlined, one path per color, with crisp
edges so no seam shows at a display scale like 125%, a soft shadow under it, and its props and
particles in the same pixels. The image fills its region whatever size the app's cells are, so a
click lands where it looks. VS Code, which draws no surface module, shows the mood's still pose as an image. If its
module ever fails to draw, it says so and is left out until the plugin reloads; the status bar
draws without it.

## Dashboard

The Dashboard reads in the order the eye needs it. What needs the person sits on top: a callout with
its buttons, then an incident not seen to yet, which stays across contexts until it is, and once after
a fresh install a short **Sentinel is on** card. Then the **mission** (the run and session, its cost,
the status bar's headline with its mark, the milestones' track, the one under way and the next), the
**open items** (failing checks, decisions, a watcher, queued work, agents, the budget) only while there
are any, the **vital signs** (the context meter against its handoff point, then the figures), what one
may want to do now, and every **system** with its state. Last comes **the run so far**: its contexts
as bars against the handoff point, each with its own time, size, turns, cost and milestones (on
Desktop under the pointer, elsewhere the latest four in lines), and the way to Run → Handoffs.
Nothing is set here: each line leads to the place its system is set.

## The prompt cache

Context's **Cache** card: the cache's state in words (`Warm · lapses in about 40 min`), a meter of
the time left, what it holds (`506k tokens cached · 9 requests`, the share read from the cache),
then Keep warm with its next refresh or why there is none, its idle limit, *Ask before a model
switch* and *Keep policies stable*. The lifetime sits in the card's aside, with where it came
from (`1-hour cache · as Claude Code reports it`, or `Lifetime not known yet`). The footnote says
that the expiry, the hit ratio and the causes are derived from the tokens Claude Code reports.

**Keep warm's two clocks** (1.8) are never mixed: the cache's lifetime, renewed by each request or
refresh that reads it, and the idle allowance (*Stop after 3 h*), which counts from the last
turn's end and which a refresh never resets. While Claude works the card says so (`Ready: starts
when this turn finishes, then holds the cache for up to 3 h of idle time. The countdown has not
started.`). While the person is away: *Idle for*, *Keep warm left*, *Started*, *Stops*, *Next
refresh* (and in how long), *Cache expires in … without one*, the cache's lifetime and where it
came from, the refreshes and the last one's status. When the allowance in force differs from the
one asked for, both are said, with why: `Requested 2 h · Effective 45 min` (the five-minute cache's
cap: past it, refreshing costs more than rebuilding), or `Requested idle limit 2 h · Watcher holds
until 05:20` with `Reason: warm watcher resume (W-1: …)`. Every time is a reading, never an
estimate.

**Cache health** lists the recent rebuilds, one line each (what happened, tokens re-cached, when),
and under it, wrapping, its kind (*Preventable*, *Expected*, *Unexplained*) and what would avoid
the next one. Only a costly rebuild that could have been avoided, or one that keeps happening
with nothing changed, raises its voice (amber, and a toast); compaction is expected and dim.

**Cold Resume Guard** follows the cache: its switch with whether it would ask now and why
(`Armed: the cache lapsed over 616k tokens, so your next message is asked about first`), *Warn
above* as a stepper, why the cache lapsed, the price (Claude Code's own estimate, or `Tokens only`)
and the last answer. **Ready to resume** says what a fresh context would get (the run and its
objective, the milestones done and under way, what it reads with a `✓` or `✗` each, what it
carries, the next action) and, when it is not ready, why. While Autopilot waits for the person to
start the fresh context, it sits right under the handoff card, where that choice is made.

**Last handoff**, after one: what the handoff left for the fresh context and what the fresh
context picked up, each a `✓`, `✗` or a dim `○` (not needed), with a score (`5 of 6`), and below
them the verified milestones whose evidence is stale or being changed now, and the work left
running (*Service · left running*, or *Left running · result goes to the fresh context*), with
`since session 2` for work an earlier handoff left that still runs (1.8). It is counted from tool
calls, never from what Claude said, and the footnote says so.

Context leads with the Autopilot's state and meter, then its **Handoff** card: while Autopilot is
off, the three numbered steps it would take (they teach); while it simply watches, one sentence
(`At 70% Claude finishes the step it is on and writes NEXT_SESSION_PROMPT.md. The context is
cleared, and Claude carries on by itself.`) and *Hand off now*, since the settings card under it
says the same; while a handoff is under way, the supervisor's line (what holds it, since when),
then *Notes:* with their state in words (written for this handoff, on disk, not updated for this
handoff, empty, missing, could not be inspected) and *Next:* with what Project Sentinel does next
by itself, each background task with what it is and *Stop*, and the ways out. **Ready to resume**
speaks up in red and amber only while a fresh start is in play (a handoff under way, the Cold Resume Guard
armed, a watcher that may wake fresh); otherwise it reads *Not needed yet* in gray: a run that
keeps no notes yet is how a run begins, not a fault.

## Activity

Activity is the run in detail, signal before noise. Its summary reads top to bottom:

1. **Quest**, only with the Quest log answer style: the level and the way to the next, the run's
   latest awards with their XP, and the achievements.
2. **Run progress**: the objective (Claude's statement of it, else the person's latest substantial
   request), the milestone track and a window of milestones around the one under way (one being
   verified shows its evidence, a blocked one what it waits for, in red; a completed one whose
   verification went stale is amber, *verification stale*, with what changed and what to rerun,
   one being changed by later work says so quietly, one a later check re-verified says by what),
   then *Now*, *Next* and *Checks*. A stale milestone outside the window still gets its line.
3. **This turn**: where the turn's time went, as a strip across the turn colored by the kind of
   work (read, edit, run, check, web, agent; red where a call failed; blank where Claude was
   thinking) with its legend, then a few counted lines ("Changed 4 files · 3 in code, 1 in tests",
   "Ran tests twice, passing after a fix"). No model writes them.
4. **Attention**, only when something needs a look: verified milestones whose evidence went stale
   (with *Accept files as they are*), failures nothing has fixed (with the first line of the error
   and how many tries), refusals, calls the Resource Governor held back, long-running and unusually
   slow calls, then failures a later attempt recovered from, dimmed.
5. **Validation**: one row per kind of check (tests, build, type-check, lint, checks, simulation),
   the latest run deciding its state, with its command and duration, and its runs as dots when it
   ran more than once (`●●●`, red then green: passing after a fix).
6. **Changes**: code, tests, docs, config and other, each a short list of files that open their
   diff in place, with five diffstat squares and `+n −n`. Generated and temporary files (temp and
   build folders, `.claude`, the handoff notes, anything outside the project) fold into one row. A
   file with no reported diff says `diff unavailable`, never `+0 −0`.

Milestones, checks and the Quest card are in Run → Mission; the turn, Attention and Changes in Runtime
→ Activity. **Run → Operations** (the section counts what waits for the person) is
the run over time, leading with what needs the person:

1. Callouts, only while they apply: an ended run of this project that left open work (**Bring them
   here**, **Not now**), a message the Cold Resume Guard kept, the Scout's suggestion, a watcher that
   waits for the person.
2. **Needs review**: each decision with its id, milestone and whether it blocks; its context; a
   button per option and a field for free text; **Not needed**. An answered one says how it will
   reach Claude (`Goes with Claude's next tool results`, `Goes with your next message (or Send
   now)`, `Goes with W-1's wake (19:35), or with your next message` while a watcher parks the run). Its footnote says permission prompts stay Claude Code's own.
3. **Mission Queue**: *Add work for later* (one field, under its label at every width: the terminal
   draws a field as wide as its text, which beside the label squeezed it into a column of single
   words) and *Deliver* (next safe boundary, after this
   turn, after the current milestone, after the handoff), then the items in order with when each
   goes, ↑ ↓, **Edit**, **Deliver now**, **Delete**; the last few delivered.
4. **Watchers**: each with its local time and countdown and how it resumes, in a few words (*Keep
   warm · cache held to the wake*, *Fresh · nothing spent while it sleeps*, *Smart · wakes fresh*);
   *Details* (Smart's reason, the checkpoint, where it came from), **Wake now**, **Edit**
   (reschedule, strategy), **Pause**, **Delete**; Claude Code's own wake-ups beside them, dim and
   read only. Then the form: *Waiting for*, *Wake* (`in 2h`, `at 14:00`, or **In 30m** · **1h** ·
   **2h** · **4h**; an ambiguous time offers both readings), *Resume* (Smart, Keep warm, Fresh); the
   switches; the footnote that watchers live in Claude Code's process.
The **Agents** section, Now: the main conversation first, then each agent under its parent (a workflow's
   under its run) with its type, model, status and elapsed time, what it is doing now (its latest
   call, and when it last acted), its calls, its own plan as a work track when it keeps a task list
   or milestones (never a percent made up from time or calls), its result or failure, **Stop** and
   **Message** only where Claude Code takes them. An agent shows from its spawn (*starting* until
   Claude Code lists it); one missing from the list for a moment keeps its status. *What Claude may
   start ›* goes to Agents → Policy, which links back. Since 1.8 an agent whose spawn was
   not seen shows from Claude Code's SubagentStart, a row carries the effort its requests went
   with and its own compactions, and a finished subagent this session saw end offers **Resume**
   (a message Claude Code resumes it with; never a workflow's agent, a fork or a teammate). *No
   subagents in this context* is said only when nothing at all was seen: calls from a loop no
   record names (an engine fork, an agent from before a reload) are counted instead. The footer
   says each subagent has its own context and compacts it itself, and that Claude Code reports no
   usage per agent, so none is shown.
6. **Run budget**: one quiet row (*No budget for this run · Set a budget ›*) until one is set; then
   a meter per limit, the limits' fields and stepper, *At a limit*, **Continue anyway** at a limit.
7. **Recent operations**: one dim line of the last few steps (queued, delivered, armed, woke,
   stopped), set apart from the Run budget card above it: beside it, it read as the budget's history.

A status bar chip, `/cr agents` and `/cr decisions` open Operations at their card, scrolled to its
top once the panel has drawn it; `/cr queue` and `/cr watch` alone focus the field to type in.
An empty card is one line; a row's details open in place; every form field is one line.

Every tool call, newest first, is Runtime → Tool log.

Run → Handoffs draws the run's sessions as columns, each its peak context against the handoff line, once
a run has two or more: the sawtooth of a long run, at a glance.

## Answer styles

Behavior's first card sets how Claude writes to the person: *Standard* (Claude Code's own way),
*Brief* (the answer first), *Plain technical* (after the writing rules of ASD-STE100), *Mission
control* (GO, NO-GO and HOLD calls) and *Quest log*. Each option says in one line what it means,
and the card shows a line written in the chosen style ("GO · tests pass, 3 of 3"), so the choice
is made by example. A style governs Claude's messages only, never code, files or commit
messages. Claude Code's own output style, when the person chose one, outranks it: the card then
reads *Paused* and says why.

The Quest log is a game layer kept honest. XP comes only from outcomes Project Sentinel counts itself
(a milestone done, once per run; a check's first pass in a turn, or passing again after failing;
a plan of three or more finished; a handoff with verified notes), never from lines, files or tool
calls, which would reward churn, and never from what Claude says. Claude is told never to state
points itself. Levels need more XP each time (50·n·(n−1)), so they mark real runs, not single
edits.

## Models

Frontier Max's card, earlier on the page, says plainly what it does: it gives Claude Project
Sentinel's strongest engineering policy (investigate, finish, verify) and requests the chosen
effort where the model takes one; it never switches the model. *Reached Claude in this context* is
read from the requests themselves (the policy ledger), never from what Claude says; a model with
no effort setting is said so.

The **Models** card (1.8) answers one question: which model does what? It leads with the
main conversation, shown and never switched: *Main conversation* is Claude Code's (chosen with
`/model`), and *Cache protection* says whether a switch over 100k or more warm cached tokens is
asked about, as a link to Context, where that setting lives. Then the Agent Model Policy's switch
(*Agent models by kind of work*). Off, each subagent runs on its own definition's model or Claude's
choice. Turned on with nothing chosen yet, it starts from a suggestion instead of an empty form
(search on Haiku; research, planning and review on Sonnet; implementation on the session's model;
debugging and security on Opus; general on the agent's own), and a picker per kind of work opens
in place: *Agent's own*, *Session model*, *Haiku*, *Sonnet*, *Opus*, and *Fable* once the session
has seen it answer. *Per agent* lists overrides by agent type, and *Latest agent* says what the
policy did last. The footnote says why: a prompt cache belongs to one model, and a subagent's
fresh context costs the main cache nothing. It is in Agents → Policy.

The card ends with the **Advisor** row: the setting as Claude Code reads it back, never what was
asked, and whether Claude consulted it in this context (subagents' calls counted apart). Claude
Code does not tell a plugin which advisor models an account has, so the documented ones are
offered with the hint *if this account has it: Claude Code says if not* until `/advisor`'s own reply
names this account's; with no `/advisor` in the session the row reads *Not available*.

## Security

Off is a full page, not an empty one: it says in a line what turning it on does and that nothing is stopped until that is chosen.
On, the Overview answers in order: is it on, what is open, what happens when it finds something, what can it see. *What it can
see* names what it cannot in the same list, with the same weight, because a check that is trusted too much is worse than none.

A finding leads with what it is and how grave, then the masked value, then what was done, in the past tense (*told to you*,
*masked*, *refused*). Its one way out that loses nothing comes first (**Mark as seen**); accepting is narrower than it sounds and
says so (*one value, this project*). The action words are verbs a person would say (*Write down, Tell me, Ask me, Mask, Refuse*),
and the hint says what each can really do at that moment: nothing that already ran is called prevented. Severity has a word
beside its color; only critical and high count in the section's badge.

## Permissions

Security → Permissions (Guardrails until 2.0) says what Project Sentinel adds to Claude Code's own permissions, and by default that is
nothing (1.8). Each category's row says its value in words: *Claude Code decides (its permission
mode and rules)* for Default; for Ask or Deny what it does, then *Project Sentinel adds this on top
of Claude Code*, as the row's quiet subtitle. Until 1.8 a value that differed from the default was
amber with its default beside it; a stricter choice is the person's, not a problem, so it no longer
raises its voice. The footnote's actions set every category at once: **All to Default (Claude Code
decides)** and **Use the Guarded set** (Project Sentinel's Ask/Deny set before 1.8), each shown only
while it would change something. The footnote says what Default means (not "allow everything"),
and that shell commands are matched by pattern: it narrows what Claude does, it is not a sandbox.

## Fields and lists

- A button that shows a field gives it the keyboard (`Runtime.focusField`): a click alone leaves the keys with the prompt box.
- A sentence that would be the same on every row belongs under the card, once. A row says only what is its own.
- What happened is said once: a rebuild's title is its cause, the line under it what changed and what would avoid it.

## Moving around

The sections sit at the top of the pane (beside the page when it is wide), which scrolls as one.
Choosing a section or a view starts the new page at its top, a section opens again at the view it was
left at, and every page ends with a quiet `↑ Sections`. Nothing else ever moves the scroll. Tab walks
the sections, then the views, then the page's controls. The
mod API has no pinned region inside a pane; drawing one over the scroll position would fight the
engine's own scrolling and keyboard focus, so it is not done.

## Copy

Sentence case. Verbs for actions ("Hand off now", "Start fresh context", "Restore safe
defaults"). Footnotes say what a system does for you, not how it is built, in one or two lines.
Numbers carry units ("700k", "70%", "$4.18"); unknowns read "—". Nothing is estimated.

## Checking a change

Unit tests check that every section draws on every surface, and that controls change settings.
They cannot judge looks. Before shipping a UI change, open it in a real terminal at 80, 120 and
150+ columns, use it with the mouse and the keyboard, and look at Desktop. On Windows,
[tools/console](../tools/console/README.md) runs a session in a real console of a given width,
reads the screen back as text (`-Attrs` shows where the focus ring is) and saves a PNG of it;
[tools/desktop-preview](../tools/desktop-preview/README.md) renders the Desktop trees with the
app's layout rules when the app itself cannot be driven.
