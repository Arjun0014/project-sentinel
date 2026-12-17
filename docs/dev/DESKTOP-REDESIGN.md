# The Desktop redesign: the owner's decisions, what is built, what is left

D-1 was answered on 16 December 2026, after the owner looked at 2.0 in the Desktop app. **The visual design there was not
approved**; the information architecture and the functionality were. A pilot of the new look (the frame, the Dashboard, Run → Operations)
was merged into `sentinel-2.0` on 17 December, and **the owner approved its look the same day**, in the app. Every other page, the status
bar and the minimized panel followed; those only a lab has drawn, with the app's own pane code.

## The owner's words

> I have tested the current Desktop implementation. The information architecture and functionality are good, but I am NOT approving the
> current visual design as final, i have attached some screenshots and rest you can see in the my Screenshots folder.
> i have also added a html file created by gpt as an example, this is not the final look, i want more better looking than this, but its a
> start "Sentinel_Desktop.html"
>
> The scroll issue also still occurs intermittently.
>
> Before continuing, revise DESIGN.md and the relevant design requirements to reflect the following owner decisions.
>
> 1. Desktop must have a premium, modern, vibrant, glassmorphic visual direction. Preserve the compact terminal experience separately.
>    Share underlying functionality and state while allowing distinct presentation systems.
> 2. Study the attached Sentinel_Desktop.html visual concept. Use it as a direction for visual hierarchy, colours, surfaces, spacing,
>    section identities and information density.
> 3. Thoroughly investigate the latest available Claude mod API, including theme backdrop scenes and glass, Box hover scopes, absolutely
>    positioned hover reveals, SVG, interactive SVG, gradients, typography, custom colours and supported animations. Verify actual Desktop
>    compatibility and version availability. Do not silently change the user's global Claude appearance. Implement graceful fallbacks where
>    capabilities are unavailable.
> 4. Introduce a cohesive Desktop design system with custom section-coloured icons, tinted layered surfaces, subtle highlights, modern
>    typography, clear button hierarchy, graphical metrics and responsive layouts.
> 5. Remove excessive permanently visible explanatory text. Move routine guidance into hover tooltips, information icons and expandable
>    help. Preserve important warnings, costs, errors, consequences and accessibility.
> 6. Redesign Dashboard and Run Operations first as a visual pilot. Fix the massive unused space in expanded Dashboard. Prioritise live
>    work, progress, resources and actions. Verify both narrow and expanded Desktop layouts before propagating the design to every other
>    section.
> 7. Independently investigate and resolve the intermittent Desktop scrolling issue. Trace scroll events, render updates, offset
>    reconciliation, deep-link retries and live refreshes. Test with real Desktop interaction. Do not mark this fixed without convincing
>    reproduction and verification.
> 8. Preserve every existing feature, setting, compatibility fallback and orchestration behaviour. No regressions. Keep the UI lightweight
>    and avoid unnecessary redraws, model calls or resource overhead.
>
> Do not publish, push, tag or release.
>
> I want a genuinely impressive Desktop experience worthy of Project Sentinel 2.0. Explore the actual limits of the platform and
> demonstrate the strongest achievable design before we commit to applying it everywhere.

Their original words on the scroll fault (specification, 4.4): *Intermittently, mouse-wheel scrolling in Claude Desktop Control Room moves
back slowly or prevents scrolling down, including at the top/bottom; dragging the scrollbar temporarily resolves it.*

## The owner's Desktop runs the main checkout

The marketplace `control-room` in the owner's settings is `C:\Web UI\Control Room Mod` as a directory, so `plugins/project-sentinel` there
is what their sessions load, over their real store. This work is in a worktree, `.build/desktop`. Merging the branch into that checkout is
what puts the pilot before the owner; do it only with both checks green. Whether a save there reloads an open session was not tested.

## What is built

The rules are in [DESIGN.md](../DESIGN.md#desktop-sentinel-glass). The code is `hooks/ui/desk/`:

| File | Holds |
| --- | --- |
| `ink.ts` | Colors worked out from the text's, and every drawing as SVG source: ground, card glass, the run's light, dial, bars, milestones, switch, icons |
| `elements.ts` | The element table as 2.1.337 takes it, typed (the declarations laid here are an older engine's) |
| `parts.tsx` | `isGlass` (the gate), layers, cards, tiles, rows, buttons, notices, help behind a mark |
| `shell.tsx` | The frame: ground, sign, sections beside or above the page, the views, the profile |
| `shared.tsx`, `cards.ts` | The shared parts of every page in the glass (`Kit.glass`), and each card's sign and hue by its key |
| `lead.tsx`, `figures.ts` | The card that leads a page, rings, paths of stops; the sections' signs and the charts, as SVG source |
| `bar.tsx`, `gauges.ts` | The status bar and the minimized panel, and their drawings. Cells, words, keys and places come from `ui/hud.tsx` |
| `dashboard.tsx`, `operations.tsx`, `run.tsx`, `context.tsx`, `agents.tsx`, `runtime.tsx`, `security.tsx`, `extensions.tsx`, `settings.tsx` | The pages that have a layout of their own. Agents → Policy, Security → Rules and Exceptions, Settings → Behavior and Notifications are the plain pages, in the shared parts |

Their facts, words, choices and actions come from the pages in `ui/pane/`, which the terminal draws from too.

Of the pilot (the frame, the Dashboard, Run → Operations):

Checked: 60, 78, 90, 158 and 170 columns in the preview, dark, the Dashboard also light (78 and 158 are the owner's own widths); every page at
36 to 260 columns by `tests/glass.test.ts`; every control of the plain pages is on the glass ones; every page on the terminal, VS Code and
the phones drawn before and after, the same but for measured times. **On 17 December also by the app's own pane code and styles**
(`tools/desktop-wire/app.mjs`, pictures by `look.mjs`): both pages at 690 and 1400 px, dark, the Dashboard also light, a run under way, hover
labels and help. Three things only that showed, all put right: a button holding nothing but an empty Box shows its label, each picture
costs the app a reading at every redraw, and an opened card was never scrolled to.

How heavy it is, in that same lab (a redraw of the page, at each row scrolled; the middle of some 45): Operations 12 ms plain, 60 ms in
the glass as first built, 45 ms now; the Dashboard 11, 30 and 27 ms. The scrolling itself does not wait for it.

**Not checked:** the app's own window, a screen reader.

## What the platform allows (read in the app's renderer, 19.9903.1; probed on 2.1.289 and 2.1.348)

- Colors may carry alpha (`#rrggbbaa`, `rgba()`). On 2.1.289 a `Button` with elements, `blur`, `maxLines`, named spacing, text sizes and
  offsets with a fraction refuse the whole drawing; `rows` on `Input` is dropped. `maxLines` came in 2.1.326, such buttons in 2.1.337.
- Widths in percent are whole numbers; the engine refuses `12.5%`.
- An `Svg` is an image, given the text's color as `color`. With a layer it fills any card exactly (DESIGN.md says how).
- Hover cards are lifted above everything, and opened by the keyboard too, only in the status bar's place, not in a pane.
- `blur` was not needed: a filter inside an `Svg` does it. `$.theme` is not used, and `npm run source` refuses it.

## The owner approved the look (17 December)

After trying the pilot in their app: *"the new Dashboard and Run → Operations look good, we can do the rest, decide for each how it should look
and behave and implement that way, im still getting the scroll bug, we will try to fix that last. focus on the ui/ux"*. So: every other page
in the glass, each with a design of its own, the decisions ours; **the wheel fault last** (it happens in the pilot too).

## Where it stands

**Every page is built** (17 December, session 11): Run, Context, Agents, Runtime, Security, Extensions, Settings, each with the lead
the table below decided, built on the branch `sentinel-2.0-desktop` and merged into `sentinel-2.0` on 17 December. `tests/glass.test.ts` holds every page to the rules:
each control of the plain page, 36 to 260 columns, one loud button, under 50 pictures, also in a crowded scene with everything on and
open. Seen in the app's own pane code from made-up data (`tools/desktop-wire/gallery.mjs`), at 690 and 1400 px, dark and light.
Run → Mission, Context → Now and Runtime → Activity were also drawn from a live Claude Code in the lab (`look.mjs`), right.

**The status bar and the minimized panel are built too** (session 12), the bar looked at with `gallery.mjs --band` at 470 to 1240 px in both
themes, alone and beside another plugin's, with an alert, with agents, asleep, with Kit. Looking at every page in light found three small
faults, put right (a card alone in half a row, a tick on the shield while findings are open, a clumsy *Next*). The README has new pictures.

## The plan (decided from reading every page; built)

### 1. The shared parts learn the glass

All 27 remaining views are made of `ui/primitives.tsx` and `ui/charts.tsx`. Give `Kit` an optional `glass` (its parts and the section's
hue), set only in `glassPane` (`desk/shell.tsx`), and let each shared part begin with `if (kit.glass !== undefined) return kit.glass.card(kit, input)`.
No import from `primitives` to `desk` is needed (types only), the terminal's, VS Code's and the phones' drawing is not touched, and every
control keeps its key and its action. The glass forms go in a new `desk/shared.tsx`:

| Part | In the glass |
| --- | --- |
| `card` | `panel` with an icon and a hue from one table by card key (the section's own where it names none). `footer` goes behind the information mark; `isFooterShown` keeps one in sight that says something is paused, costs or is lost (Answer style under a native output style). `asideTone` for a state worth a color |
| rows in a card | neighbors of one kind are set together: settings rows with a hairline between them (`ruled`), list lines close together (tag them in a `WeakSet`, as `EMPTY_LINES` does) |
| `row` | label, its line under it in `footnote`, the control at the right; a wide control under them, by the rule it has now |
| `switchControl` | a switch made of two Boxes, no picture. Its accessible name must be the row's: let `Control` carry `labeled(label)` |
| `segmented` | one rounded group of plain buttons, the chosen one lit in the section's hue (`face`), no picture |
| `stepper` | `−  70%  +` in one rounded face, text glyphs, no picture |
| `picker` | the app's own `Select`, as now; `link` as `more`; `withButton` and `buttons` as `action`. `isPrimary` is lit in the section's hue; coral stays for the one loud thing of a page. Add `isDanger` for Delete and Reset: a red tint |
| `callout` | `notice`, same keys |
| `listItem` | a mark in a small tinted circle: the glyph it has, in its tone's hue, as a Box and a Text. Never an icon picture: lists run to 60 lines |
| `metrics` | small sunk tiles in equal columns: caption, figure (`heading`, tabular), a line under it |
| `meterBar`, `gauge` | `draw.bar` where a limit is marked; a track and a fill of Boxes otherwise (whole percent) |
| `workTrack`, `timelineStrip`, `columns` | `draw.milestones`, a rounded strip in the same colors as its legend, gradient columns with the handoff line |
| `barList` | bars of Boxes, no pictures; `dayChart`, `growthChart`: one drawing each, gradient area or columns in `ink` colors |
| `legend`, `diffSquares`, `dots` | text glyphs in color |
| `opener`, `field`, `pair`, `note`, `emptyState`, `steps` | a turning chevron and the words; a quiet label column; `footnote` size; `calm`; numbered circles |
| `twoUp` | `split` |

### 2. Each page its own lead

| Page | What leads it, and how it behaves |
| --- | --- |
| Run → Mission | The objective in `title` size over the milestone bar, state pill, *Next*. Under it the milestones as a path: a mark for each, joined by a line, the current one lit, its evidence or what it waits for under it; stale ones amber with *Accept files as they are*. Beside it: checks (state, history as dots, time), the quest level as a ring |
| Run → Handoffs | Ready to resume as a pill (Ready, Not ready only while a fresh start is in play). The last handoff as two lists with their scores, *Left for* and *Picked up*. The run's contexts as columns with the handoff line; checkpoints as a path that opens in place |
| Context → Now | The dial large, with the state's words, tokens, where it hands off and the actions it offers; the growth curve beside it. Then what fills it, the plan's windows, what is worth a look (amber, in sight) |
| Context → Cache | A ring that runs out (`draw.ring`) with *Warm, lapses in 41 min*, cached tokens and the share read from it. *Keep warm* as a card of its own with its clocks; the two protections; the Cold Resume Guard; rebuilds, each with its cause. Drawing only: `features/cache.ts` and `app/cacheGuardian.ts` do not change |
| Context → Autopilot | The same dial, smaller, then the handoff as three drawn stages (finish the step, write the notes, start fresh), the one under way lit, what holds it and the ways out. Settings beside it |
| Context → Analytics | Scope and days as one bar at the top. Figures as tiles, incidents next, then the shape, causes, lists, our own cost, what is kept |
| Agents → Now | Claude at the head, each agent a card hung under its parent: light, name, type, what it does now, its time, its own plan as a bar, Stop, Message, Details. None: said in the middle with a sign, with the way to Policy |
| Agents → Policy, Access | Cards from the shared parts; Access picks the kind as a lit group, then switches |
| Runtime → Activity | What needs a look first, the turn's strip with its legend, then the journal as a path by session; changes with their balance, a diff opens in place |
| Runtime → Processes, Services | One card a thing: the address large, its port, whose it is, how sure, its actions. The output opens in place |
| Runtime → Machine | Two dials (processor, memory) with their ceilings marked and their last minutes as a curve; the limit under them |
| Runtime → Tool log | Search and filter in one bar, close lines, failures lit |
| Security → Overview | The shield, large: on (mint) or off (steel), with the switch; open findings by weight as four tiles; then what happens to each kind, what it can see, this session |
| Security → the rest | Findings with their weight as the mark's color, opened in place. Permissions in two columns of groups, the value's word in its tone; what Default means behind the mark. Rules, Exceptions, Scans from the shared parts |
| Extensions → Overview | Four tiles (servers, skills, plugins, tokens in each request), what needs a look, suggestions with their two answers, what was used as bars |
| Extensions → lists, Packs | One line a thing with its light, its facts, its choice, pin. Packs as a grid of cards, the one in use lit; *What changes* opens beside it |
| Settings | Behavior, Notifications and Modules from the shared parts, each card its icon. Profiles as a grid to choose from, the one in use lit. Display with the three sizes of the status bar drawn small to pick from. About with the sign |
| Status bar, minimized panel | Last of the looks: the same hues and dial, read `ui/hud.tsx` first. It is drawn often: no big layer, few pictures |

### 3. What it must keep

- Every control of the plain page is on the glass one (`tests/glass.test.ts` compares keys: widen its `PILOT` to every view), at every width from
  36 to 260; under 50 pictures a page, also with 60 log lines and 40 skills; one loud button; a button never empty.
- Build in this order: shared parts, then Run, Context, Agents, Runtime, Security, Extensions, Settings, the status bar. After each section
  `bash .build/dev2/t.sh glass ui opsui` and a picture narrow, wide and light with `tools/desktop-wire/look.mjs`. Commit each.
- Then both full checks, the pages of the other surfaces before and after (`gold.sh`, `goldcmp.py … nodesktop`), DESIGN.md, the changelog, the
  README's pictures. Then merge fast-forward into `sentinel-2.0` so the owner can try it in a new chat, and tell them so.

## What is left, in order

1. The owner tried all of it on 17 December: *the new visual direction looks good, preserve it*. Three faults they named (the wheel, Keep warm
   paused in a new chat, hover labels cut off) were put right in session 13, for them to try again.
2. **The scroll fault: found and put right in the lab (session 13).** What follows is from before. They still see it with the pilot. [The ledger](LEDGER-2.0.md#the-desktop-scroll-bug-before-it-was-found-what-the-apps-code-shows-claude-desktop-199903-read-only)
   has all that was tried. Ask them then for *Panel scrolled* from `/cr diagnostics`, typed in a chat that draws the new look (it keeps a pull by itself since session 12).
   No session can be given control of the Claude app's window.
