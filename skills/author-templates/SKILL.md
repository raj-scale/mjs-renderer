---
name: author-templates
description: Create or edit a template (template.yaml plus its images) in a Diagram Player project's templates/ folder so slides of a recurring layout can be made quickly. Use only when the user asks for a new template, or when the same custom layout is needed for many slides. Not needed to build a presentation.
---

# Authoring a template

A template is a folder `$PROJECT/templates/<name>/` containing `template.yaml` and the pictures it uses. The app draws `thumbnail.png` itself the first time the template is shown; do not make one.

```
templates/three-pillars/
  template.yaml
  pillar.png            only the images the template uses, in this folder
```

Group templates by putting folders inside a family folder with no `template.yaml` of its own (`templates/EDv2/ED2-roadmap/`); it is then listed as `EDv2/ED2-roadmap`.

Start by reading one close to what you want (`dp template $PROJECT <folder>` and `templates/<folder>/template.yaml`). Copy its look rather than inventing a new one: same canvas, fonts, colours and margins, so the new template belongs to the set.

## The file format

A small YAML subset: two-space indents, **keys and strings in double quotes**, numbers bare, lists written inline `["a", "b"]` or `[1, 2, 3]`. No anchors, no multi-line text, no lists of maps. `#` starts a comment.

```yaml
"title": "Three pillars"
"type": "list"
"description": "Three equal cards under a heading, each with an icon and a sentence. For three parallel ideas."
"when_to_use":
  - "Three principles, benefits or options of equal weight"
  - "A summary of three things the audience should remember"
"tags": ["pillars", "three", "summary", "cards"]
"canvas":
  "width": 1280
  "height": 720
  "background": "#f8fafc"
elements:
  "heading":
    "kind": "text"
    "x": 64
    "y": 56
    "text": "Heading goes here"
    "fontSize": 48
    "color": "#0f172a"
    "bold": true
    "w": 1100
  "card1":
    "kind": "shape"
    "form": "rect"
    "x": 64
    "y": 200
    "w": 352
    "h": 300
    "fill": "#ffffff"
    "stroke": "#cbd5e1"
    "radius": 20
    "shadow":
      "dx": 0
      "dy": 6
      "color": "#e2e8f0"
  "icon1":
    "kind": "image"
    "x": 96
    "y": 232
    "w": 80
    "h": 80
    "asset": "pillar.png"
    "alt": "Pillar"
  "line1":
    "kind": "line"
    "points": [424, 350, 464, 350]
    "color": "#6366f1"
    "width": 5
    "arrow": true
groups:
  "intro":
    "name": "Heading"
    "notes": "Say why these three matter."
    "elements": ["heading"]
  "one":
    "name": "First pillar"
    "notes": "Describe the first pillar."
    "elements": ["card1", "icon1"]
```

### Top level

| Key | Notes |
|---|---|
| `title` | Shown in the picker. |
| `type` | One lowercase word: `flow`, `timeline`, `list`, `comparison`, `cycle`, `hierarchy`, `stack`, `title` (any word allowed). |
| `description` | One or two sentences: what the slide looks like and what it is for. This is what search and the AI read. |
| `when_to_use` | 2 to 4 lines, each a situation ("A pipeline where each stage hands its result to the next"). |
| `tags` | 4 to 8 lowercase words people would search for. |
| `canvas` | `width`, `height` (10 to 20000), `background` (`#rrggbb` or `transparent`), optional `image` (a picture behind everything). Use 1280x720 or 1920x1080 unless the layout is deliberately tall or wide. |
| `elements` | Ordered map; **first is drawn at the back**. Up to 160. |
| `groups` | Ordered map of steps. Optional; an element in no group is visible from the start. |
| `extend` | Optional; what can be added (below). |

### Elements

Element ids: letter first, then letters, digits, `-`, `_`; up to 64. Name them by role and number (`card2-head`, `cap3`) because the AI addresses them by id.

- **text**: `x y text fontSize color` plus `bold`, `font` (`serif`/`mono`), `w` (wrap width), `align`. Always give a `w` for anything longer than a word, so the text wraps inside its card.
- **shape**: `form` (`rect`, `ellipse`, `triangle`, `diamond`, `chevron`, `polygon` with flat `points` as fractions `[0.5, 0, 1, 1, 0, 1]`), `x y w h fill`, optional `stroke strokeWidth radius opacity` and `shadow` (a nested map with `dx`, `dy`, `color`, as in the example).
- **image**: `x y w h asset alt`; `asset` is a png/jpg/gif/webp file in the template's folder.
- **line**: `points` (flat x, y pairs, absolute canvas coordinates, at least two points), `color width`, optional `arrow: true`, `dash: [10, 8]`, `smooth: true`.

### Groups (steps)

`name` (1 to 4 words), `notes` (placeholder narration written as real guidance for whoever fills it), `elements` (ids revealed by this step, **each element in at most one group**). Put a card, its icon, number, heading and body in the same step, and the arrow leading to it. Elements that stay put (title, background shapes) go in the first step or in none.

**Narration rule**: every `notes`/`narration` is the words the instructor says aloud, in their voice, never an instruction to the instructor ("Ask the learners...", "Pause", "Point out..."). `dp validate` notes sentences that read as instructions; rewrite them (see `write-narration`).

A group may carry `motion` (animation); this is for advanced templates, so read `ED3-` examples in `templates/EDv3/` before writing one.

### Extensions (optional)

Lets a slide add one more unit (a card, a row). Only for layouts where the units are in an even row or column. Copy and adapt an existing one (`key-highlights` for a row of cards that squeeze closer, `ED-pipeline` for a canvas that grows). Each entry: `label`, `unit` (the element ids of the last unit), `axis`, `pitch` (distance between units), `count`, `max`, `layout` (`fit` with `span`, `family`, `squeeze`; or `grow` with `move`, `stretch`), `text` (placeholder text for the copy), `renumber`, `step_name`, `step_notes`. Test it: make a slide with `--extend` and read the result.

## Design rules for a good template

- **Every project needs a title-slide template** (type `title`, with elements `title`, `subtitle`, `learn-heading`, `learn-1` to `learn-3`), because every presentation starts with one. `dp title-init $PROJECT` writes the two defaults; edit them or add your own to match the project's look.

- **Placeholder text that models the real thing**: realistic length, not "Lorem ipsum". The AI keeps replacements near the placeholder's length, so what you write sets the limit.
- **Slack**: leave about 30% room in every text box, so a slightly longer sentence still fits.
- **Margins**: 64 at 1280x720 (96 at 1920x1080). Nothing outside the canvas.
- **Contrast**: text and background at least 4.5:1. One accent colour plus neutrals; match the family.
- **Hierarchy**: heading 44 to 56, sub-heading 24 to 32, body 20 to 28 at 1280 wide.
- **One idea**: if the layout needs more than about 70 elements, split it.
- **Alt text** on every image.
- Do not copy pictures from the web. Reuse library pictures (copy them from `images/...` into the template's folder under a simple name).

## Check

```bash
node skills/tools/dp.mjs check-templates "$PROJECT"                      # parse, images present, steps and extensions refer to real elements
node skills/tools/dp.mjs new-slide <presentation-dir> try-it --project "$PROJECT" --template three-pillars --dry-run
```

Then make a real slide with replacement text and read the printed result. If a visual check is possible (`npm run dev`, then Templates in the app), look at the template there: only the app shows overlaps.
