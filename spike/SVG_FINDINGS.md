# SVG import spike: findings

Scope: how well can an arbitrary SVG be split into revealable units? Measured on real output of `@excalidraw/utils` 0.1.8 (`exportScene`, type `svg`), run in Playwright Chromium. Scripts: `excalidraw/export.mjs` (builds three exports: `base`, `embed` = `embedScene: true`, `moved` = box moved and title edited), `excalidraw/measure.mjs` (maps ids, measures bboxes, tests the heuristics). The scene is a small architecture diagram: three labelled boxes, two bound arrows, a dashed container with a label, a two-shape Excalidraw group, a loose note and a title.

Re-run: `cd spike && npm i && npx esbuild excalidraw/entry.js --bundle --format=iife --outfile=excalidraw/bundle.js --log-level=error && node excalidraw/export.mjs && node excalidraw/measure.mjs`. `bundle.js` is generated (about 20 MB), so do not commit it.

## Only Excalidraw was measured

draw.io, Figma and Inkscape were not generated here: there is no programmatic exporter in this environment. Their notes below are expectations from memory, not measurements. Real exports from the author's own tool are needed (see `TODOS.md`, Phase 18).

## What an Excalidraw SVG looks like (measured)

- The root has both `viewBox` and `width`/`height`. A full-size background `<rect>` comes first. Plus `<metadata/>`, empty `<mask/>` elements between arrows, and a `<style class="style-fonts">` with the font inlined as a `data:` URL, so it renders offline.
- **No `id` or `data-*` attributes anywhere.** Elements are flat sibling `<g transform="translate(..) rotate(..)">`, in z-order.
- A labelled box is two sibling `<g>`s: the shape and its text. Confirmed: revealing one without the other would look broken.
- A shape `<g>` can hold two paths: a fill path (`stroke="none"`) and an outline path (`fill="none"`).
- An arrow is one outer `<g>` holding three inner `<g>`s with one path each (shaft plus two arrowhead strokes).
- Excalidraw groups (`groupIds`) are not represented in the SVG at all.
- A container (dashed box with fill) is just a shape `<g>`. Its children are not nested in it.
- Text is a real `<text>` (good for measuring and for `getBBox`).

## Finding 1: `embedScene` gives exact structure

With `embedScene: true`, the SVG carries the scene as a comment payload in `<metadata>`: `<!-- payload-start -->` base64 of JSON (read as latin1) whose `encoded` field is zlib-deflated JSON. Decoded, it has every element's `id`, `type`, `containerId` (bound text), `startBinding`/`endBinding` (arrow endpoints) and `groupIds`.

The 14 scene elements matched the 14 top-level element `<g>`s one to one, in DOM order (text versus non-text agreed for every index). That gives stable `g:<id>` keys, exact label-to-shape binding, exact arrow endpoints and Excalidraw groups, with no heuristics.

Caveats: this assumes one top-level `<g>` per non-deleted element. Untested: frames, images, embeddables, deleted elements, other Excalidraw versions. The mapping must be validated at import (count and text/non-text agreement) and fall back to the heuristic path on mismatch. The importer must also decode untrusted payload data safely (size cap, no code paths).

## Finding 2: without the payload, geometry heuristics work for labels, not yet for arrows

On the `embed` export, with ground truth from the payload:

- **Text glue** ("a text joins the smallest non-text shape whose bbox fully contains it"): 3/3 bound labels recovered. The container's own loose label (`vpc-label`) is also attached to the container, which is the right answer. The title and the note had no host and stayed loose.
- **Arrow endpoints** (nearest rectangle to the arrow bbox ends): wrong. `ab` was guessed as A to vpc and `bc` as vpc to vpc, because the container encloses the endpoints. Fix to carry into the design: exclude containers, or rank candidates by distance then by smallest area. Treat the result only as a suggestion; it must not decide reveal.

## Finding 3: re-export stability

Ids come from the author's tool, not from the SVG. In Excalidraw they persist in the `.excalidraw` file, so the embed path keeps keys stable across edits. Without the payload there is nothing to match on except structure: top-level index paths shift when an element is added or removed, so the fallback needs fingerprints (tag, text, bbox) and a manual remap step. The `moved` export kept the same 14-element structure, so index paths held for a move or a text edit but would not for an insert.

## Expectations for other tools (unverified)

- **draw.io**: text usually in `foreignObject` (HTML), one `<g>` per cell, ids only with certain export options; an embedded `mxfile` may exist in a `content` attribute.
- **Figma**: layer names become `id`s, nesting is preserved, so `g:<id>` keys and the layers panel work well.
- **Inkscape / Illustrator**: ids and nesting present, quality depends on how the author grouped things.

## Consequences for the design

1. Importer pipeline with two key sources: embedded payload (Excalidraw), else element ids, else index path. Unit extraction is a pure function over a measured scene tree.
2. Leaf-set units (toggle opacity on paint leaves, never an ancestor `<g>`) still hold: in Excalidraw's flat structure each unit is one or more top-level `<g>`s.
3. A payload-aware adapter can pre-fill units, glue, arrow endpoints and groups. The heuristic path stays as the generic fallback.
4. Fonts: Excalidraw inlines them, so no network is needed. Other tools may reference web fonts, so warn on external URLs.
5. Security: the payload and the SVG are both untrusted input.
