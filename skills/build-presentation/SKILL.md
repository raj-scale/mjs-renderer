---
name: build-presentation
description: Build a complete Diagram Player presentation (a project section, a presentation folder and its slides) from a user's topic or brief. Use first, whenever the user asks to create, extend or restructure a presentation, talk, lesson, deck or set of slides for this app. It covers the folder layout, the dp.mjs command line, the slide types and the checks to run before handing over.
---

# Build a presentation

Diagram Player plays a slide **step by step**. The author splits each slide into **steps** (the app calls them groups); each click of Next reveals the next step and shows that step's **narration** to the presenter only. You write the files; the user opens the project folder in the app and presents.

Read this skill first, then the skill for each slide type you use.

## 1. Know the project

The user gives you a **project root**: a folder with `project.yaml`. Call it `$PROJECT`.

```
$PROJECT/
  project.yaml                   title, description, tags, images: "images"
  templates/<name>/template.yaml ready-made slide layouts (+ their pictures)   -> fill-templates
  images/<folder>/<file>.png     the shared image library, each folder has images.yaml -> choose-images
  01-Getting-Started/            a SECTION: NN-Title, holds section.md
    01-Order-Journey.story.md    optional: the instructor's story for it; same name as the folder (see story-to-slides)
    01-Order-Journey/            a PRESENTATION: NN-Title, holds presentation.json
      intro.json  intro.svg  intro.assets/   one SLIDE = name.json + name.svg (or name.mmd) + optional name.assets/
      presentation.json          {"formatVersion":1,"slides":["intro", ...]}  the order, and the only list of slides
```

Rules that matter:

- A story file (`<name>.story.md`) and the presentation folder built from it share one name and sit side by side in the section. Keep them together; never rename one alone.
- Folder names are `NN-Words-With-Hyphens`, `NN` two digits and unique among siblings. The commands below number them for you.
- A slide is **not shown unless its name is in `presentation.json`**. The commands add it for you; never hand-edit the list unless you are reordering.
- The `.png` next to a slide is a thumbnail the app draws itself. Do not create, copy or edit thumbnails.
- Do not touch `*.assets/` by hand; the commands copy images in.
- Never edit files outside the section or presentation you were asked to change. Do not delete or rewrite slides you did not create.

Look before you build: `ls "$PROJECT"`, then `cat "$PROJECT/project.yaml"`. If the user named an existing section or presentation, add to it; otherwise create new ones.

## 2. The commands

Run from the repository root (the folder with `package.json`). `dp` below means `node skills/tools/dp.mjs`.

| Command | Use |
|---|---|
| `dp templates $PROJECT [words]` | Find templates (type, when to use, tags). No words lists all. |
| `dp template $PROJECT <folder>` | Element ids, steps and what can be added, for one template. |
| `dp images $PROJECT [words]` | Search the image library. Always search before drawing anything. |
| `dp new-image $PROJECT <name> --svg f --description d --tags a,b [--reason why]` | Add a picture you drew (SVG) when the library has nothing suitable; refused when close matches exist unless you give a reason. |
| `dp new-scene-slide <pdir> <name> --project $PROJECT --spec scene.json [--template scene-light]` | An animated scene from layers and beats in a template (title pinned, content below). See `animated-scene`. |
| `dp new-section $PROJECT "Title"` | Create `NN-Title/`; prints its path. |
| `dp new-presentation <section-dir> "Title"` | Create `NN-Title/`; prints its path. With `--story <section-dir>/<name>.story.md` the folder takes the story file's name. |
| `dp new-story <section-dir> "Title"` | Create `NN-title.story.md` in the section from the story template. The presentation folder built from it has the same name (see `story-to-slides`). |
| `dp new-pattern-slide <presentation-dir> <name> --project $PROJECT --spec f [--palette id]` | A picture-first slide from a few words (hero, journey, bignumber, beforeafter, chat, checklist): icons and motion built in, words capped. See `visual-patterns`. |
| `dp new-slide <presentation-dir> <name> --project $PROJECT --template <folder> [--text id=..] [--image id=..] [--notes step=..] [--extend id=N] [--dry-run]` | A slide from a template. |
| `dp new-mermaid-slide <presentation-dir> <name> --source f.mmd --groups g.json` | A flowchart slide. |
| `dp mermaid-elements f.mmd` | The true keys of a flowchart's nodes, arrows and subgraphs. |
| `dp new-custom-slide <presentation-dir> <name> --project $PROJECT --spec slide.json` | A slide from props you write. |
| `dp delete-slide <presentation-dir> <name>` | Remove a slide you made, to redo it. |
| `dp set-footnote <presentation-dir> <slide> --footnote @N="one line" [...]` | The one line shown at the bottom of the slide while a step is current (at most 200 characters). Give every step one: it says what the step adds. The presenter can switch footnotes off, so never put the only copy of something important there. Kit specs take `"footnote"` on a step. |
| `dp set-transition <presentation-dir> <slide> --effect morph\|none [--seconds n]` (or `--all true`) | Morph into this slide from the one before: things with the same id glide, others fade. Put what the slides share in `base` or in props not in any step. The presenter can switch it off. |
| `dp outline <presentation-dir>` | Print what you built: slides, steps, text, narration. |
| `dp validate <path>` | Check a project, section, presentation or one slide `.json`. |
| `dp preview <presentation-dir> [slide] [--step n] [--out dir]` | Draw every step of a slide as a PNG with the app's own code, then run the lint. Look at the images. |
| `dp lint <presentation-dir> [slide]` | Measure each step and report overlapping cards, arrows through cards, text out of its box, things past the slide edge. |
| `dp palettes $PROJECT [--palette id]` | The colour palettes and the default one in full: surfaces, text, tones, roles and `$tokens`. Read it before choosing a colour; see `color-palette`. Slide commands take `--palette id`. |
| `dp kit $PROJECT` | The diagram kit: node kinds, tones, icons, edge types and the spec format for diagram slides. |
| `dp title-init $PROJECT` | Write the title-slide templates (`title-slide-dark`, `title-slide-light`) into the project. Every presentation starts with a slide made from one. |
| `dp walkthrough-init $PROJECT` | Write the walkthrough-slide templates (`walkthrough-slide-dark`, `walkthrough-slide-light`) into the project. A walkthrough slide is where the presenter leaves the slides to show something live; it looks different and is marked as a walkthrough. |
| `dp suggest-walkthrough <story-file> --scene N --title ".." --description ".." --objective ".." --reference ".."` | Add a walkthrough to a story file, marked as suggested. It becomes a slide only after the instructor accepts it in the story screen. |
| `dp kit-init $PROJECT` | Write the default kit into the project (`diagram-kit/`) so it can be edited. |
| `dp new-diagram-slide <presentation-dir> <name> --project $PROJECT --spec diagram.json [--template diagram-light]` | A diagram slide: the flow (cards, icons, curved connectors) drawn from a spec and the kit, placed in a template (default `diagram-dark`: white title on dark; `--template diagram-light`: black on white) with the title on top. |
| `dp add-title <presentation-dir> <slide> --title "Headline."` | The default title frame for a slide: a serif headline, always visible, above the diagram. (`dp new-mermaid-slide` takes `--title` too.) |
| `dp diagram-svg --project $PROJECT --spec diagram.json --out flow.svg` | Just the flow as an SVG, with no title or background. |
| `dp suggest $PROJECT --type icon --name rocket --svg rocket.svg --reason "why"` | File a suggestion for something the kit lacks (an icon, a tone, an edge type, or a feature). You never edit the kit yourself. |
| `dp suggestions $PROJECT` | List the suggestions and what the user decided. |
| `dp accept $PROJECT <id>` / `dp decline $PROJECT <id>` | The user's decision on a suggestion (you do not run these). |
| `dp effects <pdir> <slide>` | List a slide's props and each step's effects. |
| `dp add-effect <pdir> <slide> --step @2 --type count --target num1 --from 0 --to 50` | Add any of the 24 effects to a step of any slide. See `effects`. |
| `dp swap <pdir> <slide> --step @2 --from old --to new` | One prop crossfades into another in the same place. The new prop must belong to no step. |
| `dp cover <pdir> <slide> --step @2 --x 100 --y 80 --w 400 --h 200` | A panel hides a region and slides (or fades) away on the next click: hide an answer until the room has guessed. |
| `dp remove-effect <pdir> <slide> --step @2 --id <effect id>` | Take an effect off a step. |
| `dp check-templates $PROJECT` | Check every template. |

Commands fail with a plain message and write nothing when something is wrong; fix the cause and run again. A failed command leaves no half-made slide behind. To redo a slide you made, run `dp delete-slide` and create it again; `new-slide --dry-run` shows the result without writing.

## 3. The workflow

**The rule: every presentation starts with a title slide.** Slide 1 is named `NN-title` (use `00-title` or `01-title`) and tells the learner what they will learn: the presentation's title, one line on what it is about, and up to three things they will be able to do after it. Build it from a template of type `title`; a project has `title-slide-dark` and `title-slide-light` (`dp title-init $PROJECT` writes them if they are missing). Fill them with `dp new-slide $PDIR 00-title --template title-slide-dark --project $PROJECT --text title="..." --text subtitle="..." --text learn-1="..." --text learn-2="..." --text learn-3="..."`, write the two narrations as spoken words (welcome and topic; what the learner will be able to do), and match the deck's dark or light look. The goals are outcomes ("Explain where the chatbot fits"), not a list of slide titles. `dp validate` notes a presentation whose first slide is not a title slide.

0. If the user gives you a **story file** (an episode with scenes), follow `story-to-slides`; it uses this workflow.
1. **Understand the brief.** Audience, purpose, length, tone, and anything the user insists on. If the topic needs facts you do not have, say so or ask; do not invent statistics, quotes or product claims. If the brief leaves a real choice open (for example 5 slides or 30), pick a sensible default and say which in your hand-over.
2. **Outline** on paper first: one idea per slide, the order, and the slide type for each. Follow `write-narration`: narration is a spoken script, never directions to the instructor.
3. **Choose a slide type for each slide**, in this order of preference:
   1. **Template** (`fill-templates`). Fastest and best looking: most slides. Use `dp templates` with words from the slide's purpose ("timeline", "compare", "statement", "roadmap", "quiz").
   2. **Mermaid flowchart** (`mermaid-slides`) when the slide *is* a process or system diagram that should build up node by node.
   3. **Diagram kit** (`diagram-kit`) when the slide is a process, pipeline or data flow of 4 to 14 parts that should look designed (cards, icons, curved connectors). Prefer it to Mermaid for those; it also lets you suggest missing icons to the user.
   4. **Animated scene** (`animated-scene`) when the slide should tell a story with motion: things entering and moving, numbers counting up, a camera flying to a detail.
   5. **Custom** (`custom-slides`) only when no template fits. Check `dp templates` with at least two different searches before deciding that.
   Whatever the type, a step can run any of the 24 effects (count up, move, dim, pulse, zoom the view): read `effects`.
   **Colour** is not yours to choose: read `color-palette` first. Give diagram nodes a `role`, write `$tokens` in custom and scene specs, and keep the same thing the same colour on every slide.
   Prefer one template family per presentation so the slides look like a set (`EDv1/ED-...` with `EDv1/ED-...`, not mixed with `EDv2`), and keep the canvas size the same (1280x720 or 1920x1080).
4. **Create** the section and presentation, then each slide in order.
5. **Illustrate.** Where an icon or logo would help comprehension, search the library (`choose-images`). Do not decorate: an image should say something the text does not.
6. **Check**, always, before reporting:
   ```bash
   node skills/tools/dp.mjs validate <presentation-dir>      # must end "OK: no problems."
   node skills/tools/dp.mjs outline  <presentation-dir>      # read it as the presenter would
   node skills/tools/dp.mjs preview  <presentation-dir>      # draw every step as a PNG, run the lint, and LOOK at the images; fix what it reports
   ```
   `note:` lines are advice, not failures, but act on them: a step with no narration, a prop in no step.
7. **Hand over** in a few lines: where the files are, how many slides and steps, what to open in the app (*Choose project folder…*, pick `$PROJECT`, open the presentation), anything you assumed or could not do (a missing image, a fact to verify). Do not claim you have seen the slides render: this toolchain checks structure, not pixels. If you can run the app (`npm run dev`) and a browser, look at least at the first slide of each template you used.

## 4. How a slide plays

- **Steps appear in order, cumulatively**: at step N, steps 1..N are visible. Nothing is ever hidden again unless an effect says so.
- Things that belong to **no step are on screen from the start** (a template's title and background chrome). That is intended for headings; it is a mistake for content.
- Every step needs a **name** (a short label) and **narration** (what the presenter says; see `write-narration`). Narration is only on the presenter's control screen; the audience never sees it. Put audience-facing words in slide text.
- A slide with **no steps cannot be played step by step** (it just shows). That is fine for a divider but flag it.

## 5. Mistakes that break or spoil a presentation

- Building a slide for a walkthrough the instructor has not accepted (it is marked `**Suggested**` in the story file).
- A presentation whose first slide is not a title slide that says what the learner will learn.
- Writing slide JSON/YAML by hand when a command exists. Use the commands; they validate.
- Inventing element ids, step ids or image paths. Read them from `dp template`, `dp mermaid-elements`, `dp images`.
- Writing hex colours by hand. Use the palette's roles and `$tokens` (`color-palette`); `validate` flags colours outside it. Recolouring the same box from one slide to the next breaks the deck: only `new` things are amber.
- Overlong text. Templates are laid out for the length of their placeholder text; if a replacement is more than about 1.3 times as long, shorten it or pick another template. `validate` flags text that probably runs off the canvas.
- Narration that instructs the instructor ("Ask the learners...", "Pause", "Point out...", "Reveal which are correct"). Narration is the words the instructor speaks, in their voice (`write-narration`); `validate` notes sentences that read as instructions. Fix them.
- Copying a template's placeholder narration. Replace every step's `--notes` (templates ship with generic narration like "Say the sentence slowly.").
- Leaving placeholder text ("Heading", "A line of context", "Agent 2") in any slide. After building, run `dp outline` and read it for leftovers.
- Reusing a slide name. Names are letters, digits, space, `-`, `_`, `.` (up to 100); use hyphenated lowercase such as `03-rag-pipeline` so they sort in order in the folder.
- Putting facts in narration that contradict the slide.

## 6. Scope

Not covered by these skills (tell the user rather than improvising): multi-page flows (`page` groups that switch between presentations), diagram styles, and the Depth (3D) view. They are advanced features set up in the app.
