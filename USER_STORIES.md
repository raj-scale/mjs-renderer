# Diagram Player: User Stories

Source: `Thoughts.md`. Groups are defined in the UI (source of truth). Inline `# group-N` comments in Mermaid are optional import hints only.

## Personas

- **Presenter/Author**: one person who builds the presentation in the setup screen and then presents it from the control screen.
- **Viewer / Recording audience**: sees only the presentation screen, live or in a recorded video.

## Glossary

- **Element**: a node or an edge in the Mermaid diagram.
- **Group**: a named set of elements revealed together. Non-contiguous elements are allowed (e.g. D and F).
- **Step**: the position of a group in the sequence. Sequence is independent of any number in the group name.
- **Setup screen**: authoring UI (input, grouping, sequencing, notes, references).
- **Control screen**: presenter-facing player UI (monitor 1).
- **Presentation screen**: audience-facing canvas (monitor 2, recorded).

Priority tags: **MVP** or **Later**.

---

## E1. Diagram input

**E1-S1 (MVP)** As a Presenter, I want to paste Mermaid source into the setup screen so that I can start a presentation from an existing flowchart.
- Given pasted valid Mermaid, the diagram renders next to the source.
- Inline `# ...` comments in the source do not break rendering (Mermaid's native comment syntax is `%%`, so `#` comments are stripped before rendering).
- Source of a non-flowchart type is rejected with a message that the type is not yet supported (until E1-S5 ships).

**E1-S5 (Later)** As a Presenter, I want to use other Mermaid diagram types (sequence, state, class, ER, Gantt, pie, etc.) so that I can present any diagram.
- Each type ships as its own story with a defined element model (what is selectable and groupable), grouping, and step-by-step reveal.
- Suggested order: state diagram, sequence diagram, class diagram, ER diagram, then the rest. This order is a suggestion to confirm.
- Hiding unrevealed elements must not shift the layout between steps (see open question 2).

**E1-S6 (Phase 20)** As a Presenter, I want to present a diagram I drew in any tool as a standard SVG file so that I am not limited to Mermaid flowcharts.
- New presentation offers an SVG file or pasted SVG text. It is checked before anything is written: text that is not an SVG is refused with a reason.
- The SVG is stored unchanged as `<name>.svg` beside `<name>.json` (`"source": "svg"`). Mermaid presentations keep `.mmd` and write no `source` field.
- The SVG is untrusted. Scripts, event handlers, animation, `foreignObject` HTML and every reference to an outside file are removed before it is shown; the diagram's own CSS applies only inside the diagram. What was removed is listed above the diagram.
- Elements are found from the file's structure: a group is one element, a group of groups with ids is split into its parts, a bundle of connectors becomes one element per connector, a full-size background rectangle stays put, and a shape and its label that are separate in the file are two elements. An element's key is its id when the file has a unique one, otherwise its position.
- Grouping, narration, references, labels, pen, zoom, highlights, arrow animation (menu and the Arrow animation switch) and the control and presentation screens work as for Mermaid. The Layout flip and dragging nodes are not offered for SVG.
- Elements can be marked **always visible** (a title, say): they show from step 0, belong to no group and never block playback.
- A `.mmd` and an `.svg` with the same name are reported in the library and neither opens, so nothing is picked silently.
- Not yet (Phases 21 to 23): gluing a label to its box automatically, containers and arrow endpoints, splitting and merging elements, draft groups on import, replacing the diagram while keeping the groups, 

**E1-S2 (MVP)** As a Presenter, I want the diagram to re-render as I edit the source so that I can fix it quickly.
- The render updates within about 1 second of the last keystroke.

**E1-S3 (MVP)** As a Presenter, I want clear syntax-error feedback so that I know why my diagram will not render.
- On invalid Mermaid, the error message is shown and the last good render remains visible.

**E1-S4 (MVP)** As a Presenter, I want my groups preserved when I edit the source so that small fixes do not wipe my work.
- Elements that still exist keep their group membership.
- Groups impacted by removed or renamed elements are highlighted in the group list and on the diagram, with the affected elements named (decided).
- Each impacted group offers a Remap action that replaces a missing element with an ungrouped element, keeping its group membership (decided).
- I am expected to fix the errors myself. Playback is blocked while any group has unresolved elements (same rule as ungrouped elements, E2-S4).

## E2. Grouping

**E2-S1 (MVP)** As a Presenter, I want to select elements in the rendered diagram so that I can build a group from them.
- Clicking selects an element. Shift/Cmd-click adds to the selection. Drag-select is supported.
- Nodes, edges, and subgraphs are selectable. A subgraph covers its box and title only, and its children are grouped separately (decided). Selected elements are visibly highlighted.
- An edge is revealed with its own group (decided), regardless of whether its endpoints are already visible. An edge whose endpoint is not yet visible is shown attached to nothing until that endpoint's group is revealed, so the Presenter is warned about this ordering in the setup screen.

**E2-S2 (MVP)** As a Presenter, I want to create a group from the selection and name it so that I can identify it later.
- A new group takes the selection and receives a default name that I can edit.
- An element belongs to at most one group. Adding it to a new group moves it.

**E2-S3 (MVP)** As a Presenter, I want to rename, delete, and edit a group's membership so that I can refine the grouping.
- Deleting a group returns its elements to the ungrouped set.
- I can add elements to or remove elements from an existing group.

**E2-S4 (MVP)** As a Presenter, I want ungrouped elements highlighted so that I do not forget any.
- Ungrouped elements are drawn with an amber dashed outline in the setup diagram, and counted in the status bar. (While a step preview is on, they are hidden with everything not yet revealed; "Show full diagram" shows them.)
- Playback is blocked with an error that lists the ungrouped elements until every element belongs to a group (decided).

**E2-S5 (Later)** As a Presenter, I want to import `# group-N` comments as an initial grouping so that I do not redo grouping for annotated diagrams.
- For the sample diagram, import yields 8 groups with the memberships shown in `Thoughts.md`.
- Imported groups are ordered by the order in which their numbers first appear (decided). I can change this afterward.

**E2-S6 (MVP)** As a Presenter, I want each group shown in a distinct color in the setup view so that I can see the grouping at a glance.

**E2-S11 (MVP)** As a Presenter, I want to create an empty group (asking me for its name) and delete empty groups, one at a time or all at once, so that I can lay out the sequence first and fill it later.
- "New empty group…" in the Groups tab opens a dialog asking for the name (suggested: "Group N"; blank falls back to that). The group is added at the end and opens in the editor.
- An empty group's card shows a × that deletes it, and "Delete empty groups (N)" removes all empty groups. Whether an empty group should block playback is not decided.

**E2-S12 (MVP)** As a Presenter, I want to resize the editor against the diagram and zoom the diagram in the edit screen so that I can see what I am working on.
- Dragging the divider between the diagram and the group editor, or using the arrow keys on it (Shift for larger steps), resizes them. Home, Escape or a double-click resets it. The size is remembered in the browser, and neither pane can be made smaller than a usable minimum.
- The edit diagram has − / % / + buttons and Ctrl/Cmd + wheel zoom, from 25% to 400%; the percentage button returns to fit. The zoom is not saved and resets when the diagram re-renders.

## E3. Sequencing

**E3-S1 (MVP)** As a Presenter, I want a list of the groups in reveal order so that I can see the planned sequence.
- The list is on the Groups tab. It shows every group with its step number, name, and element count, and marks groups that have narration, missing elements, or an element appearing before what it connects to.

**E3-S2 (MVP)** As a Presenter, I want to drag and drop groups to re-sequence them so that I control the story.
- Dropping a group at a new position renumbers the steps immediately. The keyboard works too: focus the handle, Space, arrow keys, Space.
- The order persists when I save.

**E3-S3 (MVP)** As a Presenter, I want selecting a group to show the diagram built up to that group's step, so that I see exactly what the audience will see at that point.
- Choosing a group (its card in the list, or a plain click on one of its elements) shows groups 1 to N, where N is that group's step. Elements that appear later are hidden and cannot be clicked.
- A **Show full diagram** checkbox in the group editor switches between the two views. Checked shows every element, including later groups and anything not yet grouped; unchecked shows the build-up to the selected group's step. It can be toggled any number of times, the group stays selected, and it always reflects what is on screen (choosing a group unchecks it; creating a group leaves it checked).
- Prev and Next in the Build-up bar step through the reveal and move the editor to each step's group. From the full diagram, Next starts at step 1.
- Creating a group keeps the full diagram on screen, so the elements still to be grouped can be picked. Shift-clicking to build a selection does not change the step. Deleting the group being edited, or leaving the Groups tab, shows the full diagram. Moving the group being edited keeps the step in line with its new place.
- The selected group's tint shows in both views. The reveal style (animated or instant) is chosen on this tab too and is the default for playback.

## E4a. Starting a presentation from the editor

**E4a-S1 (MVP)** As a Presenter, I want a Present button on the edit screen so that I can try what I have just built without going back to the library.
- The button in the header opens the control screen and the presentation window in one step. It is disabled, with the reason as its tooltip, when the presentation has no groups or cannot be played yet (ungrouped elements or groups with missing elements).
- If there are unsaved changes it asks first, because the control screen shows what is saved on disk: **Save and present**, **Discard changes and present** (it presents the last saved version and the unsaved edits are lost), or **Cancel** (stay in the editor, with everything as it was).
- If saving fails, or the files changed on disk and I have to choose between overwriting and reloading, nothing is presented and no presentation window is left open.
- If the presentation window is already open it is reused (brought to the front) instead of being reloaded, so drawings on it are not lost.

## E4. Group editor, narration and references

**E4-S1 (MVP)** As a Presenter, I want the selected group opened in a large editor so that I can read and write its narration comfortably.
- A panel under the diagram shows the selected group: its name, its narration in a large text area, its elements (each removable, missing ones with a Remap choice), and its actions (select its elements, add the current selection, the Show full diagram checkbox, delete).
- A group is selected by clicking its card in the list or any of its elements in the diagram, and a newly created group opens straight away. With nothing selected the panel says what to do.
- Narration is saved with the presentation and shown on the control screen when the group appears.
- There is no separate Sequence tab: everything about a group is edited here.

**E4-S2 (MVP)** As a Presenter, I want to add external references (links) to the presentation so that I can point to supporting material.
- References are external links (URL plus label) and are not part of the diagram (decided). They are never rendered on the presentation screen.
- I can add, edit, and remove references. They are shown on the control screen and open in a new tab.
- References are visible on the control screen during playback.

**E4-S3 (Later)** As a Presenter, I want to attach a reference to a specific group so that it shows when that group is active.

## E5. Control screen

**E5-S1 (MVP)** As a Presenter, I want the control screen to show what the audience sees, and to open the full diagram only when I ask, so that the screen is not cluttered while I present.
- The audience view fills the main area. The full diagram is hidden by default.
- While a presentation window is open, the audience view is drawn at the same zoom and position as that window (it follows when the window is zoomed, panned or follows a new group). Spinning the wheel over it zooms the presentation window around the pointer (it does not scroll; Shift + wheel scrolls), and dragging pans it (with the hand tool). With no window open it shows the fitted diagram and scrolls normally. The `+`, `-`, `0` keys zoom and reset the window from the control screen too.
- An expand icon next to "Audience sees" blows the full diagram up into a large overlay that fits the whole diagram on screen. Escape, the Close button, or a click outside closes it, and focus returns to the icon.
- Hiding the full diagram does not change anything else: playback checks, the layout menu, and stepping all work as before.

**E5-S2 (MVP)** As a Presenter, I want Next and Previous controls so that I can advance and rewind the reveal.
- Next reveals the next group. Previous hides the most recent group.
- Next is disabled at the last step. Previous is disabled at step 0.
- The presentation screen updates within about 200 ms.

**E5-S3 (MVP)** As a Presenter, I want keyboard shortcuts so that I can present without a mouse.
- Right arrow or Space is Next. Left arrow is Previous.

**E5-S4 (MVP)** As a Presenter, I want the narration to appear in a window I can move, the moment a group appears, so that it never covers what I need to see.
- On every step, forward or back, the narration for the active group is shown large and fades in. It is announced to screen readers. At step 0, and for a group without notes, a short placeholder is shown instead.
- The narration window starts in its place in the side panel. Dragging its title bar lifts it out so it floats anywhere on the control screen, above everything except the full-diagram overlay. With the title bar focused, the arrow keys move it (Shift for bigger steps).
- It can be resized, it always stays on screen with part of its title bar reachable (also when the browser window is made smaller), and it remembers its position and size between visits. A button in the title bar puts it back in the side panel.

**E5-S9 (MVP)** As a Presenter, I want an End presentation button on the control screen so that I can finish in one step, without closing the presentation window myself.
- The button asks for confirmation, because it also ends the drawings on the presentation window.
- Confirming closes the presentation window and returns to the library. It also closes a presentation window the control screen has lost track of (for example after the control screen was reloaded), and simply returns to the library when no window is open.
- Presenting the same presentation again starts fresh: step 0, with no drawings.

**E5-S5 (MVP)** As a Presenter, I want the group list with the active group highlighted so that I know where I am.
- The list shows all groups in sequence, marking done, active, and upcoming.

**E5-S6 (Later)** As a Presenter, I want to jump to any group so that I can handle questions.
- Clicking a group in the list sets the step to that group and updates the presentation screen.

**E5-S7 (Later)** As a Presenter, I want to reset to the beginning so that I can rerun the presentation.

**E5-S8 (MVP)** As a Presenter, I want to flip the diagram between vertical and horizontal from the control screen so that it fits the room, the screen, or the point I am making.
- A Layout menu offers "As written", "Vertical (top to bottom)", and "Horizontal (left to right)". "As written" is the default and names the direction the source uses.
- Choosing a layout redraws the full view, the audience view, and the presentation window. Nothing in the diagram changes except where things are drawn: the groups, the current step, the narration, and the zoom are kept.
- After a flip the presentation window moves to the newest group, as it does when stepping.
- The choice applies to the current session only. It does not change the source or the saved presentation.
- On horizontal layouts the two views on the control screen are stacked so each gets the full width.

**Example flow (sample diagram, 8 groups):** at step 0 the presentation screen is empty. After the first Next, only group-1 (A, B, and A to B) is visible. After the last Next, the full diagram is visible and the control screen shows narration for group-8.

**E5-S10 (MVP)** As a Presenter, I want to click an element in the control screen's audience view and highlight it with a shadow, and remove the highlight again, so that I can draw the audience's eye to it without going to the presentation window.
- The click opens a small menu (Highlight, or Remove highlight when it already is; Remove all highlights when there are several). The shadow shows on the presentation window and in the control screen's view. A "Highlighted (N)" list in the side panel removes each highlight individually (also when its element is not on screen) or all of them. Highlights last for the session and are not saved.

**E5-S11 (MVP)** As a Presenter, I want to animate an arrow from the audience view's menu, with dots flowing along it or with the arrow turned into running dashes, so that I can show the direction of flow.
- Only arrows offer Animate. Both styles run toward the arrowhead, show on the presentation window and the control screen, and can be stopped from the menu or from the "Animated arrows (N)" list in the side panel. Choosing "Animate ▸" in the menu offers Dots or Dashed. Not saved.

**E5-S12 (MVP)** As a Presenter, I want switches for Auto highlight and Arrow animation so that each new group is emphasised for the audience without my clicking.
- With Auto highlight on, the newest group's elements get the highlight shadow; with Arrow animation on, its arrows run dashes toward their heads. When the next group appears the previous group's emphasis is removed. Marks I made by hand stay. Both are off by default.

**E5-S13 (MVP)** As a Presenter, I want to drag elements to new positions in the audience view so that I can tidy or emphasise the layout while presenting, with the connecting lines following.
- Pressing on a node and dragging moves it; pressing on empty space still pans. A click without movement still opens the element menu. The move shows at once on the presentation window.
- Arrows attached to a moved node are redrawn as straight lines between the node edges and their labels move with them; a loop travels with its node. Subgraph boxes do not move.
- A "Moved elements (N)" section offers Reset positions, Save positions and Clear saved positions. Saved positions are written to the presentation's JSON (`positions`: the layout and each node's offset), come back whenever the control screen shows that layout, and are ignored for another layout (a flip shows nothing moved there). Unsaved moves last for the session.

## E6. Presentation screen

**E6-S1 (MVP)** As a Viewer, I want the diagram to appear group by group so that I can follow the explanation.
- Reveal is cumulative (decided): at step N, all groups 1 to N stay rendered, e.g. at step 3, groups 1 and 2 remain visible alongside group 3.
- Previous reverses the last reveal.

**E6-S2 (MVP)** As a Presenter, I want the diagram centred in the presentation window so that it looks deliberate on screen and in a recording.
- A diagram that fits the window is centred both sideways and up and down, and stays centred as groups are revealed, as the window is resized, after a layout flip, and when zooming about the middle.
- A diagram bigger than the window starts with its middle in the middle of the window, and can be scrolled further in every direction from there.
- Reset view (the `0` key or the control-screen button) returns to the centred view.
- When a new group appears outside the visible part of the window the view still shifts to it (E6-S8), so centring never hides what has just appeared.

**E6-S3 (MVP)** As a Presenter, I want the presentation screen to mirror the control screen's step so that the two never disagree.
- Opening or reloading the presentation screen shows the current step, not step 0.

**E6-S4 (MVP)** As a Presenter, I want a clean presentation window so that I can screen-record it, with no address bar or controls in the video.
- Once fullscreen, the window contains only the diagram: no controls, notes, or debugging UI, and the browser's address bar is gone. Chrome always shows an address bar on a popup window and a page cannot hide it, so fullscreen is the way.
- Until it is fullscreen, the window shows a clear **Go fullscreen to hide the address bar** button at the top, which disappears once fullscreen and returns if fullscreen is left. It can be hidden with ×. The `F` key and a double-click (with the Hand chosen) also toggle fullscreen.
- Clicking or dragging on that button never draws or pans.
- The control screen explains the steps, including waiting for Chrome's "Press Esc" notice to go before recording.

**E6-S5 (MVP)** As a Presenter, I want to pan and zoom the presentation canvas so that I can focus the audience on a region.
- Dragging with the mouse in the presentation window scrolls it (grab cursor while dragging). Scrollbars are hidden so recordings stay clean.
- The mouse wheel (with or without Ctrl/Cmd, and trackpad pinch) zooms around the pointer, and zooming in also draws that point toward the middle of the window; `+`, `-`, and `0` zoom in, zoom out, and reset. Zoom is limited to 25%-400%.
- Zoom in, Zoom out, and Reset view buttons on the control screen do the same for the audience window.
- The control screen's audience view mirrors this window and can zoom and pan it too (E5-S1), so I do not need to move the pointer to the presentation window.
- Zoom steps (keys and buttons) and Reset view animate over a fraction of a second; wheel and pinch zoom follow the gesture immediately.
- The zoom is kept while stepping through the groups. The scroll position only moves to bring the newest group into view (E6-S8).

**E6-S7 (MVP)** As a Presenter, I want to switch the reveal between animated and instant from the control screen so that I can match the pacing to my audience or recording.
- The control screen has an Animated/Instant toggle that applies to the next Next or Previous action, with no reload.
- Animated reveals the group with a short transition. Instant shows it immediately. The presentation screen follows the setting.
- The setting is saved with the presentation as the default (E7-S1).

**E6-S11 (MVP)** As a Presenter, I want to save the zoom I have chosen for the presentation window, so that the next time I present, the window opens at that zoom.
- The control screen shows the presentation window's current zoom (for example "125%"), kept up to date as I zoom with the keys, the wheel or pinch, or the control screen's buttons.
- A **Save zoom** button writes that zoom into the presentation's `.json` file (field `zoom`, between 25% and 400%). It confirms what was saved, and is disabled when there is no window open or the current zoom is already the saved one.
- The next time the presentation window opens for that presentation, whether from the library, the edit screen, or the control screen, it starts at the saved zoom, centered, with no flash at 100%. Reloading the window returns to the saved zoom. Zooming afterwards changes only the current session: the saved zoom stays until I save again.
- **Reset view** (the `0` key and the control button) returns to the saved zoom, or to 100% when none is saved. **Clear saved zoom** removes the setting, going back to 100%.
- Each presentation keeps its own saved zoom, and editing the presentation afterwards does not lose it.

**E6-S8 (MVP)** As a Presenter, I want the presentation window to shift to the newest group when it is not fully in view so that the audience never has to wait for me to scroll.
- On each step (and when the window is opened mid-presentation), if the newest group is not fully inside the window, the view shifts so it is, centred where it fits. Nothing moves if it is already in view.
- If the whole group cannot fit, the view favours its nodes over its connecting edges; if even those cannot fit, it shows where they start. The zoom level is not changed.
- The shift is an eased glide (slow start, fast middle, slow finish) that takes between 0.45 and 1.1 seconds, longer for longer distances. It is the same in both reveal styles, which only control how the elements fade in. Opening the window part-way through a presentation jumps straight to the current group, and so does a system set to reduce motion.
- Anything the presenter does stops a glide where it is: grabbing the window, scrolling, zooming, or pressing a key. Stepping quickly retargets the glide to the latest group.
- Going back to a previous step brings that step's group into view the same way.

**E6-S9 (MVP)** As a Presenter, I want to draw on the presentation window with a pen, choosing its color and point width, and to erase what I drew, so that I can point at things and annotate the diagram while I talk.
- Pen controls live on the control screen, so nothing extra appears in a recording: a tool choice (Hand, Pen, Eraser), a set of colors plus a custom color, a point-width slider, and "Clear all drawings". Keys `P`, `E` and `H` choose the tool.
- With the Pen chosen, dragging with the mouse (or a pen) in the presentation window draws a stroke in the chosen color and width instead of panning. Holding Alt while dragging still pans. With the Hand chosen, dragging pans as before.
- With the Eraser chosen, dragging over strokes removes the strokes it touches.
- "Clear all drawings" asks for confirmation, then removes every stroke.
- Drawings belong to the diagram, not the screen: they move and scale with panning and zooming, and they stay while stepping through the groups. They are kept for the session: reloading the presentation window keeps them, closing it ends them. They are not saved in the presentation files and do not appear in the control screen's audience view.
- Drawings are kept separately for each layout (vertical or horizontal), because a flip moves everything.
- The chosen tool, color and width are applied to a presentation window opened later.

**E6-S10 (MVP)** As a Presenter, I want a group to have an optional one-line label, shown in larger text beside the group while it is active, that I can place where I want and switch off for the presentation, so that the audience sees what each part is called without my narrating it.
- A group has an optional **name** (how I refer to it in the list; if empty the list shows "Group N") and an optional **label**: a single line of text, at most 60 characters, edited in the group editor and saved with the presentation.
- The label is plain text, not a box: larger than the text in the diagram, bold, in a readable shade of the group's color, with a thin white halo so it stays legible over lines. It scales with the diagram when zooming.
- A **Show in presentation** checkbox decides whether the label appears on the presentation window and the control screen's audience view. When it is off the label still shows (dimmed) in the editor so it can be placed.
- **Placement** is automatic by default: next to the group, in the nearest free space, covering no node, edge, edge label, or subgraph border or title (revealed or not), or just outside the diagram if there is no room. To place it myself I drag the label in the editor's diagram (or focus it and use the arrow keys); it then stays in that place relative to its group, also when the diagram is zoomed. **Reset to auto** goes back to automatic placement. A hand-placed label is respected exactly, and the editor warns me if it covers part of the diagram.
- Only the active group's label is ever shown: when another group becomes active (stepping forward or back, or selecting another group), the previous label disappears. Groups without a label, or with it switched off, show nothing. Flipping the layout re-places an automatic label and keeps a hand-placed one at the same offset from its group.

**E6-S6 (Later)** As a Presenter, I want to highlight the active group on the presentation screen so that the audience sees what is new. (TBD, see open question 1.)

## E7. Persistence and library

A presentation is a pair of files with the same base name in a library folder on disk: `<name>.mmd` (the Mermaid source) and `<name>.json` (groups with membership, sequence, narration, references, and the reveal-mode default).

**E7-S1 (MVP)** As a Presenter, I want to choose a library folder and save presentations into it so that my work is ordinary files I own.
- On first use I pick a folder. The app remembers it, and if the browser needs permission again, a "Reconnect to folder" action restores access.
- Saving a new presentation asks for a name and writes `<name>.mmd` and `<name>.json`. Saving again overwrites the same pair.
- A name already in use, or containing invalid characters, is rejected with a message. Names are compared case-insensitively.
- No server or network is involved. Files survive restarting the browser and the app.

**E7-S2 (MVP)** As a Presenter, I want a library listing the presentations in the folder so that I can find the one I need.
- Each entry shows name, diagram type, group count, and last-modified time, newest first.
- A lone `.mmd` file is listed as a presentation with no groups, so existing Mermaid files can be adopted.
- A `.json` without its `.mmd`, or one that is invalid or from an unknown format version, is listed with a clear status and is never overwritten.
- The list refreshes when I return to the app, so files changed outside it appear.

**E7-S3 (MVP)** As a Presenter, I want to load a saved presentation on demand so that I can recreate the exact experience.
- Loading restores source, groups, sequence, notes, references, and the reveal-mode default, and the diagram renders identically.
- From the library I can open it in the setup screen to edit or start presenting directly.
- A loaded presentation starts at step 0.

**E7-S4 (MVP)** As a Presenter, I want to delete past presentations so that the library does not fill up with old ones.
- Delete asks for confirmation that names the presentation and says both files will be permanently removed from disk.
- After deletion both files are gone and the entry cannot be loaded.
- Deleting a presentation that is currently open in a player does not disrupt the running session.

**E7-S5 (MVP)** As a Presenter, I want a warning about unsaved changes so that I do not lose work.
- Leaving the setup screen, loading another presentation, or closing the tab with unsaved changes prompts me first.
- If the files changed on disk since I loaded them, saving asks before overwriting.

**E7-S6 (MVP)** As a Presenter, I want the metadata file to be readable and versioned so that I can keep it in source control and migrate it later.
- The `.json` file is plain, human-readable JSON with a format version field.
- Backing up or moving a presentation means copying its two files. There is no separate export format.

**E7-S10 (Later)** As an Instructor, I want to describe a presentation in a story file kept next to it, so that I can say what goes into it without laying out slides, and tell which story built which presentation.
- A section folder holds `<name>.story.md` beside the presentation folder `<name>/`, with the same `NN-name`.
- A story has a title, prefix, name, episode and scenes; pages (what appears on each click, and an optional footnote) are optional, and the AI decides them when absent.
- The story has no narration; the AI writes it as the words the instructor speaks.
- `dp new-story` creates the file from the template, `dp new-presentation --story` the matching folder, and `dp validate` notes a story with no folder or a mismatched name.

**E7-S11 (Later)** As an Instructor, I want to write a story in the app, in a rich editor built from the template, so that I do not have to remember the file's format.
- A section page lists its stories and has **+ New story**; a new story takes the next number in the section.
- The editor has fixed fields (title, episode) and scenes, pages, clicks and footnotes that I can add, remove and reorder, with bold, italic and code in the text.
- Saving writes `<name>.story.md` in the template's format, so `story-to-slides` reads it; a hand-written file opens too.
- **Delete story…** at the bottom of the editor asks for confirmation, names the file, and removes only the story file (the presentation folder is left alone).
- Leaving with unsaved changes asks first. The editor shows whether the presentation of the same name is built.
- Each page shows the thumbnail of its slide on the left; a page with no slide yet shows a TBD placeholder. A page can name its slide (a Slide menu, saved as `**Slide**` in the file), otherwise the slide is found by the page title.

**E7-S12 (Later)** As a Learner, I want every presentation to open with a title slide that tells me what I will learn, so that I know what to expect before the content starts.
- The first slide has the title, a line on the topic and up to three outcomes, built from a project's title-slide template (`title-slide-dark` or `title-slide-light`, written by `dp title-init`).
- The skills build it as slide 1 of every presentation, and `dp validate` notes a presentation that does not start with one.

**E7-S13 (Later)** As an Instructor, I want walkthroughs in a scene, where I leave the slides to show something live, so that the audience knows what they will see and learn before I switch to it.
- A scene can have one or more walkthroughs besides its pages. A walkthrough has a title, a description of what it is for, learning objectives and references to the components shown on the screen.
- I add one with **+ Add a walkthrough** in the story screen, and the AI can suggest one: it appears marked as suggested until I accept it (or decline it), and no slide is built for it before that.
- A walkthrough is a slide that looks different from a regular one: it says "Walkthrough" and lists my objectives and what will be shown. In the presenter's slide set it carries a Walkthrough badge.

**E7-S7 (Later)** As a Presenter, I want to rename and duplicate library entries so that I can create variations without starting over.
- Both files are renamed or copied together, with the same name rules as E7-S1.

**E7-S8 (Later)** As a Presenter, I want to search and filter the library so that I can find presentations as the list grows.

**E7-S9 (Later)** As a Presenter, I want to switch between library folders so that I can keep separate sets of presentations.

## E8. Local app and two-monitor launch

**E8-S1 (MVP)** As a Presenter, I want to start the app locally with one command so that I do not need hosting.
- The app opens in the browser at a local address. Nothing is sent over the network.

**E8-S2 (MVP)** As a Presenter, I want a "Start presenting" action that opens the control and presentation screens so that I can place them on separate monitors.
- The presentation screen opens in a separate window that I can move to monitor 2.

**E8-S3 (MVP)** As a Presenter, I want to recover when a window is closed so that the show can go on.
- If the presentation screen is closed, I can reopen it from the control screen and it resumes at the current step.

---

## Decisions made

- Imported groups are ordered by first appearance of their `# group-N` comment; sequence is independent of the number.
- Reveal is cumulative: at step N, groups 1 to N are all visible.
- An edge belongs to, and is revealed with, its own group.
- Presentations persist as `<name>.mmd` plus `<name>.json` file pairs in a library folder on disk, via the File System Access API. They can be loaded on demand and deleted. There is no separate export format.
- Chromium is the only supported browser.
- References are external links, separate from the diagram.
- Ungrouped elements block playback with an error until grouped.
- Source edits that orphan group members highlight the impacted groups; the Presenter fixes them, and playback is blocked meanwhile.
- Flowchart is the only diagram type in the MVP. Other Mermaid types are Later (E1-S5).
- Reveal transition (animated or instant) is chosen from the control screen.

## Open questions

1. **Newest-group highlight (TBD).** Should the newest group be visually highlighted on the presentation screen (E6-S6)? Animated versus instant is decided (E6-S7).
2. **Element model per diagram type (Later).** Beyond flowcharts, "element" needs a definition for each type (e.g. actors and messages in sequence diagrams, slices in pie charts, tasks in Gantt charts, subgraphs in flowcharts). Also, does hiding unrevealed elements preserve layout so the diagram does not shift between steps? This is a design risk for types where layout depends on all elements.
3. **Cross-window sync** (BroadcastChannel versus a local server) is a design decision, not a story.

## Coverage of Thoughts.md

| Requirement | Stories |
|---|---|
| Present a Mermaid diagram in steps | E5, E6 |
| Group elements, click reveals next group | E2, E5-S2, E6-S1 |
| Local web application | E8-S1 |
| Setup: input diagram | E1 |
| Setup: select elements and create groups | E2 |
| Setup: re-sequence by drag and drop | E3 |
| Setup: narration notes | E4-S1 |
| Setup: references | E4-S2, E4-S3 |
| Control screen: groups, next/prev, narration | E5 |
| Control screen: full and partial render | E5-S1 |
| Presentation screen: scrollable unlimited canvas, recordable | E6-S2, E6-S4 |
| Two monitors | E8-S2 |
| Persist, load on demand, delete (added by decision) | E7 |
