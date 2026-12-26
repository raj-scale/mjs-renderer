---
name: color-palette
description: The colour standard for every slide. A palette is one JSON file with the page and card surfaces, the text greys, the line colours and six named tones, each with a role it stands for (new, people, logic, service, record, context). Read it before choosing any colour; use roles and `$tokens`, not hex codes. Also how a new palette is added.
---

# Colour palette

Every slide you make takes its colours from a **palette**, so a whole deck looks like one thing and the same idea is the same colour on every slide. You do not pick colours. You say what a thing **means** and the palette supplies the colour.

```bash
dp palettes "$PROJECT"                     # the palettes, and the default one in full: every colour, tone and role
dp palettes "$PROJECT" --palette daylight  # another one
```

The palette a slide uses is, in order: `--palette <id>` on the command, a `"palette"` key in the spec, `palette:` in the project's `project.yaml`, else `night` (dark). A slide made with a palette records it, and `dp validate` then notes any colour on the slide that is not in it.

## 1. The roles (use these first)

Every palette defines the same six roles, so a spec written for one palette works with all of them.

| Role | Tone (in `night`) | Means |
|---|---|---|
| `new` | amber, with an accent outline | Added or changed by this proposal. Nothing else is amber. |
| `people` | indigo | Customers, agents, users and the front ends they use. |
| `logic` | purple | Application logic: the middle tier, gateways, orchestration. |
| `service` | green | Back-end services and data stores: APIs, databases, queues. |
| `record` | pink | Records and things to handle with care: transcripts, logs, audit trails, risks. |
| `context` | grey | Background, third parties, references: anything that is not the point. |

Rules that keep a deck consistent:

- **One meaning, one colour, across the whole deck.** If Databases is `service` (green) on slide 2 it is green on slide 3, even when the slide is about something else. Never recolour a thing to show a change; show it with `new`.
- **Amber (`new`) is for what is new.** On a "today" slide nothing is amber. On a "target" slide the existing system keeps its colours and only the additions are amber.
- **Three or four colours on a slide.** More than that and nothing stands out.
- **Pick by meaning, not by looks.** If no role fits, use `context` (grey) rather than inventing a colour.

## 2. Where you use them

**Diagram slides** (`diagram-kit`): give a node `"role": "service"`. A `tone` (`"tone": "green"`) also works and wins over a role; `"role": "new"` also gives the node the accent outline. Icons are drawn in the node's tone, so they follow automatically.

```json
{ "id": "CH", "title": "Chatbot UI", "icon": "sparkle", "role": "new", "col": 1 },
{ "id": "DB", "kind": "hub", "title": "Databases", "role": "service", "col": 5 }
```

**Custom and scene slides** (`custom-slides`, `animated-scene`): write a **token** wherever a colour goes (`color`, `fill`, `stroke`, a shadow's `color`, a scene layer's colours). `dp` replaces it with the palette's colour when it builds the slide. A token is `$` and a name:

| Token | Is |
|---|---|
| `$surface.bg` `$surface.card` `$surface.cardStroke` `$surface.glowA` `$surface.glowB` | the page and the cards |
| `$text.title` `$text.ink` `$text.sub` `$text.muted` `$text.chipInk` | text, strongest to faintest |
| `$line.flow` `$line.accent` `$line.chipStroke` | lines and outlines |
| `$tone.amber` `$tone.indigo` `$tone.purple` `$tone.green` `$tone.pink` `$tone.grey` | the six tones |
| `$role.new` `$role.people` `$role.logic` `$role.service` `$role.record` `$role.context` | the tone of a role |

```json
{ "id": "heading", "kind": "text", "text": "The data layer", "x": 64, "y": 56, "fontSize": 52, "color": "$text.title", "bold": true },
{ "id": "card", "kind": "shape", "form": "rect", "x": 64, "y": 220, "w": 360, "h": 200, "fill": "$surface.card", "stroke": "$role.service", "strokeWidth": 2 }
```

```bash
dp new-custom-slide "$PRES" 05-data --project "$PROJECT" --spec spec.json --palette night   # --background defaults to $surface.bg
```

Do not write hex codes for colours the palette has. A hex that is not in the palette is the one thing `validate` will flag: `colour(s) are outside the "night" palette`. (Images keep their own colours; a photo is not recoloured.)

## 3. Text on the page

Text colour is a palette choice too: `$text.title` for the headline, `$text.ink` for body and card titles, `$text.sub` for secondary lines, `$text.muted` for the faintest notes (nothing smaller than 20 px). On `night` (dark) all of these are light; on `daylight` they are dark. Because you write tokens, the same spec reads on either.

## 4. Adding a palette

A palette is a JSON file; nothing else changes. Copy a shipped one and edit it:

- **For one project:** `<project>/palettes/<id>.palette.json` (the `id` inside must match the file name, and cannot be `night` or `daylight`). Then `--palette <id>`, or set `palette: <id>` in `project.yaml` to make it the default.
- **For everyone (a developer):** put the file in `src/model/palette/palettes/`, import it in `src/model/palette/index.ts` and add it to `BUNDLED_PALETTES`. `tests/palette.test.ts` checks it.

The standard every palette must meet (the file is checked when it is loaded, and the error says what is missing):

```json
{
  "id": "night", "name": "Night", "version": 1, "mode": "dark", "description": "...",
  "surface": { "bg": "#0A0F1F", "glowA": "#27358F", "glowB": "#6B4A1C", "card": "#111832", "cardStroke": "#2B3452" },
  "text":    { "title": "#F4EFE2", "ink": "#F4F6FB", "sub": "#A3ADC6", "muted": "#7C86A0", "chipInk": "#D5DAE8" },
  "line":    { "flow": "#5A6585", "chipStroke": "#5A6585", "accent": "#FFB347" },
  "accentTone": "amber",
  "tones": { "amber": { "hex": "#E8A33D", "use": "New or changed." }, "...": "indigo, purple, green, pink, grey are required" },
  "roles": { "new": { "tone": "amber", "accent": true, "meaning": "..." }, "...": "people, logic, service, record, context are required" }
}
```

- Colours are `#rrggbb`. Every palette has **all six tones and all six roles** under those names, so a spec never has to change when the palette does. It may add more tones or roles.
- Keep the contrast: text on `surface.card` and on `surface.bg` at least 4.5 to 1; tones must read on the card.
- Never edit `night` to taste: a deck made with it would change. Add a new palette instead.

## 5. Checklist

1. `dp palettes "$PROJECT"`: know the roles before you write a spec.
2. Give every diagram node a `role`; write `$tokens` for every other colour.
3. Same thing, same colour, on every slide of the deck.
4. `dp validate "$PRES"`: no "outside the palette" notes.
5. `dp preview "$PRES"` and look: amber only on what is new, no more than four colours on a slide.
