---
name: fill-templates
description: Choose a template from a Diagram Player project's templates/ folder and fill it with the real content to make a slide, including swapping text and images, writing step narration and adding stages, rows or cards to extensible templates. Use for most slides in an AI-built presentation.
---

# Slides from templates

A **template** is a ready-made layout (title, cards, arrows, icons) whose elements are grouped into steps. Making a slide copies it, and you then replace the placeholder text, pictures and narration. The result is an ordinary slide the user can still edit in the app.

Work with the `dp` command (`node skills/tools/dp.mjs`, run from the repository root). `$PROJECT` is the project root. See `build-presentation` for the layout.

## 1. Choose

The first slide of every presentation comes from a template of type `title` (`title-slide-dark` or `title-slide-light`; `dp title-init $PROJECT` writes them): the title, one line on the topic and up to three things the learner will be able to do. See `build-presentation`.

```bash
dp templates $PROJECT                 # everything
dp templates $PROJECT timeline        # words match title, type, description, when-to-use and tags; best first
dp templates $PROJECT compare pros cons
```

Each entry shows the **type**, a description, **use when** lines, the canvas, the number of elements and steps, and **can add: card (+1)** if it is extensible. Pick the one whose *use when* matches the point of your slide, then check it fits your content:

- Count: does the template have the number of items you need? Three cards for three points. An extensible template may grow (see 4); a non-extensible one may not. Never squeeze five points into three cards; choose another template or split the slide.
- Tone: a dark template next to a light one looks like two decks. Stay in one family (`EDv1/`, `EDv2/`, `EDv3/`, or the plain ones) within a presentation. EDv3 templates are **animated** (packets, counters, highlights as steps advance); use them for the slides where motion explains something, and say so.
- Canvas: `1280x720` and `1920x1080` slides can sit in one presentation but scale differently; keep one.

## 2. Look inside

```bash
dp template $PROJECT key-highlights
```

It lists every **element** with its id, kind, position and current text, then the **steps** (which elements each one reveals, and its placeholder narration), then **extensions**.

- Only **text** elements take `--text`; only **image** elements take `--image`. Shapes and lines are decoration and cannot be edited by the command.
- Element ids are your handles: `heading`, `card2-body`, `cap3`. Do not guess; copy them from this output.
- A step named after a content row (`agent1`) is the id you pass to `--notes` and `--name`.

## 3. Make the slide

```bash
dp new-slide "$PRES" 03-sequential --project "$PROJECT" --template sequential-flow \
  --text title="How a request is handled" \
  --text subtitle="Three agents, one direction" \
  --text cap1="Planner" --text cap2="Researcher" --text cap3="Writer" \
  --text note1="State lives in a shared blackboard" \
  --text banner-text="Each agent only sees the previous result" \
  --image agent1=images/light-background-icons/user.svg \
  --name agent1="Planner" --notes agent1="The planner turns the request into a short list of tasks, so nothing downstream has to guess what was asked." \
  --notes input="..." --notes agent2="..." --notes agent3="..." --notes output="..." --notes notes="..." \
  --tags agents,pipeline
```

- `$PRES` is the presentation folder (`dp new-presentation` printed it). The slide name is the second argument; it becomes `<name>.json` and `<name>.svg`.
- Options can repeat. `--notes` and `--name` take a step id from `dp template`, or `@N` for the Nth step. Text values with quotes or `$` need shell quoting; use single quotes around the value when in doubt.
- The command prints the finished slide (steps, element ids, text, narration). **Read that output**: it is your proof that every placeholder was replaced.
- The same command with different values makes a second slide from the same template.

**Narration rule**: every `notes`/`narration` is the words the instructor says aloud, in their voice. Never an instruction to the instructor ("Ask the learners...", "Pause", "Point out..."). `dp validate` notes sentences that read as instructions; rewrite them (see `write-narration`).

### Fitting text

Templates are drawn for their placeholder text. Wrapped text boxes have a width (`w`) and the layout below them does not move, so:

- Keep each replacement **no longer than about 1.3 times** the original (count characters in the `dp template` listing). Short is always safe.
- A label inside a card (`cap1`, `card2-head`) should be 1 to 3 words; a body line 6 to 12 words. A big statement may be up to the length of its placeholder, not more.
- Numbers and labels like `01` keep their format.
- `validate` estimates overflow and flags text that probably runs past the bottom or off the canvas. It cannot see overlaps inside the slide: keep to the length rule, then `dp preview` the slide to look at it and let the lint check it.
- Delete nothing. If a template has four cards and you have three points, pick a three-card template, or fill the fourth with something true and useful (a takeaway), or use `custom-slides`.

## 4. Add stages, rows or cards

If the listing says **can add**, `--extend id=N` copies the last unit N times, makes room (units move closer or the canvas grows) and adds each copy as its own step right after the one it was copied from.

```bash
dp new-slide "$PRES" 05-pillars --project "$PROJECT" --template key-highlights \
  --extend card=1 \
  --text card4-head="Fourth" --text card4-body="..." \
  --text card4-head-c1="Fifth" --text card4-body-c1="..." --text card4-num-c1="05"
```

- Extension is done first, then your `--text`, `--image` and `--notes` apply, so you can fill the new elements.
- **Copies get a `-c1`, `-c2` suffix** on every id (`card4-head-c1`, `card4-head-c2`); the first copy is `-c1`. After the command runs, read the printed list for the real ids.
- Each copy is a **new step placed right after the step that held the unit it copied**, named from the template ("Point 5") with generic narration. Step ids are random, so address steps by **position**: `--notes @6="..."` and `--name @6="..."` (`@N` is the Nth step, counting from 1, *after* extension). Find the positions first with `--dry-run`, which prints the finished slide and writes nothing:
  ```bash
  dp new-slide "$PRES" 05-pillars --project "$PROJECT" --template key-highlights --extend card=1 --dry-run
  ```
  Then run the same command with your `--text`, `--notes @N=...` options and without `--dry-run`. Remember to write narration for the new step too.
- The limit (`max`) is shown in the listing; asking for more fails with a message saying so.
- Text and numbering in copies are auto-incremented (`05` becomes `06`), but placeholder words are not; always replace them.

## 5. Pictures

Templates come with placeholder icons (`robot.png`, `in.png`). Keep them if they fit; swap them for something specific with `--image <element-id>=<library path>` (see `choose-images`). The picture is scaled to fit inside the element's box without distortion and centred.

## 6. Check

```bash
dp validate "$PRES"      # structure, images, overflow estimate, narration
dp outline  "$PRES"      # read every slide: no placeholders left
dp preview "$PRES"       # draw every step as a PNG and run the lint (overlaps, text out of its box); look at the images
```

Typical fixes: shorten text, add the narration you left out, replace a missing image path.

## Animated templates (EDv3)

An animated template's steps also *move* things: a counter changes, a marker travels, a layer is dimmed. That motion is part of the template and is kept. You only supply text, images and narration; do not try to edit motion. The step list from `dp template` shows `motion` lines so you can write narration that matches ("the packet now runs to stage 3").

## When nothing fits

Search again with different words (type, tag, the shape of the content). If still nothing, use `custom-slides`, or if the same layout will be needed repeatedly, create a template with `author-templates`.

**Effects.** A step can run any of the 24 effects (count up, move, dim, pulse, zoom the view and more), added with `dp add-effect` after the slide is built. The list, fields and pacing rules are in the `effects` skill.
