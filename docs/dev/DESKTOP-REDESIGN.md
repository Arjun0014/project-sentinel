# The Desktop redesign: the owner's decisions and what is known so far

D-1 was answered on 16 December 2026, after the owner looked at 2.0 in the Desktop app. **The visual design there is not
approved.** The information architecture and the functionality are. Nothing of the redesign is built yet.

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

## Before any edit: the owner's Desktop runs this folder

The marketplace `control-room` in the owner's settings is this repository as a directory, and their Desktop showed the 2.0 panel (with
`1.8.0` in About) while the installed copy in the plugin cache is still 1.8.0's code. So `plugins/project-sentinel` here is what their
sessions load, over their real store. **Build in a separate worktree**, and bring over only what passed `npm run check`. Whether a save
here reloads a session that is open was not tested.

## What their screenshots show (39 of 16 December, 21:21 to 21:27)

- The expanded Dashboard leaves more than half of the page empty: one small card on the left, three cards on the right.
- Every surface is the same grey on grey; sections differ only in the color of one word. The active row of the section column is a
  hard-edged light block.
- A sentence under nearly every row and a paragraph under nearly every card.
- Fields are narrower than their placeholders (*Update the README with*, *a command, or words witl*).
- A card with nothing in it is a line at the top of an empty page.
- Server rows are four lines high, with two buttons each.
- What works: the native controls, the two navigation levels when narrow, the bars in *What fills it*, the day charts.

## The concept (`Sentinel_Desktop.html`, untracked, the owner's file)

A near-black blue ground with violet and blue light; a run hero with a wave of light, the run's state as a pill and one coral primary
button among quiet ones; four tinted metric tiles (icon, name, one large figure, a few words, a slim bar with the handoff mark); then
two cards of short rows. Guidance sits behind a small *i*. Colors by section: Dashboard `#ad9eff`, Run `#ff9c7c`, Context `#69ceff`,
Agents `#ca97ff`, Runtime `#ffbc66`, Security `#64ebc0`, Extensions `#ff91c9`, Settings `#bdc9ea`. Operations: a large title, one
full-width field with its button per card, the choice under it. The owner wants better than this.

## What the declarations of 2.1.348 allow (read, **not yet seen on Desktop**)

Installed: Desktop 19.9903.1, engine 2.1.345.

| For | What there is | Limits |
| --- | --- | --- |
| Surfaces | `Box` `backgroundColor` with a raw color, rounded borders, `position: "absolute"` with offsets | No radius of its own; whether a color may carry alpha is still to be checked |
| Glow | `Box` `blur`, 0 to 4 cells | Desktop only; at most 4 in a tree; holds only `Box`, `Text`, a still `Svg`; sharp without a GPU or with reduced transparency |
| Gradients, light, icons, gauges | `Svg` (up to 131,072 characters), as an image | Width and height in CSS pixels, so a drawing behind a card must fit its place; `alt` is required |
| Tooltips without a redraw | `hover: { display: "flex" }` on an absolute `Box` in a keyed `Box`, or under a `scope` | Not for the keyboard or a screen reader: help needs a way to open by a press too. Clipped by the pane |
| Moving or recoloring on hover | `hover` `backgroundColor`, `borderColor`, offsets; on `Text` colors and weight | |
| Type | `Text` `size` (caption to title), `weight`, `tabular`, `maxLines` | Five sizes; from 2.1.299 |
| Pressable cards | A `Button` around a `Box` and an `Svg` | From 2.1.337; no absolute or blurred `Box` inside |
| Motion | SMIL or CSS inside an `Svg`; a `Client` module with its own clock | `isInteractive` puts each drawing in a frame of its own: few, if any |
| Real glass behind the panes | `$.theme.set({ backdrop: { scene, glass: { blur, tint, opacity } } })` | **It is the whole session's look, and one theme stands at a time.** Only as a setting the person turns on, off as it comes; `clear` removes another plugin's theme too |

Versions are in the changelog only for `size` and its like. For the rest: probe with `claude plugin test` on 2.1.289, 2.1.345 or later
(`.build/dev2/probes`), then read how the app draws each (`.build/dev2/asar.py`, read only; the ledger names the file).

## The scroll fault

Still there with 2.0, so the needless redraws were not its cause, or not all of it. What the app's code shows is in
[the ledger](LEDGER-2.0.md#the-desktop-scroll-bug-what-the-apps-code-shows-claude-desktop-199903-read-only). To trace: the offset sent
and the one answered, `bodyRows` and `contentRows`, our own calls to scroll (`onceDrawn` tries up to three times, `setTab` goes to the
top), and what redraws while one scrolls. It is fixed only when it was reproduced in the app and then no longer happens.

## Order

1. A worktree. Probes of the table above, then the app's renderer.
2. `docs/DESIGN.md`: two presentation systems over the same models; the decisions above as rules.
3. Desktop tokens and primitives of its own; the terminal's drawing stays as it is, byte for byte where possible.
4. Dashboard and Run → Operations, at 60, 90 and 170 columns, in the preview and then in the app.
5. The scroll fault, on its own.
6. The owner looks at the pilot **before** any other section changes.
