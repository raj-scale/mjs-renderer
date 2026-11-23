# SVG samples

Standard SVG files for trying SVG import and for tests (`tests/svgSanitize.test.ts`, `tests/svgUnits.test.ts`, `e2e/svg.spec.ts`). None needs a particular drawing tool. Three come with a `.json` (groups, narration, an always-visible title), so choosing this folder as the library lists them as finished presentations: `layered-architecture`, `steps-convention`, `flat-no-ids`. The others appear as presentations with no groups yet. Saving writes back into these files, so copy the folder first if you want to keep them as they are.

| File | Structure it covers |
|---|---|
| `layered-architecture.svg` | Meaningful ids, nested `<g>`, a dashed container and three layer bands holding boxes (rect plus text in one group), ellipses, a `<defs>` marker, five marker arrows as paths, a background rect and a title as baseline candidates |
| `flat-no-ids.svg` | No ids, no `viewBox` (only width and height), shape and label as siblings, arrows as `line` plus `polyline`, a curved dashed return path: exercises key fallback, normalisation and glue |
| `steps-convention.svg` | Groups with ids `step-1` to `step-3`, for the "import ids like step-N as groups" task |
| `hostile.svg` | **Unsafe on purpose.** `<script>`, `on*` handlers, `javascript:` links, external `href`, `url()`, `@import`, `foreignObject` HTML with handlers, SMIL that sets handlers. After sanitising, `window.__dpPwned` must stay unset, nothing may load from `example.invalid`, and `ok-box` and `ok-text` must survive |
| `excalidraw-plain.svg` | Real Excalidraw export: flat, no ids, rect and text as siblings, arrows as a group of three path groups, inlined font |
| `excalidraw-embed.svg` | The same scene exported with the scene embedded in `<metadata>` (ids, container binding, arrow bindings, groups); see `spike/SVG_FINDINGS.md` |

Do not open `hostile.svg` directly in a browser tab you care about; its handlers are real.
