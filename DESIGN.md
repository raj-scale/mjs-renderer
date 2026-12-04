# Diagram Player: Technical Design

Status: draft. Inputs: `Thoughts.md`, `USER_STORIES.md`. Story IDs (E2-S1 etc.) refer to the latter.

## 1. Decisions

| Area | Decision |
|---|---|
| Frontend | React + TypeScript + Vite, static single-page app, no backend |
| Diagram engine | `mermaid` (flowchart only in the MVP) |
| Persistence | Folder of files on disk via the File System Access API: `<name>.mmd` plus `<name>.json` (E7) |
| Window sync | `BroadcastChannel` between control and presentation windows |
| Browser | Chromium (Chrome, Edge) only. Required for the File System Access API |
| Recording | External tool (OBS, QuickTime). The app provides a clean window only |
| MVP diagram type | Flowchart. Other types are Later (E1-S5) |

## 2. Architecture

```
            ┌────────────── one origin, one browser ──────────────┐
 /library ─►│  Library folder (<name>.mmd + <name>.json)          │
 /setup/:name│     ▲ load/save (File System Access API)           │
            │      │                                              │
 /control/:id ◄────┘      BroadcastChannel "diagram-player"       │
   (window 1)  ───── state: {presentation, step, mode} ─────►  /present
                         ◄──── hello (request snapshot) ────  (window 2)
            └─────────────────────────────────────────────────────┘
```

Modules (under `src/`):

- `model/`: pure types and logic, with no DOM and no React. This is the core and the most heavily tested part.
  - `presentation.ts`: types, validation, format version.
  - `reveal.ts`: `visibleKeys(presentation, step)`.
  - `reconcile.ts`: compare rendered element keys with group membership.
- `diagram/`: Mermaid integration.
  - `render.ts`: strips `#` comments, renders to SVG, returns the SVG string and the element index.
  - `elements.ts`: maps SVG nodes to element keys (see section 4).
  - `apply.ts`: shows or hides elements in an SVG for a given visible-key set.
- `store/`: Zustand stores for the editing session and the playback state.
- `storage/`: `LibraryRepository` interface with a File System Access implementation. A tiny IndexedDB store (via `idb`) holds only the persisted folder handle.
- `sync/`: `PlaybackChannel`, the typed wrapper around `BroadcastChannel`.
- `ui/`: `LibraryPage`, `SetupPage`, `ControlPage`, `PresentationPage`, and shared components (`DiagramView`, `GroupList`).

Routing: `react-router`, with `/library`, `/setup/:name`, `/control/:name`, and `/present`.

## 3. Data model

```ts
type ElementKey = string;      // "n:A" node, "e:A>B#0" edge, "s:S1" subgraph (see section 4)

// In memory. Persisted as two files (section 7).
interface Presentation {
  name: string;                // file base name, unique in the library; also the identity
  source: string;              // contents of <name>.mmd, as pasted, including any # comments
  meta: Meta;                  // contents of <name>.json
}

interface Meta {
  formatVersion: 1;
  diagramType: "flowchart";
  defaultRevealMode: "animated" | "instant";
  groups: Group[];             // array order IS the sequence
  references: Reference[];
}

interface Group { id: string; name: string; notes: string; elements: ElementKey[]; color?: string; }  // color: #rrggbb, assigned at creation so it stays with the group when groups are reordered; files from before it existed get colors filled in on load
interface Reference { id: string; label: string; url: string; }
```

Design notes:

- The sequence is the array order of `groups`, changed by dragging a group's handle in the Groups tab (`GroupSortContext`). There is no separate step number, which removes any chance of the number and the order disagreeing (the non-contiguous numbering issue in `Thoughts.md`).
- An element belongs to at most one group (E2-S2). `model/` enforces this with `moveElementsToGroup`.
- Ungrouped elements are derived, not stored: all rendered keys minus all grouped keys (E2-S4).
- Reveal is cumulative (decided), so `visibleKeys(p, n)` is the union of `elements` over `groups[0..n-1]`.
- Playback state is separate and transient: `{ step: number, mode: "animated" | "instant" }`. It is not persisted, and a loaded presentation starts at step 0 (E7-S3).
- The `.json` file is `Meta` as is. An unknown or newer `formatVersion` makes the entry show as unreadable in the library, and nothing is overwritten (E7-S6). Migrations are keyed on `formatVersion`.
- The last-modified time shown in the library comes from the files' `lastModified`, not from a stored field, so edits made outside the app are reflected.

## 4. Hiding and revealing elements (the main technical risk)

Approach: render the complete diagram once and toggle visibility on the resulting SVG. Never re-render per step. This keeps the layout identical at every step, so nothing shifts as groups appear. It also makes Previous trivial and satisfies the layout-stability concern in E1-S5.

`apply(svg, visibleKeys, mode)`:
- Set `opacity: 0` and `pointer-events: none` on hidden elements, and `opacity: 1` on visible ones.
- Animated mode adds a CSS `transition: opacity 400ms`. Instant mode sets `transition: none`. Switching mode only changes the transition property, with no re-render.

Element identity for flowcharts:

- **Nodes:** `<g class="node" id="<renderId>-flowchart-<nodeId>-<n>">`. The key is `n:<nodeId>`, taken by removing the `<renderId>-flowchart-` prefix and the trailing `-<n>`. Node IDs may contain `-` and `_`, so only the trailing numeric segment is stripped.
- **Edges:** each edge path under `.edgePaths` carries `data-id="L_<from>_<to>_<k>"`. The key is `e:<data-id>`, treated as an opaque string and never parsed. `k` is Mermaid's own counter. It is stable for a given source but not contiguous (two parallel `C-->D` edges got `_0` and `_2`), so it must not be recomputed. Inserting a parallel edge earlier in the source can renumber later ones, which surfaces as an orphan through reconciliation.
- **Edge labels:** `g.edgeLabel` contains `g.label[data-id]` with the same `data-id` as its path, so the label is hidden and shown with its edge by matching the id.
- **Edge endpoints** (needed for ordering warnings): not parsed from the id. Read from Mermaid's diagram database via `mermaid.mermaidAPI.getDiagramFromText(src)` then `db.getEdges()` (fields `id`, `start`, `end`, `text`) and `db.getSubGraphs()` (`id`, `nodes`). This is an internal, undocumented API, so it is isolated in `diagram/elements.ts` and covered by the fixture test.
- **Subgraphs and clusters:** groupable (decided). The key is `s:<id>`, taken from `g.cluster id="<renderId>-<id>"`, and it covers only the cluster's own box and title. Its child nodes and edges keep their own keys and can be in other groups. Revealing a subgraph before its children shows an empty box, and the setup screen warns when a child is revealed before its subgraph (same warning mechanism as edges).

Reconciliation (E1-S4) on every re-render:
- `current = set of keys found in the new SVG`.
- A group member not in `current` makes the group "impacted". The UI highlights it and names the missing key.
- Playback is blocked while any group is impacted or any key is ungrouped (decided).
- Renaming a node changes its key, so a rename shows up as one orphaned key plus one new ungrouped key. The impacted group offers a **Remap** action (decided) that replaces the orphaned key with a chosen ungrouped key, keeping its group membership. No automatic rename detection in the MVP.

Edge-before-endpoint case (E2-S1): the model allows it because an edge belongs to its own group. The setup screen warns when a group's edge references an endpoint whose group comes later in the sequence. `reveal.ts` exposes `edgeOrderWarnings(p)` for this.

**Spike 1 result (done, Mermaid 12.1.0, headless Chromium, `spike/`):**
- Node, edge, edge-label, and cluster identifiers are all present in the DOM as described above, and the render ID is prefixed to node and cluster ids. The render ID must be passed to `elements.ts`, or stripped by a regex over the known prefix.
- Hiding every element with `opacity: 0` and `pointer-events: none` leaves every bounding box and the SVG `viewBox` unchanged, so the layout does not shift between steps. Arrowheads are SVG markers referenced from the path and hide with it. Ids are unique within the render.
- Edge strokes are 2 px wide, so clicking them is fiddly. The setup screen will add an invisible wide stroke (about 12 px) per edge path as a hit target.
- Parsing node ids and edge ids out of the DOM is fine. Reading endpoints needs the internal diagram database, which exists in this version (`flowchart-v2`).
- Not yet verified: other Mermaid versions (we pin one, section 11), `classDef`/`style` interactions with `opacity`, and whether `click` directives are inert under `securityLevel: "strict"` (expected, to be checked in the setup-screen milestone).


## 5. Setup screen

- Two panes: source editor (plain `<textarea>` in the MVP, CodeMirror 6 later) and live diagram. Re-render is debounced at 300 ms (E1-S2). On error, the last good SVG stays visible with the error message (E1-S3).
- Selection (E2-S1): click and shift/cmd-click on SVG elements via event delegation on the rendered SVG, resolving the target to an `ElementKey`. Drag-select is a rubber-band rectangle intersected with element bounding boxes.
- Group colors (E2-S6), the active-group tint and the ungrouped marker are painted by `src/ui/paint.ts`: it appends inline `!important` declarations after whatever the diagram set, remembering the original style (`data-dp-orig-style`) so it can restore it. A stylesheet rule cannot do this, because Mermaid writes `classDef`, `style`, and `linkStyle` as inline `!important`. The result for a diagram that colors its own boxes: the source's fills stay, the group outline is drawn over the source's outline, and the active group's boxes take the group's tint until another group is active.
- Group list (E3): a compact sortable list (`GroupPanel`, `@dnd-kit/sortable`). Dropping calls `reorderGroups(from, to)`. The preview bar above it (E3-S3) sets `previewStep`; `DiagramView` then calls `applyVisibility` with `visibleKeys(p, n)`. Selecting a group sets the preview to that group's step (`setActive(id)` sets `previewStep` to its index plus one; `setActive(null)` shows the full diagram), and `setPreview(n)` makes group n the active group, so the editor always shows the group whose step is on screen. The exceptions keep grouping usable: `addGroup` leaves `previewStep` null (the elements still to be grouped must stay visible), a shift-click only toggles the selection, `removeGroup` clears the preview, and `moveGroup` recomputes the step from the active group's new position. The editor's **Show full diagram** is a checkbox bound to `previewStep === null`: checking it calls `setPreview(null)`, unchecking it calls `setPreview(index + 1)` for the group being edited, so it toggles both ways and cannot disagree with the screen. The tint is drawn whenever a group is active on the Groups tab, in both views.
- Empty groups, the ungrouped dashed marker, the draggable editor divider and the edit-diagram zoom are described in section 21.
- Group editor (E4-S1): `GroupEditor` sits under the diagram in the centre column (46vh by default, resizable with `EditorSplitter`, see section 21; at least 140 px) and shows the active group: name, a large narration text area, the element list with remove and remap, and the actions. The Sequence tab no longer exists; the tabs are Groups and References. Narration is plain text in the MVP. References (E4-S2): label and URL list, with URLs restricted to `http:` and `https:`.
- `#` comment handling (E1-S1): strip `^\s*#.*` and trailing `\s+#.*$` before rendering. Stripping must not touch `#` inside node text, for example `A["issue #4"]`. A quoted-string-aware scanner is required, with unit tests. The source stored in `Presentation.source` is the original text.
- Import of `# group-N` hints (E2-S5, Later): parse the stripped comments to key-to-group mapping, order groups by first appearance.

## 6. Player

### Control screen (`/control/:name`)
- Loads the presentation from the library folder, computes `visibleKeys` per step, and renders two `DiagramView`s: the full diagram (everything visible) and the partial diagram (current step). Both render from the same SVG string, so only one Mermaid render happens.
- Next and Previous clamp to `[0, groups.length]`. Keys: right arrow or Space is Next, left arrow is Previous (E5-S3).
- The full diagram is not shown by default: an expand icon opens it in `FullDiagramOverlay`, which fits the whole diagram on screen. The overlay's children stay mounted while it is closed (hidden with the `hidden` attribute) because the pre-flight check reads the element index from that render. The audience view therefore gets the whole main area. Narration is keyed by step so it fades in each time a group appears.
- Shows the notes for `groups[step-1]`, the group list with done, active, and upcoming states, the references, and the animated/instant toggle (E6-S7).
- Before starting, validate: no impacted groups and no ungrouped elements, otherwise show the error list (E2-S4, E1-S4).

### Presentation screen (`/present`)
- Contains no UI other than the diagram. It renders from the `Presentation` it receives and applies the received step and mode.
- The canvas is a flex container at least as large as the window (`min-width: 100vw; min-height: 100vh`) with 24 px padding, and the diagram, drawn at its natural size times a zoom factor, sits in it with `margin: auto`: centred when it fits, overflowing and scrolling when it does not. Native scrolling covers the rest of E6-S2. Because the diagram's offset on the page then depends on its size, zoom anchoring uses `scrollAfterCenteredZoom` (`src/model/view.ts`), which recomputes the origin for the old and new size (so it also works when a zoom step takes the diagram from fitting to overflowing) and clamps to the scrollable range. `centeredScroll` gives the scroll position that puts the middle of an oversize diagram in the middle of the window; it is used for a fresh window at step 0, after a layout flip at step 0, and by Reset view. Pan and zoom (E6-S5) is handled in the window itself: pointer-drag scrolls the page, the wheel zooms about the pointer (Shift + wheel is left to the browser, which scrolls) (`scrollAfterZoom` keeps the content under it fixed), `+` `-` `0` zoom from the keyboard, clamped to 25%-400% (`src/model/view.ts`). The control screen sends `view` messages (`in`, `out`, `reset`) over the channel. The view lives only in the presentation window, so the zoom survives stepping but not a reload; the scroll position follows the newest group (below).
- Following the newest group (E6-S8): on each step change, `PresentationPage` measures the bounding boxes of the new group's elements (from the element index) and calls `revealScrollTarget` (`src/model/view.ts`) with the window size and current scroll. The function returns null when the group is already inside the window (with a 48 px margin); otherwise it centres the group on whichever axes need it, falls back to the group's nodes and subgraphs when the whole group is too large (long edges are what usually make it large), and finally aligns the start of the nodes. Movement is run by `useViewport` (`src/ui/useViewport.ts`) as one `requestAnimationFrame` animation with `easeInOutCubic` and a duration from `glideDuration` (450 ms to 1100 ms by distance), not by the browser's `behavior: "smooth"`: that measured about 240 px in 100 ms, which reads as a snap, and it cannot be eased or cancelled reliably. Zoom steps and reset use the same animator (280 ms and 450 ms; zoom is interpolated in log space and the diagram width is set directly each frame, with React state committed at the end), keeping the content under the viewport centre fixed. Wheel and pinch zoom apply immediately. Any pointer-down, wheel, or new command calls `stop()`, which freezes the animation where it is and commits the zoom; a new step first stops any glide so the next target is measured from the current position. Resuming into a step and `prefers-reduced-motion` jump instead.
- The address bar: Chrome always shows a small read-only address bar on a `window.open` popup and no page API hides it, so a recording is clean only in fullscreen. The window therefore shows a `Go fullscreen to hide the address bar` button (`data-testid="fullscreen-hint"`, marked `data-no-draw` so the pan and draw handlers ignore it) while `document.fullscreenElement` is empty, tracked through `fullscreenchange`; it can be hidden for the session (`sessionStorage`). In fullscreen the window contains nothing but the diagram and the drawing layer. Details of fullscreen itself follow.
- Chrome-free recording: fullscreen is toggled inside the presentation window with F or a double-click, because browsers only allow `requestFullscreen` from a user gesture in that same window, so the control screen cannot trigger it and shows a hint instead. The cursor is hidden after 2 seconds of inactivity.
- The presentation window renders the diagram itself from the `source` in the snapshot, rather than receiving SVG, so only text crosses the channel. It re-sends `hello` every second until the first snapshot arrives. The control screen renders the diagram twice (full and audience views) because Mermaid ids must be unique per document.
- One session at a time: the channel has a single name, so two control screens open at once would overwrite each other's presentation window.
- Layout flip (E5-S8): the control screen's Layout menu (`written` / `vertical` / `horizontal`) rewrites only the direction on the flowchart header line (`applyLayout` in `src/diagram/direction.ts`: `flowchart TD` becomes `flowchart LR` and so on, skipping front matter, directives and comments, and leaving subgraph `direction` lines alone) before rendering. Element ids do not depend on the direction, so groups and keys are unchanged. The layout travels in the snapshot and in `layout` messages, and the presentation window re-renders and then treats the current step like a fresh arrival so the newest group is brought into view. It is runtime only, like the reveal style.
- The reveal-style toggle on the control screen is runtime only. Its initial value is the presentation's saved default (set in the setup screen), and changing it during playback does not write to disk.

### Sync protocol (`BroadcastChannel`)

Messages (all carry `type`):

| Message | Direction | Payload |
|---|---|---|
| `hello` | present to control | none. Sent on load and on channel reconnect |
| `snapshot` | control to present | `{ presentation, step, mode, layout, pen, highlights?, flows? }` |
| `step` | control to present | `{ step }` |
| `mode` | control to present | `{ mode }` |
| `layout` | control to present | `{ layout: "written" \| "vertical" \| "horizontal" }` |
| `view` | control to present | `{ action: "in" \| "out" \| "reset" }` |
| `pen`, `clearDrawings`, `end` | control to present | pen settings; clear the drawings; close the window |
| `zoomBy` | control to present | `{ factor, at? }`: zoom by a factor around a diagram point (fractions of its size) |
| `panBy` | control to present | `{ dx, dy }` in presentation-window pixels |
| `highlight` | control to present | `{ keys }`: the full set of highlighted element keys |
| `flows` | control to present | `{ flows }`: the full set of animated arrows, key to `"dots"` or `"dashed"` |
| `zoom` | present to control | `{ zoom }`: the window's zoom factor |
| `viewport` | present to control | `{ zoom, w, h, cx, cy }`: what the window shows (see section 21) |

- The control screen answers every `hello` with a `snapshot`, so a reloaded or reopened presentation window resumes at the current step (E6-S3, E8-S3). The control screen also sends a `snapshot` when it starts.
- `step` messages are idempotent (absolute step, not a delta), so a missed message is repaired by the next one.
- Target latency of about 200 ms (E5-S2) is easily met locally, since the SVG is not re-sent per step.
- A `BroadcastChannel` reaches only same-origin contexts in the same browser profile. The two windows must therefore be in the same browser, which is the expected setup. The window is opened with `window.open("/present", "present")` from a click handler on the control screen (E8-S2). Do not use `noopener`, so the control screen keeps a handle for the Reopen button (E8-S3).
- Monitor placement (E8-S2): the Window Management API (`getScreenDetails`, Chromium only) can place the new window on the secondary display after a permission prompt. If unavailable or denied, the presenter drags the window manually. This is an enhancement and not a requirement for the MVP.

## 7. Persistence

A presentation is two files in the user's library folder, with the same base name:

```
<library folder>/
  checkout-flow.mmd      # the Mermaid source, exactly as pasted
  checkout-flow.json     # Meta: groups, notes, references, reveal default, formatVersion
```

The `.mmd` file is an ordinary Mermaid file, so it works in other tools and in source control. The `.json` file holds everything the app adds.

```ts
interface LibraryRepository {
  list(): Promise<LibraryEntry[]>;                   // name, status, message, groupCount, lastModified; newest first
  get(name: string): Promise<Loaded>;                // { presentation, lastModified }; throws LibraryError
  exists(name: string): Promise<boolean>;
  create(p: Presentation): Promise<number>;          // throws name-invalid / name-taken
  save(p: Presentation, expectedLastModified: number): Promise<number>;  // throws conflict if changed on disk
  delete(name: string): Promise<void>;               // removes both files; missing is not an error
```

- **Folder access:** the user picks the folder once with `showDirectoryPicker({ mode: "readwrite" })`. The resulting `FileSystemDirectoryHandle` is stored in IndexedDB. On each later launch the app reuses the handle, and the browser may require a click to re-grant permission (`requestPermission` needs a user gesture), so the library page shows a "Reconnect to folder" button when that is the case. The folder can be changed from the library page.
- **Naming (E7-S1):** the name is the file base name. It is validated to letters, digits, space, `-`, `_`, and `.` (not leading), up to 100 characters, and compared case-insensitively because macOS filesystems are case-insensitive by default. A name already in use is rejected on create. Saving an existing presentation overwrites its files.
- **Writes:** use `createWritable()`, which writes to a temporary swap file and replaces the target on `close()`, so a crash mid-write does not leave a half-written file. The two files are written `.mmd` first and then `.json`. A failure between them leaves a valid pair from a previous save or a lone `.mmd`, never a corrupt file.
- **Listing (E7-S2):** list files, group by base name, and read each `.json` for the summary. Reading is lazy for the `.mmd` source. Sorted by newest `lastModified` of the two files.
- **Edge cases, handled as library statuses:**
  - `.mmd` without `.json`: shown as a presentation with no groups. This lets any existing Mermaid file be adopted by opening it and saving.
  - `.json` without `.mmd`: shown as "missing source" and cannot be opened, but only if it parses as this app's metadata. Other lone `.json` files (e.g. `package.json`) are ignored. It can be deleted.
  - `.json` that is invalid or has an unknown `formatVersion`: shown as unreadable, never overwritten.
- **Delete (E7-S4):** removes both files with `removeEntry`, after a confirmation naming the presentation. This deletes files from the user's disk and does not go to the trash, so the confirmation text says so. A control or presentation window that is already open holds an in-memory copy and is not disturbed.
- **Changes outside the app:** the library is re-listed when the window regains focus. When a presentation is loaded for editing, its files' `lastModified` is remembered, and a save that finds a newer value asks before overwriting.
- **Unsaved changes (E7-S5):** compare a hash of the working copy to the last saved version. Use `beforeunload` plus a route-leave guard.
- **Backup and moving between machines** (replacing export and import, E7-S6): copy the folder or the file pair. There is no separate export format.
- **Rename and duplicate (Later, E7-S7):** implemented as copy then delete, because renaming through `FileSystemFileHandle.move()` is not reliably supported for user-selected folders.

## 8. Security

- Pasted Mermaid is untrusted input. Initialize with `securityLevel: "strict"`, which disables click handlers and HTML in labels. Do not use `loose`.
- Mermaid's SVG is inserted with `innerHTML` only after Mermaid's own sanitization. Do not pass user text into the DOM outside React text nodes.
- Reference URLs are validated to `http(s)`, and opened with `target="_blank" rel="noopener noreferrer"`.
- The `.json` metadata is schema-validated (for example with `zod`) on read. Invalid files are reported as unreadable and never overwritten. The `.mmd` is treated as untrusted text like any pasted source.
- File names come from user input, so they are validated (section 7) to prevent path separators or traversal. The File System Access API restricts access to the chosen folder, and the app never accesses anything outside it.
- Nothing is sent to the network. Mermaid runs locally and fonts are bundled.

## 9. Testing

- **Unit (Vitest):** reveal computation, group invariants (one group per element), reorder, reconciliation, edge-order warnings, comment stripping (including `#` inside quoted text), metadata round trip, format-version rejection, file name validation and case-insensitive collisions.
- **Fixture:** the sample from `Thoughts.md` with its 8 groups. Expected visible sets at every step become the test table for the example flow in E5.
- **Component:** `DiagramView` with `apply` against a real Mermaid render in jsdom, or in the browser tests if jsdom lacks SVG geometry support.
- **End to end (Playwright):** paste the sample, create groups, reorder, add notes, save, reload the page, reconnect to the library folder, load from the library, start presenting, open the presentation window, press Next through every step and check both windows, close and reopen the presentation window and check it resumes, delete from the library and verify both files are gone. File System Access prompts are handled by launching Chromium with a pre-granted temporary folder or by stubbing `showDirectoryPicker` in the test.

## 10. Milestones

1. **Spike 1:** Mermaid element identification and the hide/show approach on the sample (blocks everything else).
2. **Model and storage:** `model/`, `LibraryRepository` (file system implementation plus an in-memory fake for tests), with unit tests.
3. **Setup screen:** render, selection, grouping, reorder, notes, references.
4. **Player:** control screen, presentation screen, sync, animated/instant toggle.
5. **Library and polish:** library page, delete, unsaved-change guards, validation errors, window placement.
6. **Later:** `#` import, other diagram types (E1-S5), pan and zoom, jump to group, rename and duplicate, search.

## 11. Open points

1. **Newest-group highlight** on the presentation screen (E6-S6): TBD, Later.
2. **Browser support (decided):** Chromium only.
3. **Mermaid version pinning:** pin Mermaid 12.1.0 (the spike version) as the starting point, since element identification relies on SVG output that Mermaid does not document as stable.

## 12. Pen annotations on the presentation window (E6-S9)

- **Where things live:** the tools are chosen on the control screen (`PenControls`) and sent to the presentation window as `pen` messages (`{ tool, color, width }`) and `clearDrawings`; the pen settings also travel in the snapshot, so a window opened or reloaded later has them. Nothing is drawn on the control screen, and no toolbar appears in a recording. Everything received is passed through `sanitizePen` (`src/model/drawing.ts`): the color must be `#rrggbb`, the width is clamped to 1 to 40 points, the tool must be one of three.
- **Drawing layer:** `DrawingLayer` sits on top of the diagram in a `position: relative` stack and is an SVG with the diagram's own `viewBox`, so strokes pan and zoom with it for free. Strokes are stored in the diagram's units; a pen width of N points is stored as N divided by the current scale, so it looks N pixels wide when drawn and then scales with the diagram like ink on paper.
- **Input:** pointer events are taken from the window, because `useViewport` already uses them for panning. `useViewport` takes a `canPan` predicate: panning is on when the tool is the hand or Alt is held, so with the pen chosen a drag draws and Alt-drag pans. While the pen or eraser is chosen, a double-click no longer toggles fullscreen. The listeners are registered once and read the current box and settings from refs; re-registering them on every render used to discard a stroke that was in progress.
- **Erasing:** the eraser removes whole strokes. `eraseAt` removes every stroke whose line passes within the eraser radius (at least 14 px, or 1.5 times the point width) of the pointer, counting half the stroke's own width.
- **Lifetime:** the strokes live in the presentation window, are mirrored to `sessionStorage` under `dp-drawing:<presentation>:<layout>` shortly after each change, and are validated with `parseStrokes` when read back. A reload keeps them; closing the window ends them (a new popup does not share the old one's storage). They are never written to the presentation files. Each layout (as written, vertical, horizontal) has its own layer because a flip moves everything.

## 13. Floating narration window and End presentation (E5-S4, E5-S9)

- **Narration window** (`NarrationWindow`, `src/model/window.ts`): rendered in the side panel's flow, so nothing is left empty, until its title bar is dragged. Dragging then switches it to `position: fixed` with a saved box `{x, y, w, h}`; a button puts it back (`box = null`). Pointer capture on the title-bar button handles the drag (a movement under 3 px is a click and lifts nothing); the arrow keys move it when the button is focused and stop propagation so they do not also step the presentation. `clampBox` keeps at least 60 px of it reachable on every edge and limits its size to the screen, and is applied on every move, on load, and on browser resize. Size is the native CSS `resize: both`, read back with a `ResizeObserver`. The box is kept in `localStorage` under `dp-narration-window`; anything that is not four finite numbers is ignored (`parseBox`). Its z-index (8) is below the full-diagram overlay (10).
- **End presentation:** after a confirmation, the control screen sends an `end` message, calls `close()` on the window handle it holds, and navigates to the library after 150 ms (so the message is out before this page's channel closes). The presentation window answers `end` with `window.close()`, which browsers allow because it was opened by a script; that covers a window the control screen no longer holds a handle to (for example after a reload). Drawings live in the window's session storage, so they end with it.

## 14. Group labels (E6-S10)

- **Data:** `Group.label` is optional and at most 60 characters (`MAX_LABEL`), one line. `updateGroup` drops an empty label instead of storing it, so a cleared label is absent from the file. The name stays the list name and may now be empty; `displayName` falls back to "Group N" for display only (an empty name is saved as empty).
- **Where it shows:** `GroupLabelLayer` shows the label of one group, the active one: the group at the current step on the presentation window and in the control screen's audience view, and the group being edited in the setup editor (Groups tab only). Because it receives a single group, two labels can never be on screen, and a label disappears the moment the active group changes.
- **Drawing:** the layer is an absolutely positioned box over the diagram (`.label-layer`, `pointer-events: none`, `aria-hidden`) holding an SVG that is aligned to the diagram's SVG and uses the same `viewBox`, so the label is in diagram units and scales with zoom and with the audience pane's size. Alignment follows a `ResizeObserver` and window resizes; placement does not depend on scale. It is stacked under the pen drawings.
- **Placement** (`src/model/labelPlacement.ts`, pure and unit-tested; the DOM side is `src/diagram/obstacles.ts`): the anchor is the box around the group's nodes and subgraphs (or, for a group of edges only, around its edges). `collectObstacles` measures every node, edge label, subgraph title, and subgraph border (a subgraph's interior is free), and samples every edge's path every 6 units with `getPointAtLength`, using the path's screen matrix to map to diagram units. **All** elements count, revealed or not, so a label is never under something that appears at the next step. `placeLabel` then tries the right, below, left, above (three alignments each), and the four corners, at growing distances from 10 up to 520 units, and takes the first rectangle that touches no obstacle (with 6 units of margin; edge points are indexed in a grid so this stays quick on big diagrams). If nothing nearby is free it goes just outside the right of the whole diagram. A label never has a leader line, because a line could itself cross an element; the group's color on the text ties it to its group.
- **Text:** one line, no box: bold, 24 units (the diagram's own text is 16), in the group's color darkened just enough to reach a 4.5:1 contrast on white (`readableOnWhite`, `src/ui/colors.ts`, so the light palette colors stay legible), with a 5-unit white halo (`paint-order: stroke`) so it reads over lines. Its width is measured with `canvas.measureText` in the same font as the SVG text. Labels are limited to 60 characters (`MAX_LABEL`) and line breaks become spaces.
- **Tests:** `placeLabel` is checked against 200 random layouts for the invariant that the label touches no rectangle and no point. The end-to-end tests recompute the same invariant from the real SVG for every step of the three labelled samples, in all three layouts, on both screens: no node, edge label, subgraph title or border, and no point along any edge path inside the label's box, and the label within 160 px of the group's nodes.

### 14.1 Showing, and placing by hand (E6-S10)

- **Show in presentation:** `Group.showLabel` is only written when it is `false` (`labelVisible` is true for a label with text that has not been switched off). The presentation window and the control screen's audience view draw a label only if `labelVisible`; the editor's layer is `editable` and draws it regardless, at half opacity when it is switched off, so it can still be placed.
- **Hand placement:** `Group.labelOffset = { dx, dy }` is the label's centre relative to the centre of the group's anchor box (the box around its nodes), in diagram units, rounded to a tenth and limited to ±5000. Relative to the group, so the label follows its group if the diagram changes, and a layout flip keeps the same offset (`offsetPlacement`, `offsetFor`). With an offset the automatic search is skipped and the label goes exactly there.
- **Moving it:** in the editor the label is a focusable group. Dragging it (pointer capture; a movement under 3 px is a click) or pressing the arrow keys (4 units, Shift 20) calls `editGroup(id, { labelOffset })`; its mouse events stop at the label so the diagram's marquee selection does not start. Selecting a group scrolls its label into view in the editor. **Reset to auto** sends `labelOffset: null`. On the presentation window and control screen the layer is `aria-hidden` and ignores the pointer, so panning and drawing work as before.
- **Warning:** `overlapsObstacles` is run on the label's box with all obstacles; the layer reports the result through `onCovers` and the editor shows "This label covers part of the diagram." Hand placement is respected even when it covers something. Automatic placement never does (checked in the tests).

## 15. Presenting from the edit screen (E4a-S1)

- **Shared window handle:** `src/ui/presentationWindow.ts` keeps the presentation window handle for the whole single-page app. `openPresentationWindow()` focuses the window if it is already open (so nothing is reloaded and drawings on it survive) and otherwise calls `window.open`; the control screen starts from `currentPresentationWindow()`, so a window opened from the edit screen is already known to it, and its own button uses the same function. `closePresentationWindow()` backs End presentation.
- **Present button** (`SetupPage` header): enabled when the presentation has groups and `reconcile` says it is playable; otherwise disabled with the reason as its tooltip. With nothing unsaved it opens the window and navigates to `/control/:name`. The control screen loads from disk, so with unsaved changes the button asks first: **Save and present** (opens the window from that very click, because a pop-up needs a user gesture, then saves; if the save fails or the files changed on disk it closes the window it just opened, unless it was already open, and presents nothing, leaving the usual conflict prompt), **Discard changes and present**, or **Cancel**. A `leavingToPresent` ref makes the page's unsaved-changes blocker stand aside so there is never a second prompt.

## 16. Group editor layout

`GroupEditor` is a header and a two-column body. Header (`.ed-head`): a color dot, "Group N of M" as a small-caps kicker above the name, which is the large title field (heading-sized, borderless until hovered or focused), and the actions on the right as one row of equally tall (34 px) controls. Body (`.ed-body`): a wide Narration card and a side column holding the Label card and the Elements card. Every section is a titled card (`h2.ed-h`, small-caps) with one line of secondary text (`.ed-sub`), all with consistent spacing, 36 px fields, and secondary colors that pass the color-contrast check (tested). The Label card never shrinks (`flex: none`); the side column scrolls instead, and below 1400 px the columns stack at their natural height and the whole panel scrolls. `e2e/editorLayout.spec.ts` guards this at three widths: three section headings, no sideways overflow, no clipped sections, header controls on one row, consistent sizes, everything reachable.

## 17. Collapsible source panel

The left column of the edit screen (`aside.col.src`) is collapsed on every visit (`sourceOpen` is plain component state, not remembered) to a 44 px rail holding one toggle button: vertical "Mermaid source" text, `aria-expanded`, `aria-controls="mermaid-source"`, and an accessible name that switches between "Show Mermaid source" and "Hide Mermaid source". The textarea stays mounted with `hidden`, so its contents, scroll and undo history survive collapsing. The grid's first column animates between 320 px and 44 px (`.setup.src-collapsed`; no animation under `prefers-reduced-motion`), and the diagram, the group editor and the label layer follow through their existing resize handling. Because the panel used to hold the render error and the counts, these moved into a status bar above the diagram (`.statusbar`): "N groups · M ungrouped · K need fixing", the playback-blocked note, and the render error as the page's single `role="alert"`, with an *Edit source* button (shown only while collapsed) that opens the panel and focuses the textarea; a red dot on the rail also marks an error. The e2e helper `sourceBox(page)` opens the panel (after waiting for the screen to load) before a test types into it.

## 18. Control screen header

`header.ctl-head` is four zones separated by hairline dividers: `.ctl-id` (back link, the name as a heading that ellipsizes, and *Edit* as a pill link), `.ctl-settings` (a group labelled "Display settings" with two `.ctl-field`s: a small-caps label above a custom-styled `select`), `.ctl-window` (a group labelled "Presentation window": the status pill, *Send to other display* with a small inline icon while a window is open, and the primary open/focus/reopen button), and `.ctl-end` (*End presentation*, white with a red outline until hovered). Controls share one scale: selects 34 px, buttons 36 px, 8 px radius, one primary action. The status pill carries its state in a class (`none`, `open`, `closed`) and a dot, and keeps the exact text the tests read (`data-testid="window-status"`). Zones other than the id zone do not shrink; the id zone takes the spare room and, when the others no longer fit, the zones wrap onto a second row instead of crushing the name (and the dividers are dropped below 1450 px). Contrast is covered by an axe scan of the header in all three window states.

## 19. JSON viewer

The left column's state is one of `none | source | json` (`leftPanel` in `SetupPage`, not remembered, so the screen always opens collapsed). Collapsed, the 44 px rail shows two identical vertical buttons, *Mermaid source* and *JSON* (`aria-expanded`, `aria-controls="mermaid-source"` / `"json-view"`). Opened, the column shows a head with a "Hide" button and a pill that switches to the other panel without collapsing first, then the panel; the JSON column is 400 px (the source column 320 px) and the grid animates between widths. `JsonPanel` prints `metaJson(meta)` (`JSON.stringify(meta, null, 2)`, the same expression Save writes, plus a newline) from the editor's in-memory `Meta`, so it shows unsaved edits and says so (`Includes unsaved changes` / `As saved`, from the same dirty check as the Save button). Colouring is done by the pure `tokenizeJson` (`src/model/jsonHighlight.ts`): one regular expression turns the text into key, string, number, boolean, null, punctuation and whitespace tokens, a string followed by a colon being a key, and the tokens always concatenate back to the exact input (tested on random and odd inputs). Each token becomes a `span.j-<kind>`; the colours (blue keys, green strings, brown numbers, purple booleans and null, grey punctuation) pass the color-contrast check on the viewer's background. The text is a focusable `<pre>` (`tabindex=0`, read only, `pre-wrap`, `overflow-wrap: anywhere`) so it scrolls from the keyboard and long narrations wrap instead of scrolling sideways. Key order inside a group is the schema's order, so a file written by hand in another order shows the same content in the app's order until the next Save.

## 20. Saved zoom (E6-S11)

- **Data:** `Meta.zoom` is optional, between 0.25 and 4 (`MIN_ZOOM`/`MAX_ZOOM`), stored rounded to a thousandth (`roundZoom`, `setSavedZoom` in `presentation.ts`). It is part of the metadata, so it passes through every group edit and the editor's Save, shows in the JSON view, and an out-of-range value makes the file unreadable like any other invalid metadata.
- **Reporting:** the zoom lives in the presentation window's `useViewport` (it must be there to draw). The window sends `{ type: "zoom", zoom }` to the control screen whenever the zoom state changes (which for an animated zoom is when the animation ends) and whenever it receives a snapshot, so a control screen that starts later learns it too. The control screen forgets it when the window is gone.
- **Saving:** *Save zoom* reads the latest presentation from the library, sets the zoom on that, and saves with the file's current modification time, so edits made elsewhere in the meantime are kept (only the zoom is merged in). A failure is shown inline. The control screen then updates its own copy and re-sends a snapshot, so a window that reloads later gets the new zoom. *Clear* is the same with the key removed.
- **Applying:** the presentation window applies a presentation's saved zoom once, the first time it receives a snapshot for that presentation name (`appliedFor`), with `setZoomNow` (immediate, no animation, so no step through 100%) before the diagram renders; the usual arrival logic then centers it. Later snapshots (hello retries, a save from the control screen) update only the remembered saved value, never the zoom in use, so a zoom changed during the session is not undone. A reload starts a new session of the window and applies it again. `useViewport` takes a `homeZoom` function so **Reset view** and the `0` key go to the saved zoom, or 100% when there is none.

## 21. Editor conveniences (Phase 13)

- **Wheel zoom centering (presentation window):** `zoomNow` in `useViewport` keeps the content under the pointer fixed (`anchoredScroll`), and when zooming in it then adds `(pointer - window centre) * WHEEL_CENTER_PULL` (0.3) to the target scroll, so each wheel step moves that point a third of the way to the centre and a few steps centre it. Zooming out keeps the point fixed. Scroll limits still clamp the result, so near a diagram edge the point is centred as far as it can be.
- **Empty groups:** a group may have no elements (it is only a placeholder until filled). `createGroup` already accepts an empty list. The Groups tab has "New empty group…" (a `Modal` asking for the name, default "Group N"), a × on each empty card, and "Delete empty groups (N)", which calls `removeGroup` for each. An empty group has no elements to reveal, so its step shows the same diagram as the one before; whether it should block playback is not decided.
- **Ungrouped marker:** `paint.ts` draws ungrouped elements with an amber stroke and `stroke-dasharray: 5 4` (thicker stroke for nodes). It is not shown while a step preview hides those elements.
- **Resizable editor:** `EditorSplitter` is an `aria` separator between the diagram and `GroupEditor` in the centre column. It sets `--editor-h` (the editor's height, otherwise 46vh) from pointer drags (up is taller), arrow keys, Home/Escape/double-click to reset, clamped to keep at least 160 px for the diagram and 140 px for the editor, and remembers the height in `localStorage` (`dp.editorHeight`, wrapped in try/catch).
- **Edit diagram zoom:** `DiagramView` keeps a `zoom` state (1 is the diagram as fitted to the pane, 0.25 to 4). Leaving 1 measures the SVG's laid-out width once (`baseWidth`) and then sets `width = baseWidth * zoom` with `max-width: none`; going back to 1 clears the inline styles. Nothing is re-rendered, so badges, labels (they follow the SVG with a `ResizeObserver`) and the element index stay valid. Controls are a sticky corner bar (mouse events stopped so they do not start a marquee or clear the selection) plus Ctrl/Cmd + wheel. The zoom is not saved and resets when the diagram re-renders.
- **Zoom from the control screen:** the wheel over the control screen's audience view or full diagram (Shift keeps plain scrolling) sends `{ type: "zoomBy", factor, at }`, where `at` is the pointer as fractions of the diagram's width and height. The presentation window maps that to its own diagram rectangle (`diagramRect`) and calls `useViewport.zoomBy`, which is the same immediate, pointer-anchored zoom as its own wheel. The `+`, `-` and `0` keys on the control screen send the existing `view` messages (not while typing in a field or with a dialog open). Nothing happens when no presentation window is open.
- **Control audience view mirrors the window:** the presentation window reports `{ type: "viewport", zoom, w, h, cx, cy }` (zoom as drawn, window size, and the diagram point at the window's middle as fractions) on scroll, resize, zoom and step changes (`useViewport.measure`, throttled to one per frame). While a window is open and has reported, `ControlPage` draws the partial view with `StaticDiagram natural scale = zoom * frameWidth / w`, so it shows the same part at the same relative size, and scrolls the frame so that point is at its middle. The frame has `overflow: hidden`; a non-passive wheel listener zooms (`zoomBy` with the pointer's diagram fractions) and drag pans with the hand tool (`panBy`, in presentation-window pixels), both sent to the window, which reports back. Shift + wheel and the no-window case keep ordinary scrolling and the fitted view. The grid column is `minmax(0, 1fr)` and the frame has `min-width: 0`, otherwise a wide diagram stretches the whole screen.
- **Highlighting elements:** clicking an element in the control screen's audience view (not after a pan drag) opens `ElementMenu` at the pointer with *Highlight* or *Remove highlight*, plus *Remove all highlights* when others are set. The hit element is found with `document.elementFromPoint` and `closest("[data-dp-key]")`, because panning captures the pointer and so retargets the click to the frame. The control screen owns the set (`highlights`, in the snapshot as `highlights` and sent whole in a `highlight` message); `StaticDiagram` takes `highlighted` and sets `data-highlight` on those elements, drawn by a double amber `drop-shadow` in `app.css`. Highlights are not saved and last until the control screen is closed or cleared. An element that is not yet revealed cannot be clicked, so it cannot be highlighted. The control screen's side panel also lists the highlighted elements (`Highlighted (N)`), each with a × that removes just that one, so a highlight can be removed even when its element is not currently revealed or is hard to click.
- **Animated arrows:** for an element whose key starts with `e:`, `ElementMenu` adds *Animate ▸* (a submenu: *Dots*, *Dashed*, *Back*) and, when one is set, *Stop animation*. The control screen owns `flows` (`Record<key, "dots" | "dashed">`, in the snapshot and sent whole in a `flows` message) and also lists them as *Animated arrows (N)* with a × each. `StaticDiagram` applies them to the arrow's `path`: *dashed* sets `data-flow="dashed"` (CSS `stroke-dasharray: 9 7 !important` with a `stroke-dashoffset` animation), *dots* inserts a copy of the path after it (id, key, markers and style removed, class `dp-flow-dots`, `pointer-events: none`) drawn as zero-length round dashes in blue, so the arrow itself stays. Both animate `stroke-dashoffset` to a negative value, which moves the pattern along the path from source to target, i.e. toward the arrowhead (Mermaid draws an edge's path in that direction). The dots copy is made only for revealed arrows and rebuilt when the visible set changes. With `prefers-reduced-motion` the dashes and dots are shown still.
- **Auto emphasis:** two switches in the control screen's *Emphasis* section (off by default, not saved). They are derived, not stored as marks: `effectiveHighlights` is the hand-made highlights plus, with *Auto highlight* on, every element of the newest group (`activeGroup(meta, step)`); `effectiveFlows` is the hand-made animations plus, with *Arrow animation* on, a `dashed` flow for each arrow of the newest group (a hand-made animation on the same arrow wins). Because they follow `step`, going to the next group drops the previous group's emphasis, and going back restores the earlier group's. An effect sends the effective sets to the presentation window whenever they change, and the snapshot carries them, so a window that opens later matches. The element menu and the side-panel lists show and change only the hand-made marks, so an auto-highlighted element offers *Highlight* (which makes it stay when the switch is turned off).

### Moving elements (Phase 16, E5-S13)

The control screen owns `positions` (node key to `{dx, dy}` in diagram units) and sends it whole in the `positions` message and in the snapshot. `StaticDiagram` applies it through `applyOffsets` (`src/diagram/reposition.ts`): nodes get a new `translate`, every arrow with a moved end is replaced by a straight path clipped to the two node boxes (`routeBetween`), and its label is shifted by how far the arrow's middle moved. The layout's own transform and path are kept in `data-dp-base` so an empty set restores everything. Nothing is re-rendered, so element keys and reveal are unaffected. A drag on a node (found with `document.elementFromPoint`, since panning captures the pointer) turns pixels into diagram units with the SVG's displayed width over its viewBox width.

Saving (Phase 17): `Meta.positions` is `{ layout, offsets }`, optional and bounded (±1e5), rounded to a tenth of a unit on save by `setSavedPositions`. Offsets are layout-specific because a flip changes every coordinate, so they are applied only while the control screen's layout equals the saved one (an effect on `layout` loads them or clears). Save and Clear merge into the latest file on disk through the same `persistMeta` path as the saved zoom. Keys of elements that no longer exist are ignored by `applyOffsets`.

## 22. Diagram sources (Phase 19)

The app is moving from "a Mermaid flowchart" to "a diagram from a source". Phase 19 adds the seam and changes no behaviour.

**What is flowchart-only today** (found by reading the code, and the reason for the capabilities below):

- `render.ts` / `elements.ts`: Mermaid's flowchart DOM (`g.node`, `.edgePaths > path[data-id]`, `g.cluster`) and its database (`getEdges`, `getSubGraphs`) for edge endpoints and subgraph children. Keys `n:`/`e:`/`s:` mean node, edge, subgraph.
- `direction.ts`: the Layout switch rewrites the flowchart header line (`flowchart TD` and so on). `Layout` is runtime state sent in the snapshot and `layout` messages.
- `reposition.ts` and the node drag in `ControlPage`: moves `g.node` transforms and re-routes arrows from node boxes.
- `obstacles.ts`: measures `kind` node, edge and subgraph parts (`.cluster-label`) for label placement.
- `StaticDiagram`'s arrow animation: the `edge` kind's `path` plus its marker-free copy.
- `Meta.diagramType` is the literal `"flowchart"`.

**The seam** (`src/diagram/sources.ts`, `render.ts`):

- `Capabilities { flip, reposition }`: what a kind of diagram supports. `ControlPage` reads them from the rendered diagram (`DEFAULT_CAPABILITIES` until the first render) and hides the Layout switch when `flip` is false and ignores node drags when `reposition` is false.
- `MermaidExtractor { id, matches(type), capabilities, readDb, buildIndex }`: one per Mermaid diagram type, registered in `MERMAID_EXTRACTORS`. `renderNow` parses once to learn Mermaid's detected type, picks the extractor with `findMermaidExtractor`, and rejects a type without one ("not supported yet. Supported: flowchart."). A new Mermaid type is one extractor.
- `Rendered { svg, capabilities, buildIndex(svg) }` replaces the old `{ svg, renderId, db }`. Views inline the SVG and call `rendered.buildIndex(svg)`, so they no longer know about render ids or Mermaid's database. `buildIndex` in `elements.ts` is still the flowchart implementation and is still tested directly.
- The layout is applied only when the extractor has `flip`; the source is then parsed a second time from the rewritten text so the database matches what is rendered.
- `Meta.source` is optional and means Mermaid when absent (`z.literal("mermaid")` for now; `"svg"` is added with the SVG reader in Phase 20). Existing files load unchanged and nothing writes it.

**Still flowchart-shaped, left for later:** element kinds (`node`, `edge`, `subgraph`), `obstacles.ts`, `paint.ts` and the arrow-animation code branch on `kind`. These work for any source that produces those kinds. Widening `Meta.diagramType` and the kinds is part of adding the first non-flowchart type.

## 23. SVG import (Phase 20)

An SVG presentation is a `.svg` plus the usual `.json` with `"source": "svg"` and `diagramType: "svg"`. Everything above the diagram source (groups, narration, references, reveal, labels, pen, zoom, highlights) is unchanged; only how elements are found differs. `renderDiagram(source, layout, kind)` sends `"svg"` to `renderSvg` (`src/diagram/svg/render.ts`), which returns the same `Rendered` shape with capabilities `{ flip: false, reposition: false }`.

**Storage.** `FsRepository` recognises `.mmd`, `.svg` and `.json`. `diagramFile` picks the diagram file of an entry; both kinds with one base name is reported as `unreadable` and `get`/`save` refuse it. A `.json` whose `source` disagrees with its diagram file is `unreadable` with a message that names the fix. `save` refuses to change an entry's kind. The `.svg` holds the text as imported (sanitising happens when rendering, so the file is never rewritten behind the author's back). `LibraryEntry.source` carries the kind for the library table.

**Sanitising (`sanitize.ts`, `css.ts`).** The text is first checked with the XML parser (valid, root `svg` in the SVG namespace, at most 5 MB), then cleaned by DOMPurify with the SVG, SVG-filter and HTML profiles. Forbidden: scripts, `iframe`/`object`/`embed`/forms, `link`/`meta`/`base`, animation elements (`animate`, `set`, `animateMotion`, `animateTransform`: they can set `href` or handlers, and would fight the reveal's opacity), and `foreignObject` with its content (DOMPurify refuses HTML inside SVG on purpose, as protection against mutation XSS, so it is not worked around; draw.io's plain `<text>` fallback beside it survives). Hooks: `href`, `xlink:href` and `src` are kept only for `#id` references (pictures may also embed `data:image/*`; links may be `http(s)`), and a picture or `use` left without a source is removed; `url(...)` anywhere (style attributes, paint attributes, style sheets) must be `#id` or an embedded image; `SANITIZE_DOM` is off because it strips ids such as `title`, and ids are prefixed per copy anyway (below). The file's `<style>` is run through `cleanCss` (no `@import`, no `expression(`, `javascript:`, `behavior`, `-moz-binding`, no outside `url()`) and `scopeCss`, which prefixes every selector with `svg.dp-svg` (selectors for `svg`, `:root`, `html`, `body` become the diagram itself; `@font-face` and `@keyframes` are kept, `@media` is scoped inside, other at-rules dropped), because an inlined style sheet is global to the page. Normalising gives the root a `viewBox` (from width and height, else 800 by 600 with a warning), drops the fixed height, sets `width="100%"` and `max-width` in pixels, and adds the class `dp-svg`. Warnings are returned for the screen to list.

**Copies.** The control screen shows the diagram several times, and ids must be unique per document, so `prefixIds` gives every id a per-render prefix, keeps the original in `data-dp-id`, and fixes `url(#x)`, `href`, `xlink:href` and `#x` selectors. Keys use `data-dp-id`.

**Units (`units.ts`).** A unit is a set of leaf paint nodes (`path rect circle ellipse line polyline polygon text image use`); every leaf is in at most one unit; reveal sets opacity on the leaves only, never on an ancestor `<g>`, so a visible unit can sit inside a group whose other parts are hidden. The work is done on attributes and structure only (no layout), so it runs in jsdom. Rules, in order: descend through wrapper groups that hold one group; each child of the content root is a unit; a full-size background `rect` (no transform, at least 98% of the viewBox) is `fixed`, left visible and not selectable; a group with two or more child groups that have ids is a layout: its own leaves are one unit and each child group is handled the same way; a group of two or more stroke-only leaves (no fill, a stroke, from the element, its style or a parent) is a connector bundle and splits into one unit per leaf. A unit with exactly one stroke-only leaf has kind `edge` (badge at its midpoint, hit area, later arrow animation), otherwise `node`. Keys: `g:<id>` for an id that is unique in the file and has no space, otherwise `p:<index path>` counting only rendering children (so metadata and empty masks do not shift it); a key reused by a layout group's own leaves gets `#2`. A shape and its separate label are two units until the geometry heuristics of Phase 21.

**Index and views.** `buildIndex` returns the same `DiagramIndex` as Mermaid, with `structure` empty (so there are no ordering warnings), `labels` (a unit's text, else its id as words, else "Shape N" or "Arrow N", used by `describeKey`) and `bounds` (the viewBox). The shared views needed small generalisations: `paint.ts` matches a leaf itself as well as shapes inside it, includes `line` and `polyline`, and never fills an open outline with the active tint; `DiagramView` builds a transparent hit area for every stroke-only leaf (with the marker properties set to `none`, since an arrowhead inherited from a parent group scales with the 14-unit hit stroke), and uses the union of a unit's boxes for badges and the marquee.

**Labels.** `Obstacles.bounds` (the viewBox) makes `placeLabel` prefer positions inside the drawing, falling back to outside as before; Mermaid passes no bounds, so nothing changes there. `containerBorders` treats a shape that fully encloses at least two other units as a container (a region, a layer band): only a border strip is an obstacle, so a label can sit inside it.

**Always visible.** `Meta.base` is a list of keys, written only when non-empty. `addToBase` removes the elements from their groups and `createGroup`/`moveElementsToGroup` remove them from the base (an element is in a group or the base, never both). `visibleKeys` always includes the base, `reconcile` does not count base elements as ungrouped and reports base keys that vanished under the id `$base`. The setup screen paints them with a neutral outline and no step number.

**Not in Phase 20.** Gluing a label to its box, containers as units, arrow endpoints and order warnings, alt-click drill-down and merge/split (a leaf in two units needs a rule), draft groups on import, replacing a diagram and re-matching groups, arrow animation.

**Arrow animation (Phase 20.1).** What is an arrow is decided by the element's `kind` in the diagram's index, not by its key (`e:` is only Mermaid's). In `buildUnits`, a unit whose leaves are all stroke-only is a candidate with kind `edge`; in the browser, `buildIndex` (`render.ts`) drops a candidate whose longest stroke closes on itself (`isOpenStroke`: start and end of the path closer than a quarter of its box diagonal), so a transparent box's outline is a shape. `StaticDiagram` animates the stroke chosen by `flowTarget`: the only `path`, `line` or `polyline`, or the longest of several (an Excalidraw arrow is a shaft plus two head strokes, so the head stays still). *Dashed* sets `data-flow` on it; *Dots* inserts a copy with `marker-*` set to `none`, because a marker inherited from a parent group would be drawn on the copy at the dots' stroke width. The CSS selects `path`, `line` and `polyline`. Menu and Auto animation both use the kind (`isArrow` in `ControlPage`).

**Selection (Phase 20.2).** `PaintState.selected` adds `stroke:#2563eb`, a 3.5px width (4px for arrows) and `stroke-dasharray:none` as the last declarations, so they win over the group color and the ungrouped marker (all are inline `!important`, and the last one decides). It applies to every kind. The `data-selected` drop-shadow stays as a second cue and is the only cue for text, which has no stroke to restyle.

**Clipped, outlined SVGs (Phase 20.3).** Cairo-style exports (stock-site infographics) put each shape in a `<g clip-path>` whose clip is the shape's own outline, turn text into glyph paths, and give the background as a gradient path rather than a rect. Three consequences. (1) Anything drawn on the element is cropped by the clip, so the editor draws selection as a separate layer in the diagram's SVG (`drawSelection`, one rounded box per selected unit, in diagram units, `pointer-events: none`, skipped for elements a step preview has not revealed); it is used only when the index has `bounds`, i.e. for SVG, and the element-level blue stroke stays as a secondary cue. (2) A shape's geometry can be much larger than its clip (a shadow or gradient), so every screen-space measure of a unit (`unionRect`: selection boxes, marquee, badges, label anchors) goes through `visibleRect`, which intersects the element's box with the bounding box of each clipping ancestor's clip geometry taken in that ancestor's coordinate space (falling back to the plain box if a clip cannot be measured or the intersection is empty). Only an axis-aligned box is used, which is exact for rectangular clips and an over-estimate for others. (3) `withoutBackground` (in `buildIndex`, so measured) drops leading units whose box covers the canvas within 3% on every side, so a gradient background is left visible and unselectable; it never drops the last unit. Such files still produce one unit per piece, so selecting by marquee is the practical way to group them until Phase 21 adds containment gluing and merge/split.

**Ungrouped highlight, border handle, hidden-overlay background (Phase 20.4).** `drawSelection` takes a `kind`: "selection" (blue, `data-selection-for`) or "ungrouped" (amber, dashed, lighter fill, `data-ungrouped-for`, layer `data-dp-ungrouped`). Both are SVG-only (they need `index.bounds`); the ungrouped layer is appended first so the selection sits above it. `Decoration.showUngrouped` is the Highlight checkbox, held in `SetupPage` state and not persisted; the Mermaid dashed outline from `paint.ts` is unchanged and always on. The status bar's Select button calls `select(recon.ungrouped)`. For a selection box, `drawSelection` also appends a transparent twin rect (`data-selection-handle`, 12px stroke, `pointer-events: stroke`, grab cursor) whose mousedown calls `startDrag`, so the border drags the selection onto a group card; its click is stopped so a plain click does not reach the empty-space handler and clear the selection. The layer itself stays `pointer-events: none`. `withoutBackground` needs layout, but the control screen builds its index from the full-diagram overlay, which is `hidden` (no size) while closed; with no size it now measures a copy of the SVG placed off screen (fixed, `visibility: hidden`, 800px wide), counts the leading background units there, and drops the same number from the real units (the `measuring` flag stops recursion). Without this the background became an ungrouped "Shape 1" that setup never showed, and the presentation reported as not playable.

**Containment, drafting and settings (Phase 21).** Units stay derived and are never merged or stored, so existing keys do not change; "gluing" is done by containment at selection and draft time. `src/diagram/svg/glue.ts` is pure over `Item {key, kind, text, box}` (measured by `measure.ts` with `unionRect`, so clip-aware): `parents` gives each item its smallest strictly larger (by 5%) non-text, non-arrow shape that contains it within 2px, `descendants` walks that tree, `readingOrder` sorts into rows (tops within half the smaller height are one row), `suggestEndpoints` takes the two nearest non-container shapes (a container holds two or more other shapes) by gap then smaller area, in reading order, and is only a suggestion. `draftGroups` lets units whose key matches `g:step-N` or `g:group-N` lead groups in number order, then every other top-level node in reading order; a group is its lead plus its descendants, an arrow joins the owner of the later suggested endpoint (else it leads its own group), and the name is the first text inside the group, else "Step N". Every item lands in exactly one group. `useSetup.addGroups` adds the drafts in one edit. The import option lives in `src/ui/settings.ts` (`dp.settings` in localStorage, default off); creating an SVG presentation with it ticked sets a `sessionStorage` flag that `SetupPage` consumes once the index exists and the presentation has no groups. Not done: merge and split, Alt/Shift drill-down, the layers panel and the Excalidraw adapter, which need stored unit data.

**Replace diagram (Phase 22).** Nothing about the old diagram is stored; its fingerprints are recomputed from the SVG text the presentation already holds. `fingerprint.ts` lays both SVGs out off screen (fixed, `visibility: hidden`, 800px, as for `withoutBackground`) and records per unit its kind, text (whitespace collapsed), the sorted set of leaf tags, and centre and size as fractions of the diagram (so a re-export at another scale lines up). `match.ts` is pure: pass 1 matches equal keys (`g:<id>` is trusted outright; a `p:<path>` key is an index that every insert or delete shifts, so it is accepted only if kind, text and shapes agree and the distance is within 0.12); pass 2 pairs the rest that agree on kind, text and shapes, best first by distance (largest of the centre offsets plus half the summed size change, limit 0.12), each unit used once. The result is `map` (old to new), counts by key and by fingerprint, `lost` (old keys with no partner) and `added`. `remapKeys` applies `map` to the groups and the always-visible list in one pass and drops a duplicate so a key still belongs to one group; keys with no partner stay, so they surface as impacted through `reconcile` and are fixed by the existing remap and drag. `replaceDiagram` in `useSetup` swaps the source and the meta together, so Save writes both and the file kind does not change. The text is compared exactly, so a renamed label is reported as not found rather than guessed; units that draw nothing are not fingerprinted.


## 24. Effects and props (Phases 24 to 27)

Phase 24 (model and playback) is built; Phases 25 to 27 are proposed. The decisions were settled as recommended: props anchored in diagram space, effects run automatically with their group, images in an assets folder, a missing target only warns.

**Terms.** A *prop* is something the author adds to the canvas: text or an image. An *effect* is something that happens when a step is reached: it acts on a prop (type it out, pop it up, hide it) or on a diagram element (hide it, pulse it, spotlight it). Effects belong to a group, so they run at that group's step.

**Model (additive, optional fields only).** `Meta.props: Prop[]` with `{id, kind: "text" | "image", x, y, w, h, ...}` (text carries its content and style, an image its asset file name and alt text). `Group.effects: Effect[]` with `{id, type, target, timing: "with" | "after", delay, duration, easing}`; `target` is a prop id or an element key. Old files have neither and load unchanged. Zod schemas cap the counts, text length and numeric ranges, as for the rest of `Meta`.

**State is a fold.** `effectState(meta, step)` returns which props are shown, which targets are hidden and their text progress, by applying the effects of groups 1..step in order. It is pure and tested like `visibleKeys`. Playback never depends on having watched the animation: going back, jumping to a step, or reloading a window computes the state from the step number. Animations are played only for a forward step, and a backward move applies the state instantly. This is the same rule as reveal ("never re-render, only toggle"), and it keeps the two windows consistent without a new sync message: the step is already in the snapshot.

**Rendering.** An `EffectLayer` sits over the diagram in `StaticDiagram`, so the presentation window and the control screen's audience view draw the same thing. A prop is anchored in diagram space by default, in the diagram's viewBox units (like `GroupLabelLayer`), so it follows pan and zoom; screen-space pinning is a possible per-prop option. Hiding or showing a diagram element reuses the opacity mechanism of `applyVisibility`; the effect state is an extra mask applied on top of the reveal. `prefers-reduced-motion` turns animations into instant changes.

**Assets.** Images are copied into `<name>.assets/` in the library folder and referenced by name, so the JSON stays small and diffs stay readable. Accepted: png, jpeg, gif, webp, with a size cap; the file picker and a file dropped from the file system both go through the same validation. SVG props are left out at first, because an SVG shown from a user's file needs the sanitiser, and the point of the first phase is the playback model. Text props are plain text drawn as SVG or DOM text, never HTML. Repositories gain add, read, delete and rename for assets, covered by the contract suite; deleting a presentation deletes its assets folder. Unused assets are reported, never deleted silently.

**Authoring (Phase 25).** An Effects panel for the active group; "Add text" and "Add image" (picker or drag from the file system onto the diagram); props are moved and resized on the canvas in the setup screen; the step preview plays the effects. The control screen lists the step's effects and can replay them.

**Effects, in order.** Phase 24: typewriter, image pop, show and hide a prop, hide or show a diagram element. Phase 26: spotlight, camera focus (reuses `useViewport` and the saved zoom), pulse and shake, draw-on for strokes, callout, counter, more reveal styles. Each is independent and tested on its own.

**Risks.** Back and jump navigation must never leave a stale effect on screen (hence the fold). Two windows must show the same state (hence deriving from the step). Large images can stall a window (hence caps and lazy decoding). A recording must not flicker (hence deterministic timing and no layout reads during an effect).

**Open decisions** (also in `TODOS.md`): anchoring in diagram or screen space; automatic with the group or as a separate step; images as files or embedded; whether a missing target blocks playback.


**As built in Phase 24.** `src/model/effects.ts` holds the schemas (`PropSchema` as a discriminated union of text and image, `EffectSchema`), `effectState`, `effectsAt`, `withoutHidden` and `effectProblems`; `Meta.props` and `Group.effects` are optional so old files load unchanged, with caps on counts, text and numbers, and an image name restricted to a plain file name with an image extension (`IMAGE_FILE_RE`). A prop id has no colon and an element key always does, which is how an effect's `target` is told apart. A prop with no `type`/`pop`/`show` effect is always shown. `withoutHidden` removes the elements an effect hid from the visible set, so hiding reuses the normal reveal fade.

*Assets.* `LibraryRepository` gained `listAssets`, `readAsset`, `writeAsset`, `deleteAsset`; `FsRepository` keeps them in `<name>.assets/` (a sub-folder, so the library scan ignores it and `delete` removes it recursively), `MemoryRepository` in a map; both pass the same contract cases. `checkAsset` (`src/storage/assets.ts`) refuses a bad name, an empty or over-8 MB file, content that is not an image (the first bytes are sniffed: png, jpeg, gif, webp), and a file whose real format differs from its extension. SVG is refused as a prop image on purpose. The presentation window has no folder access, so the control screen reads the images (`useAssetBlobs`) and sends them as Blobs in the snapshot (`Snapshot.assets`); `useEffectView` turns them into object URLs, keyed by name and size so a re-sent snapshot does not rebuild them.

*Rendering.* `drawProps` (`src/ui/propLayer.ts`) appends a `<g data-dp-props>` to the diagram's own SVG after `StaticDiagram` builds its index, so props are in the diagram's units and follow pan, zoom and the natural-size scaling for free. Text is SVG `<text>` with one `<tspan>` per line, set only as text content. The end state (opacity) is set first; the animations (Web Animations for `pop`, `show` and `hide`, a `requestAnimationFrame` loop for `type`) only decorate the way there and are cancelled on cleanup, so a quick next step leaves the right picture. `useEffectView` derives the state from the step and asks for an animation only when the step moved forward by exactly one (a state-in-render pattern, so React's double render in development cannot swallow it); everything is keyed by content because the presentation window receives a fresh copy of the meta with each snapshot. The control screen's full-diagram overlay draws no props. Instant mode and `prefers-reduced-motion` skip animations.

*Canvas.* `extendViewBox` (`src/diagram/extent.ts`) grows the rendered SVG's viewBox to include every prop (a text prop's box is an estimate from glyph count and font size), applied in `useRendered` and keyed by the props' content, so the pen layer, label placement and zoom all see the same, larger canvas. It only grows, so a diagram without outside props is untouched.

*Not yet.* A delay or duration on an effect that targets a diagram element (it fades with the normal 400 ms reveal); measuring text exactly; any authoring screen (Phase 25).


**As built in Phase 25 (authoring).** *Model operations* are pure and tested (`addProp`, `updateProp`, `removeProp` (also removes the effects that targeted the prop), `addEffect`, `updateEffect`, `removeEffect`, `moveEffect` in `presentation.ts`; an empty `props` or `effects` list is dropped rather than written), and `snapFrame` (`src/model/snap.ts`) snaps a box's left, middle and right (and top, middle, bottom) to the diagram's within a limit. `useSetup` holds `selectedProp` and wraps the operations.

*Canvas editing.* `drawPropEditor` (`propEditor.ts`) appends a layer above the props with a transparent hit box on each prop and, on the selected one, a dashed frame and four corner handles. The box of a text prop is its real `getBBox`, an image's its own rectangle. A move or resize changes only a `transform` on the prop, its hit box and its frame while the mouse is down and commits once on release, because committing live would rebuild the editing layer (and the diagram's canvas size) under the pointer; for the same reason a press selects on release, not on press. Resizing scales about the opposite corner (images change `w` and `h`, text changes `fontSize` and `x`, `y`), so the anchored corner stays put. Keyboard handling (arrows, Delete) is on the diagram container, which takes the focus from `onGrab`, and ignores keys typed into fields. `DiagramView` takes a `propEdit` object and calls `drawProps` then `drawPropEditor` in one effect keyed by the props, selection, preview and zoom. An empty `propEdit` is always provided, so the first image can be dropped on a presentation that has no props yet.

*Preview.* `useEffectView` gained a replay request `{n, kind}`; a request wins over a step change in the same render, so Play from a step far away still plays. The setup screen builds its view from the preview step (`previewStep`, or the last group when the full diagram is shown), shows every prop when the full diagram is shown, draws props that are not on screen at the step at `ghost` opacity (0.3), and subtracts the elements an effect hid (`withoutHidden`) from the previewed set. The canvas grows to hold props in the editor too (`useGrownCanvas`, shared with `useRendered`, keyed by the resulting viewBox only).

*Images.* `addImageFiles` (`addImages.ts`) takes at most ten files, makes a safe unique asset name (`assetNameFor`, `uniqueName`), checks the bytes with `checkAsset`, writes through the repository, reads the natural size with `createImageBitmap` and returns image props scaled to a quarter of the diagram's width, centred on the drop point and offset a little from each other. Failures are reported by file name and do not stop the others. The file is written to the assets folder immediately, before the presentation is saved.

*Control screen.* A strip lists the step's effects in words with Replay and Skip; the buttons bump a counter that drives the audience view here and is sent as an `fxReplay` message that drives the presentation window.


## 25. Group tree: subgroups, effect subgroups and numbering (proposed, Phases 28 to 30)

Not built. It changes how props belong to the presentation: today props are a separate list and effects point at them by id, so they are not part of any group, have no number, and selecting one highlights nothing in the group list. The author asked for them to live inside the group structure as a special kind of subgroup, shown as a tree, numbered, cross-highlighted, and tagged with the effects they carry.

**Nodes.** A group may contain *subgroups*, which may contain subgroups, to a depth of four numbers (`1`, `1.x`, `1.x.y`, `1.x.y.a`). A node is either a plain subgroup (holds diagram elements and subgroups) or an **effect subgroup** (holds props and subgroups, and carries effects). Both kinds can nest in either kind. The node's own fields: `id`, `name`, `kind` (`"elements"` or `"effects"`), optional `children`, and for an effect subgroup its `props` (ordered prop ids) and `effects`. A top-level group keeps the fields it has today (`elements`, `notes`, `label`, `color`, `effects`) and gains optional `props` (prop ids it owns directly) and `children` (its subgroups), so existing files load unchanged and nothing is migrated on disk until the author uses a subgroup.

**Numbers are derived, never stored.** Within one node the items are ordered: its elements, then its props, then its subgroups; each takes the node's number plus its position, so group 2 holds `2.1`, `2.2` (elements), `2.3` (a prop), `2.4` (a subgroup) and that subgroup holds `2.4.1`, `2.4.2`, and a subgroup of `2.4.2` holds `2.4.2.1`. Reordering renumbers, exactly as group numbers do today. The canvas badges (today the group number) show the full path of the item; the group list shows the path in front of each row.

**Ownership.** An element belongs to exactly one node and a prop to at most one, the same rule as today for groups, enforced by the same kind of `moveItemToNode` operation (it removes the item from wherever it was). A prop that belongs to no node is *always visible*, the way `Meta.base` elements are; a prop that belongs to a node appears when that node's group is reached (with the group, or when one of the node's `type`, `pop` or `show` effects runs). That replaces the Phase 24 rule "a prop with no appearing effect is always shown", which was a stand-in for having no membership. An effect names its targets as before (a member prop, or a diagram element it merely *refers to*, such as one it hides); referring is not owning, so hiding an element does not move it out of its own group.

**Reveal and timing.** Subgroups are structure and timing, not extra presenter steps: the presenter still presses Next once per top-level group (an option to make subgroups steppable can come later). Inside a step the tree is walked depth first. A node has a `timing` (`with` the group or `after` the previous sibling finishes) and a `delay`, which offset everything under it, so a subgroup can stagger a run of effects without editing each one. `effectState` becomes a fold over the tree in that order. Pure and tested for back and jump, as now.

**The tree in the editor.** The groups list becomes a tree: top-level groups stay draggable cards (re-sequencing as today); under a card its subgroups are indented rows with a disclosure triangle, and below them the leaves (elements, props). Rows use `role="tree"`, `treeitem` and `aria-level`, arrow keys move and expand, Enter selects. Actions on a node: add subgroup, add effect subgroup, rename, delete (its members go to the parent), move up and down, and drag a leaf or a subgroup onto another node's row to move it there (a custom mouse drag like today's drag onto a group card).

**Highlighting.** `locate(meta, ref)` returns every tree path where an element or prop is mentioned: its owner (strong highlight) and each effect that refers to it (dashed highlight), with the ancestors of each path softly marked. Selecting an element or prop on the canvas highlights those rows and scrolls the first one into view; selecting a node highlights its items on the canvas, as the active group's tint does now. Both directions use the same function.

**Tags and thumbnails.** An effect subgroup row shows one chip per effect: the effect's name (Type out, Pop up, Fade in, Fade out), its timing (`with` or `after`, delay in seconds when not zero), and its target's short name. An image prop is shown as a small thumbnail (about 32 px, from the asset's object URL, loaded lazily) with its description in the tooltip; a text prop shows the start of its text in a chip; an element target shows its label. A node with a problem (an effect pointing at nothing) carries a warning chip. Chips are plain text, never markup.

**Other screens.** The control screen's effects strip becomes the current step's tree (names, chips, thumbnails) with the same Replay and Skip. Reconcile counts elements in subgroups as grouped, so the ungrouped count and the playback check keep their meaning; a prop with no owner is not a problem. The JSON panel and the file format stay readable: a subgroup is a small object in `children`.

**Migration.** None is needed (see "As built in Phase 28"): a Phase 24 or 25 file is already a tree with no subgroups, since a group carries its own `effects` and `props`. Until the author adds a subgroup the editor can show a group's own effects as an effect card with the same look as any other, and no name.

**Decisions to confirm** (recommendation first): (1) subgroups do not add presenter steps (alternative: each subgroup is its own Next press); (2) a prop that belongs to no node is always visible; (3) items in a node are numbered elements, then props, then subgroups, rather than interleaved by hand; (4) a depth of four numbers.


**As built in Phase 28 (the model).** `src/model/tree.ts` holds the schema (`SubNodeSchema`, recursive with `z.lazy`; `kind` is `elements` or `effects`; `timing` and `delay` optional and written only when not the defaults), `Container` (what a group and a subgroup share; a group has no `kind` and accepts both items), and the pure functions: reading (`allElements`, `allProps`, `allEffects`, `height`, `findNode`, `countNodes`, `treeProblem`), `numbering`, `locate`, `scheduleEffects` and the edits (`addSubgroup`, `renameNode`, `setNodeTiming`, `deleteNode`, `moveNode`, `moveItem`, `moveSubtree`, `removeItem`, `renameElements`). A refused edit returns the same object, so a caller can tell nothing changed. `MetaSchema` rejects a tree deeper than four numbers, a repeated id and more than 200 nodes (`treeProblem`).

*No migration.* A group already has `effects` (Phase 24) and now `props` and `children`, so a group is itself the node that owns them: an older file is a tree with no subgroups, and nothing is rewritten. The design's "implicit effect subgroup" for flat group effects stays a presentation idea for Phase 29 (the editor can show a group's own effects as a pseudo row); the data does not change.

*State.* `effectState` starts with the props nothing owns and no appearing effect (always visible), then for each group up to the step adds the props the group's tree owns and applies the tree's effects in depth-first order, so an effect that hides a prop of its own group wins and the result still depends only on the step. `effectsAt` and the control screen's strip read the flattened tree. `scheduleEffects(group, revealSec)` is pure and tested but not yet used by `propLayer`: a subgroup starts with its parent plus its `delay`, or, when `after`, after the effects of the node and the earlier siblings end plus its `delay`; an effect's own `after the group` adds the group's fade and its own `delay` on top. Phase 30 switches playback to it.

*Reading the whole subtree.* Everything that used `group.elements` to mean "the group's elements" now uses `allElements(group)`: reveal, reconcile, order warnings, remap, Replace diagram, colours and the active tint in the editor, the click-to-group lookup, label placement, the scroll target in the presentation window, and the control screen's highlights. The group editor's element list and the group card's badge still show only direct elements and the group number until Phase 29.

*Deleting a group* leaves the props it owned in the presentation, where, owning nothing, they become always visible; the author can delete them in the Props tab.


**How the two kinds of subgroup look different (Phase 29, added after review).** The tree must tell at a glance which rows hold diagram elements and which hold props and effects, without reading the names.

- *Element subgroup*: a solid left rule and a square marker in the group's own colour (the colour the elements carry on the canvas), the number in that colour, a count of its elements, and its elements as leaves with the same small shape icon the canvas badge uses (box, arrow, subgraph).
- *Effect subgroup*: a different kind of row, not a recoloured one, so it reads as a different thing without any label. It is a rounded "card" (pill-shaped ends, soft violet fill, a thin dashed border) where an element subgroup is a flat row with a straight edge; a lightning-bolt marker where the element subgroup has a square; and a "film strip" along its lower edge: its props shown as a row of small previews (an image as its thumbnail, a text as a boxed "T" with its first words) that stays visible even when the card is collapsed, followed by the effect chips. Expanded, each prop is its own mini card under it (thumbnail or text on the left, its effects as chips on the right) with rounded corners, while element leaves stay plain text rows with a shape icon. The violet is fixed and no group colour is violet, so it never reads as a group.
- *Both*: the number and the name; a disclosure triangle when they have children; a warning chip when an effect points at nothing. The top-level group card keeps its look and adds a small count of its subgroups and props.
- *Canvas*: selecting an effect subgroup tints its props with the violet (dashed outline), selecting an element subgroup tints its elements in the group colour, so the two are different on the canvas too. Props already carry a dashed frame in the editor, and elements a numbered badge in the group colour; a prop's badge is a violet rounded square instead of a circle.
- *Not by colour alone, and no text label*: the shape of the row (flat versus rounded card), the marker (square versus bolt), the border (solid versus dashed) and the film strip of previews carry the meaning, so it works without colour. The kind is also given to screen readers as an `aria-label` ("Effect group", "Element group"), which is not shown.


**As built in Phase 29 (the editor).** *State.* `useSetup` gained `activeNodeId` (the group or subgroup being edited; `activeGroupId` stays the top-level group, so everything that knew about groups keeps working) and wraps the tree operations; effect operations now take any node id. `addToGroup` is node-aware (`moveElementsToNode`: a group, or a plain subgroup, and it also takes the element out of the always-visible list); a new prop is moved to the active node when that node accepts props.

*The tree.* `GroupTree.tsx` renders one `<ul role="tree">` below a group card that has subgroups or props; a group with only elements keeps its plain card (its elements are listed in the editor). Rows are `li role="treeitem"` with `aria-level`, `aria-expanded`, `aria-selected` and a roving `tabIndex`; one `onKeyDown` on the tree handles the arrows. Closed rows are kept as a set of ids in `localStorage` per presentation (a row not mentioned is open). `data-node-id` marks every node row and the group cards (it is the drop target of a tree drag) and `data-group-id` the same rows for the canvas drag, so both go through the same store operations. A tree drag is a custom mouse drag like the existing one (not dnd-kit): the title row picks up a subgroup (its strip is not a handle), a leaf row picks up an element or prop, thumbnails are `draggable={false}` because the browser's own image drag would take over the mouse. The label for the drag ghost is read at mouse-down, since an event's `currentTarget` is gone by the time the mouse moves.

*Numbers.* `numbering(meta)` (Phase 28) feeds the rows, the canvas badges (`Decoration.numbers` is now a string; `drawBadges` draws a pill wide enough for the text) and the prop badges. *Highlighting.* `highlightFor` (in `GroupPanel`) calls `locate` for each selected element and the selected prop and fills three sets: owners (nodes and the leaf row), nodes that refer to it, and the ancestors on the way; a row is outlined solid, dashed, or softly accordingly, and a row on the way is forced open. The first marked row is scrolled into view. The other direction: the active node's elements become `decoration.active` (the tint the active group already had), and for a prop group `propEdit.highlightIds` makes `drawPropEditor` draw a violet dashed frame around each of its props.

*Looks.* The two kinds differ in structure as well as colour (see the end of section 25): an element group is a flat row with a straight solid edge and a square marker in the group's colour; a prop group is a card with large rounded corners, a dashed border, a soft violet fill and a bolt, with a strip of previews under its title and the effect tags after them; a prop leaf has a rounded frame and a larger preview, an element leaf has none. There is no "Effects" text; screen readers get `aria-label`s "Effect group" and "Element group". The number text is `#475569` because the lighter grey failed the contrast check on the tinted rows.

*Editor.* `NodeBar` (a section under the narration row, with an `h3` so the editor's `h2` headings are unchanged) shows the path to the node as buttons and the add buttons (disabled at four numbers), and for a subgroup the name, start, delay, order and delete. `EffectsEditor` edits the node's own effects, or explains that an element group has none. The editor's elements list and the Select elements and Add selection buttons work on the node. The editor body's grid gained a minimum height for the narration row, so extra rows scroll instead of squeezing it.


### As built in Phase 24.1: effects that wait for a click

`Effect.trigger` is `"click"` or absent (automatic). `effectState(meta, step, fired)` stays a pure function: on the current step an effect with `trigger: "click"` applies only when its id is in `fired`; on earlier steps it always applies, so moving on never leaves a pending effect behind; with `fired` undefined (the setup preview) everything applies. The control screen owns the fired ids, per step (`Record<step, ids>`), and sends the whole record in the snapshot and in `fired` messages, so a lost message is repaired by the next. `useEffectView` plays only the newly fired effects when the record grows on the current step.


### As built in Phase 30: playback of the tree

`useEffectView` computes `EffectView.startAt` (effect id to milliseconds) from `scheduleEffects(group, revealMs / 1000)` for the current step, leaving out click effects, which start at their click with only their own delay. `drawProps` takes `startAt` over the old `delay + (after ? reveal : 0)` formula, which gives the same numbers for a group with no subgroups. The effect key (`fxKey`) covers each group's effects, props and subgroups, so editing the tree is seen by playback. `FxStrip` is the control screen's view of the same tree for the active step.


## 26. Drawn props and the pen drawing effect (proposed, Phases 31 to 33)

**Goal.** In the setup screen the author draws on the diagram with a pen. The drawing is saved as a prop, belongs to a group or prop group like any other prop, and an effect, *Pen drawing*, makes it appear at runtime as if an on-screen pen were drawing it.

**Not the same as pen annotations (section 12).** Annotations are what the presenter draws live on the presentation window; they are per session and never saved in the presentation file. A drawn prop is authored ahead of time, saved in `<name>.json`, and played by an effect. Keeping them separate keeps both simple. A later idea (Phase 33): save the live annotations of a session as a drawn prop.

### Model

A third prop kind, next to text and image:

```
{ id, kind: "drawing", x, y, w, h, strokes: [{ color, width, points: [[x, y], ...] }, ...], alt? }
```

- `x, y, w, h` is the box in diagram units, like an image. The points are stored in the drawing's own local space (0 to the size it was drawn at) and rendered through a nested `viewBox`, so moving changes `x, y` and resizing changes `w, h`; the strokes scale with the box. A resized drawing gets a thicker or thinner line, which is accepted.
- The points are simplified when the drawing is finished (Ramer-Douglas-Peucker, tolerance about half the pen width) and rounded to one decimal, so a drawing stays a few KB in the JSON. No timestamps are stored: playback pace comes from the effect's duration.
- Limits in the schema (`superRefine`, like the tree): at most 100 strokes per drawing, 4000 points in all, coordinates finite and bounded, colours `#rrggbb`, width 0.5 to 80, `MAX_PROPS` still applies. Everything is plain numbers rendered with `setAttribute`, so no markup from the file is ever interpreted.
- Older files need no migration (a new kind in a discriminated union). A file with a drawing opened by an older build is refused with the usual metadata error rather than half shown.

### The effect

`draw` joins `type`, `pop`, `show` and `hide` (the editor calls it **Pen drawing**). It is a prop-appearing effect, so everything that already works for effects works for it: ordering in the group tree, `with` or `after` timing, delay, duration, **wait for a click**, replay and skip, nested subgroup timing, the control strip chip and the `effectState` fold (it is added to the set of effects that make a prop appear; going back, jumping and reloading show the finished drawing). `effectProblems` warns when `draw` targets a text or image prop, or `type` targets a drawing; neither blocks playback.

Playback (`propLayer`):
- The strokes are drawn one after the other. Each stroke gets a share of the duration proportional to its length (so a long line is not drawn faster than a short one), with a short fixed pause between strokes. Per path: `pathLength="1"` and a WAAPI animation of `stroke-dashoffset` from 1 to 0, with `fill: backwards`, as the other effects do. The end state is always set first and the animation only decorates the way there.
- **Pen cursor.** An optional small pen icon (an SVG group in the prop's layer, in the stroke's colour, tilted like a real pen) follows the tip: a rAF loop reads `getPointAtLength` of the current path, like the typing effect reads time. Between strokes the pen lifts and moves to the next start. The effect has a **Show pen** checkbox (default on). The cursor fades out when the drawing is done.
- `prefers-reduced-motion`, instant mode, going back and jumping show the finished drawing at once, as for the other effects.
- A drawing can also use `pop`, `show` and `hide`; `draw` is only the pen look.

### Authoring (setup screen)

- A **Draw** tool in the Props tab, next to Add text and Add image. While it is on, the canvas does not select or pan: a mouse or pen press draws a stroke (pointer events, so a tablet pen with pressure is possible later), with colour and width pickers and the same palette as the live pen. **Undo** (also Ctrl/Cmd+Z) removes the last stroke, **Clear** the whole sketch, **Done** (or Esc, or Enter) turns the sketch into one drawing prop and selects it. A sketch with no strokes creates nothing.
- One session makes one prop (recommended: one drawing is one thing to move, order and animate; an arrow made of three strokes should not need three effects). Drawing again while a drawing is selected can append to it (**Add strokes**), so a drawing can be extended later; removing single strokes later is Phase 33.
- The new prop goes into the node being edited, exactly like the other props (Phase 29): a group, a prop group, or nowhere. A prop group is created on the fly only when nothing is being edited, as for text.
- A finished drawing is moved and resized with the existing prop editor (box, corner handles, snapping, arrow-key nudge, Delete). In the tree it shows as a prop with a thumbnail of its strokes in the film strip and a pen marker in its chips; the canvas badge is the usual violet one.
- Effects section: **Add effect** offers *Pen drawing* when a drawing is selected or the default target is a drawing; the row gets *Show pen*.
- Play effects, the control strip and the presentation window use the same path as every other effect.

### Phases

- **Phase 31, model and playback:** `drawing` prop kind with its limits, `draw` effect in the fold and in problems, stroke simplification (pure, tested), the nested-viewBox rendering and the pen-drawing animation with the cursor in `propLayer`, extent growth, a sample (`samples/pen-demo`), unit and e2e tests.
- **Phase 32, authoring:** the Draw tool (capture, colour, width, undo, clear, done, add strokes), integration with the Props tab, tree thumbnails, the effects editor row, move and resize, tests.
- **Phase 33, polish (optional):** keep my pace (record the time of each point and replay at the author's own speed, scaled to the duration), delete single strokes, straight lines with Shift, arrows and highlighter pens, tablet pressure, save live annotations as a drawing, duplicate.

### Decisions I recommend (to confirm)

1. **One drawing session is one prop.** Alternative: one prop per stroke (more flexible, much more clutter).
2. **No recorded pace in the first version**, a duration with length-proportional strokes instead. Recording is Phase 33 because it needs timestamps in the file and a scaling rule.
3. **Drawings scale when resized** (thicker or thinner lines). Alternative: keep the line width fixed, which looks off after a big resize.
4. **A pen cursor on by default**, switchable per effect.
5. **Strokes stay in the prop, not in assets files**: they are small and travel with the JSON, and no asset folder is needed.


### As built in Phase 31

`DrawingPropSchema` and `makeDrawing` follow the model above. Two details that differ from the plan: a drawing is drawn as a plain `<g transform="translate scale">` instead of a nested `<svg>`, because code and tests that look for "the svg" would otherwise find several; and the pen cursor is a group marked `data-dp-pen` that is parked at the first point, follows `getPointAtLength` in a `requestAnimationFrame` loop, and removes itself when the effect is over. Stroke time shares use the polyline length of the stored points. A related fix in `useEffectView`: a window gets its first snapshot after it has started at step 0, which looked like a step forward and replayed the animation of step 1 on a reload; the first presentation it sees is now taken as the state found, not as a step taken.


### As built in Phase 32

The sketch lives in the setup store (`sketch`: colour, width in diagram units, the strokes so far, and `appendTo`), so the toolbar and the canvas share it whichever tab is open. `sketchLayer.ts` draws a huge transparent rectangle with the strokes under it; its `mousedown` stops propagation (so the marquee and element drags never start) and the stroke is kept in the DOM until the mouse is released, then handed over once. `DiagramView` swaps the prop editing layer for the sketch layer while a sketch exists. `finishSketch` builds the prop with `makeDrawing` (simplify, bounds, rounding) and adds it with the usual `addProp`, so it belongs to the node being edited; appending turns the old strokes back into diagram units through the box they were shown in (`w / vw`) and rebuilds the whole drawing. Width is in diagram units, not screen pixels, so a drawing looks the same at any zoom.


Moving a prop (Phase 32 follow-up): the effects that make a prop appear are stored on tree nodes, so `moveItem` carries them with the prop (from the node it leaves, or from the first node that has one when the prop had no group) to the node it joins. Effects that act on the prop later (a fade out) and effects of other props stay. A presentation saved before this fix may have an effect and its prop in different groups; move the prop out and back, or move the effect by hand, to join them again.


## 27. Reveal style: how a prop appears, set on the prop (proposed, Phase 34)

**Problem.** Today a prop appears with its group, and anything fancier (a pen drawing, a pop up, typing) is an effect entry on the group's Effects list that points at the prop. The prop and its effect can drift apart (moving a prop used to leave its effect behind) and the author has to go to a second section to say how a drawing appears.

**Idea.** The prop carries its own **Reveal style**, chosen in the Props tab next to the prop's other fields. The Effects section stays for what is not "how a prop appears": hiding or showing diagram elements, hiding a prop later.

### Model

```
Prop.reveal?: { style, timing?, delay?, duration?, trigger?, showPen? }
style: "instant" | "fade" | "pop" | "pen" | "type"
```

- Absent means `instant`: the prop appears with its group, exactly as now. Older files are unchanged.
- Styles by kind: a drawing has instant, fade, pop and **pen**; a text has instant, fade, pop and type; an image has instant, fade and pop.
- `timing` (with the group or after its own fade), `delay`, `duration` (the pen's default is the line length, `penSeconds`), `trigger: "click"` (wait for a click) and `showPen` are the same settings an effect has.
- A prop with no group has no moment to appear at, so its style is not used (it is always on screen); the form says so.

### Playback without a second mechanism

A pure function `withReveals(meta)` turns every prop's reveal into the effect it stands for (`{ id: "reveal-<propId>", type: pen to draw, pop to pop, fade to show, type to type, ... }`) and puts it first in the effects of the node that owns the prop. `useEffectView` and the screens that list effects use the resolved tree, so `effectState`, `effectsAt`, nested timing, click-to-fire, replay, the control strip chips and the tree chips all work unchanged. Because the reveal belongs to the prop and the node is the prop's owner, moving a prop moves its reveal. No effect entry is written to the file.

### Authoring

- **Props tab, selected prop:** a **Reveal style** select (the styles its kind allows), and below it the settings that apply: *starts* (with the group, after it), *delay*, *takes* (seconds), *wait for a click*, and for the pen *show pen*. A **Preview** button plays it on the canvas.
- **A new drawing** gets `reveal: { style: "pen" }` when it is finished (replacing the effect entry that is added today), and a new image or text gets none.
- **Older files:** a prop with an explicit appearing effect on its owner shows that effect's style in the form. Changing it in the form stores `reveal` on the prop and removes that explicit effect, so one prop never has two ways of appearing.
- The Effects section no longer offers Type out, Pop up and Pen drawing as separate effects, and keeps Fade in and Fade out for diagram elements and later hiding. Existing effect entries keep working and are listed there as before.
- The tree and the control strip show the reveal as a chip on the prop (for example "Pen drawing", "Pop up · +1s", "on click").

### Decisions I recommend (to confirm)

1. **The reveal is stored on the prop**, not as a form that edits an effect entry. It travels with the prop, there is nothing to get out of step, and the file is smaller.
2. **The Effects section stays**, for diagram elements and for hiding a prop later; only the "make a prop appear" effects move to the Props tab.
3. **Older files are converted when you edit them**, not on load, so opening a file never changes it.
4. **A prop with no group ignores its style** (it is always on screen), with a hint in the form.


### As built in Phase 34

`withReveals` runs on a copy: playback (`useEffectView`, keyed by content so a re-sent snapshot does not replay anything), the control strip (`FxStrip`) and the tree's prop chips use the resolved tree, while the setup editors (the Effects list, `moveItem`, the store) work on the real one, so no reveal is ever written as an effect entry and nothing in the file changes unless the author edits it. A reveal's effect has the id `reveal-<propId>`, which is what the click button and the "fired" record use. `RevealForm` reads `prop.reveal`, or else the owner node's explicit appearing effect for that prop, so older files show truthfully; `setReveal` writes the reveal and removes that explicit effect in one edit. Moving a prop still carries explicit appearing effects with it (for older files); a reveal needs no carrying.


Phase 34 follow-up (speed and the Groups side): `Reveal.speed` (diagram units per second, 5 to 5000) is the pen's own setting; `revealEffect` turns it into the effect's duration as `drawingLength / speed` (the drawing's lines measured through the box it is shown in, so resizing or adding strokes changes the time, not the speed), and it wins over `duration`. The slider has ten levels (`penSpeedOf`, `penLevelOf`: 30 units per second times 1.55 per level, level 5 is the default). `RevealForm` takes a `scope`: in the Props tab there is one form, in the group editor (`RevealList`) there is one for each prop of the node, so its controls are labelled with the prop's name and have their own test ids; both write the same `Prop.reveal` through `setReveal`.


## 28. Page groups: multi-page flows (proposed, Phase 41)

Not built. Today the player shows one presentation (one diagram and its groups). The author wants a **flow**: a sequence that moves between several pages (each an existing presentation with its own `.mmd`/`.svg` and `.json`), fading the old page out as the next one comes in. Going back reverses it.

**Decisions made with the author.** (1) A flow is not a new file type: it is an ordinary presentation whose sequence may contain **page groups**. (2) Entering a page group fades the previous page out and the new page in *empty* (its Group 0 only), then the page's own groups step in with Next. (3) Stepping Back across a boundary fades the later page out and the earlier page back in at the step where it was left, so Back is the exact inverse of Next. (4) A page may appear more than once; pages are referenced by name, a missing page blocks playback like an orphaned element, and edits to a page are picked up automatically.

**File format.** A page group is a normal `Group` with one new optional field, written only when used, so every existing file loads unchanged and `formatVersion` stays 1:

```json
{ "id": "g7", "name": "Prevention", "notes": "Now the same flow with AI agents.",
  "elements": [],
  "page": { "name": "revenue-leakage-prevention-with-ai", "effect": "fade", "duration": 0.6 } }
```

`page.name` is the library name of the target (base name, validated like library names). `effect` is an enum with one value today, `"fade"`, so more effects (slide, zoom) can be added without a format change; `duration` is seconds (0.1 to 3, default 0.6) and is ignored (0) when the presentation's reveal mode is Instant. A page group has no `elements`, `children`, `props` or `effects` of its own (the schema rejects them together with `page`); `name`, `notes`, `color` and `label` work as for any group, and its notes are the narration for the entry step. Group ids stay unique within the host, and the same `page.name` may appear in several groups.

**One level of nesting.** A page that itself contains page groups cannot be used as a page (v1): this removes cycles and keeps the timeline flat. The setup screen greys such pages out in the picker; playback also checks it (a cycle or a nested flow is a blocking problem, like a missing page).

**Pure timeline (`src/model/flow.ts`, no DOM).** The host's `groups` array is still the sequence. `timeline(host, pageGroupCounts)` expands it into flat positions `0..N`: a plain group costs one step; a page group costs `1 + n` steps (the entry step, then one per group of that page, `n` = the page's group count). Everything the player shows is a pure function of the flat position `p`, so Next, Back, jump and a late-joining window agree:

- `stageAt(host, p)` returns the **stage**: `{ kind: "host", step }` where `step` is the number of plain host groups reached, or `{ kind: "page", groupId, name, step }` where `step` is how many of that page's groups are revealed (0 at entry). The stage is the page of the nearest page group at or before `p`; a plain host group after a page group returns the stage to the host (the page fades out, the host fades in at its cumulative step). Step 0 of a flow is the host's own step 0 (its Group 0).
- `transitionBetween(host, a, b)` says whether the stage changed (and between which pages) so the player knows when to crossfade. Moving within a stage never fades; it reveals groups exactly as today.
- Each page keeps no state of its own: re-entering it by Back lands on the step the timeline says, not on remembered state, so repeats of the same page cannot interfere.

**Player.** Each stage is a *layer* in the presentation window: its own `StaticDiagram` (rendered once, never re-rendered, the existing rule), its own props, pinned props, Group 0 and drawing overlay, stacked in one canvas. A stage change cross-fades by animating layer `opacity` (the old one to 0, the new one to 1) over `duration`; only the active layer takes pointer input, and the faded layer is `pointer-events: none` and `aria-hidden`. Layers are created lazily on first use and kept mounted afterwards so Back is instant. Per stage: the saved zoom is the *page's* `Meta.zoom`; pan and zoom are remembered per layer; pen drawings are stored per presentation, layout **and page position** (the session-storage key gains the group id); highlights and animated arrows are keyed by the element keys of the active page, so the control screen holds them per stage. The Group 0 switch applies to the active stage. The narration shows the active step's notes: the page group's own notes at entry, the page's group notes for inner steps.

**Windows and messages.** The control screen stays the source of truth and `step` stays an absolute number, now the flat position. The snapshot gains `pages`: for each page name used, its diagram source, `Meta` and assets, sent the same way the host's own are, so the presentation window needs no file access (to check in Phase 41.2 how images travel today). Page names are loaded once when the control screen opens and again on **Replay from edit**; a presentation window is never asked to read the folder. No new message types are needed beyond `snapshot.pages`; the `group0` and `fxReplay` messages apply to the active stage.

**Setup.**

- *Adding pages.* A **Pages** list (a tab beside Groups and References) shows the library's other presentations. Drag one into the group list to insert a page group at that position, or press *Add page group* on the group list to pick one. A page group is a card in the same draggable list (page icon, page name, a small preview of the page's first frame from its saved thumbnail, no element badges); reordering, deleting, renaming and notes work as for groups, and `GroupSortContext` is reused. Selecting it shows a page editor in place of the element editor: page picker, effect (Fade), duration, notes.
- *Preview.* The setup diagram keeps showing the host diagram; the page group's own step previews the target page in a read-only frame.
- *Reconcile.* A page group is never ungrouped or orphaned. Playback is blocked, with the reason shown in the status bar, when: a page is missing from the library, a page is itself a flow, a page cannot be read, or the host's own elements are still ungrouped (unchanged rule).
- *Host diagram.* The host still needs a diagram of its own (a title or overview works); a flow with no diagram of its own is a later option.

**Control screen.** The Sequence list (collapsed by default) shows a page group as one row with the page icon and, expanded, the page's groups indented and read-only; the current position is highlighted in the flat list. The audience view shows the active stage (the same crossfade). Keyboard Next/Previous move the flat position.

**Not in v1 / open items.** More effects (slide, zoom, dissolve); a page group that starts the new page already revealed; nested flows; per-page effects settings; a flow with no host diagram; showing `Group.label` of a page group during the fade. Each is additive to the format above.

**Tests.** Unit: the timeline and `stageAt` (host only is the identity, page entry, Back inverse of Next at every boundary, repeated page, host group after a page, step 0, clamping), schema (`page` with `elements` rejected, bad names rejected, old files unchanged), reconcile and playback blockers (missing, nested, cycle). E2E: two-page sample, the old page's `opacity` goes to 0 as the new one goes to 1, Back restores the earlier page at its earlier step, the narration follows, drawings and zoom are per page, the setup drag adds a page group, a missing page blocks Present.

**As built in Phases 41.2 and 41.3.** `usePages(meta, withAssets)` reads each used page (`repo.get`, and with `withAssets` its images) and returns a map where an unreadable or missing page is `undefined`; `snapshot.pages` carries `{ presentation, assets }` per page name. The control screen is not ready (Present disabled, and the stepping keys ignored) while pages load or when `flowProblems` is not empty, and it shows the reasons. The edit screen has a *Pages* section in the Groups tab (the library's other presentations, each draggable and with an Add button) instead of a separate tab; a drop inserts before or after a card by the pointer's position. A page group card shows the page icon and `page: <name>`; its editor (`PageGroupEditor`) has the page picker, effect (Fade), seconds and narration. Page groups are never counted as empty groups. The setup canvas still shows the host diagram only, with no preview frame of the page. Playback (41.4) is not built: the player still steps through `meta.groups.length`, so a flow does not yet show its pages.

**As built in Phase 41.4 (the player).** The host step in `stageAt` is an index into `host.groups` (page groups counted), so `visibleKeys` and the effects work on the host unchanged; `useFlow.effectiveAt` resolves a flat position to the presentation to draw (the host or a page), its images and the step inside it, and both screens then work on that one presentation as they always did. *Presentation window:* `useStagedPosition` delays the drawn position across a stage change: the page on screen fades out over half of the page group's seconds, then the position moves and the new page fades in over the other half (a sequential fade, not a cross-fade of two stacked layers, and a page's diagram is rendered again when it comes back rather than kept mounted; both are simpler than the layered design above and can be revisited). A first snapshot goes to its position with no fade. The saved zoom applies on entering a page; drawings are stored per page group. *Control screen:* the audience view switches at once with no fade; highlights, animated arrows and moved nodes are cleared on a stage change; Next/Previous, the step label and the click-effect records use the flat position; narration is the page group's at entry, then the page's groups. A page's own diagram is only checked for ungrouped elements when it is on stage. Not yet: listing a page's groups under its row in the Sequence list; jumping to a position; saving a page's zoom from the control screen refreshes the page list rather than the open view.
