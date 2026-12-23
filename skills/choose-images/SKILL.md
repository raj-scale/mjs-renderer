---
name: choose-images
description: Find and use pictures from a Diagram Player project's shared image library (icons, logos, model chips, status marks, diagram parts) on a slide. Use when a slide would be clearer or more engaging with an icon, logo or picture, and when swapping a template's placeholder icon.
---

# Images from the project's library

The project keeps its pictures in `$PROJECT/images/` (the folder named by `images:` in `project.yaml`). It has sub-folders (`general-icons`, `status-icons`, `company-logos`, `tech-logos`, `ai-model-chips`, `light-background-icons`, `diagram-parts`, `photos-and-screenshots`, ...). Each sub-folder's `images.yaml` gives every picture a description and tags, and the root `images.yaml` describes each folder.

**Prefer the library, and draw only what it lacks.** Order of preference:

1. **A picture from the library.** Search with two or three synonyms first (below). This is the default.
2. **A picture the user gave you** (a path).
3. **A picture you draw**, only when the library has nothing suitable (for example a "scammer" or "wire transfer" icon). Draw a simple flat icon as an SVG and add it with `dp new-image` (see "Drawing a missing picture"). Do not draw a picture that the library already has in a different style: change the slide to fit the library instead.

Never download pictures from the web and never invent file names. If a drawn icon would not look good (a photograph, a real person's face, a company logo), use a shape or text, or say a picture is missing.

## Search

```bash
dp images $PROJECT                    # lists the folders and what each is for, plus the first pictures
dp images $PROJECT database           # words must all match (name, tags, description, folder)
dp images $PROJECT checkmark approve
```

Output is `path` (relative to the project) then description and tags:

```
images/status-icons/check-mark-olive.png
    A green check mark
    tags: approve, correct, status, ...
```

Try two or three synonyms ("database", "storage", "data") before giving up. Prefer the library's own words; read the folder descriptions with no search words to see what is where.

## Choose well

- **Background**: `light-background-icons` are dark-stroke outlines for **light** slides. For dark templates (the `ED-`/EDv1-3 deck templates have deep navy backgrounds) pick icons that read on dark: coloured badges, white-on-dark discs, or the template's own icons. When unsure, keep the template's placeholder icon.
- **Style**: use pictures from the same folder on one slide, and the same folder across a presentation. Mixed line weights and colours look accidental.
- **Meaning**: each image should say something. Use an icon to stand for the thing named (a database for "store", a gear for "configure"); use a logo only when talking about that product or company.
- **Logos** (`company-logos`, `tech-logos`) are trademarks of their owners. Use them to refer to the company or product, never to imply endorsement; mention in your hand-over that logos are used.
- **Count**: one picture per card or step; no more than about six on a slide.
- **Format**: PNG, JPEG, GIF or WebP, up to 8 MB. A library `.svg` is converted to a 512-pixel-wide PNG for you (this needs Playwright's Chromium; the command says if it is missing). Slide images are copied into the slide's `<name>.assets/` folder, so the slide keeps working if the library moves.

## Use

On a template slide, an **image element** (see `dp template`) is replaced with:

```bash
--image agent1=images/light-background-icons/user.svg
```

The picture is scaled to fit inside the element's box, keeping its proportions, and centred. Only elements of kind `image` can be replaced. A template with no image element for the place you want cannot grow one; use a different template or `custom-slides`.

On a custom slide, give an image prop's `asset` as the library path and omit `h` (or `w`); the command works out the other side from the picture:

```json
{ "id": "db", "kind": "image", "asset": "images/general-icons/database.png", "alt": "Database", "x": 80, "y": 200, "w": 160 }
```

## Always write alt text

For custom image props set `"alt"` to a short phrase naming what it shows ("Database", "OpenAI logo"). For template images the template's alt text stays; if you swap the picture, it keeps the old alt text, which may now be wrong. Prefer swapping an icon for one that matches the old alt text, or note the mismatch for the user.

## Drawing a missing picture

Only after searching. Write a small SVG (a `viewBox` such as `0 0 120 120`, flat colours, no text unless it is one or two characters, no scripts, no outside links) and add it to the library, where it can be searched and reused:

```bash
dp new-image $PROJECT scammer --svg /tmp/scammer.svg \
  --description "A masked person in a dark hoodie, for a scammer or fraudster" \
  --tags scammer,fraud,criminal,mask,person,icon
```

- The command refuses an unsafe SVG (scripts, event handlers, outside addresses, over 200 KB, no `viewBox`).
- It searches the library with your tags. If two or more tags match an existing picture it lists those and stops: use one of them, or run it again with `--reason "why none of these fits"` (the reason is printed in the result, so keep it honest and short).
- The picture goes in `images/generated-icons/` with a description and tags, so the next search finds it. Use the path it prints as the slide image's `asset`; an SVG is turned into a PNG when a slide uses it.
- Colours must read on the slide's background: bright or mid-tone shapes on a dark slide, dark strokes on a light one. Keep one style across the icons you draw for a deck.
- Mention in your hand-over which pictures you drew.

## Pictures that are not in the library

If the user supplies a file, pass its path (absolute, or relative to where you run the command) the same way: `--image hero=/path/to/photo.jpg`. File names must be letters, digits, space, `-`, `_`, `.`, and end in `.png`, `.jpg`, `.jpeg`, `.gif` or `.webp` (an `.svg` becomes `.png`). Large photographs slow the presentation window: keep them under about 2 MB; tell the user if one is bigger.

To add pictures to the library permanently, put them in a sub-folder of `images/` and add an entry per file to that folder's `images.yaml`:

```yaml
images:
  "database.png":
    description: "A database cylinder"
    tags: ["database", "storage", "data", "icon"]
```

Describe what the picture shows and add 3 to 6 tags a person would search for (the object, its meaning, its style). Do this only when asked.
