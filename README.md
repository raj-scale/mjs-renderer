# Diagram Player

Present a Mermaid flowchart one group at a time. You group the diagram's elements, put the groups in order, add narration, and then present from a control screen while a second window shows the audience only what has been revealed so far. The audience window is meant to be screen-recorded.

Everything runs locally in the browser. Nothing is sent over the network.

## Requirements

- A recent Node.js (developed and tested on Node 26)
- A Chromium-based browser (Chrome or Edge). Presentations are saved as files in a folder you choose, which needs the File System Access API. Firefox and Safari are not supported.

## Launching the app

Run these from the project folder.

**1. Install dependencies (once)**

```bash
npm install
```

**2. Start the app**

For everyday use, build it once and serve the build:

```bash
npm run build
npm run preview
```

The app is then at <http://localhost:4173>.

For development, with live reload:

```bash
npm run dev
```

The app is then at <http://localhost:5173>.

Leave the terminal running while you use the app. Stop it with `Ctrl+C`. The build prints a warning about chunks larger than 500 kB; that is expected (Mermaid's diagram engines are large) and harmless.

**3. Open it in Chrome or Edge**

Go to the address printed in the terminal. Use the same address every time: the app remembers your library folder per address, so `localhost:4173` and `localhost:5173` each ask for a folder once.

**4. First run**

1. Press **Choose library folder…** and pick (or create) a folder to keep your presentations in. The files inside look grayed out in the chooser; that is normal for a folder picker. Select the folder itself and press Open or Select.
2. Press **New presentation**, give it a name, and you land in the setup screen.
3. Paste a Mermaid flowchart (the files in `samples/` are good to start with), group its elements, and save. Then use **Present** in the library to start.

When you return after restarting the browser, the library shows **Reconnect to folder**. Press it and allow access.

**Troubleshooting**

| Symptom | Fix |
|---|---|
| "This app needs a Chromium-based browser" | Open the address in Chrome or Edge. |
| `Port 4173 is already in use` (or 5173) | Another copy is running. Stop it with `Ctrl+C` in its terminal, or find it with `lsof -i :4173`. The ports are fixed on purpose so the browser's saved folder permission keeps working. |
| The presentation window does not open | Allow pop-ups for the app's address in the browser, then press **Open presentation window** again. |
| The presentation window stays blank | It must be in the same browser (and profile) as the control screen. Press **Reopen presentation window** from the control screen. |
| Presenting is disabled | Every element must be in a group. The control screen lists what is missing and links to the setup screen. |

## Projects

The app opens on a **project**: one folder you choose (or have the app create) that holds everything.

```
<project folder>/
  project.yaml                 title, description, tags and notes for the project (shown on the project home)
  01-Revenue-Leakage/          a section: NN-Name, NN is two digits and unique
    section.md                 title, description, tags and notes for the section
    01-Intro/                  a presentation: NN-Name, unique inside its section
      presentation.json        the order of its slides
      presentation.yaml        title, description, tags and notes for the presentation
      <slide>.png              a thumbnail of the whole diagram, made by the app and redrawn when the slide changes
      overview.mmd + overview.json     a slide (a diagram and its groups, narration and props)
      overview.assets/         the slide's images
    02-Deep-dive/
    01-Intro.story.md          optional: the instructor's story file for a presentation, with the same name as its folder (01-Intro/)
```

On the project page, the tree on the left lists sections and presentations; **+ New section** and **+ New presentation** suggest the next free number, and you can type another (one that is taken is refused, and the folder name is shown before you create it). Open a presentation to see its slides: **drag the handle** to change the order they are presented in, **+ New slide** to add one, **Edit** or **Present** on a row. While presenting, **Previous slide / Next slide** on the presenter screen move through the presentation in that order. Older flat libraries are not imported; they still open from *Open an older flat library*.

## How it works

1. **Library**: create a presentation, or open one. Each presentation is two plain files in the library folder, with the same base name:

   ```
   <library folder>/
     checkout-flow.mmd     the Mermaid source, exactly as pasted
     checkout-flow.json    groups, order, narration, references, reveal style
   ```

   An SVG presentation has the same shape, with the picture in place of the Mermaid text (see *SVG diagrams* below):

   ```
     architecture.svg      the SVG file, exactly as imported
     architecture.json     the same kind of file, with "source": "svg"
   ```

   Any `.mmd` or `.svg` file you drop into the folder shows up as a presentation with no groups yet (a `.mmd` and an `.svg` with the same name are reported and neither opens). To back up or move a presentation, copy the two files. Deleting from the library deletes both files permanently (no trash).

2. **Setup** (Edit):
   - The left side holds two panels, both collapsed by default into a narrow rail with two buttons: **Mermaid source** and **JSON**. Open one at a time; each has a « hide button and a shortcut to the other. **JSON** is a read-only, colour-coded, pretty-printed view of the presentation's `.json` file exactly as Save would write it, so it updates as you edit and says *Includes unsaved changes* until you save (keys, strings, numbers, and true/false each have their own colour; long lines wrap).
   - The **Mermaid source** is on the left, collapsed by default into a narrow rail so the diagram and the group editor get the room: press the rail (or "Show Mermaid source") to open it and « to hide it again. What you type is kept while it is collapsed. The group and ungrouped counts, the playback note, and any error in the source are shown above the diagram, so nothing is hidden when the panel is collapsed; an error offers an *Edit source* button that opens the panel. Paste or type a flowchart there. `# group-1` style annotations are ignored when rendering and kept in the file.
   - **Groups tab**: click nodes, edges, or subgraphs in the diagram (shift/cmd-click to add, drag a box to select several) and press *Create group from selection*. Drag a card by its ⠿ handle to move the group to a new position (keyboard: focus the handle, Space, arrow keys, Space); the order is the order of the reveal, and each group keeps its color. Click a group's card, or any element of a group, to make it the active group: its elements get a lighter shade of the group's color as their background, and no other group is tinted, so you can see exactly what belongs to it. Every element must end up in a group before you can present. Ungrouped elements are shown dashed orange.
   - **Group editor** (under the diagram), laid out in clear parts: a header with the group's colour, "Group N of M", its name as a large editable title, and its actions (the *Show full diagram* switch, *Select elements*, *Add selection*, *Delete*); then three titled sections: **Narration** (the big text box), **Label on the diagram** (the field with a character count, *Show in presentation*, how it is placed, *Reset to auto*, and a warning if it covers something), and **Elements** (a tidy list, each removable). In a narrow window the sections stack and the panel scrolls. Details: select a group by clicking its card or any of its elements, and it opens in a large panel with its name, a big narration box, its elements, and buttons to select them, add the current selection, or delete the group, and a **Show full diagram** checkbox. Cards in the list show a mark for groups that have narration, and warnings for missing elements or ordering problems.
   - **Name and label**: both are optional. The *name* is how the group appears in the list (empty shows "Group N"). The *label* is one line of text (up to 60 characters) shown on the diagram next to the group while it is the active group: bold, larger than the diagram's own text, in the group's color, with no box. It appears on the presentation window and the control screen's audience view, and here in the editor. Only one label is ever shown; it goes when another group becomes active. Under the label field: **Show in presentation** switches it off for the presentation (it stays, dimmed, in the editor); it is placed automatically in the nearest free space where it covers no node, edge, edge label, or subgraph border or title (or just outside the diagram if there is no room), and you can **drag it in the editor's diagram** (or focus it and use the arrow keys) to place it yourself; it then keeps that place relative to its group. **Reset to auto** undoes that. If a label you placed covers part of the diagram, the editor warns you, but your placement is kept. It grows and shrinks with zoom.
   - **Build-up**: selecting a group shows the diagram up to that group's step, just as the audience will see it, with later groups hidden. The **Show full diagram** checkbox in the editor switches between that build-up (unchecked) and the whole diagram (checked), which you need when picking elements that are not grouped yet. Creating a group keeps the full diagram. Prev and Next at the top of the Groups tab step through the build-up, and **Reveal style** (animated or instant) is the default for playback.
   - **Empty groups**: *New empty group…* (next to *Create group from selection*) asks for a name and creates a group with no elements, ready to fill later with *Add selection*. An empty group's card has a **×** to delete it, and *Delete empty groups (N)* removes all of them.
   - **Ungrouped elements** are drawn with an amber dashed outline in the diagram (they are hidden while a step preview is on; tick *Show full diagram* to see them).
   - **Resizing and zooming**: drag the grip between the diagram and the group editor to give either more room (arrow keys on it work too; double-click or Home resets; the height is remembered). The diagram has **− 100% +** buttons in its corner, and Ctrl/Cmd + wheel zooms it (25% to 400%; the percentage resets to fit).
   - **Present ▶** (header): opens the control screen and the presentation window in one click. It is disabled until there are groups and every element is in one (hover it to see why). If you have unsaved changes it asks first, because the control screen shows what is saved on disk: **Save and present**, **Discard changes and present** (the unsaved edits are lost), or **Cancel**. If the presentation window is already open it is brought forward, not reloaded.
   - **References tab**: external links shown to the presenter, never on the diagram.
   - If you edit the source so that a group points at something that no longer exists, that group is highlighted and you can **Remap** each missing element to an ungrouped one.
   - Keyboard: Tab to a diagram element, Enter selects it, Space adds or removes it from the selection. A selected element is outlined in solid blue (over its group color or the dashed ungrouped marker) with a soft glow.

3. **Present** (from the library, or the **Present ▶** button in the editor's header):
   - Press *Open presentation window* and drag that window to your second monitor. The window is chrome-free. Press **F** or double-click in it for fullscreen. The *Send to other display* button tries to move it for you (needs a permission prompt).
   - Step with the buttons or the keyboard: **→ / Space / PageDown** next, **← / PageUp** previous. **→ and ←** also work when the presentation window has the focus.
   - The **Layout** menu on the control screen flips the diagram between vertical (top to bottom) and horizontal (left to right), on the control screen and in the presentation window, without changing your groups or your place. It lasts for the session; your source and saved presentation are untouched.
- **Drawing:** the control screen has a Drawing section. Choose the **Pen** (key `P`), then drag in the presentation window to draw in the color and point width you picked (six colors plus a custom one, 1 to 40 pt). The **Eraser** (`E`) removes any stroke you drag over. **Hand** (`H`, or Escape) goes back to panning. Hold **Alt** while dragging to pan with the pen on. **Clear all drawings** removes everything after a confirmation. Drawings stay on the diagram as you zoom, pan and step, survive a reload of the presentation window, and are not saved in your presentation files; closing the presentation window ends them. They appear only in the presentation window, so they are what you record.
- The **narration window** on the control screen floats: drag its title bar to move it anywhere (or focus the title bar and use the arrow keys), drag its corner to resize it, and press ⤺ to put it back in the side panel. It remembers where you left it. **End presentation** (top right) closes the presentation window for you and returns to the library, after asking.
- The control screen's header is grouped into zones: the presentation (back link, name, *Edit*), display settings (*Reveal style* and *Layout*, as labelled dropdowns), the presentation window (a status pill: grey for none, green with a dot when open, amber when closed, plus *Send to other display* and the main *Open / Focus / Reopen presentation window* button), and *End presentation* set apart at the end. On a narrower screen the zones wrap onto a second row.
- The control screen shows what the audience sees, with the narration for the current step beside it, large, appearing the moment a group is revealed. The full diagram is hidden to keep the screen clear: press the expand icon next to "Audience sees" to blow it up, and Escape or Close to put it away. It also shows the sequence and your reference links.
- **Audience view mirrors the presentation window.** While the presentation window is open, the control screen's audience view is drawn at the same zoom and position. Spin the mouse wheel over it to zoom the presentation window around the pointer (no scrolling; hold Shift to scroll), drag it to pan, or press `+` / `-` / `0` on the control screen. The presentation window's own wheel zoom also pulls the point under the pointer toward the middle when zooming in.
- **Highlight and animate:** click an element in the control screen's audience view for a menu. *Highlight* gives it an amber shadow on both screens; *Remove highlight* takes it off. For an arrow, *Animate ▸* offers **Dots** (dots flow along the arrow toward its head) or **Dashed** (the arrow becomes running dashes), and *Stop animation* ends it. The *Highlighted* and *Animated arrows* lists in the side panel remove each one individually. In the *Emphasis* section, **Auto highlight** and **Arrow animation** do this for each new group automatically and remove the previous group's when the next appears (marks you made by hand stay). On a slide made from a template the same menu works on its props (text, shapes, pictures, lines), and the two switches mark the newest group's props. None of this is saved.
- **Transparent background:** the *Transparent background* switch in the Emphasis section makes the presentation window's background, and the slide's own backdrop, transparent, for a screen capture or a browser source that keys out transparency. A browser window itself cannot be see-through, so on screen it shows the window's default colour. The choice is remembered.
- **Move elements:** drag a node in the control screen's audience view to reposition it; arrows and their labels follow, and the presentation window shows the same. Dragging empty space pans. *Reset positions* puts everything back, and *Save positions* keeps the arrangement in the presentation's JSON for the layout you are in (*Clear saved positions* removes it). Another layout starts with nothing moved.
   - The diagram is centred in the presentation window (a diagram bigger than the window starts with its middle in view). The control screen's **Audience view** shows the presentation window's current zoom between the − and + buttons. **Save zoom** stores that zoom in the presentation's `.json` (field `zoom`, 25% to 400%), and the next time the presentation window opens for that presentation, from the library, the editor, or the control screen, it starts at that zoom, centered. A zoom you set afterwards only lasts for the session; the saved one stays until you save again. **Reset view** (and the `0` key) return to the saved zoom, or to 100% when none is saved, and **Clear** removes the saved zoom. In the presentation window, drag with the mouse to pan, spin the mouse wheel (or pinch) or press `+` / `-` to zoom (hold Shift while scrolling to scroll the page instead), and `0` to reset the view (back to the centred view). The control screen has Zoom in, Zoom out, and Reset view buttons for the same. Scrollbars are hidden so recordings stay clean. When a new group is revealed outside the visible part of the window, the view shifts to it by itself (as an eased glide of about half a second; the reveal style only changes how elements fade in); grabbing the window with the mouse stops the shift. Close or reload the presentation window at any time. Reopening it resumes at the current step.
   - Record the presentation window with OBS, QuickTime, or similar.

## SVG diagrams

Besides Mermaid flowcharts you can present any diagram saved as a standard `.svg` (from Excalidraw, draw.io, Figma, Inkscape, or written by hand). Choose **New presentation**, pick **SVG file**, and either choose the file or paste its text. Then group, narrate and present exactly as with a flowchart.

- **What you can click.** The importer works from the file's structure: a group (`<g>`) is one element; a group made of several groups that have ids is split into its parts (a layer and the boxes inside it); a bundle of connectors becomes one element per connector; a full-size background rectangle is left alone. A box and its label that the file draws separately are two elements: select both (drag a box around them, or shift-click) and put them in one group. Keys are the element's id when the file has a unique one, otherwise its position in the file, so ids you set in your drawing tool make the presentation more robust.
- **Selection.** In an SVG a selected element is boxed in blue above the diagram, measured on what actually shows (a shape cropped by a `clip-path`, as in Cairo and Illustrator exports, is boxed as cropped). A background that is a gradient or other full-canvas shape is left alone like a plain background rectangle. Files from stock sites often turn text into outlines and cut every piece out with a clip, so they have hundreds or thousands of tiny elements: drag a box around a region to select the pieces inside it.
- **Ungrouped elements.** The status bar shows how many elements are not in a group. **Select** next to the count selects all of them, so you can add them to a group in one move. In an SVG each ungrouped element also gets a dashed amber box above the diagram; untick **Highlight** to hide the boxes (the setting is not remembered). Mermaid diagrams keep their dashed amber outline.
- **Dragging a selection.** Press on the border of a selected element's blue box and drag it onto a group card to move it there, the same as dragging the element itself. If the element is part of a multi-selection, all of them move.
- **Select inside and Draft groups.** For an SVG, **Select inside** adds everything that lies within the selected shapes (a box's label, nested shapes, arrows drawn inside it). **Draft groups from ungrouped** makes one group per top-level shape in reading order (top to bottom, then left to right), each holding what is inside it; an arrow joins the later of the two shapes it most likely connects, and ids like `step-1` or `group-2` lead groups in number order. Drafts are only a starting point: rename, reorder and fix them. Tick **Create draft groups when importing** in the New presentation dialog to do it automatically on import (off by default). A file with 1,193 pieces becomes about 34 groups instead of 1,193.
- **Replace diagram.** After editing the drawing in your tool, use **Replace diagram…** in the setup header and choose the re-exported SVG. Groups follow their elements: by id when the file has ids, otherwise by text, shape and position (an element that moved a little keeps its group). The dialog first shows how many matched, how many were not found (they show as missing in their group, to fix by hand) and how many are new (ungrouped), and nothing changes until you press Apply. A renamed label counts as not found, since its text is what identifies it. Save writes the new SVG next to the unchanged groups file.
- **Always visible.** Select elements (a title, say) and press *Add selection to Group 0* (the always-visible group, shown at the top of the Groups tab). They show from step 0, are in no group, and do not block playback.
- **Pinned props.** A text or image can be pinned to a screen corner (Props tab, *Pin to screen*). It stays in that corner of the window at every step, whatever the pan and zoom, and scales with the window's width. Pinned props are listed in the Group 0 panel.
- **Switching Group 0 off.** On the control screen, *Show Group 0 (always visible)* (above Emphasis) hides the always-visible elements and the pinned props in both windows until you switch it on again. It is not saved with the presentation.
- **Safety.** An SVG is treated as untrusted. Scripts, event handlers, animation, `foreignObject` (HTML text) and anything that points at a file outside the SVG are removed, and the diagram's own style rules apply only inside the diagram. A list above the diagram says what was removed. draw.io labels that exist only as HTML are lost; export with HTML labels off, or keep the plain-text fallback it writes.
- **Arrows.** A connector drawn as strokes only (a line, a polyline, a path with no fill, or an arrow made of a shaft and head strokes) is treated as an arrow: click it on the control screen for *Animate ▸* (dots or dashes run along its shaft; the arrowhead stays still), and the **Arrow animation** switch animates each new group's arrows. The outline of a box with no fill is not an arrow.
- **Not available for SVG:** the Layout flip and dragging nodes (they need Mermaid's structure). Everything else (labels, pen, zoom, highlight, saved zoom, arrow animation) works.
- Sample SVG presentations are in `samples/svg/` (with a deliberately unsafe `hostile.svg` for testing the cleaning; never open that file directly in a browser tab).

## Props and effects

A presentation can carry **props** (text and images laid over the diagram) and **effects** (what happens when a step is reached). You build them in the setup screen; the `effects-demo` sample (`samples/effects-demo.json` with its `effects-demo.assets` folder) shows all of it, and the file format is below.

**Drawings and Reveal style.** A prop can also be a hand drawing: strokes (colour, width, points) in a box of the diagram, saved in the JSON as `"kind": "drawing"`. To make one, open the **Props** tab and press **Draw**: a toolbar appears over the diagram (pen colour, width, **Undo**, **Clear**, **Done**); press and drag to draw, then **Done** (or Enter or Escape). The drawing becomes one prop in the group you are editing; drag it to move it, drag a corner to resize it, or select it and press **Add strokes** to draw more.

How a prop appears is its **Reveal style**, set in the Props tab when the prop is selected: *Appears with its group* (the default), *Fade in*, *Pop up*, *Type out* (text) or *Pen drawing* (drawings). Pen drawing draws the strokes one after another over the time you set, each in proportion to its length, with a small pen following the line (untick *show pen* for none). Under the style you can set whether it starts with or after the group, a delay, how long it takes (for the pen a **speed slider** from slow to fast instead: the time is the length of the line over the speed, shown as "about N s", so a bigger drawing or more strokes take longer at the same speed), and *wait for a click* (a button for it appears in the control screen's effects strip). **Preview** plays it. The same forms are in the group editor, under **How props appear**, one for each prop of the selected group, so the style can be changed from the Groups side too. A new drawing starts with Pen drawing. The reveal belongs to the prop, so it moves with the prop when you put it in another group. In `<name>.json` it is `"reveal": { "style": "pen", ... }` on the prop; the `pen-demo` sample shows it, and `drawing-demo` (a test bench; each step's narration says what to check; its Build step also has a **handwritten text** prop, "Built by hand!", which is typed text written out as pen strokes: **Add handwriting** in the Props tab) still uses effect entries (`"type": "draw"`), which keep working: the form shows such an effect as the prop's style and replaces it when you change it. The Effects list is for fading diagram elements and props in and out.

A prop with no group is always on screen (its reveal style is not used) and is listed under **Props with no group** in the Groups tab: drag it onto a group or a prop group to show it with that step, or drop a prop back on that list to take it out of its group. You can also drag a prop from the Props list onto the drop targets under it, or drag a prop off the canvas onto a group card. The **Shows with** select in the Props tab does the same without a drag.

**Timing in the tree.** In the presentation a subgroup starts together with its group, or after the effects before it have finished, plus its own delay; an effect's own timing and delay come on top. The control screen's effects strip shows the same tree for the current step: each subgroup with its number, its props as small previews and its effects as chips, with a button for each effect that waits for a click.

**Waiting for a click.** An effect normally runs by itself when its group appears. Tick **wait for a click** on an effect and it stays pending instead: the control screen's effects strip shows a button for it, and pressing it plays the effect (on the presentation window too). Going back to a step shows the clicks you already made. In `effects.json` this is `"trigger": "click"`; leave it out for the automatic default.

**The group tree.** A group can hold subgroups, up to four numbers deep (`1`, `1.2`, `1.2.1`, `1.2.1.1`). There are two kinds, and they look different: an **element group** is a flat row with a square marker in the group's colour and holds diagram elements; a **prop group** is a rounded violet card with a dashed border and a bolt, shows a strip of small previews of its props (an image's thumbnail, a boxed T with a text's first words) and tags for the effects it carries (what it does, to what, `after`, delay), and holds props and effects. Every row has a number, and the same number is on the canvas: an element's badge is a pill in its group's colour, a prop's a violet rounded square. Inside a group the items are numbered elements first, then props, then subgroups.

- Select a group in the list, then use **＋ Subgroup** or **＋ Prop group** under *Subgroups* in the editor. For a subgroup you can rename it, choose whether it starts with its parent or after the ones before it, add a delay, move it up or down, or delete it (what it held moves up).
- Drag a row onto another row to move it there: an element into a group or element group, a prop into a prop group, a subgroup under another. You can also drag an element from the canvas onto a row. An element is never in two places; a prop group refuses elements and an element group refuses props.
- A prop that belongs to a group or prop group appears when that group's step is reached. A prop that belongs to nothing is always visible. A new prop belongs to the group or prop group being edited.
- Select something on the canvas, or a prop, and every row that owns it is outlined, and every row with an effect that refers to it is outlined dashed; the way to it opens by itself. Select a row and its elements (or, for a prop group, its props in violet) are marked on the canvas.
- Arrow keys move through the tree, left and right close and open a row, Enter chooses. Which rows are closed is remembered for the presentation. A subgroup does not add a step: the presenter still presses Next once per group.
- The `group-tree-demo` sample shows a tree; its notes say each item's number.

**In the setup screen**
1. **Props tab → Add text** puts a text on the diagram; **Add image…** picks image files, or drop image files straight onto the diagram. Images are copied into the presentation's `.assets` folder as soon as they are added.
2. Drag a prop to move it (it snaps to the diagram's edges and centre lines; hold Alt to turn that off), drag a corner of the selected one to resize it, use the arrow keys (Shift for bigger steps) to nudge it, Delete to remove it. Text, size, colour and exact numbers are fields in the Props tab; double-click a text on the diagram to jump to its text field.
3. Select a group, and in the **Effects** section under its details choose **Type out**, **Pop up**, **Fade in** or **Fade out** to add an effect for the selected prop (for fade in and out you can also select a diagram element and use *Use selected element*). Set when it starts (with the group or after its own fade), the delay and how long it takes; reorder with ↑ ↓.
4. **▶ Play effects** shows that group's step and plays its effects. Stepping the step preview forward by one plays them too. A prop that is not on screen yet at the previewed step is drawn faint so you can still place it.
5. On the control screen a strip lists the step's effects, with **Replay effects** and **Skip animation**; both windows follow.


```json
"props": [
  { "id": "caption", "kind": "text", "text": "Hello", "x": 230, "y": 30, "fontSize": 18, "color": "#1d4ed8", "bold": true },
  { "id": "badge", "kind": "image", "asset": "badge.png", "alt": "A badge", "x": 240, "y": 100, "w": 60, "h": 60 }
],
"groups": [
  { "id": "g2", "name": "The work", "notes": "", "elements": ["n:B"],
    "effects": [
      { "id": "e1", "type": "type", "target": "caption", "timing": "after", "delay": 0, "duration": 1.2 },
      { "id": "e2", "type": "pop", "target": "badge", "timing": "after", "delay": 0.4, "duration": 0.6 }
    ] }
]
```

- **Props.** Positions are in the diagram's own units (the diagram's `viewBox`), so a prop follows pan and zoom. A prop outside the diagram makes the canvas grow to hold it. A prop with no effect that makes it appear is on screen from the start. Text is plain text (a newline starts a new line). Images are png, jpeg, gif or webp files, up to 8 MB, kept in a folder named `<name>.assets` next to the presentation; the name must not contain a folder, and the file's real content must match its extension. Deleting a presentation deletes that folder.
- **Effects** belong to a group and run when its step is reached. Types: `type` (a text prop is typed out), `pop` (a prop scales up and fades in), `show` (fades in a prop, or brings back a diagram element that was hidden), `hide` (fades out a prop or a diagram element). `target` is a prop id, or a diagram element key such as `n:A` to act on the diagram itself. `timing` is `with` (as the group appears) or `after` (when the group's own fade has finished); `delay` and `duration` are seconds.
- **Going back and jumping.** What is on screen at a step depends only on the step: going back, jumping, and opening or reloading the presentation window all show the right state at once. Animations play only when moving forward one step, never in instant mode, and never when the system asks for reduced motion.
- **Problems** are warnings on the control screen and never block playback: an effect that points at a prop or element that does not exist, `type` on an image, or an image missing from the assets folder.

## Multi-page flows

A presentation can show other presentations as pages. In the setup screen, open **Pages** below the group list and drag a presentation into the sequence (or press its Add button), or tick pages in the *New presentation* dialog. A page group has no elements of its own: it names a page, a fade effect and a fade time (0.1 to 3 seconds, ignored in Instant mode).

When you reach a page group the current page fades out and the page fades in empty. Each Next then reveals that page's own groups. Previous is the exact reverse. A page can appear more than once. A page that is missing, that itself contains pages, or that is the presentation itself, blocks playback and the setup screen says which. Try `samples/revenue-leakage-story`, which needs the two revenue-leakage samples beside it.

## Recording without the address bar

The presentation window is a browser popup, and Chrome always shows a small address bar (with `localhost:…`) on popups. A web page cannot hide it; that is a browser security rule. What removes it is fullscreen:

1. In the presentation window, press the blue **Go fullscreen to hide the address bar** button at the top (or press `F`, or double-click with the Hand chosen). The button only exists while the window is not fullscreen, so it is never in a fullscreen recording.
2. On a Mac the window moves into its own Space on that monitor, and Chrome shows a short "Press Esc to exit full screen" notice. **Wait a few seconds for it to disappear before you start recording.**
3. Start recording. Press `Esc` or `F` to leave fullscreen.

Fullscreen has to be started from inside that window, because browsers only allow it from a click or key press there; the control screen cannot do it for you. The window asks every time it is opened. The **×** next to the button hides the hint for that window.

Alternatives, if you would rather not use fullscreen:

- **Crop the capture.** In OBS use *Window Capture* and add a *Crop/Pad* filter that removes the top edge, or capture a *Display* region that starts below the address bar.
- **A window with no address bar (Chrome app mode).** This opens the presentation page as a bare app window; the control screen then finds it through the same browser profile. It has not been tried by the author, so treat it as a starting point:

  ```bash
  open -na "Google Chrome" --args --app="http://localhost:4173/#/present"
  ```

  Open the control screen in your normal Chrome window first, then run this; the new window shows "Waiting for the control screen…" and fills in as soon as the control screen is open, because it asks for the current step.

## Limits

- Mermaid: flowcharts only for now; other Mermaid diagram types are rejected with a message. SVG: any standard SVG up to 5 MB, but elements are found from its structure only (no automatic gluing of labels to boxes yet).
- One presentation session at a time: two control screens open together would fight over the presentation window.
- Mermaid is configured with `securityLevel: "strict"` (no click handlers or HTML in labels) and a limit of 2000 edges.
- The presentation window and control screen must be in the same browser profile (they talk over `BroadcastChannel`).

## Development

Unit tests (Vitest, jsdom), end-to-end tests (Playwright, starts the dev server itself), type check, production build (type-checks, then writes `dist/`), and serving the build on port 4173:

```bash
npm test
npm run test:e2e
npm run typecheck
npm run build
npm run preview
```

First run of the end-to-end tests needs the browser: `npx playwright install chromium`.

The native folder picker cannot be driven by a test, so the e2e tests replace it with a browser-private (OPFS) directory. Everything after the picker is the real code path.

### Upgrading Mermaid

Mermaid is pinned to an exact version because the app depends on parts of its SVG output and internal diagram database that are not a documented API (node ids, `data-id` on edges, edge labels, cluster ids, `db.getEdges()`, `db.getSubGraphs()`). To upgrade:

1. Change the version in `package.json` (keep it exact, no `^`) and `npm install`.
2. `npm run gen:fixture` re-renders `tests/fixtures/*.mmd` with the new version in a real browser and stamps `tests/fixtures/MERMAID_VERSION`. A test fails until you do this.
3. `npm test` and `npm run test:e2e`. If `tests/elements.test.ts` fails, the element identification in `src/diagram/elements.ts` needs updating before anything else.

### Where things are

- `samples/`: example flowcharts to try the app with (see `samples/README.md`).
- `USER_STORIES.md`: requirements. `DESIGN.md`: technical design. `TODOS.md`: rollout plan and status. `Thoughts.md`: the original brief.
- `CLAUDE.md`: architecture notes for working in this repo.


### Transition out: shrink to a thumbnail

A page can go out in two ways: fade away (the default) or **shrink to a thumbnail**. Set it on the page being left: *Transition out* in a page group's editor, or, for the presentation that holds the page groups, in the ribbon's Animations tab. Choose the corner and the size. When the flow moves on to the next page, the page that was on screen shrinks into that corner, showing everything it had revealed. During the presentation, click the thumbnail in the presentation window, or press **Bring it up** in the control screen's **Previous page** panel, to see that page large again; click again to put it back. The audience view on the control screen shows the thumbnail too. The panel's slider resizes the thumbnail. Going back to the host removes it. In `<name>.json`: `"page": { "name": "...", "effect": "fade", "out": { "effect": "thumbnail", "corner": "tr", "size": 0.25 } }` on a page group, and `"transitionOut": { ... }` for the host.

### Transition out: fly to the next page

The third way a page can go out is **Fly to the next page**: the camera pulls back from the page on screen and flies to the next one, so the audience sees the two side by side for a moment before the new page fills the window. Choose it in the same *Transition out* menu. A fly takes 1.2 seconds unless you set *Seconds* on the page group the flight goes to (0.1 to 3). Going back flies the other way. It is skipped, with a plain fade, when the reveal style is Instant, when the system asks for reduced motion, and when you press Next again before it has finished. The control screen's audience view changes page without the flight. A flight is a picture of the window, so pen strokes and pinned props travel with their page, and it takes no input while it flies.

### The flow map

With a flow open on the control screen, the **Flow** section has a **Show the map** button (or press **M**, in either window). The presentation window then pulls back and shows every stage of the flow side by side: each stage is a page with its number and name, the one you are on is outlined in blue, and under each it says how it goes out ("Next: fades 0.6s", "flies", "shrinks to a thumbnail"). Pages after the current one are shown as they end, so they show everything. The map takes no clicks in the presentation window; use the Flow section on the control screen: click a stage's name, or any group in it, to go there and close the map. **Esc** or the button closes it, and the window dives back into the stage you are on. Next and Previous still work with the map open and move the outline. There is no map for a presentation without page groups.

### Glow

In the Flow section, tick **Glow** to add two effects: glowing lines with a small pulse travelling along them between the stages on the map (the line leaving the stage you are on is blue and brighter), and a ring that spreads from the middle of the window when you arrive at a page by a fly or by a jump from the map. It is off by default and remembered. The first time it is used, the presentation window loads a 3D library (about 140 KB), which the rest of the app never loads. Without WebGL, or with reduced motion on, the map works as before: no ring, and the pulses stand still.


### Depth view

In **Display settings**, set **View** to **Depth (3D layers)**. The presentation window then draws the diagram as a stack of layers, one per group (Group 0 is the back layer), and each step flies the camera to the newest group. Layers away from the focus are blurred, so the newest group is sharp and older ones recede. It is drawn with Three.js, loaded the first time you choose it, and it needs WebGL; without WebGL the normal flat diagram stays. Props are drawn on a plane in front of the newest layer (an effect animation shows its end state), the pen draws through the camera onto that plane (strokes are kept when you switch back to Flat), and zoom (the `+` and `-` keys, or the wheel) moves the camera nearer or farther. Tick **Packets** (it appears beside View) to send small dots along the connectors toward their arrowheads: more, faster and bright blue on the newest group's connectors, grey on the older ones. Pinned props stay in their corners of the window. Group labels are not drawn in the depth view yet, and a fly or the map shows the flat page while they run. Because the layers sit at different depths, arrows and boxes from different groups can drift slightly out of line when the camera is off to the side; that is the parallax, and it is why the layers are kept close together.

#### Traffic that means something

With **Packets** on, the dots can stand for real traffic. Add a `traffic` object to the presentation's `.json`, keyed by element:

```json
"traffic": {
  "e:L_Shoppers_GW_0": { "load": 2, "speed": 1.3 },
  "e:L_Orders_DB_0": { "load": 1.5 },
  "n:DB": { "service": 3, "limit": 14 },
  "e:L_Orders_Pay_0": { "errors": 0.35 },
  "e:L_Pay_Bank_0": { "speed": 0.3 }
}
```

- On a connector (`e:`): `load` is how many packets (1 is the usual), `speed` how fast (a low number is a slow link), and `errors` the share of packets (0 to 1) that fail on the way.
- On a node (`n:`): `service` is how many packets a second it can take, and `limit` how long the pile may get (default 24). When more arrive than it can serve, the extra ones wait in a pile in front of it; when the pile is full, the next ones are dropped.
- Colours: blue is moving, amber is waiting, red is failed. A legend shows this at the bottom left. With these settings every connector keeps its load, so a pile does not change when the presentation moves on.

`samples/request-traffic` shows it: a database that cannot keep up, a payment call that fails one time in three, and a slow link out. There is no editor for `traffic` yet; edit the JSON.

## Shared images

The Images screen (the "Images" link on the project screen) holds a folder of common images, mostly icons, that any project can use. Connect it once per project and browser: the project's `project.yaml` records its name as `images:`, and the browser keeps the permission.

```
<image folder>/
  images.yaml          description, tags for every image, and a description of each sub-folder
  icons/
    images.yaml        the description and tags of the images in icons/ only
    database.svg  server.svg  ...
```

In a slide, **Insert > Shared image** picks one (search by name, tag or description). The slide keeps its own copy in its assets folder, so it plays the same wherever the project is opened; an SVG is converted to a PNG. `samples/images` is an example, and the sample project's own folder, `samples/project/images`, holds a `light-background-icons` sub-folder of 23 outline icons that read well on white and other light slides. It also holds the pictures from an AI-topics icon deck, sorted into general icons, status icons, model chips, company logos, tech logos, diagram parts and screenshots, each described and tagged. Connect either folder from the project screen.

## Templates

A template is a ready-made layout kept in the project's `templates/` folder, one subfolder per template, named for what it is for (`templates/timeline-infographic/`). The subfolder holds `template.yaml` (title, type, description, when-to-use suggestions, tags, the canvas size and background colour, the elements, an optional picture behind them, and optional steps) `thumbnail.png` (a picture of the template, kept up to date by the app and shown on the Templates screen and when choosing a template for a new slide) and the images the template uses.

**New slide > From a template** makes a slide that starts as that layout. Every element is then an ordinary prop in the editor: reword the text, delete the boxes you do not need, drag or resize the rest. Elements in a template step appear together when the presenter moves on; the rest are there from the start.

The **Templates** screen lists them with previews and edits them: click an element and drag it, add text, boxes, circles, lines and images, change colours, fonts and wrapping, set the drawing order, group elements into steps, and turn the background off (transparent) so the slide shows what is behind it. `samples/project/templates/timeline-infographic` (icons, five cards) , `numbered-timeline` (numbered circles, ten cards each 40% of the width) , `key-highlights` (a clean slide of four colour-coded cards and a takeaway bar) and `isometric-stack` (eight raised platforms with icons and labels) are examples, as are eight deck templates in a shared blue and navy look: `section-opener`, `key-statement`, `summary-checklist`, `objective-lab`, `advantages-challenges`, `hub-and-spokes`, `sequential-flow`, `fan-out-parallel`, the 1920x1080 dark `ED-lesson-opener` (a course title card), the matching `ED-big-statement` `ED-big-stat` (a number with a bar chart and target line) `ED-process-loop` (four step cards with a return path) `ED-before-after` (a coral and a lime panel side by side) `ED-code-terminal` (a code window with highlighted lines and notes) `ED-key-takeaways` (a three-point recap) and `ED-version-compare` (three versions of a text side by side, each with a score and a gain chip, new lines lime with a plus, removed lines coral with a minus, and a takeaway strip) and `ED-annotated-text` (five colour-coded text blocks, each with a tag and two lines, and a connector to a note on the right saying what the part is for) and `ED-pitfall-alert` (a caution slide: the mistake, why it happens and the fix as three cards joined by chevrons, with a red flag strip) and `ED-data-table` (five records with status pills and score bars, one outlined row and one outlined cell with numbered markers, and a What to notice card) and `ED-pipeline` (a wide 2576x540 chain of an input pill, five step cards and an output pill, each arrow with a chip naming the handoff, two phase brackets and a description under each step) and `ED-roadmap` (a six-stage "you are here" progress map with a detail card; move the checks, the ring, the tag and the progress bar to change the stage) and `ED-many-to-one` (four source cards with curved connectors into a lime hub card with chips, an arrow with a "builds" chip to an output card, and a caption) and `ED-metric-card` (one metric: name, definition, formula card, a 50-dot worked example with the result, and a poor/fair/good scale with a marker) and `ED-lesson-outro` (a closing message with an Up next card; `04-Lesson-Openers` has a sample of each, and `05-Measure-Before-You-Tune` is a whole eight-slide lesson built from them) and `quiz-statements` (a question with lettered options and a final step that checks the correct ones; `03-Embeddings-Quiz` shows a pick-two and a true/false slide). `samples/project/02-Deep-Dives/01-Multi-Agent` has one slide for each with placeholder text, and `02-Intro-To-Multi-Agent` is a short talk built from them with real content. **EDv2 (style v6).** `samples/project/templates/EDv2/` holds the `ED2-` templates: the EDv1 set restyled to the EDD v6 spec (deep navy `#0A0F1F` with a fine grid and two soft glows baked into each template's background picture, amber `#FFB547` for the current focus, mint `#3DDC97` for correct, approved or output things, rose for failure, a serif headline, mono eyebrows and tags, tighter corners and solid cards), plus `ED2-section-divider`. Flow templates (`ED2-pipeline`, `ED2-roadmap`, `ED2-many-to-one`, `ED2-process-loop`) carry icon badges, which are small PNG images in the template's folder, and the opener, divider and outro use a light-wash picture. A text element can say `font: serif` or `font: mono` (absent is sans); the extensible ones keep working, with each badge part of the unit that is copied. Slides still show the sans/serif/mono stacks, so Fraunces is used when it is installed and Georgia otherwise. Not done: letter-spacing and outlined text have no template field, so the big section number is a dim solid number rather than an outline. **EDv3 (animated templates).** `samples/project/templates/EDv3/` holds `ED3-metric-gauge`, `ED3-lesson-opener`, `ED3-layered-architecture` and `ED3-pipeline-flow`. A template group can carry a `motion:` block that says what moves in that step: `reveal`, `focus`, `count` (a number or label changes), `travel` (packets run along a path), `pulse`, `draw`, `reset`; it becomes ordinary group effects (`move`, `dim`, `undim`, `settext`, `recolor`, `pulse`, `travel`), so back, jump and reload show the right state. A template with motion shows an **Animated** tag in the Templates screen and the New slide picker. Its thumbnail shows the end state, which equals the still version. Limits: no zoom or depth change, a linear marker instead of a rotating needle, no outlined text, packets only run in animated mode. **Template groups.** A folder inside `templates/` that has no `template.yaml` but has template folders in it is a group: its templates are listed as `group/name` with the group shown on the card. The shipped `ED-` templates are in the group `EDv1` (`samples/project/templates/EDv1/`). A slide made from one remembers `EDv1/ED-roadmap`; slides that remember a bare name such as `ED-roadmap` still find it inside a group. **Extensible templates.** Some layouts can grow: a roadmap can get a 7th and 8th stage, a pipeline another step, a table another row. Such a template has an `extend:` part in `template.yaml` that says what can be added; the Templates screen and the New slide picker mark it **Extensible** (the card says what can be added and how many more), and the template editor's **Extensions** section shows and edits the text. A slide made from it remembers the template, and its Home ribbon has an **Add a stage** (or step, row, point...) button. One click copies the last part, makes room (the parts move closer together, or the canvas gets longer) and adds the new part as a step of its own right after the step that held the part it copies, so it joins the animation flow by itself; the copy says placeholder text and numbers itself (`05` becomes `06`). Each entry of `extend:` has `label`, `unit` (the element names of the last part), `axis` (`x` or `y`), `pitch` (the distance between parts), `count` and `max`, and either `layout: fit` (with `span`: where the first and last part sit; `family`: everything on that grid; `squeeze`: what also gets narrower) or `layout: grow` (`move`: what shifts along; `stretch`: panels and lines that get longer), plus `text`, `renumber`, `step_name` and `step_notes`. Extensible in the sample project: `ED-roadmap`, `ED-pipeline` (grows the canvas), `ED-many-to-one` (a fifth source; the canvas and hub grow), `ED-data-table`, `ED-big-stat`, `ED-key-takeaways`, `advantages-challenges`, `fan-out-parallel`, `key-highlights`, `quiz-statements`, `section-opener` and `summary-checklist`. Layouts that zigzag or sit in a fixed circle or box (`numbered-timeline`, `timeline-infographic`, `hub-and-spokes`, `isometric-stack`, `triangle-trade-offs`), cards that fill the slide (`ED-process-loop`, `ED-version-compare`, `ED-pitfall-alert`, `ED-annotated-text`, `ED-before-after`, `ED-code-terminal`, `sequential-flow`) and single messages (`ED-lesson-opener`, `ED-big-statement`, `ED-lesson-outro`, `key-statement`, `objective-lab`) are not. Slides made before this feature do not know their template and have no button.

When you make a slide from a template, a search box finds templates by type, tag, title, description or when-to-use text.

## Diagram kit

For a process or pipeline slide in the look of the templates (icon badges, small labels, a serif headline, curved and dashed connectors), the AI builds from the project's **diagram kit** instead of Mermaid: it writes a short spec and `dp new-diagram-slide` draws the SVG slide, with steps that reveal it piece by piece. When the AI needs an icon, colour or edge style the kit lacks, it files a suggestion instead of improvising. Open **Diagram kit** in the project screen's top bar to see each suggestion drawn as the kit would draw it, then **Accept** (it joins the project's `diagram-kit/` folder and the next slide can use it) or **Decline** (add a note; the AI sees it and does not ask again). `node skills/tools/dp.mjs kit samples/project` prints the kit; `kit-init` copies the defaults into a project so you can edit the colours and sizes in `diagram-kit/kit.json`. See `DESIGN.md` section 36 and `skills/diagram-kit/SKILL.md`.

## Building presentations with an AI

Open **AI skills** in the project screen's top bar and press **Install into this project**. It puts instructions and a command line for an AI agent into the project folder (`.claude/skills`, `.claude/tools`, and a short block in `AGENTS.md`). Start your agent (Claude Code, for one) in that folder and ask for a talk; the page has a starter prompt. The agent builds sections, presentations and slides from the project's templates and images, writes the narration, and checks its work, and you open the result here. Press **Update** on the same page when the app has newer skills: files you changed are kept, and files that are not ours are never touched. It needs Node 20 or later; flowchart slides and SVG icons also need Playwright with Chromium (`npm i -D playwright && npx playwright install chromium`, once, in the project folder). `skills/README.md` has the details and how to work on the skills; `node skills/tools/dp.mjs validate samples/project` checks a project from this repository.

### Walkthroughs

A scene can have **walkthroughs** besides its pages: places where you leave the slides to show something live (a notebook, a tool). A walkthrough has a title, a description, learning objectives and references to the components shown on the screen. Add one with **+ Add a walkthrough** on the story screen; the AI can suggest one (`dp suggest-walkthrough`), and it waits for you to **Accept** or **Decline** it. A walkthrough becomes a slide made from `walkthrough-slide-dark` or `-light` that says WALKTHROUGH and lists the objectives and what will be on screen, and it carries a Walkthrough badge in the presenter's slide set.

### Title slide

Every presentation starts with a title slide that tells the learner what they will learn: the title, one line on the topic and up to three outcomes. Projects carry the templates `title-slide-dark` and `title-slide-light` (a new project gets them when it is created; `node skills/tools/dp.mjs title-init <project>` adds them to an existing one), and `dp validate` notes a presentation whose first slide is not a title slide. The `story-to-slides` skill builds it from the story's Title, Episode and scene summaries.

### Story files

Each page in the editor shows its slide's thumbnail on the left (a TBD picture while the slide is not made).

On the section page and on the project home a story and the presentation built from it are one box, with **Open story** and **Open presentation** (the home shows no section cards; sections are in the left panel).

You can write a story in the app: open a section and press **+ New story**, or open one from the section's Stories list. The editor has the template's structure built in (title, episode, scenes, pages, one line per click, footnote) with bold, italic and code in the text fields; **Save** (or Ctrl/Cmd+S) writes `<name>.story.md`. The AI skill reads that file.

An instructor can describe a presentation in a **story file** instead of slide by slide: a title, an episode, scenes, and optionally the pages of each scene with what appears on each click. The file sits in the section folder next to the presentation built from it, and the two share one name: `01-acmehome-set-the-stage.story.md` and `01-acmehome-set-the-stage/`. The AI skill `story-to-slides` turns the file into the slides, writes the spoken narration, and makes slides that continue the previous one morph. `story-template.md` shows the format and `story-template-sample.md` a filled-in example (both in `skills/story-to-slides/`, and installed with the skills). `dp new-story <section-dir> "Title"` creates the file, `dp new-presentation <section-dir> --story <file>` the matching folder, and `dp validate` notes a story with no folder or a name that does not match.
