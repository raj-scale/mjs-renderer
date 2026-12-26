---
name: custom-slides
description: Build a Diagram Player slide from scratch out of text, shapes, images, arrows and effects when no template fits. Use after searching the templates at least twice. Covers the canvas, the prop JSON for each kind, grouping props into steps, reveal styles, effects and a layout checklist.
---

# Custom slides

A custom slide is an SVG **canvas** (just a background) plus **props** laid on it and **steps** (groups) that say which props appear when. You write one JSON file (the *spec*) and run `new-custom-slide`.

Before you start, make sure no template fits (`fill-templates`): a custom slide costs more effort and is less polished.

## 1. The spec

```json
{
  "tags": ["rag", "overview"],
  "props": [ ... ],
  "groups": [ { "id": "title", "name": "Title", "notes": "...", "elements": [], "props": ["heading", "sub"] } ]
}
```

```bash
dp new-custom-slide "$PRES" 06-compare --project "$PROJECT" --spec spec.json \
   --width 1280 --height 720 --background "#f8fafc"
dp validate "$PRES"
dp preview "$PRES"       # draw every step as a PNG and run the lint (overlaps, text out of its box); look at the images
```

`--width/--height` default to 1280x720; `--background` to `#ffffff`. Put the spec file anywhere outside the project (a scratch folder).

## 2. The canvas

Coordinates are in canvas units, **origin top-left**, x right, y down. At 1280x720:

- Margins: 64 on every side. Content area: x 64 to 1216, y 48 to 672.
- A heading at `fontSize` 44 to 56, labels 24 to 32, small captions never below 20. (At 1920x1080 scale everything by 1.5.)
- Text is not measured for you. A line of text is about `0.55 x fontSize` wide per character and `1.25 x fontSize` tall. Set `w` so it wraps, then estimate lines and keep clear of what is below.
- Align on a grid: pick 2 to 3 x positions and a consistent row height. Equal cards are the same `w` and `h` with the same gap.

## 3. Props

Each prop has a unique `id` (letters, digits, `-`, `_`; up to 64). At most 160 props per slide.

### text
```json
{ "id": "heading", "kind": "text", "text": "Retrieval keeps answers fresh", "x": 64, "y": 56,
  "fontSize": 52, "color": "$text.ink", "bold": true, "w": 1100, "align": "left", "font": "serif" }
```
`w` is the wrap width (omit for a single line); `align` left/center/right works within `w`; `font` is `serif` or `mono` (omit for sans); `\n` starts a new line. Up to 500 characters. Colours are `#rrggbb` or, better, a palette token such as `$text.ink` or `$tone.indigo` (`color-palette`): `dp` replaces it when the slide is built, so the slide follows the project's palette.

### shape
```json
{ "id": "card1", "kind": "shape", "form": "rect", "x": 64, "y": 220, "w": 360, "h": 200,
  "fill": "#ffffff", "stroke": "#cbd5e1", "strokeWidth": 2, "radius": 20, "opacity": 1,
  "shadow": { "dx": 0, "dy": 6, "color": "#e2e8f0" }, "alt": "" }
```
`form`: `rect` (with `radius`), `ellipse`, `triangle`, `diamond`, `chevron`, or `polygon` with `points` as fractions of the box (`[[0.5,0],[1,1],[0,1]]`).

### image
```json
{ "id": "db", "kind": "image", "asset": "images/general-icons/database.png", "alt": "Database", "x": 96, "y": 244, "w": 96 }
```
`asset` is a library path or a file path (see `choose-images`); give `w` or `h` or both. An svg is converted to PNG.

### drawing (lines, arrows, curves)
A drawing is a set of strokes in its own little space `vw` by `vh`, drawn into the box `x, y, w, h`. An arrow from (440,320) to (520,320):

```json
{ "id": "arrow1", "kind": "drawing", "x": 440, "y": 320, "w": 80, "h": 1, "vw": 80, "vh": 1,
  "strokes": [{ "color": "#6366f1", "width": 5, "points": [[0, 0.5], [80, 0.5]] }], "arrow": true }
```
For a general line from (x1,y1) to (x2,y2): `x=min`, `y=min`, `w=max(1,|dx|)`, `h=max(1,|dy|)`, `vw=w`, `vh=h`, points relative to (x,y). Options: `"dash": [10, 8]` (dashed), `"smooth": true` (curve through the points, at least 3 points), `"arrow": true` (arrowhead at the end). Width 3 to 6 reads well.

### pinned props
`"pin": {"corner": "br", "size": 8}` on a text or image fixes it to a window corner at every step (a logo, a footer). `size` is a percent of the window width (image width, or text font size). Pinned props ignore steps; leave them out of groups.

## 4. Steps

```json
{ "id": "problem", "name": "The problem", "notes": "Narration the presenter reads.", "elements": [],
  "props": ["card1", "db", "label1", "arrow1"] }
```

**Narration rule**: every `notes`/`narration` is the words the instructor says aloud, in their voice, never an instruction to the instructor ("Ask the learners...", "Pause", "Point out..."). `dp validate` notes sentences that read as instructions; rewrite them (see `write-narration`).

- `elements` is always `[]` on a custom slide (it is for diagram parts). Props go in `props`.
- A prop belongs to **at most one** step. A prop in no step is **visible from the start**; use that for the title and backdrop, deliberately.
- Order the groups in the order they are revealed. Put an arrow in the step of the thing it leads **to**.
- Optional: `"label": "short callout"` (60 characters), `"color": "#rrggbb"`.
- **Group related props** in one step (a card, its icon and its caption) so a click reveals a whole idea.

## 5. How a prop appears: `reveal`

Add to any prop. Without it the prop simply appears with its step.

```json
"reveal": { "style": "fade", "duration": 0.8, "delay": 0.2, "timing": "after", "trigger": "click" }
```

- `style`: `instant` (default), `fade`, `pop`, `type` (text typed out), `pen` (a drawing is drawn stroke by stroke).
- `timing`: `with` (default, starts as the step starts) or `after` (waits for the step's own reveal to finish). Use `after` plus a `delay` to stagger things inside one step.
- `trigger: "click"` waits for the presenter to click it (an extra click inside the step).
- Use variety sparingly: `fade` for cards, `type` for one key sentence, `pen` for one arrow or underline. Everything popping looks frantic.

## 6. Effects in a step

`"effects": [ ... ]` on a group changes things when the step is reached. Each: `{ "id", "type", "target", "timing", "delay", "duration" }`, `target` a prop id. All 24 types (`type`, `pop`, `show`, `hide`, `draw`, `move`, `dim`, `undim`, `settext`, `recolor`, `pulse`, `travel`, `scale`, `count`, `camera`, `rotate`, `fill`, `strike`, `blur`, `spotlight`, `slide`, `encircle`, `stamp`, `mark`), their fields and when to use them are in the `effects` skill; read it. You can also add one to a finished slide with `dp add-effect`.

Example, focus the current card and dim the one before:
```json
"effects": [ { "id": "dim1", "type": "dim", "target": "card1", "duration": 0.5 } ]
```
Keep it to one or two effects per step. Motion should explain something (what moves where), not decorate.

## 7. Layout patterns

- **Title + 3 cards**: heading y 56; cards at y 220, h 280, w 352, x 64 / 464 / 864 (gap 48); caption inside each card; takeaway bar y 592.
- **Before / after**: two panels w 540, x 64 and 676, a chevron between them.
- **Left text, right picture**: text column x 64 w 560; picture x 700 to 1216.
- **Process row**: n boxes, equal width, arrows (drawings) in the gaps, each box+arrow in its own step.
- A slide with a full-width **takeaway bar** at the bottom (dark rect, white text) in the last step reads well.

## 8. Check

- `dp preview "$PRES" <slide>` draws each step so you can look at it, and its lint reports text boxes that overlap, text that runs past its box and props past the slide edge (shapes layered on purpose, such as a badge on a card or a cover over a bar, are not reported). A big faint watermark behind a title is reported too; that one is expected.
- `dp validate "$PRES"` flags props that stick out of the canvas, estimated text overflow, props in two steps, unknown ids, missing images, and notes.
- Check yourself: no two props' boxes overlap unless one is a background card; text inside a card is inset at least 20; line count x line height fits the card; font sizes are consistent for the same role; colours: from the palette (`color-palette`): `$text.*` for text, `$surface.*` for cards and the page, one `$role.*` or `$tone.*` accent plus neutrals; the contrast is already set, do not invent hex codes.
- Read `dp outline` for typos.

## 9. Not available here

Handwritten text props, depth (3D) layouts and page groups are produced by the app. Do not write `hand`, `page` or `traffic` fields.
