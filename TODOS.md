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

## Phase 42: Transition out "shrink to a thumbnail" (requested after review; design in `DESIGN.md` section 29)

- [x] Model: `PageRef.out` and `Meta.transitionOut` (`{ effect: "fade" | "thumbnail", corner?, size? }`, set on the page being left; the host's is `Meta.transitionOut`); `outOf`, `entryPosition`, `thumbnailFor` (the stage left just before the current page's entry, when it goes out as a thumbnail), `cleanOut`, `setHostOut`, `updatePage({ out })` in `src/model/flow.ts`; `transitionBetween` names how the stage being left goes out (going back is a fade)
- [x] Presentation window: `StageThumb` draws the stage that was left (diagram, props and images at its last step, read-only) in the corner, shrinking in from the full window; going forward the old page does not fade out; Back to the host removes it; a window opened mid-page has it at once
- [x] Presenter: control screen **Previous page** panel (preview, **Bring it up** / **Put back as thumbnail**, size slider) and a click on the thumbnail in the presentation window; `thumb` / `thumbOpen` messages, `snapshot.thumb`; a new page starts with the thumbnail down
- [x] Setup: **Transition out** (Fade out or Shrink to a thumbnail, with Corner and Size) in the page group editor, and for the host in the ribbon's Animations tab (shown when the presentation has page groups); `TransitionOutForm`
- [x] Tests: `tests/flow.test.ts` (6 new), `e2e/pageThumbnail.spec.ts` (4)
- [x] Follow-up (reported after review): with a thumbnail on screen the control screen's audience view showed the diagram tiny and out of step, because the window measured the thumbnail's diagram instead of the page's (`useViewport`, `DrawingLayer` now select `.canvas .static-diagram svg`); the audience view now also draws the thumbnail, in the same corner and share of the width, and clicking it there brings it up in both. `e2e/pageThumbnail.spec.ts` checks the zoom and corner match
- [x] Follow-up (reported in review): the thumbnail had its border and shadow all through the shrink, so scaled up they looked thick and heavy. They are now transparent while it shrinks and fade in (160ms) once it has arrived (`thumb-edge` in `app.css`, delayed by the 520ms shrink); `e2e/pageThumbnail.spec.ts` checks both moments and fails without the fix
- Known limits: the presenter's size and open state are not saved; one thumbnail at a time (the stage just left), not a stack; a thumbnail is only drawn when the next stage is a page (going from a page to a host group is a plain fade)

**Checkpoint (awaiting your review):** set a page's (or the host's) Transition out to *Shrink to a thumbnail*, present, step into the next page, resize and bring the thumbnail up, go back.

---

## Phase 43: Flow map, a 3D view of a multi-page flow (requested; design in `DESIGN.md` section 30)

Two things, both on top of Phases 41 and 42 and with no change to the file format except one new `effect` value in 43.4: **(A)** a `fly` transition between pages, where the camera moves from one page to the next in a 3D scene, and **(B)** a map of the whole flow with click-to-jump. Started before the Phase 42 checkpoint was reviewed, at the author's request. The control screen's audience view stays flat (no 3D there); it falls back to the existing fade.

- [x] 43.1 Pure model, no DOM and no Three.js: `src/model/flowMap.ts` with `stageRuns` (contiguous stages of the flat timeline with their flat positions, group counts and how each goes out), `runAt`, `flowLayout` (a plane and a flat camera per run, plus an overview camera that fits them all), `cameraBetween` (the fly path, flat at both ends) and `ndc` (projection, for tests); `tests/flowMap.test.ts`
- [x] 43.2 Control screen: a **Flow** strip (2D, no 3D): one card per run with its inner groups listed (fills the "inner groups are not listed" gap of 41.4), the current position marked, the transition between runs labelled, and click to jump to a run's entry (`entryPosition`, sent as the usual absolute `step`) Built as `FlowStrip` (`src/ui/FlowStrip.tsx`, shown only when the presentation has page groups, collapsible and remembered) beside the unchanged Sequence list, with the pure `runItems` and `transitionAfter` added to `flowMap.ts`. Buttons are disabled until the presentation is playable. `e2e/flowStrip.spec.ts` (4), 4 more unit tests. The strip uses a solid grey for done items, not `opacity`, because dimmed text failed axe's contrast check. Full e2e: 10 failed, of which `drawing.spec.ts:48` also fails with the strip switched off (not caused by this phase; not in the known list above), `setupZoom.spec.ts:4` and `svg.spec.ts:432` pass alone and were load flakes, and the other 7 are the known ones
- [x] 43.3 Spike and decision (done). **Decision: build 43.4 and 43.5 with plain CSS 3D, no Three.js.** (1) The camera only translates, so `perspective` on a container, one `transform` on the scene and one per plane reproduce the model's projection: `cssPerspective`, `cssSceneTransform` and `cssPlaneTransform` in `flowMap.ts` equal `ndc` in unit tests, and in real Chromium every plane's `getBoundingClientRect` matches `ndc` for a rest, overview and mid-fly camera, and a rest plane is exactly window-sized (scale 1, so text is as crisp as on the flat page). (2) Mouse: at rest a click lands on the right element in the active plane, and planes with `pointer-events: none` take nothing. (3) Bundle, measured with Vite 8 and three 0.187.0 (minified, gzipped): CSS3DRenderer + camera +28.6 KB; a WebGL layer with instanced particles +137 KB; with fat lines +145 KB; with bloom +150 KB. The app's own build is 5.67 MB of JS (Mermaid, elk, cytoscape), so the CSS3D path would be small but buys nothing here, while any WebGL layer is a large addition. (4) Ids: the same page rendered twice and inlined twice has unique ids and every `url(#id)` and `href` resolves inside its own copy, for Mermaid (render id per call) and SVG sources (`prefixIds`), and both copies lay out the same, so one layer per run is safe. Tests: `e2e/flowSpike.spec.ts` (4), 2 unit tests. Not verified: frame rate with many large layers (headless Chromium has no GPU, so it would say nothing real), crispness while a layer moves, and browser zoom other than 100% (the 100% limit is `CSS3DRenderer`'s own; plain CSS uses `innerHeight` so should hold, but it is untested). 43.6 (WebGL) stays optional and, if built, loads Three.js with a dynamic `import()` only when switched on, so it costs nothing otherwise
- [x] 43.4 Presentation window: the `fly` transition. **Built differently from the plan** (the window pans by document scroll and draws one stage at a time, so persistent per-run layers would have meant rewriting scroll, zoom and the pen): there is no persistent scene. For the length of a flight `FlightOverlay` shows two frozen clones of the window (`captureWindow`, `src/ui/windowSnapshot.ts`) in a CSS 3D scene, with `cameraBetween` between their `flowLayout` positions, flat at both ends and exactly the window, so removing it changes nothing; the new page is drawn underneath while the first copy covers the window. `TransitionOut.effect` gains `"fly"` (`cleanOut`, `TransitionOutForm`, `flySeconds`, `DEFAULT_FLY_SECONDS` = 1.2, `transitionBetween` flies back when the stage returned to was left by a fly); `useStagedPosition` takes a `FlyHook`. Falls back to fade for Instant, reduced motion, a flight already on (a step mid-flight ends it), or one run. `e2e/flyTransition.spec.ts` (6), 5 unit tests; README and DESIGN §30 updated. Known limits: the control screen's audience view does not fly; a jump across several runs flies through empty space; the hint disappears for the flight when not fullscreen. Full e2e: 10 failed, 8 known or unrelated as before (`drawing.spec.ts:48` too), `flyTransition` setup test passed 3 of 3 alone and in two more runs (load flake), and `storySample.spec.ts` now expects 22 steps because the shipped `revenue-leakage-story` was changed to page groups only with the host diagram in Group 0 (restore the sample and it is 24 again)
- [x] 43.5 Map mode (done). The control screen holds `mapOpen` and sends it as `{ type: "map", open }` and in `snapshot.map`; the **Flow strip** has a **Show the map** toggle (key **M**, Esc closes) and each stage's title is now a button that jumps to its entry; the presentation window can send `{ type: "mapToggle" }` when M is pressed there (the control screen owns the state). `FlowMapOverlay` shows every run as a read-only page (`StageThumb`, so no clone or second render of the live window) in one flat CSS 3D grid, the current stage outlined and the others dimmed, each captioned with its number and name and how it goes out (`transitionAfter`); opening eases the camera back from the current stage while fading in, closing dives back into it and fades away. While it is up (and while it dives back) the window changes pages at once, with no fade or fly. A click in the strip goes to the stage and closes the map. `flowLayout` now picks the number of columns that makes the pages largest (`maxColumns` is only a cap; 3 pages go 2 by 2) and takes `depthStagger: 0` for the map. `e2e/flowMap.spec.ts` (8), 1 more unit test. Not done / known limits: the map takes no clicks in the presentation window (the presenter drives it from the control screen); a plane shows its stage as it was left, so a later stage is shown fully revealed (it can spoil what comes next); the control screen's audience view does not show the map; crossfade, not exact match, between the map's page and the live window when it opens and closes (the map draws the page to fit, the window draws it at its own zoom). Full e2e: 9 failed, all in the known families (`drawing.spec.ts:48` also fails without this phase; `svg.spec.ts:432` passes alone)
- [x] 43.6 The glow (optional, off by default). A WebGL layer, `src/ui/flowFx.ts`, the only file that imports Three.js (`three@0.187.0` and `@types/three@0.187.0`, pinned exactly), loaded with a dynamic `import()` only when the presenter ticks **Glow** in the Flow section (remembered in localStorage; sent as `snapshot.glow` and `{ type: "glow" }`; the window fetches the library as soon as it is on). It draws glowing connectors with a pulse travelling along each between the map's stages (the one leaving the current stage is lit), with the same camera as the CSS planes (same field of view and units), so the ends land on the planes' edges (`flowLinks`, `pointAlong` in `flowMap.ts`, unit-tested); and `EntryPulse`, a ring that spreads from the middle of the window when a page has just been entered by a fly or from the map to another stage (none for a jump inside the same stage). No WebGL: `createFlowFx` returns null and the map just has no glow; reduced motion: no ring, pulses stand still. `vite.config.ts` names Three.js in `optimizeDeps.include`. Measured on a production build: the main chunk is 883 KB (273 KB gzipped) against 861 KB (265 KB gzipped) at HEAD, for all of Phase 43 and the uncommitted Phase 42 work together, and Three.js is its own `flowFx` chunk of 558 KB (139 KB gzipped) that is fetched only when the glow is on (the main chunk has no Three.js in it). `e2e/flowFx.spec.ts` (7): off by default with no request for the library, the connector ends within 1.5 px of the CSS planes in every frame of a camera move, real pixels on the connector and a clear corner, no WebGL, the ring (and none with the glow off), a jump from the map, and the setting remembered. 6 more unit tests. Note: Playwright reuses a dev server already on port 5173 (`reuseExistingServer`), so tests run while one is open share it; use another port for a run if it is busy
- [x] 43.7 Tests and docs (done as the phase went, closed here): unit for `stageRuns`, `runItems`, `transitionAfter`, `flowLayout`, `cameraBetween`, `flowLinks`, the CSS projection and the fly in `transitionBetween` (448 unit tests in all); e2e `flowStrip`, `flowSpike`, `flyTransition` (7, now including the reduced-motion fade fallback), `flowMap` (8) and `flowFx` (7); `README.md` (Flow section, Transition out: fly, the flow map, the glow) and `DESIGN.md` section 30 brought up to what was built. Full e2e on a clean server: 392 passed, 9 failed; 8 are the known ones (`drawing.spec.ts:48` also fails without this phase) and the 9th was `flowFx` alignment, whose timing check was made independent of when the library loads

**Checkpoints:** after 43.2 (the strip works without any 3D; **awaiting your review**), after 43.3 (the decision, reviewed), and after 43.5 (reviewed), and after 43.6 and 43.7 (**awaiting your review**).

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

## Phase 44: Flow tour sample (requested)

- [x] 44.1 `samples/flow-tour` (host) and four page samples (`flow-tour-pages`, `-transitions`, `-map`, `-threejs`) that describe the Phase 43 features; the `-threejs` page marks the Three.js pieces in use (violet) against those considered and not used (grey). `tests/featureTourSample.test.ts`, `e2e/featureTour.spec.ts`, `samples/README.md` row.

## Phase 45: Depth view, a diagram as a stack of layers in 3D (requested; Three.js is the point here, not a garnish)

Idea: in the presentation window the diagram is drawn by Three.js as layers, one per group (Group 0 is the back layer), spaced in depth. A step flies the camera along a spline to the newest group; layers farther from the focus are blurred by a shader that picks a mipmap level from the layer's distance (a cheap depth of field), and older groups recede. It is a presentation mode, off by default, that reuses the step and group model. Needs WebGL; without it the normal view stays.

- [x] 45.1 Spike (`e2e/depthSpike.spec.ts`): an SVG with HTML labels (`foreignObject`) loaded from a `blob:` URL taints the canvas and WebGL refuses it (SecurityError), but the same SVG from a `data:image/svg+xml` URL does not taint and uploads with the labels drawn, so no label conversion is needed. A layer at 2x of a 929 by 1890 diagram is 7 MB, so the raster size is capped by the layer count
- [x] 45.2 Pure model `src/model/depth.ts` (layer plan from the groups, focus box of a group, camera pose per step, camera spline between steps, blur from distance), unit tested (done: `src/model/depth.ts`, `tests/depth.test.ts`, 15 tests)
- [x] 45.3 `src/ui/depthView.ts` (lazy Three.js: layer planes with a mipmap-blur ShaderMaterial, PerspectiveCamera, CatmullRomCurve3 camera path, step animation) and `DepthOverlay.tsx` (done: `depthRaster.ts`, `depthView.ts`, `DepthOverlay.tsx`; blur by `textureLod`, camera along a Bezier path; its own 2.9 KB chunk beside the shared Three.js chunk, main bundle unchanged at about 275 KB gzipped)
- [x] 45.4 Control screen switch (`depth` message and snapshot field, remembered), presentation window mounts the overlay in place of the flat diagram, fallbacks (no WebGL, Instant mode, reduced motion) (done: **View** select in Display settings, `depth` message and snapshot field; flat diagram stays during a fly and the map and where WebGL is missing)
- [x] 45.5 Tests (unit, e2e that the layers render, the camera follows the newest group and blur grows with distance), README and DESIGN section, a sample note (done: `e2e/depthView.spec.ts` 3 tests, README Depth view, DESIGN section 31; no sample added yet. Not in the depth view: props, pen, zoom, labels)

## Phase 46: Depth view, props, pen, zoom and packets (requested: "yes to both" after Phase 45)

- [x] 46.1 Props in the depth view: one plane at the newest layer's depth, drawn from the step's props (images inlined as `data:` URLs, because an SVG image cannot load a `blob:` URL), redrawn when the props change; effect animations show their end state (done: `rasterProps`, `setProps`; e2e checks the red text is in the canvas)
- [x] 46.2 Pen in the depth view: strokes drawn to a canvas texture on a plane at the newest depth; `DrawingLayer` takes the pointer through the camera (`unproject`) instead of the flat SVG, so there is still one set of listeners and one stored set of strokes (done: `project`/`sink` on `DrawingLayer`, `unproject`, `setStrokes`; e2e draws with dispatched pointer events and checks the strokes survive switching to Flat)
- [x] 46.3 Zoom in the depth view: the window's zoom moves the camera nearer or farther (done: `setZoom`, the window's zoom scales the camera distance; e2e with the + key)
- [x] 46.4 Packets along the connectors (`InstancedMesh`, up to 4000 dots): paths sampled from the SVG, a pure plan (how many per connector, brighter and denser on the newest group's), a Packets switch beside View (`packets` message and snapshot field, remembered) (done: `packetPlan`, `packetOffset`, `pointOnPolyline` in `depth.ts` with 6 more unit tests; one `InstancedMesh`; Packets checkbox, `dp-packets`)
- [x] 46.5 Tests, README and DESIGN (done: 4 more e2e tests, 21 unit tests for depth; README and DESIGN section 31 updated; group labels still not in the depth view)

## Phase 47: EDD teaching samples (requested)

Three ways to teach the big picture in `notes/edd-big-picture-eretailer.md`: `edd-big-picture-1` follows one planted failure through the whole loop (a case study, one diagram); `edd-big-picture-2` stacks the seven Workbench sections as layers, written to be played in the Depth view with Packets (the handoffs travel as dots); `edd-big-picture-3` is a multi-page flow, "the trust ladder", whose three pages (`-labels`, `-judges`, `-release`) are reached by fly transitions and can be seen on the flow map.

- [x] 47.2 Second pass after review ("not impressive or creative, add colour and images"): colour-coded diagrams (`classDef`, subgraph styles, group colours), 25 hand-drawn flat illustrations (SVG rendered to PNG, in each sample's `.assets` folder) placed beside the nodes they explain as pop-in image props, typed callouts, pinned titles, and storytelling frames (a case file in ten chapters, a seven-floor tower for the Depth view, a ladder of trust)
- [x] 47.1 (done: `tests/eddSamples.test.ts` 12 tests, `e2e/eddSamples.spec.ts` 3 tests; the depth framing now lets a small group fill more of a tall diagram, `dAll * 0.3`) Write the three samples (`.mmd` and `.json`), test that their groups and page links are valid, play each in e2e, list them in `samples/README.md`

## Phase 48: Packets that carry meaning (idea 2 of the Three.js brainstorm)

The depth view's packets were decoration. Now a presentation can say what the traffic is: how heavy and how fast each connector runs, how many packets on it fail, and how many a node can serve per second, so the rest pile up in front of it and then get dropped. Blue is moving, amber is waiting, red is failed. It explains bottlenecks, backpressure, retries and error rates. Stored in `Meta.traffic`, played in the depth view with Packets on.

- [x] 48.1 (done) `Meta.traffic` (schema, parse), the pure model (`packetPlan` with traffic, `queueLength`, `packetAt`) and its tests
- [x] 48.2 (done) The scene: per-packet colour and size, queues stacking in front of a node, failed packets shrinking away, a legend, test hooks
- [x] 48.3 (done: `samples/request-traffic`, 9 more unit tests, 1 e2e; no editor for `traffic` yet, JSON only) A sample (`api-traffic`) and an e2e test, README and DESIGN

## Phase 49: Project folders (requested: "the user experience needs to be fixed as it is not very friendly")

The flat library becomes a project: a **project root** folder (picked, or created by the app) holding **section** folders `NN-Section-Name` (each with a `section.md`), which hold **presentation** folders `NN-Presentation-Name`, which hold **slides**. A slide is exactly what a presentation was before: `<name>.json` + `<name>.mmd` or `.svg` (+ `<name>.assets/`), so every editor, player and flow feature is unchanged; the presentation folder also keeps `presentation.json`, the slide order, which the user re-sequences by drag and drop. `NN` is two digits, unique among siblings, assigned next-in-sequence or typed by the user. Decisions (asked, answered): a slide is today's presentation; old flat libraries are ignored for now (still reachable at `#/library`); everything in one go. DESIGN.md section 33.

- [x] 49.1 Pure model `src/model/project.ts`: folder naming `NN-Name` (slug, parse, format), next number and uniqueness checks, `section.md` front matter, slide order (`presentation.json` schema, reconcile with the files on disk, move), unit tests
- [x] 49.2 (done: `tests/project.test.ts` 12 tests, `tests/storage/project.test.ts` 12 tests; the root folder is stored with 49.3) Storage `src/storage/project.ts`: `ProjectRepository` over directory handles (sections, presentations, section.md, order, slide repository per presentation folder), project root folder in IndexedDB (pick or create), the slide repository ignores `presentation.json`; tests against the fake directory
- [x] 49.3 (done: `useProject`, `ScopeGate`, `useScope`; the slide screens run unchanged against the presentation folder)State `useProject` and scope: the slide screens keep using `useLibrary`, which is attached to the presentation folder by a route gate (`/p/:section/:presentation/...`); links and navigation are scope-aware
- [x] 49.4 (done: `ProjectPage`, `project.css`)Project page `/project`: welcome (open or create a project folder), section and presentation tree, section details (`section.md`), new section and new presentation dialogs with the number field, slide list with drag-and-drop ordering, new/open/present/delete slide
- [x] 49.5 (done: `useSlideOrder`, the Slide n of N links in the presenter header) Presenter: previous and next slide in the presentation's order (control screen), the presentation window follows
- [ ] 49.6 Tests (unit for model and storage, e2e for the project flow), README, DESIGN section 33
- [x] 49.7 `project.yaml` in the project root (title, description, notes); the project home shows and edits it, lists the sections as clickable cards with their presentations, and notes folders it skips. A project created by the app gets the file at once; for an existing folder the first Save adds it.
- [x] 49.8 Playback continues across slides: Next past a slide's last step opens the next slide of the presentation, and Previous before the first step opens the previous slide at its end (`?end=1`); the buttons read "Next slide" / "Previous slide" there.
- [x] 49.9 Slide thumbnails: `<slide>.png` next to the slide's `.json` (the whole diagram, 960 px wide, on white) shown beside the name on the presentation screen. It is drawn and written when missing or older than the slide, and removed with the slide.
- [x] 49.10 Tags and search (Phase 50 in spirit): every level carries `tags` in its metadata: `project.yaml`, `section.md` front matter, a new `presentation.yaml` (title, description, tags, notes) and an optional `tags` list in each slide's `.json` (`Meta.tags`). They are edited on the project home, the section page, a collapsible Details form on the presentation page and a Tags button on each slide. A search box in the top bar searches names, descriptions, tags, notes, group names and narration (every word must match; tags rank first, then titles) and lists projects, sections, presentations and slides as links; tag chips link to a search for that tag.
- [x] 49.11 Shared image folder: a folder of common images (icons above all) that many projects use. The browser cannot follow a path, so each project connects it once (handle kept in IndexedDB per project) and records its name as `images:` in `project.yaml`. The root `images.yaml` holds a description, tags for every image, and a description of each sub-folder; each sub-folder's `images.yaml` holds the description and tags of its own images. Images screen (`/images`): browse, add (png, jpeg, gif, webp, avif, bmp, svg), describe, tag, delete, new folder; images are found by the project search. In a slide, Insert > Shared image (and the Props panel) copies one into the slide's assets; an SVG is converted to a PNG first, because props are raster. No `yaml` package: the files use a small subset (nested maps, quoted or plain text, tag lists) read and written by `src/model/images.ts`. Not done: renaming or moving images or folders, and replacing a slide's copy when the shared image changes.
- [x] 49.12 Templates: a project keeps ready-made layouts in `templates/<name>/` (the folder is named for what the template is for), each with a `template.yaml` (title, description, tags, a canvas of size and background colour, ordered elements of kind text, shape (box or circle, with fill, outline, corner radius and an offset shadow), image (a file beside the YAML) and line (points, dotted or dashed, arrowhead), and optional step groups) and its images. New slide > From a template makes an SVG slide with the template's background and every element as a prop, so the existing editor can reword, move, resize and delete them; the steps become groups. Templates screen (`/templates`, "Templates" link on the project screen): list with previews, new template (size preset and background), editor (click to select, drag to move, add and delete elements, z-order, per-element fields, steps with narration, details, image upload), delete. To make this possible the prop model gained a `shape` kind, `w` and `align` on text (wrapping), and `dash` and `arrow` on drawings (lines). `samples/project/templates/timeline-infographic` is an original dark timeline in the spirit of the Canva example. A template's background can be removed (`background: "transparent"`; the slide's SVG then has a see-through rect, and the editor preview shows a chequerboard). Not done: saving an existing slide as a template, and updating slides already made when their template changes.
- [x] 49.13 The presentation window follows props: the follow-newest-group step used only diagram elements, so a slide made from a template (groups with props and no elements) never scrolled. It now includes the group's props, and a step that reveals props only is centred in the window (`centerOn` in `PresentationPage.tsx`) rather than just brought into view. Test: `e2e/followProps.spec.ts`.
- [x] 49.14 Template type, when-to-use and search: `template.yaml` gains `type` (free text, lower case; the editor suggests flow, timeline, list, comparison, cycle, hierarchy, title) and `when_to_use` (a list of suggestions), next to the existing description and tags. The editor edits them (Type, When to use, Tags). New slide > From a template shows a search box and a list of radio cards (title, type, description, when to use, tags); the search (`searchTemplates`, `src/model/template.ts`) needs every word to match and ranks type and tags first. The sample template is `type: flow`.
- [x] 49.15 Second sample template, `samples/project/templates/numbered-timeline`: a variation of the timeline infographic with a number in each circle (1 to 10) instead of an icon, wider cards (each 40% of the canvas width: 512 on a 1280-wide canvas, later widened from 360 on 760) and ten of them; no images. `type: flow`, with its own description, when-to-use lines and tags. `tests/template.test.ts` checks both shipped templates parse and make a valid slide. The sample slide `06-numbered-timeline` in Order Journey is made from it (transparent, with dark text and arrows so it reads on a light canvas).
- [x] 49.16 Template thumbnails: each template folder keeps `thumbnail.png`, a picture of the template (its elements and images; a chequerboard behind a transparent one). It is drawn and written when missing or older than `template.yaml` (`ensureTemplateThumbnail`, `src/ui/useTemplateThumbnail.ts`), so editing a template refreshes it by itself. It shows on the Templates screen cards and, beside the description, in New slide > From a template. A slide made from a template starts with a copy as its own `<slide>.png`, so the presentation screen shows it at once. Slide thumbnails now include the slide's props (before, a slide made only of props drew blank when its thumbnail was redrawn after an edit); pinned props are left out. Tests: `e2e/templates.spec.ts`.
- [x] 49.17 Every text of a slide made from a template can be edited on the canvas: double-clicking a text prop did nothing on the Groups tab (the first click selects the prop, which redraws the editor layer and replaces the element the browser's `dblclick` would land on). A second press on the same text within 450 ms now opens it for editing (`propEditor.ts`), switching to the Props tab with the text box focused. Test: `e2e/templates.spec.ts`.
- [x] 49.18 In-place text editing: double-clicking a text on the slide in the setup editor now opens a box over the text itself (`src/ui/InPlaceText.tsx`: same position, size, alignment, wrapping and weight, growing with the text) instead of switching to the Props tab. The slide changes as you type; Escape, Ctrl/Cmd+Enter or clicking away ends it. Applies to every slide, not only those made from a template. Test: `e2e/templates.spec.ts`.
- [x] 49.19 Third sample template, `samples/project/templates/key-highlights` (`type: list`): a light 1280 by 720 slide with a heading, four colour-coded rounded cards (numbered circle, heading, detail, accent bar) and a dark takeaway bar. Six steps: overview, one per card, takeaway. Dark text on tinted cards, all contrast-checked by eye against WCAG AA. `tests/template.test.ts` covers it.
- [x] 49.20 Fourth sample template, `samples/project/templates/isometric-stack` (`type: stack`), made from a screenshot of a dark isometric "technology stack" slide (its navigation arrows left out): a 1600 by 850 canvas, a gradient background image, a two-colour title, eight raised platforms in a staircase that drops, levels out in the middle (as the picture does) and drops again, each with a white icon, a leader line with a dot and a label, one step per platform plus an overview. The templates have no polygon or gradient shape, so the platform, the eight icons and the background are PNGs drawn for the template (original artwork, not cut from the screenshot). `stack` is added to the suggested types. The sample slide `07-isometric-stack` in Order Journey is made from it.
- [x] 49.21 Template background picture: a template can have a picture over its whole canvas, behind the elements (`canvas.image` in `template.yaml`, chosen in Details > Background picture). It is not drawn when the canvas background is transparent, so making a template transparent now removes it too (the isometric stack's gradient was a normal element, so it stayed). The picture is the slide's first prop (`background-image`) when the background is a colour. `isometric-stack` now uses it, and its sample slide was remade from the transparent template. Tests: `tests/template.test.ts`.
- [x] 49.22 In-place text no longer covers the slide: the editing box had a field background (black in the dark theme, hiding the card and the text). It is now see-through, in the text's own colour, at the text's own corner and width, with a dashed outline; the drawn text is hidden while it is open so the two do not double up. Test: `e2e/templates.spec.ts`.
- [x] 49.23 Resizing a text box changes its width: dragging a corner of a selected text prop set its font size (the whole box scaled), which blew the words up. It now changes the wrap width (`w`), keeping the letters the same size, and the text re-wraps; the left corners keep the right edge fixed. Holding Shift scales the font as before. Other props still scale in proportion. A press only counts as the first half of a double-click when it did not move, so a drag followed by a quick second press no longer opens the editor. Tests: `e2e/templates.spec.ts`.
- [x] 49.24 The sample project has its own image folder, `samples/project/images/` (the name `project.yaml` records as `images:`), with a root `images.yaml` and a sub-folder `light-background-icons/`: 23 outline icons (user, users, database, server, cloud, gear, document, folder, chart, lock, shield, mail, bell, search, check-circle, warning, globe, clock, link, lightbulb, cart, truck, arrow-right) in dark slate strokes with a soft indigo tint and one indigo accent, each described and tagged (including `light-background`) in the folder's `images.yaml`. Choose it with Images > connect when opening the sample project. Test: `tests/images.sample.test.ts`.
- [x] 49.25 Icons deck catalogued: the 200 pictures in `icons.pptx` (48 slides, `ppt/media`) are extracted into the sample project's image folder, named and sorted into sub-folders, each with an `images.yaml` of descriptions and tags: `general-icons` (84), `status-icons` (11), `ai-model-chips` (24), `company-logos` (22), `tech-logos` (16), `diagram-parts` (38) and `photos-and-screenshots` (5). The root `images.yaml` describes every sub-folder. Not extracted: drawings built from shapes on the slides (arrows, boxes and a few custom shapes), which are not pictures in the file. Logos are trademarks of their owners. Tests: `tests/images.sample.test.ts`.
- [x] 49.26 Curved lines: a `smooth` option on drawings (and on the template `line` element) draws the points as a smooth curve through them (Catmull-Rom to Bezier), with the arrowhead and dashes as for straight lines; a Curved checkbox in the Props panel and the template element form. Tests: unit for the path, e2e in `templates.spec.ts`. Done.
- [x] 49.27 Polygon shapes: the shape `form` gains `triangle`, `diamond`, `chevron` and `polygon` (with `points`, fractions of the box so move and resize work as for boxes), in props and templates; the Props panel, template editor and group-tree swatch know the new forms. Tests: unit and e2e. Done.
- [x] 49.28 A sample template that uses both (`triangle-trade-offs`: a triangle with three corner labels and curved arrows), and a sample slide made from it. Done: `samples/project/templates/triangle-trade-offs` and slide `08-triangle-trade-offs` in Order Journey.
- [x] 49.29 Templates from the `Multi-Agent.pptx.pdf` deck (a shared blue and navy look): section opener, key statement, summary checklist, objective/lab, advantages/challenges, hub and spokes, sequential flow, fan-out; with a sample slide for each in a new `Multi-Agent` presentation.
- [x] 49.30 A slide on a fixed canvas (SVG source, no saved zoom) is fitted to the presentation window and refitted on fullscreen or resize until zoomed by hand (`fitZoom` in `PresentationPage.tsx`; a tall scroll that would need under 50% keeps its size); `e2e/fitSlide.spec.ts`.
- [x] 49.31 The presentation window follows the newest group only when the diagram is larger than the window; a slide that fits (a fitted fixed canvas) keeps the view still. `e2e/fitSlide.spec.ts`.
- [x] 49.32 Auto highlight and Arrow animation work on props: the newest group's props get the glow (`prop:<id>` keys) and its drawn lines and arrows get the moving dashes (`data-prop-flow`); `e2e/propEmphasis.spec.ts`.
- [x] 49.33 Clicking a prop in the control screen's audience view opens the element menu (Highlight, and Animate for lines): the click is matched to the smallest shown prop under the pointer, since the props layer ignores the mouse.
- [x] 49.34 A Transparent background switch on the control screen (remembered) makes the presentation window's page and the slide's own backdrop rectangle transparent (`transparent` in the snapshot and a `transparent` message); `e2e/propEmphasis.spec.ts`.
- [x] 49.35 Template `quiz-statements` (a question, four lettered options each on its own step, then a step with a green check on the correct ones), from the `8.Vectors-Embeddings.pptx` deck review; the other deck patterns matched existing templates. Sample `02-Deep-Dives/03-Embeddings-Quiz` (a pick-two and a true/false slide).
- [x] 49.36 Template `ED-lesson-opener` (1920x1080 dark lesson title card) from a user-supplied SVG: gradients, dot pattern and outlined text are approximated (stacked soft ellipses, a faint solid number); letter spacing and the mono font are not supported. Sample `02-Deep-Dives/04-Lesson-Openers`. The pasted description lists seven more templates in the same family (big statement, big stat, process loop, before/after, code panel, chart, takeaway, outro); not built yet.
- [x] 49.37 Template `ED-big-statement` (Template 02 of the lesson family), built from the user's description and a screenshot (no SVG was supplied): two huge lines, a lime marker highlight under the key phrase, one supporting sentence, the lesson opener's footer and progress bar. Sample slide `04-Lesson-Openers/02-meaning-becomes-distance`.
- [x] 49.38 Template `ED-big-stat` (Template 03 of the lesson family), from the user's description and screenshot: a huge lime number with a label and a note, a six-bar chart (bar height = value x 5.6 up from y=880) with a dashed target line at 90% (y=376) and the last bar in lime. Five steps (payoff, number, iterations, target, result). Sample `04-Lesson-Openers/03-recall-payoff`.
- [x] 49.39 Template `ED-process-loop` (Template 04 of the lesson family), from the user's description and screenshot: a headline, four step cards joined by arrows (card 2 shown active: lime border, tint, lifted 12 px), a rounded return path from card 4 to card 1 and a loop label. Seven steps. Sample `04-Lesson-Openers/04-tune-retrieval-loop`.
- [x] 49.40 Template `ED-before-after` (Template 05 of the lesson family), from the user's description and screenshot: two equal panels under a headline, the old way in coral (chip, title, three cross rows, result) and the better way in lime (ticks), joined by an arrow. Four steps. Sample `04-Lesson-Openers/05-tune-by-feel-vs-measure`.
- [x] 49.41 Template `ED-code-terminal` (Template 06 of the lesson family), from the user's description and screenshot: a code window (filename bar, line numbers, syntax-coloured tokens placed on an 18 px grid), two highlighted lines with numbered markers, a What to notice column and an output strip. The app has no monospace font, so tokens are separate text elements on the grid and spacing is approximate. Six steps. Sample `04-Lesson-Openers/06-eight-lines-one-score`.
- [x] 49.42 Template `ED-key-takeaways` (Template 07 of the lesson family), from the user's description and screenshot: a headline and three numbered rows (lime numeral, bold title, description, check circle) with dividers. Five steps. Sample `04-Lesson-Openers/07-three-things-to-remember`.
- [x] 49.43 Template `ED-lesson-outro` (Template 08, the last of the lesson family), from the user's description and screenshot: a two-line closing message (second line lime) and an Up next card (thumbnail slot with a play triangle, title, lesson and length, lime arrow button); the progress bar is full. Four steps. Sample `04-Lesson-Openers/08-embed-it-measure-it`, which completes the eight-slide Lesson openers presentation.
- [x] 49.44 Sample presentation `02-Deep-Dives/05-Measure-Before-You-Tune`: one eight-slide lesson using all eight ED- templates in lesson order (opener, big statement, before/after, process loop, code, big stat, recap, outro) with a shared footer and a progress bar that grows by an eighth per slide.

## Phase 50: Diagram styles (a theme JSON restyles Mermaid diagrams)

Source: `Mermaid Modern - Specification.md` (v1.0), with the reference theme `modern-dark-lime.theme.json` and fixtures `fixture-decision.mmd`, `fixture-funnel.mmd`. Decisions (user, 2026-12-17): Mermaid keeps doing parsing and layout, and the theme restyles its rendered SVG so `n:/e:/s:` keys, groups, reveal, pen and reposition keep working; the code lives in this app (`src/diagram/style/`, `src/model/style/`), with no CLI, web tool or monorepo; the user will supply the `Template 01-11 *.svg` visual references. The name is "Diagram style", not "template", because Templates already means slide templates (Phase 49.12). The user applies a style to a presentation and a slide can override it.

Spec parts deferred (own parser and layout engine, shots and camera, funnel presentation, orthogonal routing, `mmx`, `plan.json`, `stateDiagram-v2`): add as later phases behind the same theme JSON once this one is reviewed.

- [x] 50.1 Theme model (pure, `src/model/style/theme.ts`; `loadTheme`, `resolveType`, `resolveComponent`; the reference theme is copied to `src/model/style/themes/`; `{...}` is a token reference only when its first segment is a token group, so `{n:02}` and `{kept}` in format strings are left alone; tests `tests/styleTheme.test.ts`): zod schema for the spec's section 6 sections, `{token.path}` resolution (a lone reference keeps its type; unresolved is an error naming the path), `extends` deep merge (cycles are an error), type tokens (tracking in em), contrast warnings (ink on bg 4.5:1, tones on bg 3:1). Tests on the given theme and bad themes.
Reference checked (Template 11 shots 1 and 2): the theme JSON matches the SVGs. Findings: strokes and font sizes are divided by camera zoom (the 4 px edge is `stroke-width="5.0"` at zoom 0.8); arrowhead is a `marker` of markerWidth 4 in stroke units; the chip is a 76x40 pill filled with the background colour and stroked in the edge tone at alpha 0.8; tracking is em x size (28 px label, 5 px); the overview drops node text and keeps terminal text; dimmed groups use `opacity=0.18` on the whole group.

- [x] 50.2 Bundled themes (`src/model/style/themes/`, registry `index.ts`): `modern-dark-lime` (as given), `light-minimal` and `brand-example`, both `extends` the first and change only colour, alpha, font and radius tokens. In `light-minimal` the token `white` is the surface ink (a dark slate), so the base's fills and outlines work unchanged. `tests/styleThemes.test.ts` checks all load with no warnings and that component sizes, type sizes, layout, text and profiles are identical across the three.
- [x] 50.3 Classification (`src/model/style/classify.ts`, `classify()`; results keyed `n:`/`e:` like the diagram; `tests/styleClassify.test.ts`; `DbInfo` now also carries node text, shape and classes and edge text and stroke, read in `flowchartExtractor.readDb`; `fixture-decision` and `fixture-funnel` are in `tests/fixtures/`, regenerated with `npm run gen:fixture`; hints are an input, the `%% @` comment parser is not written yet) from Mermaid's diagram DB (spec section 7): start, question, end, reject, step, spine, edge tones, back edges, `:::class` via `classMap`, edge labels as chips. Pure, with tests on both fixtures (6 rejects, a spine from `200` to `Kept: 72`). Extends `MermaidExtractor` so the DB is read once.
- Decision (user, 2026-12-17) for 50.4: keep Mermaid's own geometry for shapes that carry meaning (diamond decisions, cylinders, circles, hexagons, parallelograms and the like); the style changes only fill, stroke, text and corner radius. Plain rectangles and rounded rectangles get the theme's corner radius, and a reject node that is a plain rectangle becomes a pill. This is a theme switch, `mapping.keepShapes`, not hard-coded.
- [x] 50.4 Restyler: `applyDiagramStyle(svg, index, classification, theme, { uid })` in `src/diagram/style/apply.ts` paints a rendered diagram (background layers, node fill, stroke and corner radius by role, zones, edge colour, width, dashes and per-tone arrowheads, YES/NO chips, plain edge labels) with inline `!important` styles, and never moves or hides anything. `styleInitDirective(theme)` gives the `%%{init}%%` line that makes Mermaid measure text at the theme's font size and spacing (the family goes in without quotes because Mermaid rewrites `'` to `"` and the JSON then fails silently); prepend it to the source when rendering. Plain boxes grow to fit restyled text (needs real layout; does nothing in jsdom). Tests: `tests/styleApply.test.ts` (jsdom), `e2e/diagramStyle.spec.ts` with the harness page `e2e/harness/style.html` (set `STYLE_SHOTS=<folder>` to keep screenshots). Seen and not fixed: an edge can cross a zone's title, because Mermaid places the title; a multi-line label is one `<p>`, so the headline/sub split of spec section 10 is not done; Mermaid's diamonds are large for their text; the funnel as a plain flowchart is only readable, the funnel view is a later phase. Not yet applied in the app: that is 50.7, together with the interplay with `src/ui/paint.ts`.
- [x] 50.5 Persistence and inheritance: `style:` in `presentation.yaml` (a name or `none`; absent means plain Mermaid, so existing presentations look as before) and `Meta.style` on a slide (a name or `none`; absent means inherit, and `inherit` is never written). `resolveStyle(slide, presentation)` returns the name to draw with or null, `styleSource` says where it came from, `isStyleName` is the file-safe name rule (letters, digits, space, - _ ., 60 characters, not `inherit`, compared without case); `src/model/style/resolve.ts`. `ProjectRepository.setSlideStyle` sets, replaces or removes a slide's style; the presentation's goes through `writePresentation`. Not done: overriding single theme values on a slide (decided against). Tests: `tests/styleResolve.test.ts`.
- [x] 50.6 Style library: a project keeps its styles in `styles/<name>.theme.json` (`src/model/style/library.ts`: names, `checkThemeText` with the JSON error line, `copyOfBundled`, `starterStyle`, `loadStyleByName`; `ProjectRepository.readStyles/createStyle/writeStyle/deleteStyle`; the folder is not listed as an "other folder"). Styles screen `/styles` and `/styles/:name` (`StylesPage`, "Styles" link on the project screen): built-in styles are read only and can be copied into the project, new styles start from a built-in one, the JSON is checked as you type (error with a line link, contrast warnings), Save is disabled while invalid, and a preview (`StylePreview`, 250 ms debounce) draws a sample flowchart with the style; delete with confirmation. `StylePicker` on the presentation's Details form (saved to `presentation.yaml`) and on a slide's View tab (`Meta.style`, with "Same as presentation (...)" as the first choice; `useSetup.setStyle`, saved with the slide). `renderDiagram(source, layout, kind, style)` takes the theme and returns `Rendered.styled(svg, index, uid)`. Axe finding fixed: restyled text spacing is no longer `!important`. Tests: `e2e/styles.spec.ts`, `tests/styleResolve.test.ts`, `tests/storage/project.test.ts`. Not done: renaming a style; the picker does not yet change how the slide itself looks (50.7).
- [x] 50.7 Wire into `StaticDiagram`, `DiagramView`, thumbnails, the control screen and the presentation window (the `style` travels in the snapshot). Reveal, highlights, flows and badges still work. e2e on both fixtures and the swap test. Done: `useRendered(..., style)`, `StaticDiagram` and `DiagramView` call `rendered.styled` right after `buildIndex` (before the first paint, so setup group colours still win), `ControlPage` resolves each slide's theme (`themeOfSlide`, memoised so the theme object only changes with the style) and sends `styleNames`/`themes` in the snapshot, `PresentationPage` reads them (`themeLookup`) and draws in that style, `SetupPage` renders with the slide's theme, and `SlideThemes` gives thumbnails the same lookup. A screen waits until the styles and the presentation's setting are read, so a slide is drawn once. Test: `e2e/styles.spec.ts` "a styled slide is drawn in its style on the setup, control and presentation screens" (a `none` slide stays plain). Not done: the flow map's page copies and `FullDiagramOverlay` use the lookup only where they go through `StageThumb`; check them by eye.

## Phase 51: Extensible templates (a template says what can be added, the editor adds it)

Request (user, 2026-12-18): some templates can grow (the roadmap can get a 7th and 8th stage, a pipeline another step, a table another row). Such templates must be identifiable and say what can be added; in the slide editor one click adds it and it joins the animation flow by itself; the template library shows whether a template is extensible. Done in two steps: (a) the template system, (b) review every template and describe what it can add.

Design: `template.yaml` gets an optional `extend:` map (one entry per thing that can be added: `label`, `unit` (the element ids of the last repeated part, which is copied), `axis`, `pitch`, `count`, `max`, `layout` `fit` (the units stay inside `span`, so every unit moves closer; `family` lists what sits on the grid, `squeeze` what also gets narrower) or `grow` (the canvas gets bigger; `move` shifts what comes after, `stretch` makes panels longer), `text` and `renumber` for the copy, `step_name`/`step_notes` for the new step). A slide made from a template remembers it in `Meta.template` (`name`, and how many of each extension were added), so the editor can offer the buttons. A pure function `extendSlide` returns the new meta; the new part is its own animation step, inserted after the step that holds the part it copies.

- [x] 51.1 Model: `Extension` in `src/model/template.ts` (parse, validate, serialize), `Meta.template`, `src/model/extend.ts` (`extendSlide`, `canExtend`, `growSvg`); unit tests
- [x] 51.2 Storage: `TemplateInfo.extensions`, a slide made from a template records `Meta.template`
- [x] 51.3 Slide editor: an "Add" button per extension of the slide's template (with how many more fit); the new part is selected and its step is in the flow
- [x] 51.4 Template library and editor: an "Extensible" marker on the cards and the list, what can be added in the card text; the template editor shows and edits the extension spec
- [x] 51.5 Tests: unit (fit, grow, steps, ids, limits) and e2e (add a stage to a roadmap slide twice; library shows the marker)
- [x] 51.6 Review every template and describe what it can add. Extensible now: ED-roadmap (fit, 6 to 8 stages), ED-pipeline (grow, up to 9 steps, the phase 2 bracket lengthens), ED-data-table (fit rows, up to 6), ED-big-stat (fit bars, up to 8; a copy of the lime bar is lime), ED-key-takeaways (fit, up to 4), advantages-challenges (fit, up to 4 themes), fan-out-parallel (fit, up to 4 agents), key-highlights (fit, up to 5), quiz-statements (fit, up to 5; the new option has no answer tick), section-opener (fit, up to 6), summary-checklist (fit, up to 5). Not extensible, and why: ED-annotated-text, ED-before-after, ED-code-terminal, ED-version-compare, ED-pitfall-alert, ED-process-loop and sequential-flow (cards or blocks already fill the slide), numbered-timeline and timeline-infographic (the cards zigzag, so a copy of the last one lands on the wrong side), hub-and-spokes, isometric-stack and triangle-trade-offs (fixed shapes), the title and message slides (ED-lesson-opener, ED-big-statement, ED-lesson-outro, key-statement, objective-lab). Zigzag timelines could be done later by adding two at a time.
- [x] 51.7 README and DESIGN notes

## Decisions still open

- [ ] Newest-group highlight on the presentation screen (TBD, affects only Phase 6)

- [x] 51.x Template groups: a folder in `templates/` without `template.yaml` that holds template folders is a group (`ProjectRepository.templateParent`, `TemplateInfo.group`, a group chip on the card); the `ED-` templates moved to `samples/project/templates/EDv1/`, and a bare stored template name is still found inside a group.

- [x] 53.1 EDv2: the EDv1 templates restyled to the EDD v6 spec in `samples/project/templates/EDv2/` (`ED2-` names), plus a section divider; text elements and text props gained an optional `font` (`serif` or `mono`), template and slide limits raised to 160 elements and props; icon badges and background pictures are PNG/JPG assets in each template folder (`tests/edv2.test.ts`).

## Phase 53: Animated templates (EDv3)

- [x] 53.2 Engine: effect types `move`, `dim`, `undim`, `settext`, `recolor`, `pulse`, `travel` (state folded per step in `effectState`; drawn in `propLayer.drawProps`); limits raised to 200 effects per group.
- [x] 53.3 Template `motion:` block per group (`src/model/template.ts`: `isAnimated`, `animatedSteps`, `motionEffects`, `endStateProps`), turned into group effects by `templateToMeta`; thumbnails show the end state.
- [x] 53.4 "Animated" tag on the Templates screen and the New slide picker.
- [x] 53.5 Four samples in `samples/project/templates/EDv3/` (`tests/motion.test.ts`, `e2e/animatedTemplates.spec.ts`). Live playback in the presentation window and reduced motion not verified by a test.

## Phase 54: Skills for AI-built presentations

Request (user, 2026-12-17): presentations will be created by an AI that is given skills, templates and images and is prompted to build them. The `skills/` folder holds the skills.

- [x] 54.1 `skills/tools/dp.mjs`: a command line that loads `src/model` through Vite's SSR loader (so it writes only what the app's schemas accept): `templates`, `template`, `images`, `new-section`, `new-presentation`, `new-slide` (template; `--text`, `--image`, `--notes`, `--name`, `--extend`, `--dry-run`), `new-mermaid-slide`, `mermaid-elements`, `new-custom-slide`, `delete-slide`, `outline`, `validate`, `check-templates`
- [x] 54.2 Skills (`SKILL.md` each): `build-presentation` (workflow, layout, commands), `write-narration`, `fill-templates`, `choose-images`, `mermaid-slides`, `custom-slides`, `author-templates`; `skills/README.md` is the index
- [x] 54.3 Checks in `validate`: schema, files present, image assets, step and prop references, props sticking out of the canvas, estimated text overflow, Mermaid keys (every element in exactly one step); notes for missing narration and props in no step
- [x] 54.4 Tried against a copy of `samples/project` (template slide with text, image, SVG icon and extension; Mermaid slide; custom slide; authored template); the structure checks pass. Not done: looking at the slides in the app, and an automated test of `dp.mjs`
- [x] 54.5 Tests for `dp.mjs` (`tests/dp.test.ts`: a temporary copy of the sample project, a template slide, a custom slide, `validate`, the failure messages). Flowchart commands need Chromium and are not in it
- [ ] 54.6 Page groups (multi-page flows), diagram styles and the Depth view are not covered by the skills

## Phase 55: Install the AI skills from the app

Request (user, 2026-12-17): expose the skills in the app as a menu link; the user can point it at their project and have the skills deployed there. Decisions: Claude Code first (`.claude/skills/`), plus an `AGENTS.md` pointer for other agents; Mermaid and SVG-icon features need Playwright, which stays optional and is documented; install overwrites only files that are older and unmodified, and never touches skills the user added.

- [x] 55.1 Self-contained tool: `dp.mjs` bundled with the model code and zod inlined (needs only Node), Playwright and Mermaid found at run time; still runs from the repo
- [x] 55.2 Build step `build:skills` writes `public/ai-skills/` (manifest with version and file hashes, the skills with the tool path rewritten for an installed project, the bundled tool, Mermaid for the tool); runs before dev and build
- [x] 55.3 Pure install planner in `src/model` (new, up to date, update, edited locally, not ours) with unit tests
- [x] 55.4 Writer: install and update into the project folder (`.claude/skills`, `.claude/tools`, a manifest, an `AGENTS.md` block)
- [x] 55.5 "AI skills" menu link and page: what it does, Install or Update, starter prompt, Playwright note
- [x] 55.6 Tests (`tests/skillsInstall.test.ts`, `tests/skillsInstaller.test.ts`, `tests/skillsDocs.test.ts`, `e2e/skills.spec.ts` with an axe scan) and README, DESIGN (section 35), CLAUDE.md notes. The bundled tool was also run by hand from a folder outside the repository (templates, validate, new-slide, mermaid-elements with and without Playwright)

## Phase 56: Better-looking Mermaid rendering

Request (user, 2026-12-18): Mermaid rendering is not aesthetically appealing; do both a polished theme and a better layout engine (ELK, spacing, curves).

- [x] 56.1 Spike: ELK layout (`@mermaid-js/layout-elk` 0.2.0 and 1.0.2) with Mermaid 12.1.0. NOT VIABLE on the pinned version: once ELK's layout runs, Mermaid names every subgraph `[object Object]` and appends an extra `_<n>` to edge ids, so element keys no longer match the database. Backed out (package removed). Revisit when Mermaid is upgraded (needs fixtures regenerated).
- [x] 56.2 Style support for a component `shadow` ({dy, blur, color, alpha}) as a CSS drop-shadow (`shadowCss` in `src/diagram/style/apply.ts`)
- [x] 56.3 New bundled theme `polished-light`: white rounded cards with soft shadows, tinted zones, curved connectors, wider spacing (`layout.spacing`, `layout.mermaid.curve: basis`)
- [x] 56.4 Test harness fix: `e2e/harness/style.html` read Mermaid's database before rendering, so edge ids did not match the SVG and edges were never styled in the harness (the app reads it after, as the harness now does); `e2e/diagramStyle.spec.ts` covers the new theme
- [x] 56.4b `samples/revenue-leakage*.json` (three) use `"style": "polished-light"`
- [x] 56.4c "Diagram styles" sample: slides `04-polished` (polished-light) and `05-dark-data` (dark style, `htmlLabels: false` source); styles now colour SVG `<text>` labels, not only HTML ones
- [x] 56.4d Style option `colorBy: "group"` (`src/model/style/groupColors.ts`, passed to the render through `useRendered`): boxes, arrows and zones take their group's colour. New bundled style `dark-groups` (dark, lighter 24px/500 text, colour by group); `05-dark-data` uses it
- [x] 56.4e `05-dark-data` rebuilt as a custom slide in the ED2 look (icon badges, eyebrow labels, serif title, curved and dashed connectors, five steps) because a Mermaid style cannot carry icons or eyebrows; built with `dp new-custom-slide` (spec generator kept out of the repo)
- [ ] 56.5 Mermaid upgrade to a release that fixes ELK cluster/edge ids, then ELK as `layout.mermaid.engine`

## Phase 57: Diagram kit (a style dictionary the AI builds diagram slides from)

Request (user, 2026-12-18): a rendering-style dictionary the AI uses to generate SVG slides in the "midnight navy cards" look (icon badges, eyebrow labels, serif title, curved and dashed connectors). The dictionary grows over time: the AI suggests missing node kinds, patterns and icons, the user accepts or declines, accepted entries become project assets. Exposed as a skill. Build in steps: (1) kit format, assembler, one layout, `dp` command; (2) suggestions and accept/decline; (3) skill; (4) review page in the app.

- [x] 57.1 Kit format and assembler (`src/model/kit/`): default kit (colours, fonts, sizes, tones, edge types, icons), spec schema, grid layout (columns and rows), edge routing (curve, elbow, feedback lane), SVG output with `g:n-<id>` / `g:e-<from>-<to>` units and steps as groups
- [x] 57.2 `dp` commands: `kit` (print the kit for the AI), `kit-init` (write the default kit into the project), `new-diagram-slide` (spec to SVG slide)
- [x] 57.3 Tests (`tests/kit.test.ts`, `tests/dp.test.ts`: spec validation, steps, units survive the SVG importer, icon file safety) and a visual check against the target (the `05-dark-data` sample is built from `skills/diagram-kit/examples/data-pipeline.json`)
- [x] 57.4 Suggestions (`src/model/kit/suggest.ts`, `tests/kitSuggest.test.ts`): `dp suggest`, `diagram-kit/suggestions/`, accept and decline commands, declined list
- [x] 57.5 Skill `diagram-kit` (`skills/diagram-kit/SKILL.md`, listed in `skills/README.md` and `build-presentation`); README and DESIGN section 36 written with 57.6
- [x] 57.6 Review page in the app: `/kit` (`KitPage`, `src/storage/kitStore.ts`, `tests/kitStore.test.ts`, `e2e/kitPage.spec.ts`); README and DESIGN section 36
- [x] 57.7 Sample presentation `samples/project/03-Mermaid-rendering/02-Diagram-kit`: the same retrieval flow as plain Mermaid and from the kit, plus pipeline, delivery (feedback lane) and platform (hub) slides
- [x] 57.8 The kit draws only the flow (transparent SVG, no title, footer or background); `dp diagram-svg` writes the bare flow; `dp new-diagram-slide` makes it the slide with the title as a text prop (superseded by 57.11: no frame drawn)
- [x] 57.9 The same title frame for every Mermaid slide: `withTitle` (`src/model/kit/heading.ts`, a serif always-visible `title` text prop above the diagram, colour by style), `dp add-title`, `--title` on `dp new-mermaid-slide`; applied to the project samples; `mermaid-slides` skill updated
- [x] 57.10 Four more varied kit slides in 02-Diagram-kit (incident response with branch and loop, model lifecycle, sign-up with two outcomes, event bus hub); their specs are in `skills/diagram-kit/examples/`
- [x] 57.11 No background from the kit: removed `composeSlide` (backdrop, glows, eyebrow, footer); the slide is the bare flow plus a `title` text prop (`withTitle`, now for SVG slides too) with `TITLE_HEADROOM` above the flow; background comes from the presentation style; sample slides rebuilt
- [x] 57.12 Kit title on a dark plate (`withTitle` `plate`: a shape prop under cream text) so it reads on a white or dark page; presenter fit now divides by the half-scale page zoom (`fitZoom`)
- [x] 57.13 Kit slides are made from a template: `Template.diagram` region, `DEFAULT_DIAGRAM_TEMPLATES` (`diagram-dark` white title on dark, `diagram-light` black on white), `buildKitSlide`, `dp new-diagram-slide --template`, `dp kit-init` writes them to `templates/`; the title plate and `TITLE_HEADROOM` are gone; sample slides rebuilt (two on light)
- [x] 57.14 Test slide `10-test-wide-flow` in 02-Diagram-kit (8 columns, the widest the kit allows, spec `skills/diagram-kit/examples/wide-flow.json`) to check how the presentation window shows a long flow
- [x] 57.15 The kit title is Group 0 text: a template text element can carry a `pin`; default templates pin the title top-left; `PinnedProps` divides by the page zoom; the presentation window's page takes the slide's solid background colour (`--dp-page-bg`)
- [x] 57.16 Presentation window zoom focus: the half-scale page zoom now reaches the canvas (`--dp-zoom`: min size and padding), and `useViewport.zoomNow` measures where the anchored point landed and corrects the scroll (also a frame later); scroll anchoring is off on the presentation page


## Phase 58: Animated scenes (scene compiler; design in DESIGN.md section 37)

Do not start until Phase 57 is reviewed.

- [x] 58.1 Scene spec format and zod schema (`src/model/scene/spec.ts`, `tests/scene.test.ts`): layers (image, text, shape) and beats from the closed move vocabulary (enter, exit, move, scale, highlight, recolor, text, count, camera); `parseScene` returns plain-sentence errors. Kit diagrams as layers come with 58.2
- [x] 58.2 `dp new-scene-slide <pdir> <name> --project --spec [--dry-run]` and the pure compiler `compileScene` (`src/model/scene/compile.ts`): background SVG, props with reveal from `enter`, one group per beat, effects for exit/move/highlight/recolor/text, stagger, library images copied into the slide; refuses scale/count/camera until 58.3; tests in `tests/scene.test.ts` and `tests/dp.test.ts`. Kit diagrams as layers are not done (a later addition)
- [x] 58.3 Engine: effects `scale` (size multiple), `count` (number rolls from/to, `{n}` template, decimals) and `camera` (the presentation view flies to a prop at a zoom multiple; 1 is the wide shot), and an `ease` (smooth, linear, snap, spring) on move/scale/count; `useViewport.camera` closes the gap between its canvas model and where the prop landed; the scene compiler accepts the three moves; `e2e/sceneEffects.spec.ts`, `tests/scene.test.ts`. Stagger was already in the compiler. Not done: the setup editor has no form fields for the new effects (they show as chips), and templates cannot carry them
- [x] 58.3b Scene templates: `scene-dark` (white title on dark) and `scene-light` (black on light), in `src/model/scene/frame.ts` and `samples/project/templates/`; the title is Group 0 text pinned top-left, the template's `diagram:` region is the content area and layer x, y count from its corner; `compileScene(raw, template)`, `dp new-scene-slide --template <folder> [--title]` (default scene-dark), `kit-init` writes them; tests in `tests/scene.test.ts` and `tests/dp.test.ts`
- [x] 58.4 `animated-scene` skill (`skills/animated-scene/`) and `tests/skillsDocs.test.ts` coverage
- [x] 58.5 Sample presentation `samples/project/06-Animated-scenes/01-Scene-skill` (5 slides: opener, counters, pipeline, camera, incident) built by `dp new-scene-slide` from the specs in `skills/animated-scene/examples/`; checked by playing every step in the presentation window. Unit and e2e tests for the specs themselves come with the skill (58.4)
- [x] 58.5b Five more slides in `01-Scene-skill` that retell the revenue-leakage scam and its AI fix as animated scenes (06-scam-setup, 07-scam-invoice, 08-scam-caught, 09-fix-checks, 10-fix-human), from the narration of `samples/revenue-leakage*.json`, using the sample images; specs `skills/animated-scene/examples/{scam-setup,scam-invoice,scam-caught,fix-checks,fix-human}.json`; each played step by step and checked by eye
- [x] 58.8 Picture policy: library first, draw only what is missing. `dp new-image` adds an AI-drawn SVG to `images/generated-icons/` (searchable, with description and tags), refuses unsafe SVG and, when two or more tags match existing pictures, stops and lists them unless `--reason` says why none fits; `dp images` and `new-image` share `loadLibrary`/`scoreImages`; `choose-images` and `build-presentation` skills updated; two icons drawn for the scam slides (`scammer`, `money-wire`) used in 06 and 07/08; test in `tests/dp.test.ts`
- [ ] 58.6 Checkpoint: decide on Remotion, Lottie, video and export (check Remotion licence; consider Playwright recording)


## Phase 59: One effects reference for every skill

Request (user, 2026-12-21): a separate effects file, and every skill can use every effect. Today only `custom-slides` and `animated-scene` mention effects, and only by hand-editing JSON or through the scene's smaller vocabulary.

- [x] 59.1 Skill `effects` (`skills/effects/SKILL.md`): the single reference for all 15 effect types (what each does, fields, what it can target, limits), the pacing rules, and how every slide type uses them
- [x] 59.2 `dp add-effect <pdir> <slide> --step <id|name> --type ... --target ...` (and `dp remove-effect`, `dp effects` list): validates with `EffectSchema` and `effectProblems`, so any slide made by any skill can get any effect
- [x] 59.3 Scene vocabulary gains `dim` and `undim` (the rest of the 15 are already there or need a drawing, which scenes do not have: those go through `add-effect`)
- [x] 59.4 Every skill points at `effects`: build-presentation, custom-slides (section 6 shrinks to a pointer), fill-templates, mermaid-slides, diagram-kit, animated-scene; `skills/README.md`
- [x] 59.5 Tests: `tests/dp.test.ts` (add-effect, bad target, bad type/prop pairs), `tests/scene.test.ts` (dim/undim), `tests/skillsDocs.test.ts` passes; `npm run build:skills`


## Phase 60: More effects (analysis 2026-12-21)

Decided from a list of 18 suggested effects: add the ones the engine cannot compose from what it has; build `swap`, `cover`, `stagger` and `move along path` as shortcuts later; defer `flip`, `magnify`, `loop`; drop `step` (successive groups already give staged builds). Name the text marker `mark`, because the scene move `highlight` already means a pulse ring.

Group 1 (state-based, forward and back):
- [x] 60.1 `rotate` (absolute angle about a pivot), `fill` (grows a bar/ring/line to a fraction), `strike` (a line through a text or prop), `blur` (content visible but unreadable until unblurred), `spotlight` (darkens everything outside a prop's region): effect schema, state, rendering, editor form
- [x] 60.2 Entrance direction on the reveal styles (`slide-in`: from left, right, top or bottom)
- [x] 60.3 `dp add-effect`, scene moves, validation (`effectProblems`), `effects` skill table
- [x] 60.4 Tests (unit, `dp`, scene, e2e) and docs (DESIGN.md section, README)

Group 2 (marks drawn on a prop; one `form` field: encircle ring|box, stamp check|cross, mark marker|underline):
- [x] 60.5 `encircle`, `stamp`, `mark`: effect schema (`form`), state in `PropMods`, rendering in `propLayer`, validation
- [x] 60.6 `dp add-effect --form`, scene moves, `effects` and `animated-scene` skills, DESIGN section
- [x] 60.7 Tests: unit, `dp`, scene, e2e

Group 3 (shortcuts and one extension, no new engine effects except the path on `move`):
- [x] 60.8 `move` along a path: `via` control points (relative offsets) on the effect, smooth curve through them, drawn in `propLayer`, validated
- [x] 60.9 `stagger`: `dp add-effect` takes several targets and `--stagger s`
- [x] 60.10 `swap`: `dp swap` (hide one prop, show another in its place) and the scene move `swap`
- [x] 60.11 `cover` / `uncover`: `dp cover` adds a panel over a region that slides or fades away on the next click; scene move `uncover` slides a panel layer away on a click
- [x] 60.12 Skills (`effects`, `animated-scene`, `build-presentation`), DESIGN, tests (unit, `dp`, scene, e2e)

- [x] 60.13 Sample presentation `samples/project/07-More-effects/01-Effects-tour` (4 scene slides: motion, focus, marks, shortcuts) that plays every new effect, built with `dp new-scene-slide` from `skills/animated-scene/examples/effects-{motion,focus,marks,shortcuts}.json` and checked by playing every step. Found while checking: a stamp on a text now sits past its last letter, and `move` with `to: 0` also fades the prop out (used by `uncover` and `dp cover`, so the panel is gone after it slides away)

Group 3 (original note): shortcuts (`swap`, `cover`, `stagger`, move along path).


## Phase 61: Presenter progress strip (request 2026-12-21)

The bottom of the control screen shows progress in two parts. Part 1 (75% of the width): thumbnails of the presentation's slides, the current one highlighted. Part 2: (a) "Step n of N" and (b) the next element that will be shown.

- [x] 61.1 `useSlideOrder` also returns the slide entries; `SlideStrip` (a thumbnail per slide through `useThumbnail`, current highlighted and scrolled into view, click opens that slide's control screen); outside a project the strip shows just this slide
- [x] 61.2 `describeNext` (`src/ui/describe.ts`): what the next step reveals ("Next: <step name>: A, B, +2 more", the next page, the next slide, or the end); replaces the segment bar in the footer
- [x] 61.3 Footer layout (`presenter.css`): Previous, the two-part progress area (3 : 1), Next; narrow windows stack it
- [x] 61.4 Tests (unit for `describeNext`, e2e for the strip), docs (README, DESIGN)


## Phase 62: Presenter bottom area, tidied (request 2026-12-21)

- [x] 62.1 Removed "Effects at this step" from the control screen (the tree of the step's effects, Replay and Skip). `FxStrip` now shows only the buttons for click-triggered effects ("Waits for your click"), and only when the step has one
- [x] 62.2 The slide strip shows every slide at once (a wrapping grid that fills its area, smaller thumbnails when there are more slides, no sideways scrolling), the current slide highlighted; tests: `e2e/project.spec.ts` (14 slides), `e2e/effectsEditor.spec.ts` and `e2e/groupTree.spec.ts` no longer expect the list
- [x] 62.3 Clicking the highlighted slide in the progress strip starts it again from its initial state (step 0, click effects waiting again); another slide opens at its start. Could not reproduce a thumbnail landing on a finished state for a different slide (checked with plain and animated slides and the presentation window open)


## Phase 63: ppt1 sample, EDD Acme Home lesson 1 (request 2026-12-22)

From `temp/ppt1.md`: a sample presentation `ppt1` with slide 1 (the current architecture) and slide 2 (the target architecture with the chatbot and AI components). Slide 3 in the doc is empty.

- [x] 63.1 Section and presentation `samples/project/08-EDD-Acme-Home/01-ppt1`
- [x] 63.2 Slide 1 `01-today`: current architecture (shoppers, portal, web app, gateway, APIs, databases, call center, transcript store), 6 steps; spec in `temp/ppt1/s1.json`
- [x] 63.3 Slide 2 `02-target`: target architecture (chatbot UI and service, LiteLLM gateway, model providers, Langfuse, transcripts as knowledge), 6 steps, starts from slide 1's layout (same components and positions) and adds the new ones above it; spec in `temp/ppt1/s2.json`
- [x] 63.5 Slide 2 updated from the revised `temp/ppt1.md`: the chatbot service calls the same API gateway and APIs ("same APIs" arrow), and Langfuse traces are saved in a new trace database; 7 steps
- [x] 63.4 Validated and checked by eye (layout adjusted so no edge crosses a card)


## Phase 64: dp preview and the overlap lint (request 2026-12-23)

The AI that builds slides with `dp` cannot see them. `dp preview` renders every step of a slide to a PNG with the app's own drawing code, and `dp lint` measures what is on screen at each step and reports overlaps and overflow, so the AI can check and fix its own slides before it says they are done.

- [x] 64.1 Renderer: a small page (`src/preview/`) that draws a slide at step N (diagram elements shown by `visibleKeys` and `applyVisibility`, props by `drawProps` with the step's effect state, no animation), served by Vite from the repository; `dp` drives it with Playwright
- [x] 64.2 `dp preview <presentation-dir> [slide] [--step n|all] [--out dir]` writes `<slide>-step-N.png` (1600x900) and prints the paths (default out: a `preview/` folder outside the project, never inside it)
- [x] 64.3 Lint model (`src/model/lint.ts`, pure, tested): from measured boxes per step, flag two shown items that overlap without one containing the other, an item reaching outside the canvas, and text wider than its box
- [x] 64.4 `dp lint <presentation-dir> [slide]` measures every step in the browser and prints findings per slide and step; `dp preview` prints the same findings; exit code 1 when there are findings so a script can stop on them
- [x] 64.5 Skills: `build-presentation`, `diagram-kit`, `animated-scene`, `custom-slides` and `mermaid-slides` tell the AI to preview and lint each slide and fix what it reports before finishing; the `dp` header, skillsDocs test and README
- [x] 64.6 Tests: unit (lint model), `dp` (preview writes images, lint finds a planted overlap and passes the `ppt1` slides), and a DESIGN section
- [x] 64.7 Run it on `samples/project`: one real bug found and fixed (Embeddings quiz: a two-line title ran over the subtitle on both slides); one expected report left (a faint "03" watermark behind the lesson title in `04-Lesson-Openers/01-vectors-and-embeddings`). The first version was noisy (arrows in subgraphs, diamonds, layered shapes, stacked text); the rules in DESIGN section 40 came from that run

Decisions: preview works from the repository (it needs the app's code and Playwright's Chromium). An installed copy of the skills has no app code, so there `dp preview` and `dp lint` say so and point at the app. The lint is advisory for AI authoring; it does not block `validate`.
- [x] 63.6 New first slide `00-scenario` (the scenario: the company, you as the AI application engineer, your task, Evaluation Driven Development; 4 steps with a one-line caption each; spec `temp/ppt1/s0.json`), so the architecture slides are now slides 2 and 3 (`01-today`, `02-target`); checked with `dp preview` and `dp lint`
- [x] 63.7 Bridge step on `01-today`: a first step "The system you will extend" (a statement and a line under it, which a hide effect clears when the diagram starts), so the architecture slide opens from the scenario; `temp/ppt1/captions.py` updated for the extra step
- [x] 63.8 Lesson 1 part 3 of `temp/ppt1.md` (the golden dataset): `03-golden-data` (the question and a hint, a custom slide), `04-spot-it` (the end-state architecture again with a spotlight on the call center and the transcript store; morphs in from `02-target`), `05-calls-to-chats` (call center, transcripts, transform, golden dataset; a kit slide). All on the `night` palette with a footnote on every step; specs in `temp/ppt1/s3.json` and `s5.json`


## Phase 65: Morph slide transition (request 2026-12-23)

A PowerPoint-style Morph between slides: when the presenter moves to the next slide, the things that are on screen in both (same prop id, or same diagram element key) glide from where they were to where they are, things that only the old slide has fade out, and things that only the new slide has fade in. The author decides at creation time which slides morph in and how long it takes (`Meta.transition`); the presenter can switch every slide transition off at presentation time (a switch on the control screen, remembered).

Decisions: a slide morphs in from the slide before it, to its own state at step 0 (what is visible when it opens: its always-visible elements and the props in no step), so the carried-over things are the ones the author keeps visible from the start. Going back, a missing previous window, `prefers-reduced-motion`, the Instant reveal mode, and the presenter's switch all use the ordinary cut. Matching is by id and key only (no guessing by look). A matched thing that changed colour or words crossfades while it moves.

- [x] 65.1 Model: `Meta.transition` (`{ effect: "morph" | "none", seconds? }`, written only when set), `parseMeta`, `describe`; pure `src/model/morph.ts` (match by id, the move between two boxes, the plan: moves, leaving, entering), unit tests
- [x] 65.2 Channel: `Snapshot.transitions` and a `transitions` message; the control screen's "Slide transitions" switch (on by default, remembered in localStorage), sent in the snapshot
- [x] 65.3 Engine `src/ui/morph.ts`: capture the window before the slide changes (frozen copy plus a box and a look signature for every visible element, prop and pinned item), then after the new slide has drawn, animate the matched things (Web Animations, a matrix from the old box to the new), crossfade the ones whose look changed, fade out what left, fade in what is new; cleans up after itself
- [x] 65.4 `PresentationPage`: capture when a snapshot brings a different slide and the transition is wanted, play it when the new slide has settled; a safety timeout
- [x] 65.5 `dp set-transition <presentation-dir> <slide|--all> --effect morph|none [--seconds n]`; `validate` notes a morph slide that shares nothing with its predecessor; skills (`build-presentation`, `effects`)
- [x] 65.6 The setup screen: a "Slide transition" select with a duration in the Animations tab
- [x] 65.7 Sample: `ppt1` slide 3 opens with the existing system already on screen and morphs in from slide 2
- [x] 65.8 Tests: unit (morph model, channel), e2e (two slides, morph plays and moves things, switch off cuts, Back cuts), `dp` test, DESIGN section


## Phase 66: Footnote on every step (request 2026-12-23)

Each step can carry a one-line footnote (`Group.footnote`, at most 200 characters) that the presentation window shows at the bottom while the step is current. It replaces the hand-made `caption` text props in `ppt1`. The presenter switches footnotes on or off on the control screen (on by default, remembered).

- [x] 66.1 Model: `Group.footnote`, `MAX_FOOTNOTE`, `GroupPatch.footnote` (empty removes it); kit step spec `footnote`
- [x] 66.2 Channel `Snapshot.footnotes` and a `footnotes` message; the control screen's "Footnote" switch
- [x] 66.3 `PresentationPage` draws the footnote (`data-testid="footnote"`, ignored by the pen and pan)
- [x] 66.4 Setup screen: a Footnote field in the group editor
- [x] 66.5 `dp set-footnote`, skill table; `ppt1` moved from caption props to footnotes
- [x] 66.6 Tests (unit, `dp`, e2e) and `DESIGN.md` section 42

## Phase 67: Save state (request 2026-12-23)

The control screen's "Save zoom" becomes "Save state": it saves the zoom and the presenter's other settings (layout, glow, depth view, packets, footnotes, transparent background, slide transitions, auto highlight, arrow animation, pen color and width) into the presentation's JSON (`Meta.state`), and the control screen starts with them. Moved nodes keep their own Save positions button.

- [x] 67.1 Model: `Meta.state` (`PresenterStateSchema`), `setSavedState`
- [x] 67.2 Control screen: start from the saved state, "Save state" and "Clear" buttons
- [x] 67.3 e2e (`savedZoom.spec.ts` renamed buttons, new state test), `DESIGN.md`, README

## Phase 68: Colour palette standard (request 2026-12-24)

One JSON file says which colours a slide may use and what each means: surfaces, text, lines, six tones and six roles. The diagram kit takes its colours from the palette, custom and scene specs write `$tone.indigo`-style tokens, `dp validate` notes colours outside the slide's palette, and a `color-palette` skill tells the AI how to use it and how a new palette is added.

- [x] 68.1 `src/model/palette/` (`PaletteSchema`, `night` and `daylight` palette files, `lookupPalette`, tokens, `paletteToKit`, `colorsUsed`)
- [x] 68.2 The kit's default colours, tones and edge colours come from `night`; `Kit.roles`; node `role`; `loadKit(..., palette)`
- [x] 68.3 `Meta.palette`, `project.yaml` `palette:`; `dp palettes`, `--palette` on `new-diagram-slide`, `new-custom-slide`, `new-scene-slide`, `diagram-svg`; token resolution; `validate` note
- [x] 68.4 Skill `color-palette`; `build-presentation`, `diagram-kit`, `custom-slides`, `animated-scene` and README updated
- [x] 68.5 Tests (`tests/palette.test.ts`, `tests/dp.test.ts`) and `DESIGN.md` section 44

## Phase 69: Narration is a spoken script (request 2026-12-24)

- [x] 69.1 `src/model/narration.ts` (`directionsIn`) and a `dp validate` note per step
- [x] 69.2 The rule added to every skill that writes narration; shipped template and sample placeholders rewritten
- [x] 69.3 Tests (`tests/narration.test.ts`, `tests/dp.test.ts`) and `DESIGN.md` section 45

## Phase 70: Story file to slides (request 2026-12-25)

- [x] 70.1 Story file format (`skills/story-to-slides/story-template.md`): title, prefix, name, episode, scenes, optional pages with on-screen bullets and footnote
- [x] 70.2 Skill `story-to-slides` (reads the file, decides pages when absent, carries content so slides morph, writes spoken narration); linked from `build-presentation` and the skills README
- [x] 70.3 Sample deck built from `story-template-sample.md` with the skill: `samples/project/09-Story-sample/01-acmehome-set-the-stage` (5 slides: 3 pages from scenes 1 and 2, 2 slides chosen by the AI for scene 3; morph on the slides that carry the picture over, a pulse and a footnote on slide 2)
- [x] 70.4 Scene 4 added to the story sample (How a call becomes a chat, from `temp/ed.md` Voice to Chat 1) and built as slides 06 to 08 of the sample deck

## Phase 71: Story files beside their presentations (request 2026-12-26)

Each section folder holds `<name>.story.md` and the presentation folder `<name>/` built from it, side by side with one name.

- [x] 71.1 `dp new-story`, `dp new-presentation --story`, and `dp validate` notes for a story with no folder or a `# Name` that differs from its file name
- [x] 71.2 `story-to-slides` and `build-presentation` describe the layout; the template drops the Section field (the file's folder is the section)
- [x] 71.3 The sample deck has its story file (`samples/project/09-Story-sample/01-acmehome-set-the-stage.story.md`); test in `tests/dp.test.ts`
- [x] 71.4 Documented in `README.md` (Projects tree, Story files), `USER_STORIES.md` (E7-S10), `DESIGN.md` section 33 tree, `CLAUDE.md`, `skills/README.md` and `build-presentation`
- [x] 71.5 Fix: switching projects showed the old project's sections. A refresh of the old project (started when the window regained focus as the folder picker closed) finished after the new project opened and painted over it; `refresh` now drops a result for a project that is no longer open, the tree is cleared on switch, and "Open another project folder" returns to `/project` (`projectStore.ts`, `ProjectPage.tsx`)

## Phase 72: Author a story in the app (request 2026-12-26)

The instructor writes a story file (`<name>.story.md`, see Phase 71 and `skills/story-to-slides/story-template.md`) in a guided editor instead of by hand: the template's structure is built in (fixed fields, add/remove/reorder scenes and pages, one bullet per click) and the text fields are rich (bold, italic, code). No new dependency. Decisions: guided form plus rich text; lives on the section page.

- [x] 72.1 `src/model/story.ts`: `Story`, `newStory`, `parseStory`, `serializeStory`, `validateStory`; the file keeps the template's headings so the `story-to-slides` skill reads it unchanged (`tests/story.test.ts`)
- [x] 72.2 `ProjectRepository`: `listStories`, `readStory`, `writeStory`, `createStory` (next number shared with the presentation folders), `deleteStory`; contract test on the in-memory fake
- [x] 72.3 `RichText`: a small contenteditable field with Bold, Italic and Code, stored as inline Markdown (`src/ui/inlineMarkdown.ts`, `RichText.tsx`), paste as plain text
- [x] 72.4 `StoryPage` (`/story/:section/:name`): fixed fields, scenes and pages with add, remove and move, bullets for the clicks, footnote, Save (and Ctrl/Cmd+S), unsaved-change guard, link to the presentation when its folder exists
- [x] 72.5 Section page: a Stories list (number, title, presentation built or not) with **+ New story** and Delete
- [x] 72.6 e2e (`e2e/story.spec.ts`): create, edit, save, the file on disk, reopen
- [x] 72.7 Docs: `DESIGN.md` section 48, `README.md`, `USER_STORIES.md` (E7-S11), skill `story-to-slides` (the app can write the file)
- [x] 72.8 Delete a story: **Delete story…** in the editor (confirmation names the file; the presentation folder is not touched); **+ New story** also in the section's sidebar and at the top of the section page
- [x] 70.5 Call center data analysis story (`samples/sample-project/01-test/03-call-center-data-analysis.story.md`) and its 7-slide presentation built with `story-to-slides`; the notebook walkthrough is a separate recording and not part of it
- [x] 72.9 The presentation page has **Open story** beside Present (no story links in the sidebar); the sidebar still refreshes when a story is created, saved or deleted

## Phase 73: Every presentation starts with a title slide (request 2026-12-26)

- [x] 73.1 Default title-slide templates (`title-slide-dark`, `title-slide-light`) in `src/model/kit/frame.ts`; `dp title-init <project>`; `dp kit-init` writes them too; added to `samples/project/templates/` and `samples/sample-project/templates/`
- [x] 73.2 `dp validate` notes a presentation whose first slide is not a title slide (`tests/dp.test.ts`)
- [x] 73.3 Skills: the rule in `build-presentation` (command table, workflow, mistakes), `story-to-slides` (title slide from Title, Episode, scene summaries), `fill-templates`, `author-templates`
- [x] 73.6 The app seeds the title-slide templates when a project is created (first save of `project.yaml`); test in `tests/storage/project.test.ts`
- [x] 73.4 The three sample decks get a `00-title` slide
- [x] 73.5 Docs: `DESIGN.md` section 49, `README.md`, `USER_STORIES.md` (E7-S12), `CLAUDE.md`
- [x] 73.7 Morph: the title pops out and in quickly instead of gliding (`isTitle` in `src/ui/morph.ts`, e2e test)

## Phase 74: Slide thumbnails on the story screen (request 2026-12-26)

- [x] 74.1 `StoryPage.slide` (optional `**Slide**` line), `slideForPage` (named slide, else by page title); tests in `tests/story.test.ts`
- [x] 74.2 Story screen: each page shows its slide thumbnail on the left, a dashed TBD picture when there is no slide, and a Slide menu to choose; e2e in `e2e/story.spec.ts`
- [x] 74.3 `story-to-slides` step 12 records the slide name under each page; the three sample stories carry their `**Slide**` lines; docs (`DESIGN.md` section 48, `README.md`, `USER_STORIES.md`)

## Phase 75: Walkthroughs (request 2026-12-26)

A scene can have walkthroughs (title, description, objectives, references); the AI can suggest one and the instructor accepts it; a walkthrough is a slide that looks different and is marked in the presenter's slide set.

- [x] 75.1 Story model: `StoryScene.walkthroughs`, `parseStory`/`serializeStory` (`**Description**`, `**Objectives**`, `**References**`, `**Suggested**`, `**Slide**`) (`tests/story.test.ts`)
- [x] 75.2 Story screen: **+ Add a walkthrough**, lists for objectives and references, slide thumbnail and menu, **Accept**/**Decline** for a suggestion (`e2e/story.spec.ts`)
- [x] 75.3 Templates `walkthrough-slide-dark`/`-light` (type `walkthrough`), `dp walkthrough-init`, seeded for a new project; `dp new-slide` marks the slide (`Meta.walkthrough`) and an empty `--text id=` removes an element
- [x] 75.4 `dp suggest-walkthrough`, and a `dp validate` note for suggestions waiting (`tests/dp.test.ts`)
- [x] 75.5 Presenter: Walkthrough badge and frame in `SlideStrip`, badge in the slide list (`LibraryEntry.walkthrough`) (`e2e/project.spec.ts`)
- [x] 75.6 Skills: `story-to-slides` (Walkthroughs section, build only accepted ones, suggest, record the slide), `build-presentation` (commands, mistakes), `skills/README.md`; story template and samples (an accepted walkthrough in the Acme story with its slide, a suggested one in the call-center story)
- [x] 75.7 Docs: `DESIGN.md` section 50, `README.md`, `USER_STORIES.md` (E7-S13)

## Phase 76: One box for a story and its presentation (request 2026-12-26)

- [x] 76.1 Section page: stories and presentations merged by name into one card with **Open story** and **Open presentation** (`SectionView`, `e2e/story.spec.ts`)
- [x] 76.2 Project home shows the same boxes for every section instead of section cards (`ItemBox`, `sectionItems`)
- [x] 76.3 Click a slide thumbnail (story screen, slide list) to see it large in a dialog (`ThumbZoom`, wide `Modal`); thumbnails 960 px wide and include a pinned title

## Phase 77: Catchy, picture-first slides (request 2026-12-27)

The AI-built slides were too text heavy. Visual patterns fix the layout, pictures and motion and cap the words on screen.

- [x] 77.1 `src/model/scene/patterns.ts`: `buildPattern` (hero, journey, bignumber, beforeafter, chat, checklist) -> scene spec + icons, word limits (`tests/patterns.test.ts`)
- [x] 77.2 `dp new-pattern-slide` (icons from the kit drawn in the palette's tone, then the scene builder)
- [x] 77.3 Skill `visual-patterns`; `story-to-slides` step 4 makes a pattern the default; `build-presentation` command table; `skills/README.md`
- [x] 77.4 Story 04 deck rebuilt with patterns (12 of 16 slides; the kit slides and title stay)
- [ ] 77.5 A `dp validate` note for slides with many words on screen; app templates for patterns (so a person can pick one in the app)
