# Diagram Player: Rollout Plan

Status key: `[ ]` not started, `[~]` in progress, `[x]` done. Story IDs refer to `USER_STORIES.md`; design sections refer to `DESIGN.md`.
Each phase ends with a demo checkpoint so you can review before the next phase starts.

**Working rules:** implementation follows this file. After every task, its status is updated here (`[~]` when started, `[x]` when done). New phases and tasks are added here before work on them starts. The next phase does not begin until the previous checkpoint has been reviewed.

---

## Phase 0: Foundations (done)

- [x] Capture requirements and write user stories (`USER_STORIES.md`)
- [x] Write technical design (`DESIGN.md`)
- [x] Spike: Mermaid element identification and hide/show on Mermaid 12.1.0
- [x] Scaffold project (Vite, React, TypeScript, Vitest) with Mermaid pinned to 12.1.0
- [x] Model layer: types, metadata schema, name validation, group operations, reveal, reconcile, remap, order warnings
- [x] Diagram layer: comment stripping, element index, show/hide, render wrapper
- [x] Fixture generator and 16 passing tests on the sample and a complex diagram

**Checkpoint:** done. Tests, typecheck, and build pass.

---

## Phase 1: Library and file persistence (E7, E8-S1)

- [x] `LibraryRepository` interface plus an in-memory fake for tests (design section 7)
- [x] File System Access implementation: list, get, create, save, delete, exists for `<name>.mmd` and `<name>.json`
- [x] Folder handle storage in IndexedDB (`idb`) and a "Reconnect to folder" flow when permission lapses
- [x] Library statuses: lone `.mmd`, `.json` without `.mmd`, invalid or unknown-version `.json`
- [x] Atomic writes (`createWritable`), `.mmd` written before `.json`
- [x] Library page: choose folder, list entries (name, type, group count, last modified, newest first), refresh on window focus
- [x] New presentation flow: name entry with validation and case-insensitive collision check
- [x] Delete with confirmation naming the presentation and stating both files are permanently removed
- [x] Unit tests for the repository against the fake, plus a contract test suite reusable for the real implementation
- [x] Playwright test of the library flow with a stubbed `showDirectoryPicker`

**Checkpoint (awaiting your review):** create, list, reopen, and delete presentations in a real folder; files are plain `.mmd` and `.json` on disk (E7-S1, S2, S4, S6). All tasks are done and automated tests pass, but the native folder picker has only been exercised through a stub, so please try it once in Chrome with `npm run dev`. "Reopen" currently lands on a placeholder Setup page (Phase 2).

---

## Phase 2: Setup screen, source and grouping (E1, E2)

- [x] Setup page shell: source editor and diagram pane, load by name from the library
- [x] Debounced live render (300 ms), last good render kept on error, readable syntax-error message (E1-S1, S2, S3)
- [x] Reject non-flowchart source with a clear message (E1-S1)
- [x] Wire the element index into the rendered diagram and show reconciliation state
- [x] Click selection of nodes, edges, and subgraphs, with shift/cmd-click to extend (E2-S1)
- [x] Wider invisible hit area on edges so they are easy to click
- [x] Rubber-band drag selection
- [x] Create group from selection with an editable default name (E2-S2)
- [x] Rename, delete, add, and remove elements for a group (E2-S3)
- [x] Per-group colors in the diagram and group list (E2-S6)
- [x] Ungrouped elements highlighted and counted (E2-S4)
- [x] Orphan handling after source edits: impacted groups highlighted with missing elements named, Remap action (E1-S4)
- [x] Order warnings in the UI for edges before endpoints and children before subgraphs
- [x] Save, unsaved-change guard on route leave and tab close, overwrite check if files changed on disk (E7-S5)
- [x] Verify `securityLevel: "strict"` neutralizes `click` directives and that `classDef`/`style` do not defeat hiding

**Checkpoint (awaiting your review):** paste the sample, group it into the 8 groups from `Thoughts.md`, save, reload, and see it restored. An automated test does exactly this, but please try it by hand in Chrome with `npm run dev`.

---

## Phase 3: Sequencing, narration, references (E3, E4)

- [x] Animator panel listing groups in order with step numbers (E3-S1)
- [x] Drag and drop re-sequencing with `@dnd-kit/sortable`, saved with the presentation (E3-S2)
- [x] Step preview in the setup diagram using cumulative reveal (E3-S3)
- [x] Per-group narration notes (E4-S1)
- [x] Reference list: add, edit, remove external links with labels, `http(s)` only (E4-S2)
- [x] Reveal-mode default (animated or instant) stored in metadata

**Checkpoint (awaiting your review):** author the full sample presentation end to end in the setup screen, including notes and references. Automated tests cover each piece, but please try it by hand in Chrome with `npm run dev`.

---

## Phase 4: Player (E5, E6, E8-S2, E8-S3)

- [x] `PlaybackChannel`: typed `BroadcastChannel` wrapper with `hello`, `snapshot`, `step`, `mode` messages (design section 6)
- [x] Playback state: current step and mode on the control screen, `model/playback.ts` (clamp to `[0, groups.length]`, group states)
- [x] Pre-flight validation: block playback while any group is impacted or any element is ungrouped, list the errors (E2-S4, E1-S4)
- [x] Control screen: full diagram and partial diagram side by side (E5-S1)
- [x] Next and Previous buttons plus keyboard shortcuts (E5-S2, S3)
- [x] Narration for the active group, with a placeholder when empty (E5-S4)
- [x] Group list with done, active, and upcoming states (E5-S5)
- [x] Reference links panel (E4-S2)
- [x] Animated and instant toggle (E6-S7)
- [x] Presentation screen: chrome-free scrollable canvas that renders the received snapshot and applies step and mode (E6-S1, S2, S4)
- [x] Resume at the current step when the presentation window is opened or reloaded (E6-S3)
- [x] "Start presenting" opens the presentation window; "Reopen" if it was closed (E8-S2, S3)
- [x] Fullscreen (press F or double-click in the presentation window, since browsers only allow it from a gesture in that window) and auto-hiding cursor on the presentation screen
- [~] Optional: place the window on the second monitor with the Window Management API (a "Send to other display" button is implemented but unverified: it needs a second display and a permission prompt, so please try it on your setup)
- [x] Playwright end-to-end test: two windows, step through all 8 groups, close and reopen the presentation window

**Checkpoint (awaiting your review):** run the full sample presentation on two monitors and record the presentation window with your recording tool. Automated tests cover stepping, resume, mode toggle, and blocking, but the two-monitor placement and fullscreen have not been tried on real displays.

---

## Phase 5: Hardening and polish

- [x] Empty states, error messages, and loading states across library, setup, and player
- [x] Large-diagram performance check (hundreds of elements): render time, selection, step latency under 200 ms (880 elements: render ~0.7 s, selection feedback ~40 ms, step latency 30-70 ms; Mermaid's 500-edge limit raised to 2000)
- [x] Accessibility pass: keyboard operation of the setup screen and visible focus (diagram elements focusable with Enter/Space, dialog focus trap, axe scans clean on library, setup tabs, control)
- [x] Verify behavior with files edited outside the app (library refresh, overwrite warning)
- [x] Full end-to-end test from paste to presentation to delete
- [x] README: how to run, library folder layout, browser requirement (Chromium), how to regenerate fixtures (launch instructions with production preview, first run, and troubleshooting added later)
- [x] Review the Mermaid version pin and the element identification tests when upgrading (a test now fails if Mermaid is upgraded without regenerating fixtures)

- [x] Launch instructions in the README (production preview, first run, troubleshooting) and fixed ports 5173 and 4173
- [x] Remove inline comments from README command blocks (they broke when pasted into zsh) and silence the expected chunk-size warning
- [x] `samples/` folder with five example flowcharts and an e2e test that every sample renders
- [x] Explain in the library page and README that files look grayed in the native folder chooser

**Checkpoint (awaiting your review):** use it for a real presentation and collect fixes. Please also confirm the README matches how you want to run it.

---

## Phase 5.1: Easier group editing (requested after review)

- [x] Active group: clicking a group card (or any element of a group in the diagram) makes it active; only that group's elements get a lighter shade of the group's color as their background, and the card is highlighted
- [x] Active group is cleared when clicking an ungrouped element, deleting the group, or leaving the Groups tab; a newly created group becomes active
- [x] Tests: tint appears only for the active group, follows element clicks, and is gone in other tabs; screenshot check

**Checkpoint (awaiting your review):** group some of `samples/request-flow.mmd`, then click group cards and diagram elements and confirm the tint helps. Tell me if you want other elements affected (for example dimming the other groups).

---

## Phase 5.2: Reposition groups by drag and drop on the edit screen (requested after review)

- [x] Shared drag-and-drop sorting for groups (`groupSort.tsx`), used by both the Groups and Sequence tabs
- [x] Drag handle on each card in the Groups tab; mouse and keyboard; numbering and sequence update immediately
- [x] Stable group colors: optional `color` on each group (assigned at creation, filled in on load for older files) so colors do not shuffle when groups move
- [x] Docs: update `DESIGN.md` data model and README
- [x] Tests: unit (color assignment, old files load), e2e (drag on Groups tab by mouse and keyboard, order shows in Sequence tab and is saved, colors and active group stay with their group)

**Checkpoint (awaiting your review):** drag group cards on the Groups tab in Chrome and confirm it feels right. Tell me if you would also like to drag elements between groups.

---

## Phase 5.3: Pan and zoom the presentation window (requested after review)

- [x] Drag with the mouse to scroll the presentation window (grab cursor); scrollbars hidden for clean recordings
- [x] Zoom the presentation window: Ctrl/Cmd + wheel (and trackpad pinch) around the pointer, `+` / `-` / `0` keys; clamped to 25%-400%
- [x] Control screen buttons: zoom in, zoom out, reset view, sent to the presentation window (`view` message)
- [x] The view (zoom and scroll) is kept while stepping through groups
- [x] Docs: user story E6-S5, DESIGN.md, README, hints on the control screen
- [x] Tests: unit (zoom clamp and anchor math), e2e (drag pans, clamps at the top-left, zoom by wheel and keys, control buttons, view kept across steps, drag does not trigger fullscreen)

**Checkpoint (awaiting your review):** open the presentation window on your second monitor, drag to pan, zoom with Ctrl/Cmd + scroll or pinch, and try the control screen buttons. Real trackpad pinch and the exact feel of the drag have not been tried on hardware; the tests drive the same handlers with synthetic events.

---

## Phase 5.4: Keep the newest group in view on the presentation window (requested after review)

- [x] Pure scroll-target logic: when the latest group is not fully visible, shift the view so it is (center it; if it cannot fit, prefer its nodes; if those cannot fit, align the first)
- [x] Presentation window applies it on every step change (and on resume): smooth when the reveal style is animated, immediate when instant; nothing moves if the group is already in view; starting a drag cancels a running shift
- [x] Docs: user story E6-S8, DESIGN.md, README
- [x] Tests: unit (target math), e2e (latest group's nodes always visible through all 8 steps and back, no scroll when already visible, smooth in animated mode, immediate in instant mode, resume, works when zoomed)

- [x] Update the earlier pan/zoom test and story: zoom is kept while stepping, scroll now follows the newest group

**Checkpoint (awaiting your review):** present the sample (or one of your own larger diagrams) on a window smaller than the diagram and watch the view follow each new group. Tell me if you would rather it keep the group at the edge (minimal shift) than centre it, or zoom out when a group does not fit.

---

## Phase 5.5: Flip the diagram vertical / horizontal from the control screen (requested after review)

- [x] Pure helper that rewrites the flowchart direction (TD/LR) in the source before rendering, leaving everything else (comments, front matter, subgraph directions) alone
- [x] Render with a layout option (as written, vertical, horizontal); both control views and the presentation window use it
- [x] Control screen select for the layout, synced to the presentation window (`layout` message and in the snapshot); step and zoom are kept, and the presentation window moves to the newest group after the flip
- [x] Docs: user story E5-S8, DESIGN.md, README
- [x] Tests: unit (direction rewrite), e2e (flip on both screens, element keys and step preserved, back to as written, newest group in view after the flip)

- [x] Stack the two control views on horizontal layouts so the diagram is readable

**Checkpoint (awaiting your review):** flip a presentation between layouts on the control screen while the presentation window is open. Tell me if you want the layout saved with the presentation (so it opens the way you left it), or an option to also reverse the direction (right-to-left or bottom-to-top).

---

## Phase 5.6: Smooth movement of the presentation window (requested after review)

Measured first: the browser's built-in smooth scroll covers ~240 px in ~100 ms, which looks like a snap.

- [x] Own eased animation for view movement (ease-in-out, duration grows with distance), with pure easing/duration helpers
- [x] Follow-the-newest-group uses it in both reveal styles (the reveal style only controls the fade); resuming a window and `prefers-reduced-motion` still jump
- [x] Keyboard and button zoom (`+`, `-`, Zoom in/out) and Reset view animate; wheel and pinch zoom stay immediate because they follow the gesture
- [x] Any new input (drag, wheel, key, a new step) interrupts a running animation cleanly, with no drift or snap back
- [x] Docs: user story E6-S8, DESIGN.md, README
- [x] Tests: unit (easing, duration), e2e (glide takes a visible time and eases in and out, same in instant reveal style, interrupts, zoom steps and reset animate, quick successive steps end with the latest group in view)

- [x] Move view logic out of `PresentationPage` into `useViewport`

**Checkpoint (awaiting your review):** step through a presentation on a window smaller than the diagram, zoom with `+` and `-`, and flip the layout; check the movement now feels smooth. If any movement still feels abrupt, tell me which one (the glide when a group appears, zoom steps, the flip itself redraws instantly and does not yet cross-fade) and whether it should be faster or slower.

---

## Phase 5.7: Control screen: hidden full diagram and prominent narration (requested after review)

- [x] "Full diagram" is hidden by default; an icon button blows it up into an overlay (Esc, close button, or click outside closes it; focus returns to the icon)
- [x] The audience view takes the freed space; the layout stacking rule from Phase 5.5 is no longer needed
- [x] Narration for the active group appears the moment a group is revealed (fades in on every step), large and at the top of the side panel; placeholder at step 0 and for groups without notes
- [x] The hidden full diagram is still rendered, so pre-flight checks and the layout menu keep working
- [x] Docs: user stories E5-S1 and E5-S4, DESIGN.md, README
- [x] Tests: update the ones that assumed a visible full view; new e2e (hidden by default, icon opens, shows all elements, follows the layout menu, closes three ways, focus returns; narration updates on every step, is on screen, placeholder cases; axe scan with the overlay open)

- [x] Make the overlay fit the whole diagram on screen (width and height) instead of scrolling

- [x] Fix: group colors, the active-group tint and the ungrouped marker did not show on diagrams that color their own boxes (`classDef`, `style`, `linkStyle`), because Mermaid writes those as inline `!important`. Painting moved from stylesheet rules to `src/ui/paint.ts`, which appends later inline `!important` declarations and restores the original style when cleared
- [x] Add `samples/colored-boxes.mmd`: a very simple flowchart with colored boxes (`classDef`), listed in `samples/README.md` and covered by the samples test

**Checkpoint (awaiting your review):** present with the full diagram hidden and open it with the icon when you need it. Tell me if you want the full diagram to also be pinned (shown beside the audience view) as an option, or the narration shown even larger.

---

## Phase 5.8: Center the diagram in the presentation window (requested after review)

I read "presenter screen" as the presentation (audience) window, as in the earlier follow-the-newest-group request. Today the diagram sits at the top-left.

- [x] Center the diagram in the window, horizontally and vertically, when it is smaller than the window; when it is larger, start with its middle in view
- [x] Zoom keeps the content under the pointer or window centre fixed with a centered canvas (new pure math, replacing the fixed-origin math), including when zooming makes it cross from fitting to overflowing
- [x] Reset view, a layout flip, and a window opened at step 0 re-center
- [x] Update the earlier pan/zoom/follow tests that assumed a top-left start
- [x] Docs: user story E6-S2, DESIGN.md, README
- [x] Tests: unit (centered zoom math), e2e (small diagram centered at every step, zoom level, and layout; large diagram starts centered; Reset re-centers; zoom out re-centers; flip re-centers)

**Checkpoint (awaiting your review):** open the presentation window on your second monitor with a small diagram and a large one. Tell me if "presenter screen" meant the control screen instead, or if a large diagram should start at its top-left rather than its middle.

---

## Phase 7: Pen annotations on the presentation window (new user story E6-S9)

Decisions: draw in the presentation window, controls on the control screen (nothing extra in a recording); drawings last for the session until cleared; strokes are erased whole.

- [x] Pure drawing model: strokes in diagram coordinates, hit testing, erasing, smooth path, width and color validation, safe loading from storage
- [x] Messages: pen settings (tool, color, width) and clear-all, plus the pen settings in the snapshot
- [x] Drawing layer on the presentation window: pen draws, Alt-drag pans, hand pans, eraser removes strokes; strokes move and scale with the diagram; per layout; kept in sessionStorage across a reload
- [x] Control screen pen controls: tool, color swatches and custom color, point-width slider, Clear all drawings with confirmation, keys P / E / H; accessible
- [x] Docs: user story E6-S9, DESIGN.md, README, hints on the control screen
- [x] Tests: unit (model), e2e (draw with chosen color and width, pen does not pan, Alt pans, hand does not draw, strokes follow zoom and pan, eraser removes only what it touches, clear all with confirmation, reload keeps, layout separate, new window gets the tool, shortcuts, axe)

- [x] Fix: drawing listeners were re-registered on every render, which discarded a stroke in progress

**Checkpoint (awaiting your review):** draw on the presentation window with a mouse or a pen tablet on your second monitor. Not tried on real hardware: pen pressure, touch screens, and whether the cursor feels right. Tell me if you want undo for the last stroke, strokes saved with the presentation, drawings per step, or the strokes mirrored on the control screen.

---

## Phase 7: Pen annotations on the presentation window (new user story E6-S9)

Decisions: draw in the presentation window, controls on the control screen (nothing extra in a recording); drawings last for the session until cleared; strokes are erased whole.

- [x] Pure drawing model: strokes in diagram coordinates, hit testing, erasing, smooth path, width and color validation, safe loading from storage
- [x] Messages: pen settings (tool, color, width) and clear-all, plus the pen settings in the snapshot
- [x] Drawing layer on the presentation window: pen draws, Alt-drag pans, hand pans, eraser removes strokes; strokes move and scale with the diagram; per layout; kept in sessionStorage across a reload
- [x] Control screen pen controls: tool, color swatches and custom color, point-width slider, Clear all drawings with confirmation, keys P / E / H; accessible
- [x] Docs: user story E6-S9, DESIGN.md, README, hints on the control screen
- [x] Tests: unit (model), e2e (draw with chosen color and width, pen does not pan, Alt pans, hand does not draw, strokes follow zoom and pan, eraser removes only what it touches, clear all with confirmation, reload keeps, layout separate, new window gets the tool, shortcuts, axe)

- [x] Fix: drawing listeners were re-registered on every render, which discarded a stroke in progress

**Checkpoint (awaiting your review):** draw on the presentation window with a mouse or a pen tablet on your second monitor. Not tried on real hardware: pen pressure, touch screens, and whether the cursor feels right. Tell me if you want undo for the last stroke, strokes saved with the presentation, drawings per step, or the strokes mirrored on the control screen.

---

## Phase 5.9: Keep the address bar out of the recording (reported after review)

Cause: the presentation window is a browser popup, and Chrome always shows a small read-only address bar on popups. A web page cannot hide it (a security rule). Fullscreen hides it, but it needed a hidden key (`F`) and a gesture inside that window.

- [~] A visible one-click "Go fullscreen" hint on the presentation window, shown only while it is not fullscreen (so it never appears in a fullscreen recording), with a way to hide it; pointer input on it never draws or pans
- [ ] The control screen says what to do right after the window opens, and the window tells the presenter when fullscreen is on
- [ ] README: a "Recording without the address bar" section: fullscreen, wait for Chrome's "Press Esc" bubble to go, Chrome app-mode launch as an alternative (flagged as untried here), cropping in OBS
- [ ] Update the tests that assumed the window never contains a button; test that fullscreen hides the hint
- [ ] Docs: user story E6-S4, DESIGN.md

---

## Phase 8: Group editor replaces the Sequence tab (requested after review)

The Sequence tab did three things: edit narration, preview the build-up, and set the default reveal style. Narration moves into a larger editor for the selected group; the other two move to the Groups tab so nothing is lost. Reordering by drag and drop was already on the Groups tab.

- [x] Group editor: a large panel under the diagram showing the selected group's name, narration (large text area), elements (remove, remap), and actions (select its elements, add the selection, preview up to this step, delete)
- [x] The group list becomes a compact, draggable list (number, name, element count, badges for missing elements, order warnings and narration)
- [x] Preview controls (Prev, Next, Show all) and the reveal style move to the top of the Groups tab; a preview step also selects that group so its narration is shown; selecting a group or element ends the preview
- [x] Remove the Sequence tab (tabs are now Groups and References)
- [x] Rework the e2e tests that used the old group cards and the Sequence tab; new tests for the editor
- [x] Docs: user stories E3 and E4-S1, DESIGN.md, README, CLAUDE.md

- [x] Rename the editor test ids to `editor-panel` / `editor-elements` so list selectors (`group-N`) do not match them

**Checkpoint (awaiting your review):** edit narration for a few groups in the new editor, step through the preview, and check the layout on your screen size (the editor takes about 40% of the height under the diagram). Tell me if you want the editor taller or in a side panel instead, or the group list to show the narration text.

---

## Phase 8.1: Samples ship with groups, narration and references (requested after review)

- [x] New `.json` files for `request-flow`, `user-signup` and `incident-response`: named groups in a sensible order, narration for every group, and reference links
- [x] Narration added to the three samples already grouped by hand (`ci-pipeline`, `colored-boxes`, `order-fulfilment`); only empty `notes` were filled, so their groups, names and colors are untouched (originals backed up outside the project)
- [x] Test that every sample opens with nothing ungrouped, has narration on every step, and plays through on the control screen; `samples/README.md` updated

---

## Phase 8.2: Selecting a group shows the diagram up to its step (requested after review)

- [x] Selecting a group (its card, or one of its elements with a plain click) shows the diagram built up to that group's step; a **Show full diagram** button in the editor replaces "Preview up to this step" and shows everything again
- [x] Creating a group keeps the full diagram so the remaining ungrouped elements stay visible; shift-clicking to multi-select does not change the step; deleting or reordering keeps the view consistent
- [x] The group's tint stays visible in step view; the Prev/Next preview bar no longer has its own "Show all"
- [x] Update the tests that assumed the full diagram after selecting a group; new tests with real mouse clicks (hidden elements cannot be clicked in step view, Show full diagram restores them, creating groups keeps working)
- [x] Docs: user stories E3-S3 and E4-S1, DESIGN.md, README

**Checkpoint (awaiting your review):** open a sample, click through the groups and watch the diagram build up; use **Show full diagram** when you need to pick ungrouped elements. Tell me if you would rather keep the full diagram while editing and make the build-up a separate button, or have the build-up fade out the later groups instead of hiding them.

---

## Phase 8.3: "Show full diagram" as a checkbox (requested after review)

- [x] The editor's "Show full diagram" becomes a checkbox: checked shows everything, unchecked shows the build-up to the selected group's step, and it toggles both ways; it reflects the current state when a group is selected or created
- [x] Update the tests and the docs that called it a button

**Checkpoint (awaiting your review):** select a group, then tick and untick Show full diagram, and check it feels right when picking ungrouped elements.

---

## Phase 9: Floating narration window and End presentation (requested after review)

Decisions: the narration window sits in its place in the side panel until you drag it, then floats anywhere on the control screen (so there is no empty gap when it is at home); it remembers its place and size; End presentation asks first, closes the presentation window, and returns to the library.

- [x] Narration window: a title bar to drag it (mouse, and arrow keys when focused), kept inside the screen, resizable, position and size remembered, a button to put it back in the side panel
- [x] End presentation button on the control screen with a confirmation; it closes the presentation window (directly, and by message if the control screen lost track of it) and returns to the library
- [x] Tests: unit (clamping, saved-position parsing), e2e (drag, keyboard move, stays on screen, remembered after reload, dock, still updates on every step, resize remembered; end presentation closes the window, cancel keeps it, works after a reload of the control screen and with no window open); axe
- [x] Docs: user stories E5-S4 and a new E5-S9, DESIGN.md, README, CLAUDE.md

**Checkpoint (awaiting your review):** drag the narration window around on your real screen while presenting, and try End presentation with the presentation window on your second monitor (closing a fullscreen window and the macOS Space it lives in is not verified here). Tell me if you would rather End presentation stay on the control screen instead of going back to the library, or if the narration window should open floating from the start.

---

## Phase 10: Group labels (new user story E6-S10)

Decisions: the name stays the list name (and may now be empty, falling back to "Group N"); the label is separate text shown on the diagram for the active group only; it is placed in the nearest free space so it never covers a node, edge, edge label or subgraph border, and it is shown on the presentation window, the control screen's audience view, and the setup editor.

- [x] Data: optional `label` (at most 120 characters) on a group; empty names allowed with a "Group N" fallback
- [x] Pure placement logic: wrap text, find the nearest free rectangle around a group avoiding obstacles (rectangles and thin paths), fall back to just outside the diagram
- [x] Read the obstacles from the rendered SVG (nodes, edges sampled along their paths, edge labels, subgraph borders and titles)
- [x] A label layer drawn over the diagram in diagram units (scales with zoom), used on the presentation window, the control audience view, and the setup editor; only the active group's label; fades in
- [x] Group editor: label field; cards show a mark when a group has a label
- [x] Labels in the three new sample `.json` files
- [x] Tests: unit (placement, wrapping, schema), e2e (shows and swaps with the step, one at a time, never overlaps anything on any sample step or layout, close to the group, control and setup views, saved to the file, clearing removes it)
- [x] Docs: DESIGN.md, README, CLAUDE.md

**Checkpoint (awaiting your review):** give a few groups labels in a diagram of your own, step through it, and check where the labels land. On a dense diagram a label may end up a little further from its group, or just outside the diagram. Tell me if you would like the label to be allowed to overlap the empty inside of a subgraph's box less (or more), to sit above the group by preference, or to use a leader line when it is far away.

---

## Phase 10.1: Labels as plain larger text, switchable, placed by hand (requested after review)

Decisions: the label is one line of text without a box; a per-group "Show in presentation" switch; placement is automatic by default and can be dragged in the editor (offset from the group, so it follows the group); a hand-placed label is respected exactly and the editor warns if it covers something.

- [x] Data: `showLabel` (omitted when true) and `labelOffset` on a group; labels limited to 60 characters and a single line
- [x] Draw the label as one line of bold text, larger than the diagram's text, in a readable shade of the group's color with a white halo, no box
- [x] Placement: automatic as before, or at the saved offset from the group; the overlap check also reports whether a label covers anything
- [x] Editor: Show in presentation checkbox, drag the label in the editor's diagram (and arrow keys when focused), Reset to auto, a warning when it covers part of the diagram
- [x] Presentation window and control audience view hide the label when it is switched off; the editor shows it dimmed
- [x] Update the existing label tests and samples; new tests (switch, drag, keyboard nudge, offset persistence and use on the presentation window, reset, warning, single line and larger font, no box, contrast of the text colors)
- [x] Docs: story E6-S10 (updated), DESIGN.md, README, CLAUDE.md

- [x] Selecting a group in the editor scrolls its label into view when it is off the visible part of the diagram

**Checkpoint (awaiting your review):** drag a few labels in the editor of a diagram of your own, switch one off, and present it. Tell me if the label font should be larger or smaller, or if you want a second text option (for example a label above the whole diagram instead of next to a group).

---

## Phase 11: Present from the edit screen (requested after review)

Decisions: the button opens the control screen and the presentation window in one click; with unsaved changes it asks first (save and present, discard and present, cancel), because the control screen shows what is saved on disk; it is disabled until the presentation can be played; the presentation window handle is shared so it is reused, not reloaded, when it is already open.

- [x] Shared presentation-window helper (open, or focus if already open) used by both the edit screen and the control screen
- [x] Present button in the edit screen header, disabled (with the reason) when there are no groups or the presentation is not playable
- [x] Prompt when there are unsaved changes: Save and present, Discard changes and present, Cancel; a failed or conflicting save cancels and leaves no stray window; no second unsaved-changes prompt
- [x] Tests: button states, one-click present with and without unsaved changes, each prompt choice, save conflict, window reuse, keyboard (Escape), axe
- [x] Docs: user story, DESIGN.md, README, CLAUDE.md

- [x] The control screen's "Focus presentation window" no longer reloads the window (it used to reset drawings)

**Checkpoint (awaiting your review):** click Present ▶ with and without unsaved changes in Chrome and check the pop-up opens each time. Tell me if "Discard changes and present" should instead keep the edits (for example by staying in the editor) or if you want Present to be allowed even when elements are ungrouped.

---

## Phase 12: A tidier group editor (reported after review)

Problems in the screenshot: name and label fields misaligned, label options and placement crammed together, buttons floating on their own row, and everything at the same visual weight.

- [x] Header: color dot, "Group N of M", the name as a large title field, and the actions grouped on the right (view toggle, select/add, delete)
- [x] Three titled sections with consistent spacing: Narration (large), Label on the diagram (field with a character count, show switch, placement status and reset, warning), Elements (tidy list)
- [x] Consistent field heights, spacing, and secondary text that still meets contrast; responsive when the column is narrow
- [x] Keep every control's accessible name and test id so behaviour and tests are unchanged; screenshots at two window widths
- [x] Docs: README, DESIGN.md note

- [x] Layout tests at three window widths (sections, no clipping or overflow, one-row header, consistent sizes, contrast)

**Checkpoint (awaiting your review):** open the editor at your usual window size and tell me what still feels cluttered. I only redesigned the group editor panel; the group list and the other tabs are unchanged.

---

## Phase 13: Collapsible Mermaid source panel (requested after review)

Decisions: collapsed by default every time the edit screen opens; the render error and the group/ungrouped counts move to a status bar above the diagram so they are never hidden when the panel is collapsed; a render error offers a button that opens the panel.

- [x] The source panel collapses to a narrow rail with a toggle (`aria-expanded`, keyboard operable); the diagram and editor use the freed width
- [x] Status bar above the diagram: counts, "playback is blocked" note, and the render error with an "Edit source" button
- [x] Update tests that type into the source (they open the panel first); new tests (default collapsed, toggle, errors visible while collapsed, width given to the diagram, text survives collapsing, keyboard, axe)
- [x] Docs: README, DESIGN.md, CLAUDE.md

- [x] Fix a race in the test helper that typed into the source before the edit screen had loaded

**Checkpoint (awaiting your review):** open an edit screen and check the collapsed rail and the status line feel right. Tell me if you want the open/closed choice remembered between visits instead of always starting collapsed.

---

## Phase 14: A tidier control screen header (reported after review)

Problem in the screenshot: unlike things sit in one strip with no grouping or hierarchy (two dropdowns with bare labels, a link, a status line, and three buttons in different styles).

- [x] Regroup the header into zones: the presentation (back link, name, Edit), display settings (Reveal style, Layout as labelled fields), the presentation window (a status pill with a dot, Send to other display, the main Focus/Open button), and End presentation set apart
- [x] One consistent control style: 34 px height, rounded, custom dropdown arrows, a clear primary action, a restrained danger style; wraps sensibly in a narrow window
- [x] Keep every accessible name and test id; add a layout test (zones, one row at wide widths, wrapping at narrow, consistent sizes) and a contrast check; screenshots at two widths
- [x] Docs: README, DESIGN.md

**Checkpoint (awaiting your review):** I redesigned the header strip shown in your screenshot. The other presentation controls on the control screen (the step footer, the Drawing section, the Audience view buttons) are unchanged. Tell me which of them to restyle next.

---

## Phase 15: JSON viewer in the left panel (requested after review)

Decisions: a "JSON" button sits next to "Mermaid source" in the collapsed rail; one panel is open at a time; the viewer is read-only, shows the presentation's `.json` exactly as Save would write it (including unsaved edits, and says so), and is color coded by token type with colors that pass the contrast check.

- [x] Pure tokenizer that colors pretty-printed JSON (keys, strings, numbers, true/false, null, punctuation) and reproduces the text exactly
- [x] Left rail with two buttons; the open panel has a hide button and a switch to the other panel; the JSON panel is wider; default stays collapsed
- [x] `JsonPanel`: file name, a note when it includes unsaved changes, the colored read-only text, wrapping long lines, focusable and scrollable
- [x] Tests: unit (tokenizer), e2e (rail buttons, one panel at a time, content equals what Save writes, live update with unsaved note, colors, wrapping, keyboard, width, axe)
- [x] Update the earlier source-panel tests only where the new buttons change what they see; docs: README, DESIGN.md, CLAUDE.md

**Checkpoint (awaiting your review):** open the JSON view on a presentation of your own and check the colors and the width read well. Tell me if you want a Copy button, the JSON view to be editable, or a view of the other file (the `.mmd`) as colored text too.

---

## Phase 16: Save the presentation zoom (requested after review)

Decisions: the control screen has the Save zoom button (the presentation window is chrome-free for recording); the window reports its zoom to the control screen; the zoom is stored in the presentation JSON as `zoom`; it is applied once when the window first gets that presentation, never overriding a zoom you set in the session; Reset view goes back to the saved zoom.

- [x] Data: optional `zoom` (25% to 400%) in the presentation JSON, rounded; kept through every edit
- [x] The presentation window sends its zoom to the control screen (on change, and when it gets a presentation); the control screen shows it
- [x] Control screen: zoom readout, **Save zoom** (disabled with no window or when unchanged), a confirmation, **Clear saved zoom**, errors shown inline; saving merges into the latest file on disk
- [x] The window opens at the saved zoom, centered, without a flash; reload returns to it; saved zoom never overrides a zoom set in the session; Reset view uses it
- [x] Tests: unit (schema), e2e (readout, save writes the file, reopen and reload use it, reset, clear, per-presentation, edits keep it, JSON view, axe)
- [x] Docs: README, DESIGN.md, CLAUDE.md

**Checkpoint (awaiting your review):** zoom the presentation window to the size you like on your real monitor, press Save zoom, close the window and present again. Tell me if you also want the saved zoom to be settable from the edit screen, or the scroll position saved along with it.

---

## Phase 17: Group numbers on diagram elements (requested after review)

Decision: color alone makes group relationships hard to read, so each grouped element in the setup diagram carries a small badge with its group's step number, in the group's color. Badges follow the preview (hidden with their element).

- [x] `Decoration.numbers`; `DiagramView` draws the badges (node and subgraph top-left corner, edge midpoint)
- [x] Tests: e2e `badges.spec.ts` (badge shows the group's number on every grouped element)
- [x] Click a badge: menu to remove the element from its group (`onBadgeClick`)
- [x] Drag an element, or its badge, onto a group card to move it there (the whole selection moves if the element is part of it); tested in `badges.spec.ts`
- [x] Docs: CLAUDE.md

**Checkpoint (awaiting your review):** open a presentation and check the badges read well. Tell me if you want them on the presentation window too, or a toggle to hide them.

---

## Phase 13: Editor conveniences (requested after review)

Decisions: wheel zoom on the presentation window pulls the point under the pointer toward the window centre when zooming in (30% per step, `WHEEL_CENTER_PULL`) and keeps it fixed when zooming out; empty groups are allowed and can be created (named) or deleted; ungrouped elements keep the amber dashed outline; the diagram/editor divider is draggable; the edit diagram can be zoomed; the control screen's audience view mirrors, zooms and pans the presentation window; elements can be highlighted and arrows animated from a menu, or automatically for the newest group; none of that is saved.

- [x] Presentation wheel: a plain wheel zooms (already so); zooming in also draws the point under the pointer toward the window centre; test updated in `e2e/panzoom.spec.ts`
- [x] Delete empty groups: a × on each empty group card and a "Delete empty groups (N)" button above the list (`GroupPanel`); `e2e/emptyGroups.spec.ts`
- [x] New empty group: "New empty group…" opens a dialog asking for the name (default "Group N"), creates the group with no elements and opens it in the editor; test in `e2e/emptyGroups.spec.ts`
- [x] Ungrouped elements dashed: confirmed they already get the amber dashed outline in the edit diagram (hidden while a step preview is on); test `e2e/ungroupedDashed.spec.ts`
- [x] Movable divider between the diagram and the group editor (`EditorSplitter`): drag, arrow keys (Shift for larger steps), Home/Escape/double-click to reset, height remembered in localStorage (`dp.editorHeight`); `e2e/editorSplitter.spec.ts`
- [x] Edit diagram zoom: − / % / + buttons (25% to 400%, % resets to fit) and Ctrl/Cmd + wheel in `DiagramView`; resets on re-render; `e2e/setupZoom.spec.ts`
- [x] Zoom from the control screen: the wheel over the audience view (or full diagram) and the `+` `-` `0` keys zoom the presentation window (`zoomBy` message, around the diagram point under the control screen pointer); test in `e2e/savedZoom.spec.ts`
- [x] Control screen audience view mirrors the presentation window: drawn at the same zoom and position (`viewport` message), the wheel zooms it instead of scrolling, dragging pans it (hand tool), no scrollbars; falls back to the old fitted, scrollable view when no window is open; tests in `e2e/savedZoom.spec.ts`
- [x] Highlight from the control screen: clicking an element in the audience view opens a menu (Highlight / Remove highlight / Remove all highlights) and the element gets a shadow on both screens (`highlight` message, `ElementMenu`, `data-highlight`); a "Highlighted (N)" list in the side panel removes each one individually (also when it is not on screen); session only; test in `e2e/savedZoom.spec.ts`
- [x] Animate arrows: clicking an arrow adds "Animate ▸" (Dots, Dashed) and "Stop animation" to the element menu; dots run along the arrow toward its head, dashed turns the arrow into running dashes; shown on both screens (`flows` message, `StaticDiagram flows`); an "Animated arrows (N)" list stops each one; test in `e2e/savedZoom.spec.ts`
- [x] Auto emphasis: "Auto highlight" and "Arrow animation" switches on the control screen; when on, the newest group's elements are highlighted and its arrows animated (dashed), and the earlier group's go as the next one appears; hand-made ones are kept; test in `e2e/savedZoom.spec.ts`
- [x] Docs: this phase, DESIGN.md (sections 5, 6, 21), USER_STORIES.md, CLAUDE.md

- [ ] Investigate failing e2e tests: `setup.spec.ts` "marquee selects", `groupEditor.spec.ts:191` "real mouse", `labels.spec.ts:359` and `:475` (label drag); the first two failed before this phase, the label ones and the incident-response ones still fail with the splitter removed, so they come from something else (likely the sample now having 12 groups). `editorLayout.spec.ts` expects 11 groups in `samples/incident-response.json`, which now has 12
- [ ] Ungrouped marker: decide whether it should stay visible during a step preview, or be heavier / tinted (waiting for your answer)
- [ ] Decide whether an empty group should block playback
- [ ] Decide whether highlights, animations and the auto-emphasis switches should be saved with the presentation
- [ ] README: nothing known to be missing, but re-check it against the app after the next round of changes
- [ ] Decide whether the left source panel and the right Groups column should also be resizable

**Checkpoint (awaiting your review):** try the wheel zoom at the edge of a large diagram, create and delete empty groups, drag the divider, and zoom the edit diagram. Tell me if the 30% centre pull feels too weak or strong.

---

## Phase 16: Reposition elements on the presenter screen (requested after review)

Decisions: dragging a node in the control screen's audience view moves it (dragging empty space still pans); the move shows on the presentation window; arrows attached to a moved node are re-routed as straight lines between the node edges and their labels follow; subgraph boxes do not move; positions last for the session unless saved (Phase 17), and are cleared by "Reset positions"; a layout flip shows only positions saved for that layout.

- [x] Pure helpers (`src/diagram/reposition.ts`): node offsets, rect-edge clipping, edge re-route, label shift; unit tests
- [x] `StaticDiagram offsets` prop applies them (nodes, edges, labels, animated dots follow)
- [x] `positions` message and snapshot field; control screen drag on a node (diagram units, any zoom), "Reset positions" button
- [x] e2e: drag a node, edge endpoints follow, presentation window matches, reset
- [x] Docs: USER_STORIES (E5-S13), DESIGN.md section 21, README, CLAUDE.md

**Checkpoint (awaiting your review):** drag nodes in the audience view and check arrows follow.

---

## Phase 17: Save moved positions (requested after review)

Decisions: `Meta.positions` = `{ layout, offsets }`, written only on request ("Save positions" in the Moved elements section, "Clear saved positions" removes it); saved offsets are applied when the control screen opens and whenever the current layout equals the saved one (a flip to another layout shows none); like the zoom, saving merges into the latest file on disk; keys of elements that no longer exist are ignored.

- [x] Model: `positions` in `MetaSchema` (finite, bounded), `setSavedPositions`, unit tests
- [x] Control screen: load saved positions, Save / Clear buttons, status text
- [x] e2e: save, reload the control screen, positions return; clear; other layout shows none
- [x] Docs: USER_STORIES E5-S13, DESIGN.md, README, CLAUDE.md

---

## Phase 18: SVG import spike (requested; brainstormed with you)

Goal: find out how well an arbitrary SVG (Excalidraw, draw.io, Figma, Inkscape) can be split into revealable units before designing the feature. Findings: `spike/SVG_FINDINGS.md`. Mermaid flowcharts stay as they are and further Mermaid diagram types are still planned (see Phase 6); SVG is an additional source, not a replacement.

- [x] Spike: real Excalidraw exports (`spike/excalidraw/export.mjs`), structure dumped and measured in Chromium
- [x] Measure the glue heuristic (text into smallest enclosing shape): 3/3; arrow-endpoint guess fails when a container encloses the endpoints (needs ranking fix)
- [x] Find: `embedScene` payload carries element ids, container binding, arrow bindings and groups, and maps 1:1 to top-level `<g>` in DOM order
- [x] Write findings (`spike/SVG_FINDINGS.md`)
- [x] Decision: the importer targets standard `.svg`, not a particular tool; tool-specific adapters are optional extras. The Excalidraw run stays as one data point; other standard SVGs (draw.io, Figma, Inkscape, hand-written) are added to the fixture corpus as they become available (not blocking)

**Checkpoint (reviewed):** decisions made.

Decisions for Phase 19 onward:
- Source: any standard SVG. No tool is required; tool-specific help is optional and sits behind the generic path.
- Baseline: explicit `Meta.base` set (always visible), not a step 0 group. A step 0 group would need an order and narration and would blur "array order is the sequence".
- Draft groups on import (one group per top-level unit in reading order): configurable in settings, default off.
- Excalidraw `embedScene` adapter: not first. Build the generic path (Phases 20 and 21), then add the adapter last in Phase 21 as an optional enhancement.

---

## Phase 18.1: SVG test samples (requested)

Standard, tool-neutral SVGs in `samples/svg/` for the Phase 20 to 23 tests and as samples, each covering a different structure. They stay in the `samples/svg/` subfolder (you pointed the library there); Phase 20 gave three of them a `.json`. (First placed in `tests/fixtures/svg/`, moved on request.)

- [x] Hand-written samples: `layered-architecture.svg` (ids, nested groups, container, marker arrows), `flat-no-ids.svg` (no ids, no viewBox, sibling shape and text), `steps-convention.svg` (`step-1`..`step-3` group ids), `hostile.svg` (script, event handlers, external references, foreignObject; for the sanitiser)
- [x] Copy the two Excalidraw exports from the spike (`excalidraw-plain.svg`, `excalidraw-embed.svg`) as real-world data points
- [x] `samples/svg/README.md` says what each file is for; all six render in Chromium (`spike/render-svg-fixtures.mjs` makes a contact sheet through `<img>`, where scripts do not run) and only `hostile.svg` is meant to be unsafe

---

## Phase 19: Diagram source seam (no behaviour change)

Goal: put one interface between the app and the diagram format so SVG, and later more Mermaid diagram types, plug in without touching the model, reveal, labels, pen or player code. The Mermaid flowchart becomes the first implementation. Do not start until the Phase 18 checkpoint is reviewed.

- [x] Read how `render.ts`, `elements.ts`, `DiagramView`, `StaticDiagram`, `obstacles.ts` and `direction.ts` depend on the flowchart; list the flowchart-only parts (direction flip, node repositioning, edge endpoints) in DESIGN.md
- [x] Define `DiagramSource` (`render`, `extractElements`, `capabilities` such as `flip`, `reposition`, `arrowAnimation`) and a registry keyed by source kind; Mermaid sources are keyed by detected diagram type (flowchart first) so a state, sequence or ER extractor can be added later as one more entry
- [x] Move the existing flowchart code behind it; the views ask `capabilities` instead of assuming (flip and reposition controls hidden when unsupported)
- [x] `Meta.source` optional (`"mermaid"` default; `"svg"` is added in Phase 20 with the reader), written only when not Mermaid, so nothing writes it yet; `formatVersion` unchanged unless the schema needs it; unit test that old files load unchanged
- [x] All existing unit and e2e tests pass unchanged (compare against the known failures listed in the investigation task); fixtures untouched

Notes: the two e2e tests that called `buildIndex(svg, r.renderId, r.db)` in the page (`performance.spec.ts`, `setup.spec.ts` strict-security) now call `r.buildIndex(svg)`. The error for an unsupported Mermaid type now ends "Supported: flowchart." (the e2e only matches "not supported yet"). 165 unit tests pass; the full e2e run has 8 failures, all in the incident-response sample or the label and real-mouse tests already listed in the investigation task below. There is no git history here, so I could not diff against a clean run; the failing assertions are about sample data (narration, label for a step), not rendering.

**Checkpoint (awaiting your review):** nothing visible should change; confirm the samples and the player still behave the same.

---

## Phase 20: SVG import MVP

Goal: open an SVG, click or marquee elements into groups, play it. Reveal toggles opacity on the leaf paint nodes of a unit, never on an ancestor `<g>`.

- [x] Sanitise and normalise on import (`src/diagram/svg/sanitize.ts`, `css.ts`): DOMPurify (SVG and HTML profiles; no scripts, `on*`, animation, `foreignObject`, or outside references; `data:` images and `#` references kept), the file's own CSS cleaned and scoped to `svg.dp-svg`, a `viewBox` from width/height when missing, fluid width, warnings listed; 23 unit tests including `hostile.svg`. Decision: `foreignObject` is dropped (DOMPurify refuses HTML inside SVG on purpose, as a defence against mutation XSS); draw.io's plain `<text>` fallback is kept. A browser check that `hostile.svg` runs nothing is in the e2e task below
- [x] Storage: `<name>.svg` + `<name>.json`; library lists both kinds (`LibraryEntry.source`); a `.mmd` and `.svg` with the same base name is reported as unreadable, not silently picked; a `.json` that disagrees with its diagram file is explained; `Meta.source` now `"mermaid" | "svg"`, `diagramType` also allows `"svg"`; contract suite and `FsRepository` tests extended
- [x] Setup: "New from SVG" in the New presentation dialog (file or pasted text, checked with the sanitiser before anything is written, name taken from the file name); no Mermaid source panel for SVG presentations; the notes about what was removed show above the diagram
- [x] `SvgSource` (`src/diagram/svg/units.ts`, `render.ts`): leaf paint nodes, keys `g:<id>` when a unique id exists, otherwise `p:<index path>`; pure `buildUnits` over a measured scene tree (`{path, tag, id, bbox, text, children}`); fixtures measured once in Chromium like the Mermaid ones
- [x] Click selects the unit under the pointer; marquee selects units fully inside (union of a unit's boxes). Alt-click and Shift-click drill-down moved to Phase 21 with merge and split (see the unit rules note)
- [x] Baseline: units marked always visible (`Meta.base`, written only when non-empty); `reconcile` does not count them as ungrouped; setup has *Mark selection always visible* and a list with × (SVG only)
- [x] Badges, labels, highlights, pen and zoom work on SVG units (union box top-left, path midpoint for open paths); flip and reposition hidden through `capabilities`. Also: labels stay inside the viewBox when they can, containers are border-only obstacles, hit areas of connectors drop inherited markers
- [x] Sample SVG presentations with groups and narration: `samples/svg/layered-architecture`, `steps-convention`, `flat-no-ids` (`.json` beside each `.svg`; they stay in `samples/svg/`, where you pointed the library); `e2e/svg.spec.ts` (7 tests: import and save, marquee, playback of the three samples, hostile SVG runs and fetches nothing and the page keeps its own style, rejected text, name clash, Mermaid unchanged)
- [x] Docs: USER_STORIES (E1-S6), DESIGN.md section 23, README (*SVG diagrams*), CLAUDE.md

Unit rules for the MVP (`src/diagram/svg/units.ts`, pure over the DOM, no layout needed so jsdom can test it): (1) descend through single-child wrapper groups; (2) each child of the content root is one unit, except a full-size background rect, which is left visible and unselectable; (3) a group that contains two or more child groups with ids is split: its own leaves are one unit and each child group is processed the same way; (4) a group whose children are all stroke-only leaves (two or more) is split into one unit per leaf (connector bundles). Keys are `g:<id>` for a unique id, else `p:<index path>`. Gluing a label to its box, containers and arrow endpoints are geometry heuristics and stay in Phase 21. Alt-click and Shift-click to drill into a unit or select its parent are deferred to Phase 21 with merge and split, because mixed granularity needs a rule for leaves that belong to two units.

**Checkpoint (awaiting your review):** import one of your own diagrams and present it.

---

## Phase 20.1: Arrow animation for SVG (reported after review)

Cause found by reading the code: the element menu and the *Arrow animation* switch decide what is an arrow with `key.startsWith("e:")` (Mermaid's edge keys), which SVG keys (`g:`, `p:`) never match; `StaticDiagram` also animates only a `path`, so SVG connectors drawn as `line` or `polyline` could not animate either. This brings forward the arrow animation task of Phase 23.

- [x] Decide arrows by the element's kind in the index, not by its key prefix (menu, Auto animation)
- [x] `StaticDiagram`: animate a `line`, `polyline` or `path`; for an arrow made of several strokes (an Excalidraw arrow is a shaft plus two head strokes) animate only the longest and leave the arrowhead still; the dots copy drops inherited markers
- [x] A unit whose leaves are all stroke-only lines is an arrow candidate (`kind: "edge"`), so multi-stroke arrows qualify; the browser drops candidates whose longest stroke closes on itself (a transparent box's outline), which also fixes outlines being offered "Animate" before this phase
- [x] Tests: unit (kind of a multi-stroke arrow), e2e (3 tests in `e2e/svg.spec.ts`) (menu offers Animate for an SVG arrow, dots and dashed appear on both screens' diagram, Auto animation marks the newest group's arrows)
- [x] Docs: README, DESIGN.md section 23, USER_STORIES E1-S6, TODOS Phase 23 first task

---

## Phase 20.2: Visible selection in the editor (reported after review)

Selected elements only had a thin blue drop-shadow (`data-selected`), which is easy to miss next to the amber dashed ungrouped outlines and on 2px lines.

- [x] `paint.ts`: a selected element gets a solid blue outline (`#2563eb`, 3.5px, 4px for arrows, no dashes) declared last so it wins over its group color and the ungrouped marker; applies to Mermaid and SVG alike; the glow stays
- [x] Tests: `declarations` unit tests, e2e for SVG (outline on a box and an arrow, both stay selected, empty space deselects). Full e2e run: the same 8 known failures; `savedZoom.spec.ts:108` failed once in the full run and passed 3 of 3 alone (timing flake, it uses a second window)
- [x] Docs: README, DESIGN.md section 23

---

## Phase 20.3: Selection and background on clipped, outlined SVGs (reported after review)

Reported with `vecteezy_basic-circle-infographic-template-with-8-steps-process-or_11736367.svg` (4.9 MB, Cairo-style export: 1,169 clipped groups each holding one gradient-filled path, text turned into glyph paths, no ids). Reproduced: the first click selected the background, which is a clipped gradient path rather than a rect, so it was not recognised as the background; and the blue outline and glow were invisible because each shape sits in a group whose `clip-path` is its own outline, and a clip crops everything drawn on its content.

- [x] Selection is drawn as an overlay box above the diagram (SVG only), in diagram units, so no clip can hide it; hidden in a step preview when the element is not revealed; the box and the marquee use the clip-aware visible box (`visibleRect` in `src/diagram/geometry.ts`: the element's box intersected with each clipping ancestor's clip box), so a shape whose geometry is bigger than its clip is boxed as it shows
- [x] A leading unit whose box covers (nearly) the whole canvas is the background: left visible, not selectable (`withoutBackground` in `buildIndex`, measured, in addition to the layout-free full-size rect rule); on the vecteezy file 1,194 units became 1,193
- [x] Small clipped fixture `samples/svg/clipped-shapes.svg` (shape 1's geometry is bigger than its clip) and two e2e tests (background fixed, box matches the visible part and follows zoom, shift-click adds, empty space clears; no box for an unrevealed element in a step preview); the vecteezy file checked by hand with a click and a marquee (138 units around the first pill). Full e2e: the same 8 known failures
- [x] Docs: README, DESIGN.md section 23, TODOS note on what such files still need (Phase 21)

---

## Phase 20.4: Ungrouped highlight, border drag, hidden-overlay background (reported after review)

- [x] Ungrouped elements in an SVG get a dashed amber box above the diagram (same overlay approach as the selection box, hidden for elements a step preview has not revealed); a "Highlight" checkbox in the status bar turns it off (default on, not remembered), and a "Select" button next to the ungrouped count selects every ungrouped element (SVG and Mermaid). Mermaid keeps its always-on dashed amber outline
- [x] The border of a selected SVG element's box is a 12px drag handle: dragging it moves the selection onto a group card like dragging the element; a plain click on it keeps the selection (`data-selection-handle`)
- [x] Bug: on the control screen the hidden full-diagram overlay has no layout, so `withoutBackground` skipped detection and the gradient background became "Shape 1", blocking playback ("Not in any group: Shape 1"). It now measures an off-screen copy when the diagram has no size
- [x] e2e: ungrouped boxes, toggle and Select; border drag onto a group card; control screen not blocked with a gradient background (fails without the fix). `svg.spec.ts`: 16 passed. Confirmed working on the vecteezy file by the author
- [x] Docs: README (Ungrouped elements, Dragging a selection), DESIGN.md section 23

---

## Phase 21: Automatic units and drafting

**Scope change decided at the start (author to confirm at review):** units stay derived, never stored, so existing presentations keep their keys. "Gluing" is therefore done through containment at selection and draft time (select inside a shape, draft groups with a shape's labels and contents), not by merging units in the model. Merge/split, Alt-click drill-down, the layers panel and the Excalidraw adapter need stored unit data and are left for a later phase unless you want them first.

- [x] Containment (`src/diagram/svg/glue.ts`, pure, 9 unit tests in `tests/svgGlue.test.ts`): a label belongs to the smallest shape that holds it; containers stay separate units; arrow endpoint suggestions rank by distance then smallest area and exclude containers; reading order. Surfaced as the "Select inside" button (a selected shape plus everything inside it). "Select similar" not done. On the vecteezy file Draft groups turns 1,193 elements into 34 groups
- [ ] Last, optional: Excalidraw `embedScene` adapter: decode the payload with size caps, validate the 1:1 mapping (count and text/non-text agreement per index), use exact ids, bound text, arrow endpoints and Excalidraw groups; fall back to the heuristic path on any mismatch
- [ ] Merge and split unit controls for cases the heuristics get wrong, and Alt-click to select a child of a unit and Shift-click its parent (moved from Phase 20: a leaf that belongs to two units needs a rule for reveal and for ungrouped counts)
- [ ] Layers panel (tree with names) for SVGs with structure (Figma, Inkscape)
- [x] Settings: `src/ui/settings.ts` (localStorage, guarded; there was no settings place to reuse); "Create draft groups when importing" checkbox in the New presentation dialog for SVG (default off, remembered)
- [x] Draft groups: one group per top-level shape in reading order holding what is inside it (a label, nested shapes, arrows drawn inside); an arrow joins the later of its two suggested endpoints; ids like `step-1` / `group-2` lead groups in number order first. Runs once on import when the setting is on (flag in sessionStorage, applied when the diagram is laid out) and as the "Draft groups from ungrouped" button otherwise (only ungrouped elements)
- [x] Tests: unit (glue, 243 pass in total) and e2e (Select inside + Draft on the layered sample, the import option on and off, the vecteezy file by hand). Full e2e: 274 passed, 8 failed (the same 8 known ones). Docs: README, DESIGN.md

**Checkpoint (awaiting your review):** import a diagram with labelled boxes, arrows and a container and check the draft.

---

## Phase 22: Replace the diagram and keep the groups

- [x] "Replace diagram…" for an SVG presentation (header button, `ReplaceDiagram.tsx`): match old to new by key (a `g:` id is trusted; a `p:` index only when the fingerprint agrees too), then by fingerprint (kind, text, leaf shapes, then nearest by position and size within 12% of the diagram) computed from the old SVG still on disk (`src/diagram/svg/match.ts`, pure; `fingerprint.ts`, browser); nothing extra stored. Fixing the rest by hand uses the existing remap and drag
- [x] Unmatched keys become orphans through the existing `reconcile` (`remapKeys` renames groups and the always-visible list; keys with no partner stay) and are fixed by drag; the dialog reports matched (by id / by fingerprint), not found and new, and lists the group members that will need fixing, before Apply
- [x] Unit tests for the matcher (7: move, rename, insert, delete, ambiguity, p: key reuse) and `remapKeys`; e2e (insert + move + rename keeps the groups and reports the rename; non-SVG text is refused and nothing changes). Full run: 251 unit, 276 e2e passed, the same 8 known failures
- [x] Docs: README, DESIGN.md section 23

**Checkpoint (awaiting your review):** edit a diagram in your tool, re-export, replace, and check the groups survive.

---

## Phase 23: Arrow animation for SVG units and polish

- [x] Arrow animation for SVG: done early as Phase 20.1 (units made only of strokes are arrows automatically; there is no manual "treat as arrow" yet, add one only if the heuristic proves wrong in practice)
- [ ] Revisit the unsupported features list (reposition, flip) now that SVG exists; decide per feature whether to add or keep hidden
- [ ] Docs, then the final review

---

## Phase 24: Effects and props, the model and playback (proposed, design in DESIGN.md section 24)

Goal: make a presentation richer by adding **props** (text and images the author puts on the canvas) and **effects** (what happens when a step is reached: typed text, an image popping up, hiding a part of the diagram, and more). Works for Mermaid and SVG presentations. Decisions settled before it started are listed at the end of this phase.

- [x] Model (pure, `src/model/effects.ts`): `Meta.props` (text: content, style, size; image: asset name, size) each with a canvas position; `Group.effects` (type, target prop or element key, `with` or `after` the group, delay, duration, easing); optional fields only, so old files load unchanged; zod schemas with caps (counts, text length, numbers in range)
- [x] `effectState(meta, step)`: what is visible and hidden at step N is a pure fold over effects 1..N (like `visibleKeys`), so going back, jumping and reloading always show the right state; the animations are only for a forward step. Unit tests including back and jump
- [x] Assets (`src/storage/assets.ts`, repositories, contract tests; images are also sniffed by their first bytes so the name is not trusted): images are copied into `<name>.assets/` in the library folder (not embedded in the JSON), referenced by file name; repository support for add, read, delete and rename (`FsRepository`, `MemoryRepository`, contract tests); accepted types png, jpeg, gif, webp (no SVG props at first, since an SVG image is a second sanitiser to get right), size cap, a clear error otherwise; unused assets are reported, not silently deleted
- [x] Effects that point at nothing (a missing prop, an element not in the diagram, typing on an image) are reported by `effectProblems` as a warning on the control screen and block nothing (decided: warn only); an image that is missing from the assets folder is reported the same way
- [x] Props layer (`src/ui/propLayer.ts`, `useEffectView.ts`; drawn into the diagram's own SVG so it follows pan and zoom): draws props and runs effects, used by `StaticDiagram` in the presentation window and the control screen's audience view, so both show the same thing; steps arrive as they do today, no new sync message needed for state (the snapshot has the step); effects respect `prefers-reduced-motion`
- [x] First effects: typewriter text, image pop (scale and fade), show and hide a prop, hide or show a diagram element (by key). Delay and duration apply to props; a diagram element fades with the normal reveal (400 ms), so its delay and duration are not used yet
- [x] Tests (typecheck clean; 276 unit; full e2e 283 passed, the same 8 known failures): unit (12 effects/schema, 5 extent, 4 asset contract cases x2 repositories), e2e `effects.spec.ts` (7: both windows, back and jump, reload at a later step, grown canvas, missing image, dangling effect, invalid file, instant mode); sample `samples/effects-demo.*` with an assets folder

- [x] Added during the work: the canvas grows to hold props placed outside the diagram (`src/diagram/extent.ts`: the viewBox only ever grows), because the window would otherwise cut them off; text size is an estimate, so a very long line may be slightly clipped until Phase 25 measures it

**Checkpoint (awaiting your review):** open the `effects-demo` sample (copy `samples/effects-demo.*` and the `effects-demo.assets` folder into your library) and step through it; then hand-edit its JSON to add your own text and image.

---

## Phase 25: Effects and props, authoring

Design notes (decided while planning): props live on the setup canvas in diagram units and are drawn by the same `drawProps` as playback, with an editing overlay (hit boxes, a selection box with corner handles) above them; a prop that is not on screen at the previewed step is drawn faint so it can still be placed; while a drag or resize is in progress the prop is moved in the DOM and committed on release, so the diagram is not rebuilt mid-drag; "edit text inline" is a Props panel field that a double-click on the prop jumps to; a diagram element becomes an effect's target through "Use selected element".

- [x] Setup screen: an Effects section in the group editor (`EffectsEditor.tsx`) listing the active group's effects in order, with add (one button per type, aimed at the selected prop or, for fade in/out, the selected diagram element), edit (type, target, "Use selected element", timing, delay, duration), reorder, remove, and the problems of each effect
- [x] Props tab (`PropsPanel.tsx`): Add text, Add image… (file picker, several files), and an image file dropped on the diagram lands where it was dropped; each image is copied into the assets folder under a safe, unique name (`addImages.ts`), max 10 files at once, bad files are reported by name and the rest still go in
- [x] Place props on the canvas (`propEditor.ts`): drag to move (snaps to the diagram's edges and centre lines, Alt turns snapping off, guides are drawn), corner handles resize in proportion (text scales its font size), arrow keys nudge (Shift for 10), Delete removes (and removes the effects that used it), text and numbers are edited in the Props panel (a double-click on a text prop jumps to its field)
- [x] Preview: stepping the step preview forward by one runs the effects; "Play effects" shows the group's step and plays them; a prop that is not on screen at the previewed step is drawn faint (30%) so it can still be placed; the full diagram shows every prop
- [x] Control screen: a strip lists the step's effects with "Replay effects" and "Skip animation" (new `fxReplay` message, so both windows follow)
- [x] Tests: unit (7 prop and effect operations and snapping, 6 image adding), e2e `effectsEditor.spec.ts` (11: canvas and panel, add/edit/delete text, drag/nudge/delete, resize, add image and bad file, drop, effects panel, flagged effects, play and faint props, save round trip, control replay and skip). Two existing tests were updated for the new Props tab and the Effects row. Typecheck clean; 289 unit; full e2e: the same 8 known failures

- [x] Known limits: an image added to a presentation is written to its assets folder at once, even if you never save the presentation (an unused file is left, not deleted); a prop dragged outside the canvas makes it grow only after release; a diagram element's effect timing is still the normal reveal fade

**Checkpoint (awaiting your review):** build a rich presentation from scratch with a few props and effects.

---

## Phase 26: More effects (proposed, each effect is independently shippable and tested)

- [ ] Spotlight: dim everything except a group or prop for the step
- [ ] Camera focus: pan and zoom the presentation window to an element or group, then back (builds on the saved zoom and `useViewport`)
- [ ] Pulse and shake: draw attention to an element
- [ ] Draw-on: an arrow or outline draws itself along its path (SVG strokes and Mermaid edges)
- [ ] Callout: a text bubble with a pointer to an element
- [ ] Counter: a number that counts up to a value
- [ ] Reveal styles for groups: wipe, slide, blur-in (today only fade)
- [ ] Decide from use which of these to keep; none is needed for Phase 24 or 25 to be useful

---

## Phase 27: Effects polish (proposed)

- [ ] Performance with many props and large images (decode off the main thread, cap pixel size, lazy load)
- [ ] Recording friendliness: effects timing is deterministic, no flicker on fullscreen change
- [ ] Docs, USER_STORIES (new epic), accessibility pass (alt text for images, reduced motion), final review

---

## Decisions for Phase 24 (settled: the recommendations were accepted)

- [x] Where a prop is anchored: **diagram space** (moves and zooms with the diagram; my recommendation, since the presentation window can pan and zoom) or **screen space** (fixed on the window). Could be a per-prop option later
- [x] Whether effects run **automatically with their group** (my recommendation, no new clicks) or can also be their **own step** that needs a Next press ("between groups" read literally)
- [x] Whether images live in an `<name>.assets/` folder next to the presentation (my recommendation; the JSON stays small and readable) or are embedded as data in the JSON (one file to move, but large)
- [x] Whether a missing effect target should block playback like an ungrouped element (my recommendation: warn only)

---

## Phase 28: Group tree, the model (proposed, design in DESIGN.md section 25)

Props become members of the group structure: groups contain subgroups (plain, or effect subgroups holding props and effects) to a depth of four numbers, numbered `1`, `1.x`, `1.x.y`, `1.x.y.a`. The four decisions in section 25 were settled as recommended: subgroups do not add presenter steps; a prop with no owner is always visible; items are numbered elements, then props, then subgroups; four numbers deep.

- [x] Schema (`src/model/tree.ts`): `Group.props`, `Group.children`, and a recursive `SubNode` (`id`, `name`, `kind`, `timing`, `delay`, `elements`, `props`, `effects`, `children`) with caps on depth and counts; optional fields only, so old files load unchanged
- [x] Pure operations with tests: `addSubgroup`, `renameNode`, `setNodeTiming`, `deleteNode` (what it held moves to the parent, or to the nearest ancestor that can hold it), `moveNode`, `moveItem` (an item belongs to one place; a plain subgroup takes elements, an effect subgroup props, a group both), `moveSubtree`, `removeItem`; the Phase 25 and older group operations (`moveElementsToGroup`, `removeElementsFromGroup`, remap) now search the whole tree
- [x] `numbering(meta)`: the derived number of every group, subgroup, element and prop (`2.4.2.1`), unit-tested through reorder, nesting and deletion
- [x] `locate(meta, ref)`: every path where an element or prop is owned or referred to (owner, effect references, ancestors), unit-tested
- [x] `effectState` as a fold over the tree (plus `scheduleEffects`, the start time of every effect with node timing and delay, for Phase 30) (depth first, a node's `timing` and `delay` offset its subtree); a prop with no owner is always visible; back and jump still give the same state as arriving
- [x] `reconcile` and `visibleKeys`: elements in subgroups count as grouped; an effect pointing at nothing is a warning on its node; props without an owner are fine
- [x] Older files: no migration is needed. A group's own `effects` and `props` are the group node's own, so a Phase 24/25 file is already a tree with no subgroups; tests prove the effects demo and every older sample behave and parse as before. Screens that read a group's elements (colours, badges, label placement, scroll, the control strip) now read the whole subtree

- [x] Tests: `tests/tree.test.ts` (29): numbering, structure rules, ownership moves, delete, move subtree, locate, tree-order effects, owned-prop state and back/jump, timing, schema limits, older files, the demo. Typecheck clean, 314 unit, full e2e: the same 8 known failures
- [x] Sample `samples/group-tree-demo.*` (with its assets folder), a tree with a plain subgroup and two effect subgroups; its notes say each item's number
- [x] Known limits until Phase 29: the setup screen does not show subgroups yet (the group list and the editor's element list show a group's direct elements only, a badge shows the group number), and the Effects section still edits only a group's own effects; playback already uses the whole tree except subgroup timing, which waits for Phase 30

**Checkpoint (awaiting your review):** unit tests, and the `group-tree-demo` sample (copied into `samples/svg`): present it and check that the Start box and the typed caption come with step 1, the arrow, the box and (a second later) the badge with step 2, and that step 3 hides the badge and the Start box.

---

## Phase 29: Group tree, the editor (proposed)

- [x] The groups list becomes a tree (`GroupTree.tsx`, in `GroupPanel`): top-level cards stay draggable, a group with subgroups or props gets a disclosure triangle and its contents below it (subgroups indented, leaves below), `role="tree"` with `aria-level`, `aria-expanded`, arrow keys, Home/End, Enter; closed rows are remembered per presentation in this browser (a group with nothing but elements has nothing to open)
- [x] Subgroup controls (`NodeBar.tsx` in the group editor): where you are as a clickable path, Add subgroup, Add prop group (disabled at four numbers deep), and for a subgroup its name, start (with its parent or after the ones before it), delay, up/down and Delete (what it held moves up); drag a leaf or a subgroup onto another row to move it (an element into a prop group is refused); an element dragged from the canvas onto a subgroup row goes into it; "Add selection" and "Select elements" work on the selected subgroup; a prop added while a group or prop group is being edited belongs to it
- [x] Numbers in front of every row and on the canvas badges (full path, e.g. 2.2.1; the badge widens into a pill); a prop has a violet rounded-square badge with its own path
- [x] Highlighting both ways with `locate`: selecting an element or prop highlights the rows that own or refer to it (strong and dashed) and scrolls to the first; selecting a row tints its items on the canvas
- [x] Effect subgroups look and feel different from element subgroups, with no "Effects" label (see the end of DESIGN.md section 25): a rounded card with a soft violet fill and a dashed border versus a flat row; a bolt marker versus a square; a film strip of previews along its lower edge (image thumbnails, a boxed T with the first words for text) that stays visible when collapsed, then the effect chips; expanded, each prop is a mini rounded card with its effects as chips, element leaves stay plain rows with a shape icon; the same difference on the canvas (violet dashed outline for props, a violet rounded-square badge); not by colour alone, with `aria-label`s "Effect group" and "Element group" that are not shown
- [x] Effect subgroup rows: chips for each effect (name, `with`/`after`, delay, target) and a warning chip for a problem; image members show a thumbnail (lazy, from the asset), text members the start of their text
- [x] The Effects section of the group editor edits the selected group or prop group (an element group says what to do instead); effect operations take any node id
- [x] e2e `groupTree.spec.ts` (15): numbers, the two looks, highlighting, auto-open, canvas marks, badge paths, add/rename/depth/delete, order and timing, drag moves and refusals, keyboard, remembered open state, effects on a node, owned new props, save round trip and axe, canvas drop onto a row. Updated: the badge test (number paths) and the editor-layout row sizes. Typecheck clean; 318 unit; full e2e: the same 8 known failures

- [x] Fixed on the way: pressing on an image thumbnail started the browser's own image drag and swallowed the mouse events, so thumbnails are not draggable; the editor panel now scrolls when the structure and effects rows need room instead of squeezing the narration box
- [x] Known limits (Phase 30): playback does not use subgroup start and delay yet (an effect still starts by its own `after` and `delay`); the control screen's strip is still a flat list; the Props tab's "Add text" puts a prop into the node being edited, with no way to choose another at that moment other than dragging it in the tree

**Checkpoint (awaiting your review):** open `group-tree-demo` in the setup screen (it is in `samples/svg`), click around the tree, build a subgroup and a prop group from scratch, and drag things between them.

---

## Phase 24.1: Effects that wait for a click

- [x] `Effect.trigger` (`"click"`, optional, never written for the default automatic effects); `effectState(meta, step, fired?)`: on the current step a click effect waits until its id is in `fired`, on any earlier step it has happened, and with no `fired` set (the editor preview) everything has happened; an owned prop that a waiting effect makes appear stays away until the click; `autoEffectsAt`
- [x] Effects editor: a "wait for a click" checkbox on each effect
- [x] Control screen: the effects strip lists the automatic effects and gets a button for each click effect (disabled once pressed); the presenter's clicks are kept per step, sent to the presentation window (`fired` message and snapshot field); the clicked effect plays with its own animation, Replay includes the clicked ones
- [x] Tests: unit (4) and e2e (the badge waits, plays on the button, is remembered going back)
- Known limits: a subgroup's own timing is still Phase 30; there is no keyboard shortcut for the button yet

---

## Phase 24.2: Arrow keys in the presentation window

- [x] → and ← in the presentation window send a `nav` message; the control screen (which owns the step) moves one group, only when the presentation is playable; the arrows no longer scroll the canvas there; e2e test in `effects.spec.ts`
- Known limit: the arrows move groups only; they do not fire a pending click effect (use the button on the control screen)

---

## Phase 30: Group tree, playback and polish (built, awaiting review)

- [x] Control screen: the effects strip shows the step's tree (`FxStrip.tsx`): the group and its subgroups with their numbered path, when a subgroup starts, the props each holds as previews (image thumbnails, a boxed first words for text) and its effects as chips; click effects are buttons; Replay and Skip as before
- [x] Nested timing in the presentation: `useEffectView` builds `EffectView.startAt` from `scheduleEffects` (a subgroup starts with its parent or after the ones before it, plus its delay; an effect's own `after` and delay on top); `drawProps` uses it for the automatic effects; click effects count from the click; the effect key now covers subgroups, so editing a subgroup updates playback
- [x] Sample: `samples/group-tree-demo` is the tree sample (a subgroup that starts after the group with a one second delay); no other file needed migrating, older files are already trees with no subgroups
- [x] README and DESIGN; tests: e2e (a three second subgroup delay holds the badge back, the strip shows tree, number and thumbnail)
- [ ] Revisit later: an option to make subgroups steppable (each its own Next press)
- Known limits: the strip lists only subgroups that hold props or effects; element-only subgroups are not shown there

---

## Phase 31: Drawn props and the pen drawing effect, model and playback (built, awaiting review, design in DESIGN.md section 26)

- [x] `drawing` prop kind (`x, y, w, h, vw, vh`, strokes in local space, limits: 100 strokes, 4000 points, bounded numbers, hex colours, width 0.5 to 80), older files unchanged
- [x] `makeDrawing` and `simplify` (Ramer-Douglas-Peucker, rounding, squeezes a too big drawing under the limit), pure and tested (`src/model/drawingProp.ts`)
- [x] `draw` effect type ("Pen drawing", optional `showPen`, written only when false): in the `effectState` fold as an appearing effect, `effectProblems` for the wrong kind of target, click-trigger and nested timing work unchanged
- [x] Rendering in `drawProps`: a transformed group (not a nested svg, so nothing that looks for the diagram's svg finds a second one), the box grows the canvas like an image, ghost opacity in the editor, move/resize hit boxes like an image
- [x] Playback: strokes in order, each in proportion to its length, a short pause between, `stroke-dashoffset` animation, a pen cursor (`data-dp-pen`) following `getPointAtLength` that leaves when done, `showPen: false` for no pen; going back, jumping, reloading and instant show the finished drawing
- [x] Screens that list props know drawings: tree (stroke thumbnail), control strip (thumbnail, "pen draw" chip), effects editor ("Pen drawing", only offered for drawings), Props tab (name, size fields, delete)
- [x] Fix found on the way: a presentation window that opened or reloaded at step 1 replayed that step's animation (it started at step 0 and the snapshot looked like one step forward); the first snapshot now shows the state as found
- [x] Sample `samples/pen-demo` (also in `samples/svg`): a wavy underline that is drawn by itself, a circle that waits for a click, an arrow from outside the diagram with the pen switched off
- [x] Sample `samples/drawing-demo` (also in `samples/svg`), a test bench with a CHECK line in every step's narration: a multi-colour double underline drawn after the box, a click-triggered check mark, a drawing shown at 1.6 times its own size (a thicker line), dot-only strokes, `pop` and `show` on drawings, `hide` of a drawing from an earlier step, and a drawing in a subgroup that starts a second late
- [x] Tests: `tests/drawingProp.test.ts` (16), `e2e/penDrawing.spec.ts` (5)
- Known limits until Phase 32: there is no Draw tool yet (drawings come from files such as the sample); the Effects editor can add the effect to a drawing that exists

**Checkpoint (awaiting your review):** open `pen-demo` on the control screen (it is in `samples/svg`) and step through it: step 1 draws the underline with a pen, step 2 has a button in the effects strip that draws the circle, step 3 draws the arrow with no pen.

---

## Phase 32: Drawn props, authoring (built, awaiting review)

- [x] **Draw** in the Props tab: a transparent sheet over the canvas takes the mouse (nothing is selected or panned while drawing; the props stay as a backdrop but cannot be picked up), strokes follow zoom (diagram units); a toolbar over the canvas (`SketchBar`) with pen colour (palette and a colour picker), width (1 to 20 diagram units), **Undo** (also Ctrl/Cmd+Z), **Clear**, **Done** (also Enter or Escape) and **Discard**; **Add strokes** on a selected drawing adds to it (the old strokes go back through their box, then the box is rebuilt)
- [x] A finished sketch is one drawing prop, selected, in the group or prop group being edited (like text and images); a sketch with no strokes makes nothing; at most 100 strokes; too many points are simplified harder
- [x] Move (drag, arrow keys) and resize (corner handles) through the existing prop editor; the Props tab names it "Drawing: ..." with a description field, x, y, w and h
- [x] Effects editor: **Pen drawing** takes the selected drawing and gets a duration that suits the length of the line; a **show pen** checkbox per effect; Play effects draws it on the canvas
- [x] Tests: `e2e/drawTool.spec.ts` (3: draw, undo, clear, done, owned by the group, save; escape, discard, enter, add strokes; colour, width, keyboard move, pen effect, accessibility of the toolbar); README and DESIGN
- [x] Follow-up (requested after review): a drawing, or any prop, can be put into a group or prop group by drag and drop. The Groups tab gets **Props with no group** (`UnassignedProps.tsx`): a tray listing the props that belong to no group (they were nowhere in the tree before), each a drag source onto a group, a subgroup or a prop group (an element group refuses it); the tray is also a drop target that takes a prop out of its group (`unassignProp`). The Props tab form has **Shows with**, a select of the groups and prop groups that take props, as the keyboard way. Test: `e2e/drawTool.spec.ts` (drag in, drag back, select)
- [x] Fix (reported after review): moving a prop into another group lost its pen effect. Effects live on the group, not on the prop, so the effect stayed behind and the drawing just appeared with its new group. `moveItem` now takes a prop's appearing effects (type, pop, show, draw) with it: the ones on the node it leaves, or for a prop with no group the first node that has some; a later `hide` and effects on other props stay. Tests: `tests/tree.test.ts` (5), `e2e/drawTool.spec.ts`
- [x] Follow-up (reported after review: dragging a prop did not work, and a drawing had no pen effect): a drawing made with Draw now gets its **Pen drawing** effect at once, on the group or prop group being edited (delete it for a drawing that just appears; `Add strokes` adds none); a prop can be dragged to a group from every place it is shown: the tree, the "Props with no group" tray, the **Props list** (new **drop targets** under the list: every group and prop group, and "No group"), and the **canvas** (drag it out of the diagram onto a group card or any row of the group panel; it joins that group and is not also moved on the canvas); the effect goes along each time. Tests: `e2e/drawTool.spec.ts` (8)
- Known limits (Phase 33): no per-stroke delete after Done (use Add strokes, or delete and redraw); mouse only (no pressure); straight lines with Shift, arrows and a highlighter pen are not there yet

**Checkpoint (awaiting your review):** open any presentation in the setup screen, select a group, Props tab, **Draw**, sketch something, **Done**; then in the Effects section **Pen drawing**, **Play effects**, and present it.

---

## Phase 33: Drawn props, polish (proposed, optional)

- [ ] Keep my pace: record point times and replay at the author's speed, scaled to the duration
- [ ] Delete single strokes of a drawing; straight lines with Shift; arrow and highlighter pens; tablet pressure
- [ ] Save a presenter's live annotations as a drawing; duplicate a drawing

---

## Phase 34: Reveal style on the prop (built, awaiting review, design in DESIGN.md section 27)

- [x] `Prop.reveal` (style instant, fade, pop, pen, type by kind; starts with or after, delay, duration, wait for a click, show pen) on text, image and drawing props; schema limits; older files unchanged
- [x] `withReveals(meta)` (`src/model/effects.ts`): each prop's reveal becomes the effect it stands for (`reveal-<propId>`) and goes first in the effects of the node that owns the prop; `useEffectView` (playback on the control screen, the presentation window and the editor preview), the control strip and the tree's prop chips read the resolved tree; no effect entry is written for a reveal; a prop with no group ignores its style; a style the kind does not have is ignored
- [x] Props tab: **Reveal style** form (`RevealForm.tsx`) with the styles of the prop's kind, the settings that apply, a hint for a prop in no group, and **Preview**
- [x] A finished drawing gets `reveal: { style: "pen" }` (no effect entry); Add strokes keeps it; moving the prop moves it
- [x] Older files: a prop's explicit appearing effect on its owner is shown as its style (with a note), and changing anything in the form stores `reveal` on the prop and removes that effect entry (`setReveal`); opening a file never changes it
- [x] The Effects list now adds **Fade in** and **Fade out** (diagram elements, and hiding a prop later); Type out, Pop up and Pen drawing are Reveal styles. Existing entries of every type keep working and stay editable there
- [x] Sample `pen-demo` now uses reveal styles (`drawing-demo` keeps explicit effects, so both ways stay tested)
- [x] Tests: `tests/reveal.test.ts` (10), `e2e/reveal.spec.ts` (5); effects editor, tree and draw-tool specs updated; README and DESIGN
- [x] Follow-up (requested after review): the Reveal style can be changed from the Groups side too: the group editor's Effects section gets **How props appear** (`RevealList.tsx`), one form for each prop of the selected group or prop group (plus the prop selected in the tree), the same form as in the Props tab and editing the same value. The pen gets a **speed slider** (slow to fast, 10 levels) instead of a duration: `reveal.speed` is in diagram units per second, the time is the length of the line over the speed (shown as "about N s"), so more strokes or a bigger drawing take longer at the same speed; speed wins over an older `duration`; new drawings start at level 5; other styles keep their "takes" seconds. Tests: `tests/reveal.test.ts` (15), `e2e/drawTool.spec.ts`
- Known limits: the control strip lists a reveal as an effect chip ("pen draw"), not by its own name

**Checkpoint (awaiting your review):** draw something, set Reveal style in the Props tab, move the drawing to another group, present it; open `drawing-demo` (explicit effects) and see its drawings' styles in the form.

---

## Phase 35: PowerPoint look and feel (requested after review)

Goal: the app looks and is laid out like current Windows PowerPoint, with no change in behavior. Decisions agreed with you: restyle and restructure; Office light theme with a red-orange accent (#B7472A), Segoe UI / Aptos / system-ui font stack, Fluent-style open icons (no Microsoft assets), dark Presenter View; keep every test id and behavior.

- [x] 35.1 Theme layer: design tokens (colors, fonts, radii, shadows) in `src/ui/theme.css`, loaded after `app.css`; restyle buttons, inputs, tabs, tables, modals, scrollbars; dark tokens for the player
- [~] 35.2 Setup screen shell (title bar and ribbon built, awaiting review; status bar along the bottom still to do): title bar (name, unsaved dot, Save, Present), ribbon tab strip (Home, Insert, Animations, View) with a command ribbon of grouped icon buttons; panels restyled (slide-sorter group list on the left, canvas in the middle, notes/editor pane below, side panels as task panes)
- [x] 35.3 Icons (`src/ui/icons.tsx`, `src/ui/Ribbon.tsx`): small inline Fluent-style icon set (`src/ui/icons.tsx`) used by the ribbon and panels
- [ ] 35.4 Control screen as Presenter View: dark chrome, current and next step, notes, timer, controls
- [ ] 35.5 Library as a Home/Open page: left nav, recent presentations as a list, New presentation tile
- [ ] 35.6 Run typecheck, unit tests, and e2e (including axe) and fix regressions; update README and DESIGN

**Checkpoint (after each of 35.2, 35.4, 35.5):** review the screen before the next starts.

---

## Phase 36: Handwritten text prop (requested after review)

- [x] `DrawingProp.hand` (`text`, `size`, `font`: cursive or print): a drawing made from typed text, so the pen reveal, Reveal style, effects, moving and resizing are the drawing's own; limits raised to 400 strokes and 100 characters
- [x] `src/model/handFont.ts` (single-stroke Hershey "Script 1-stroke" and "Sans 1-stroke" shapes, MIT via hersheytext, credited in the file) and `src/model/handwriting.ts` (`layoutHandwriting`, `makeHandwriting`, `restyleHandwriting`: steady per-letter wobble, corner smoothing, several lines, point budget)
- [x] Props tab: **Add handwriting** (and Insert > Handwriting in the ribbon); the form for the selected one has the text, size, style and color; a change writes the strokes again in the same place; a new one is drawn by the pen; no Add strokes for it
- [x] Tests: `tests/handwriting.test.ts` (6), `e2e/handwriting.spec.ts` (2)
- Known limits: ASCII letters only (other characters leave a gap); resizing the box and then editing the text goes back to the natural size

**Checkpoint (awaiting your review):** add handwriting, change its text and style, put it in a group, present and watch the pen write it.

---

## Phase 37: Revenue-leakage samples (requested)

- [x] `samples/revenue-leakage` (.mmd, .json, `.assets/` with four PNGs): the Google and Facebook fake-invoice scam in 9 groups, with text props (typed out) and image props (pop) owned by groups
- [x] `samples/revenue-leakage-prevention-with-ai` (.mmd, .json, `.assets/` with two PNGs): the same invoice checked by AI agents, 11 groups, ending with where agents still fail
- [x] `tests/revenueSamples.test.ts` (10): JSON parses, images exist, every node and arrow is grouped once, every prop is owned
- [ ] Look at both in the setup and presentation screens and nudge any prop that overlaps an arrow (positions were set from the rendered layout, not seen on screen)

**Checkpoint (awaiting your review):** open both samples and present them.

---

## Phase 38: Group 0, always visible (requested)

Decision: Group 0 is the existing always-visible list (`Meta.base`), not a real group with an order and narration (see the Phase 20 baseline note), so array order is still the sequence. Elements in it show from step 0, are in no other group, and never block playback. Until now only SVG presentations could edit it.

- [x] Setup: show the panel for every presentation, titled "Group 0: always visible"; the Shortcuts (Select inside, Draft groups) stay SVG only
- [x] Tests: `tests/model.test.ts` (Group 0), `e2e/group0.spec.ts`; `e2e/svg.spec.ts` updated for the new button name and the Mermaid check
- [x] README updated

**Checkpoint (awaiting your review):** mark an element Group 0 in a Mermaid presentation and present it.

---

## Phase 39: Pinned props, Group 0 for props (requested)

A text or image prop can be pinned to a screen corner. It lives outside the diagram's units: it keeps its corner and a size that follows the window's width, ignores pan and zoom, and is on screen at every step (group, reveal and effects ignored). Drawings cannot be pinned.

- [x] `Prop.pin` on text and image (`corner` tl/tr/bl/br, `inset`, `size`, optional `dx`/`dy`, all percent of the window's width); `isPinned`
- [x] The diagram skips pinned props: `extendViewBox` ignores them and `drawProps` does not draw them
- [x] `PinnedProps` (`src/ui/PinnedProps.tsx`): fixed to the presentation window, sticky inside the control screen's audience view
- [x] Setup: Props tab "Pin to screen (Group 0)" (corner, size, shift, inset); the Group 0 panel lists pinned props with an unpin ×
- [x] `revenue-leakage`: both logos pinned top left, side by side
- [x] Tests: `tests/pinned.test.ts` (3), `e2e/pinned.spec.ts`
- Known limits: pinned props are not drawn on the setup canvas (they show on the control and presentation screens); the full-diagram overlay does not show them

**Checkpoint (awaiting your review):** open `revenue-leakage` on the control screen and in the presentation window; pin a prop in the Props tab.

---

## Phase 40: Switch Group 0 off during the presentation (requested)

- [x] Control screen: a **Group 0** switch (*Show Group 0 (always visible)*) above Emphasis, only when the presentation has a Group 0 (always-visible elements or pinned props); off hides both in the audience view and the presentation window, on shows them again
- [x] Session only, not saved: `Snapshot.group0Hidden` and a `group0` message; `visibleKeys(meta, step, hideBase)`; `PinnedProps` gets no props while off; stepping keeps it off
- [x] Tests: `tests/model.test.ts`, `e2e/group0Toggle.spec.ts` (2)

## Phase 40.1: Window, narration and sequence defaults (requested)

- [x] The presentation window opens fullscreen by default (sized to the screen, fullscreen on the first gesture if the browser needs one)
- [x] The narration window can be hidden (the x on its bar), with a *Show narration* button to bring it back; remembered in localStorage (`dp-narration-hidden`)
- [x] The control screen's Sequence list is collapsed by default, opens on click, and remembers the choice (`dp-sequence-open`)

---

## Phase 41: Page groups, multi-page flows (requested; design in `DESIGN.md` section 28, proposed)

Do not start until the design is reviewed.

- [x] 41.1 Model: `Group.page { name, effect: "fade", duration }`, schema rules (no elements with a page, library-name validation), `src/model/flow.ts` (`timeline`, `stageAt`, `transitionBetween`), `flowProblems` (missing, nested, cycle; wiring into the playable check comes with the UI in 41.3); `tests/flow.test.ts`
- [x] 41.2 Loading: the control screen loads every used page (source, `Meta`, assets) from the library and sends them in `snapshot.pages`; images travel as Blobs in the snapshot (`assets`), so each page's go in `snapshot.pages[name].assets`; `usePages` (`src/ui/usePages.ts`); a flow with a missing, nested or self-referencing page makes the control screen not ready and shows why
- [x] 41.3 Setup: Pages list, drag a page into the group list or *Add page group*, page group card and page editor, status-bar reasons for blocked playback. Built as a *Pages* section in the Groups tab (not a separate tab); the page-frame preview in the setup canvas is not built. `e2e/pageGroups.spec.ts`, `tests/flow.test.ts`
- [x] 41.3b The New presentation dialog has an optional *Pages* list (tick the presentations to add, in tick order) that creates the page groups with the new presentation (`createPresentation(name, { pages })`); `e2e/pageGroups.spec.ts`
- [x] 41.4 Player: the flat position drives both screens (`stageAt`, `src/ui/useFlow.ts`); the presentation window fades the page out (half of the page group's seconds), swaps, and fades the new page in; Instant mode swaps at once; a window opened mid-flow goes straight to the page; per-page saved zoom, drawings (keyed by page group), Group 0 and pinned props; the control screen's narration, step label, Next/Previous and Sequence list follow the flat position (the Sequence list shows the host's groups with the current one marked; the inner groups of a page are not listed yet); `e2e/flowPlayback.spec.ts`
- [x] 41.5 E2E and a two-page sample (for example `revenue-leakage` then `revenue-leakage-prevention-with-ai`), README and samples README

---

## Phase 6: Later (not scheduled)

- [ ] Highlight the newest group on the presentation screen (E6-S6), decision TBD
- [ ] Jump to any group and reset (E5-S6, S7)
- [x] Pan and zoom the presentation canvas (E6-S5): done in Phase 5.3 as drag-to-pan and zoom in the presentation window, plus zoom buttons on the control screen
- [ ] Import `# group-N` hints as an initial grouping, ordered by first appearance (E2-S5)
- [ ] Attach references to specific groups (E4-S3)
- [ ] Rename and duplicate library entries (E7-S7)
- [ ] Search and filter the library (E7-S8)
- [ ] Switch between library folders (E7-S9)
- [ ] Support other Mermaid diagram types, each with its own element model (E1-S5): state, sequence, class, ER, then the rest
- [ ] Replace the source textarea with CodeMirror

---

## Decisions still open

- [ ] Newest-group highlight on the presentation screen (TBD, affects only Phase 6)
