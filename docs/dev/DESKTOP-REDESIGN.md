# The Desktop redesign: the owner's decisions, what is built, what is left

D-1 was answered on 16 December 2026, after the owner looked at 2.0 in the Desktop app. **The visual design there was not
approved**; the information architecture and the functionality were. A pilot of the new look (the frame, the Dashboard, Run → Operations)
is built on the branch `sentinel-2.0-desktop`, merged into `sentinel-2.0` on 17 December for the owner to try. **Not approved yet.** The app's own
pane code has drawn it, in a lab; the app's window has not.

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
| `dashboard.tsx`, `operations.tsx` | The two pilot pages |

Their facts, words, choices and actions come from `ui/pane/dashboard.tsx` and `ui/pane/operations.tsx`, which the terminal draws from too.
The other sections keep their plain cards on the new ground until the pilot is approved.

Checked: 60, 78, 90, 158 and 170 columns in the preview, dark, the Dashboard also light (78 and 158 are the owner's own widths); every page at
36 to 260 columns by `tests/glass.test.ts`; every control of the plain pages is on the glass ones; every page on the terminal, VS Code and
the phones drawn before and after, the same but for measured times. **On 17 December also by the app's own pane code and styles**
(`tools/desktop-wire/app.mjs`, pictures by `look.mjs`): both pages at 690 and 1400 px, dark, the Dashboard also light, a run under way, hover
labels and help. Three things only that showed, all put right: a button holding nothing but an empty Box shows its label, each picture
costs the app a reading at every redraw, and an opened card was never scrolled to.

How heavy it is, in that same lab (a redraw of the page, at each row scrolled; the middle of some 45): Operations 12 ms plain, 60 ms in
the glass as first built, 45 ms now; the Dashboard 11, 30 and 27 ms. The scrolling itself does not wait for it.

**Not checked:** the app's own window, the status bar beside it (not redesigned), a screen reader.

## What the platform allows (read in the app's renderer, 19.9903.1; probed on 2.1.289 and 2.1.348)

- Colors may carry alpha (`#rrggbbaa`, `rgba()`). On 2.1.289 a `Button` with elements, `blur`, `maxLines`, named spacing, text sizes and
  offsets with a fraction refuse the whole drawing; `rows` on `Input` is dropped. `maxLines` came in 2.1.326, such buttons in 2.1.337.
- Widths in percent are whole numbers; the engine refuses `12.5%`.
- An `Svg` is an image, given the text's color as `color`. With a layer it fills any card exactly (DESIGN.md says how).
- Hover cards are lifted above everything, and opened by the keyboard too, only in the status bar's place, not in a pane.
- `blur` was not needed: a filter inside an `Svg` does it. `$.theme` is not used, and `npm run source` refuses it.

## What is left, in order

1. **The owner sees the pilot.** No session can be given control of the Claude app's window (refused for good, by design), so the look in the
   app and the wheel there are the owner's to try. They were shown the pictures of 17 December and said yes to a merge: the pilot is in
   `sentinel-2.0` in the main checkout since then, local only. The app's own Claude Code (2.1.345) reads the plugin from that folder
   (`claude plugin list`), so a new conversation draws the pilot; one already open keeps the version it started with. Their verdict is what
   is waited for. The merge is no approval of the look.
2. **The scroll fault.** [The ledger](LEDGER-2.0.md#the-desktop-scroll-bug-what-the-apps-code-shows-claude-desktop-199903-read-only) has all
   that was tried. What is needed is `/cr diagnostics`, typed right after the wheel misbehaved, in that conversation. It is fixed only when
   it was reproduced and then no longer happens.
3. After their yes to the look: the other sections, then the README's pictures (`look.mjs` makes them).
