---
name: effects
description: The reference for every effect a slide step can run (type, pop, show, hide, draw, move, dim, undim, settext, recolor, pulse, travel, scale, count, camera): what each does, what it can target, its fields, and the commands that add it to a step of any slide (template, Mermaid, diagram kit, custom or scene). Read it whenever a step should do more than appear.
---

# Effects

A step (group) reveals things. An **effect** is what happens in that step beyond the reveal: a number counts up, a card slides, the view flies to a detail. There are 24, they are the same on every kind of slide, and any skill can add any of them with `dp add-effect`. This file is the one place that lists them.

## Add, list, remove

```bash
dp effects "$PRES" 03-growth                                  # the slide's props and each step's effects
dp add-effect "$PRES" 03-growth --step @2 --type count --target num1 --from 0 --to 50 --text "{n}K" --duration 1.5
dp add-effect "$PRES" 03-growth --step "Bars grow" --type dim --target card1 --timing after
dp remove-effect "$PRES" 03-growth --step @2 --id e3-count
```

- `--step` is the step's id, `@N` (the Nth step, counting from 1) or its exact name.
- `--target` is a **prop id** (what `dp effects` or `dp template` lists), or, for `show` and `hide` only, a diagram **element key** (`n:A`, `g:n-B`) that the slide already puts in a step.
- Options for all effects: `--timing with|after` (`with` starts as the step starts; `after` waits for the step's own reveal), `--delay s`, `--duration s` (default 0.8), `--trigger click` (waits for the presenter's click), `--id name`.
- Errors name the exact problem (a count on a shape, a prop that does not exist, a missing `--to`) and nothing is written.

## Shortcuts

Three things people ask for are built from the effects above, so they have commands instead of effect types:

```bash
# several props in order, one effect each, a delay between them: --target takes a list, --stagger the seconds
dp add-effect "$PRES" 03-growth --step @2 --type show --target card1,card2,card3 --stagger 0.3

# one prop replaces another in the same place (a hide plus a show, centred on the old one); the new prop must belong to no step
dp swap "$PRES" 03-growth --step @3 --from before --to after --duration 0.8

# a panel over a region that goes away on the next click (slides off to the right, or --how fade; --dir left|top|bottom)
dp cover "$PRES" 03-growth --step @2 --x 900 --y 300 --w 420 --h 220 --color "#1e293b"
```

Use `swap` for before and after, a corrected version or a changed state; `cover` to hide an answer until the room has guessed; `--stagger` for a list, a row of cards or dots that arrive in order inside one click. A cover is a panel in the colour you give: match the slide's background so it reads as a blank area, or use a contrasting colour for a "?" card.

Scene slides (`animated-scene`) write their effects from the spec's beats, so you rarely need `add-effect` there; use it to add what a scene move does not cover (`draw`, `travel`, `pulse` on its own).

## The 24 effects

| `--type` | What it does | Target | Extra options | When to use |
|---|---|---|---|---|
| `type` | Types a text prop out letter by letter as it appears. | text prop | | One key sentence, a definition or a quote the audience should read as you say it. Not for labels or lists. |
| `pop` | A prop appears with a scale-and-fade. | any prop | | Cards, icons and badges that arrive one at a time; a small surprise on a new item. |
| `show` | A prop, or a hidden diagram element, fades in. | prop or element | | The default reveal for anything: a caption, a note, a hidden node or arrow you want to bring in quietly. |
| `hide` | A prop or diagram element fades out. | prop or element | | Something that is finished or no longer true: an old step, a wrong answer, a placeholder before the real thing. |
| `draw` | A pen-drawn prop is drawn stroke by stroke. | drawing prop | `--pen false` hides the little pen | An underline, circle or arrow that should look hand-drawn, to point at one thing. Use once or twice a slide. |
| `move` | Slides a prop by an offset from where it is at this step. | any prop | `--dx`, `--dy` (diagram units); `--to 0` also fades it out on the way | Something going somewhere: money, data or a request travelling, a card sliding to its new place, before and after. |
| `dim` | Fades a prop back (to 35%) so others stand out. | any prop | | Focus: fade the finished or background items when the next one is the point. |
| `undim` | Brings a dimmed prop back to full strength. | any prop | | Bring things back after a focus, such as a recap step that shows the whole picture again. |
| `settext` | Changes the words a text prop says from now on. | text prop | `--text` | A label or status that changes: Pending to Approved, a question that becomes its answer. |
| `recolor` | Changes a text's colour or a shape's fill from now on. | text or shape prop | `--color #rrggbb` | A state change with meaning: a box turns red for a problem or green for fixed. Pair with `settext` for the words. |
| `pulse` | Sends a ring out from a prop to draw the eye. | any prop | `--color` | "Look here": the one thing the narration is about right now. Do not pulse more than one thing at a time. |
| `travel` | Runs a packet along a line. | drawing prop | `--color` | A flow along a drawn line: a request, a payment or a packet moving between two points. |
| `scale` | Grows or shrinks a prop about its centre. | any prop | `--scale` (1 = as drawn, 0.1 to 10) | Emphasis by size: a figure or card that matters grows; a side item shrinks away. |
| `count` | Rolls a number up or down in a text prop. | text prop | `--from`, `--to`, `--text` with `{n}` (such as `"{n}%"`), `--decimals` | A number that is the point of the step: a total, a percentage, growth. Pair with a `{n}` template for units. |
| `camera` | The presentation view flies and zooms to a prop. | any prop | `--scale` (multiple of the whole slide; 1 = the wide shot) | A detail too small to read at full view, or moving the audience's eye across a big slide. Zoom 1.5 to 2.5; the next step without one returns to the wide shot. |
| `rotate` | Turns a prop to an absolute angle about a pivot. | any prop | `--to` degrees (clockwise), `--px`, `--py` pivot as fractions of the prop's box (0.5 is the centre) | A dial or needle, an arrow that changes direction, an icon that tilts or turns over. The pivot also moves a `scale` on the same prop. |
| `fill` | Shows a fraction of a prop, growing from one edge. | any prop (a bar or line is the usual one) | `--to` 0 to 1, `--from` start (default 0: the prop starts empty), `--dir left\|right\|top\|bottom` the edge it grows from (default left; `bottom` rises) | Progress, proportions, percentages, capacity. Use two steps for a bar that fills in stages. A ring is not supported yet. |
| `strike` | Draws a line through a text, shape or image. | text, shape or image | `--color` (default red), `--to 0` takes the line away | Wrong options, outdated steps, items being removed. |
| `blur` | Keeps a prop visible but unreadable. | any prop | `--to` pixels (default 12), `--to 0` makes it sharp | Teasing an answer or result before the room has guessed: blur it in the first step, sharpen it in the reveal step. |
| `spotlight` | Darkens everything outside one prop. | any prop | `--to` darkness 0 to 1 (default 0.7), `--to 0` switches it off | Directing attention on a dense slide without a camera move. One at a time; switch it off before the next. |
| `slide` | The prop comes in from a side, fading in as it goes. | any prop | `--dir left\|right\|top\|bottom` the side it comes from (default left), `--dx` how far (default 160) | Left-to-right sequences, timelines, before and after. It is an appearing effect, like `pop`. |
| `encircle` | Draws a ring or box round a prop; it stays until taken away. | any prop | `--form ring\|box` (default ring), `--color`, `--to 0` removes it | Pointing at one item among many, marking an anomaly. It stays on, so it also says "this one" on later steps; remove it when you move on. |
| `stamp` | Drops a check or cross on a prop's top-right corner (past the last letter, for a text). | any prop | `--form check\|cross` (default check), `--color`, `--to 0` removes it | Judging answers live, passing or failing items, a quiz. |
| `mark` | A marker colour behind a text, or an underline beneath it. | text prop | `--form marker\|underline` (default marker), `--color`, `--to 0` removes it | A key term in a sentence, a number in a table, a line of code. |

`move` also takes `--via "x,y;x,y"`: points to pass through, as offsets from where the prop starts, joined by a smooth curve ending at `--dx`, `--dy`. Use it when the route matters (a curve around something, an arc), not for a straight slide.

Also: `move`, `scale`, `count`, `camera`, `rotate` and `fill` take `--ease smooth|linear|snap|spring`.

Rules that are easy to get wrong:

- A prop that an appearing effect (`type`, `pop`, `show`, `draw`, `slide`) targets is **hidden until that effect runs**, not until its step. Use one of them instead of listing the prop only in the step when you want it to arrive with a style.
- Effects change state **from then on**: a `move`, `recolor`, `scale`, `settext` or `dim` stays until another effect changes it. A step with no `camera` effect returns to the wide shot.
- Effects run in list order within a step. Stagger with `--delay` or `--timing after`.
- Diagram elements (Mermaid nodes, kit units) only take `show` and `hide`. To dim, pulse or recolor something in a diagram, put a prop over it.

## Choosing, not decorating

- One purpose per effect: `dim` to focus, `pulse` to point, `count` for a number that matters, `move` to show something going somewhere, `camera` to zoom to a detail.
- One or two effects a step, three at most; `after` and a delay for a sequence of 3 to 6 things; the same effect used the same way across slides so the deck feels like a set.
- Everything popping, pulsing and moving at once reads as noise. If a step is only "this appears", give it no effect.
- Pick the style by content: `type` for one key sentence, `draw` for an underline or arrow, `pop` for cards, `slide` for a sequence, `show` for everything else.
- `encircle`, `stamp`, `mark` and `strike` stay on the prop through later steps until you remove them (`--to 0`); one mark of each kind per prop, and a second one replaces the first.
- `blur` hides an answer only visually: the words are still in the file. Do not use it to keep something secret.

## Which skill builds the slide, and how effects go in

| Slide made with | Effects come from |
|---|---|
| a template (`fill-templates`), a Mermaid flowchart (`mermaid-slides`), a kit diagram (`diagram-kit`) | `dp add-effect` after the slide is built. Props you add for the purpose (a highlight box, a callout text) come from `custom-slides`. |
| a custom slide (`custom-slides`) | the `effects` list on a step in the slide spec, or `dp add-effect` afterwards. |
| an animated scene (`animated-scene`) | the beats' moves (`enter`, `exit`, `move`, `scale`, `highlight`, `dim`, `undim`, `recolor`, `text`, `count`, `camera`, `rotate`, `fill`, `strike`, `blur`, `spotlight`, `encircle`, `stamp`, `mark`), or `dp add-effect` for the rest. |

Check with `dp validate "$PRES"` (it flags an effect that points at nothing) and `dp outline`. You cannot see the motion; say in your hand-over which effects you added so the user can step through and judge them.
