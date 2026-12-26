---
name: animated-scene
description: Build an animated scene slide (pictures, text and shapes that enter, move, scale, count up, change colour, and a camera that flies to them) from a short JSON spec. Use when a slide should tell a story with motion: a scam unfolding, numbers growing, a process with characters, a before and after. Not for plain flowcharts (mermaid-slides) or designed pipelines (diagram-kit).
---

# Animated scene slides

You do **not** animate anything by hand. You write a **scene spec**: the *layers* (the things on the canvas) and the *beats* (the steps, each a few moves from a fixed list). `dp new-scene-slide` checks it and builds the slide: props, one group per beat, effects. The presenter then steps through the beats with Next.

Use a scene when the slide needs motion or a story: things arriving one after another, a number rolling up, a card sliding across, the view zooming to one detail. Use `diagram-kit` for a process drawn as connected cards, `mermaid-slides` for a flowchart, a template (`fill-templates`) for text and simple layouts.

## 1. Pictures first: library, then draw

Find pictures before you write the spec: `dp images "$PROJECT" <words>` (see `choose-images`). Use what the library has, even if it is not a perfect match; change the scene to fit the picture rather than drawing a near-duplicate. An image layer's `asset` is the library path that `dp images` prints, for example `images/tech-logos/aws.png`. SVG icons work too (`images/generated-icons/scammer.svg`): `dp` turns them into a PNG when it copies them into the slide.

When nothing fits, draw a simple flat SVG icon (with a `viewBox`, no scripts, no outside links) and add it, then use it like any other picture:

```bash
dp images "$PROJECT" scammer thief                      # 1. search first: nothing suitable
dp new-image "$PROJECT" scammer --svg scammer.svg \
  --description "A hooded figure with a mask, for fraud and scam stories" \
  --tags scammer,fraud,thief,hacker                     # 2. file it in images/generated-icons/
```

```json
{ "id": "scammer", "kind": "image", "asset": "images/generated-icons/scammer.svg", "x": 80, "y": 120, "w": 160, "h": 160, "alt": "Scammer" }
```

If `dp new-image` lists existing pictures and stops, two or more of your tags matched them: use one of those, or pass `--reason "why none fits"` to add yours anyway. Tags are what the next search finds, so give 3 to 5 plain words. You have no image generator: drawn pictures are simple icons, not photographs, faces or real logos. Shapes and text need no picture.

## 2. Write the spec

Save it outside the project (a scratch folder). Shape:

```json
{
  "title": "Numbers that count up",
  "layers": [
    { "id": "card", "kind": "shape", "form": "rect", "x": 0, "y": 60, "w": 440, "h": 300, "fill": "#16203d", "radius": 24 },
    { "id": "num", "kind": "text", "text": "0", "x": 40, "y": 135, "fontSize": 88, "color": "#7ee0b5", "bold": true, "font": "serif" },
    { "id": "logo", "kind": "image", "asset": "images/tech-logos/aws.png", "x": 300, "y": 80, "w": 100, "h": 100, "alt": "AWS" }
  ],
  "beats": [
    { "name": "A number", "narration": "What to say.", "stagger": 0.2,
      "moves": [
        { "do": "enter", "layer": "card", "how": "pop" },
        { "do": "enter", "layer": "num", "how": "fade" },
        { "do": "count", "layer": "num", "from": 0, "to": 50, "text": "{n}K", "duration": 1.5 }
      ] }
  ]
}
```

**Layers** (`id` letters, digits, `-`, `_`; `x`, `y` are in the content area, from its top-left corner):

- `image`: `asset`, `x`, `y`, `w`, `h`, `alt`.
- `text`: `text`, `x`, `y`, `fontSize`, `color`, optional `bold`, `font` (`serif` or `mono`), `w`, `align`.
- `shape`: `form` (`rect` by default, and the other forms `dp` lists in its error if you get one wrong), `x`, `y`, `w`, `h`, `fill`, optional `stroke`, `radius`, `opacity`.

Colours are `#rrggbb` or a palette token (`$text.ink`, `$tone.green`, `$role.new`; see `color-palette`: prefer tokens). A layer no beat enters is **always visible** (a backdrop card, a caption); a layer a beat enters is hidden until that beat. Layers draw in the order listed, so list backgrounds first.

**Moves** (the whole vocabulary; each has an optional `delay`, `duration` in seconds, `after`, and `ease`: `smooth`, `linear`, `snap`, `spring`):

| `do` | Fields | Effect |
|---|---|---|
| `enter` | `layer`, `how`: `fade` (default), `pop`, `slide` (with `dir`: `left` default, `right`, `top`, `bottom`), `type` (text only) | Appears. A layer may be entered once. |
| `exit` | `layer` | Disappears. |
| `move` | `layer`, `dx`, `dy`, optional `via` (a list of `[x, y]` points to pass through, offsets from the start) | Slides by that many units from where it is; with `via`, along a smooth curve through the points. |
| `scale` | `layer`, `to` (0.1 to 10) | Grows or shrinks about its centre. |
| `highlight` | `layer`, optional `color` | A ring that draws the eye (the `pulse` effect). |
| `dim` / `undim` | `layer` | Fades a layer back so others stand out, and restores it. |
| `recolor` | `layer`, `color` | Text or shape changes colour. |
| `text` | `layer`, `text` | Replaces a text layer's words. |
| `count` | `layer`, `from`, `to`, optional `text` with `{n}`, `decimals` | A number rolls up or down in a text layer. |
| `rotate` | `layer`, `to` (degrees, clockwise), optional `px`, `py` (pivot, 0 to 1) | Turns to that angle. |
| `fill` | `layer`, `to` (0 to 1), optional `start` (default 0), `from` (the edge: `left` default, `right`, `top`, `bottom`) | Shows that fraction of the layer, growing from the edge. The layer starts at `start`. A progress bar is a track layer plus a filled layer. |
| `strike` | `layer`, optional `color`, `off: true` | A line through a text, shape or image (or takes it away). |
| `swap` | `layer`, `with` | `layer` crossfades into `with`, which takes its place (centred on it; `keepPosition: true` leaves it where you put it). No beat may `enter` the `with` layer: the swap shows it. |
| `uncover` | `layer` (a shape or image panel), optional `dir` (`right` default, `left`, `top`, `bottom`), `click` (default true) | The panel slides away, on the next click. Enter it earlier, over what it hides. |
| `encircle` | `layer`, optional `form` (`ring` default, `box`), `color`, `off: true` | A ring or box round the layer; stays until `off`. |
| `stamp` | `layer`, optional `form` (`check` default, `cross`), `color`, `off: true` | A check or cross on the layer's top-right corner. |
| `mark` | `layer` (text), optional `form` (`marker` default, `underline`), `color`, `off: true` | A marker behind the words, or an underline. |
| `blur` | `layer`, optional `amount` (pixels, default 12; 0 = sharp) | Visible but unreadable until sharpened. |
| `spotlight` | `layer`, optional `strength` (0 to 1, default 0.7; 0 = off) | Darkens everything but that layer. |
| `camera` | `layer`, optional `zoom` (0.25 to 4) | The view flies to the layer. `zoom` is a multiple of the whole slide (1 or none = the wide shot). A later beat with no `camera` move returns to the wide shot. |

**Beats**: `name` (a short label), `narration` (what the presenter says, in their voice; see `write-narration`), optional `stagger` (seconds between one move and the next, 0 = together), and `moves`. Up to 60 layers, 40 beats, 20 moves per beat. One idea per beat; 4 to 8 beats per slide.

**Narration rule**: every `notes`/`narration` is the words the instructor says aloud, in their voice, never an instruction to the instructor ("Ask the learners...", "Pause", "Point out..."). `dp validate` notes sentences that read as instructions; rewrite them (see `write-narration`).

Rules that make it work:

- The **title** is required (spec `title` or `--title`). It is Group 0 text pinned top-left, always visible. Do not make a layer called `title`.
- Keep layers inside the content area (1476 by 640 for the default templates). `dp new-scene-slide --dry-run` prints warnings for layers outside it.
- Text is not measured: keep it short, and give a `w` for text that must wrap or align.
- Do not move something you have not entered, and do not enter a layer twice.
- `camera` needs room: place the thing you zoom to, and zoom 1.5 to 2.5 reads well. Fly back by simply leaving the next beat without a camera move.
- Use `stagger` for lists and sequences (0.15 to 0.3), `after: true` for a move that waits for the one before it.

Working examples are in `skills/animated-scene/examples/` (`opener`, `counters`, `pipeline`, `camera`, `incident`, and a five-slide story about a billing scam and its fix). Read one that is close to what you need and change it.

## 3. Build and check

```bash
dp new-scene-slide "$PRES" 03-growth --project "$PROJECT" --spec scene.json --dry-run   # sizes and warnings, writes nothing
dp new-scene-slide "$PRES" 03-growth --project "$PROJECT" --spec scene.json             # add --template scene-light for a light deck
dp validate "$PRES"
dp outline "$PRES"
dp preview "$PRES"       # draw every step as a PNG and run the lint (overlaps, text out of its box); look at the images
```

The templates are `scene-dark` (white title on dark, the default) and `scene-light` (black on light); a project may have its own in `templates/` with a `diagram:` region and a `title` text element, and you pass its folder to `--template`. Pick the one that matches the rest of the deck, and do not edit templates.

Errors say exactly what is wrong (a layer id used twice, a move on a layer that does not exist, `type` on an image, a bad colour); fix the spec and run it again. A failed run writes nothing. To redo a slide, `dp delete-slide "$PRES" <name>` and build it again; never edit the generated files by hand.

You cannot see the animation. Check the spec instead: every layer a beat uses exists and has its kind, the beats are in the order of the story, the narration matches what happens on screen, and nothing needs to be on screen before the beat that enters it. Tell the user which slides are scenes so they preview them (Present, step through with Next) and ask for changes in words.

## 4. The other effects

The scene vocabulary covers nearly all of the 24 effects in the `effects` skill. For the rest (`draw` and `travel` need a pen drawing, which a scene has no layer for) build the slide, then add them with `dp add-effect`; the `effects` skill explains each.

## 5. What scenes cannot do (yet)

No video, no Lottie, no free-form paths or rotation, no kit diagrams as layers. If the story needs one of these, build the closest scene, say what is missing in your hand-over, and do not fake it with many overlapping layers.
