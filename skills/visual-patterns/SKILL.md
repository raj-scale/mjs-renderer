---
name: visual-patterns
description: Build a catchy, picture-first slide (a hero idea, a journey of icons, counting numbers, before and after, a chat, a checklist) from a few words. Use for most story pages, instead of cards of text; the layout, pictures and animation are built in and the words on screen are capped.
---

# Visual patterns

A slide is a picture first and words second. Anything the speaker can *say* belongs in the narration (`say`), not on the slide. `dp new-pattern-slide` takes a tiny JSON spec, enforces a word budget, and builds an animated scene with icons, in the project's palette.

```bash
dp new-pattern-slide "$PRES" 03-flow --project "$PROJECT" --spec flow.json --palette night   # add --dry-run to check
dp preview "$PRES"      # LOOK at the PNGs
```

## Pick the pattern from the page

| The page is about... | Pattern |
|---|---|
| One idea or a promise ("a call becomes a chat") | `hero` |
| A process or pipeline of 3 to 6 stages | `journey` |
| Facts that are numbers (13 checks, 20%, 72 calls) | `bignumber` (1 to 3) |
| Old way versus new way, spoken versus typed | `beforeafter` |
| A conversation, a transcript, a chat | `chat` (2 to 8 bubbles) |
| A short list that gets ticked off | `checklist` (2 to 7 items) |
| Connected parts, a structure, an architecture | not a pattern: use `diagram-kit` |
| Something custom that moves | `animated-scene` |

Alternate patterns through a deck; two of the same kind in a row feels flat.

## Specs

Every spec has `pattern`, `title` (at most 10 words) and a `say` (narration, the speaker's own words, never instructions) for each step. Tones: amber, indigo, purple, green, pink, grey. Icons: globe, sparkle, book, database, headset, chart, users, shield, folder, gear, search, download, upload, bolt, flag, lock, layers, target, loop.

```json
{ "pattern": "hero", "title": "One call in, one chat out", "icon": "headset", "tone": "indigo",
  "headline": "A phone call becomes the chat the customer would have typed", "say": "...", "sub": "optional line", "saySub": "..." }

{ "pattern": "journey", "title": "From call to graded chat", "steps": [
  { "icon": "headset", "label": "Golden call", "note": "optional, 10 words", "tone": "indigo", "say": "..." } ] }

{ "pattern": "bignumber", "title": "The checks", "items": [
  { "value": 13, "prefix": "", "suffix": "%", "icon": "shield", "label": "code checks per chat", "say": "..." } ] }

{ "pattern": "beforeafter", "title": "Change the channel",
  "before": { "label": "Spoken", "text": "...", "say": "..." }, "after": { "label": "Typed", "text": "...", "say": "..." },
  "takeaway": "optional line", "sayTakeaway": "..." }

{ "pattern": "chat", "title": "A chat from a call", "bubbles": [
  { "who": "customer", "text": "...", "say": "..." }, { "who": "bot", "text": "...", "say": "..." } ] }

{ "pattern": "checklist", "title": "What a conversion keeps", "items": [ { "text": "Every fact", "say": "..." } ] }
```

## Word budget (the command refuses more)

Headline 14 words, label 5, note 10, card or bubble 24, checklist item 9, title 10. A number is a number: put the unit in `suffix`. If the page has more to say, split it into two slides or move it into the narration; do not shrink the font.

## Rules

- Search the image library first for a logo or photo the story needs (`choose-images`); the built-in icons cover generic ideas.
- One idea per slide, and one new thing per step.
- Narration still follows `write-narration`.
- The patterns use the dark `scene-dark` template unless you pass `--template scene-light`.
