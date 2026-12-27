---
name: story-to-slides
description: Turn a filled-in story file (the instructor's Title, Prefix, Name, Episode, Scenes and optional Pages) into a Diagram Player presentation. Use when the user gives you a story file, or asks you to build a presentation from an episode description. Covers reading the file, deciding the pages, the slide type for each, carrying content between slides so they morph, writing the spoken narration and checking the result.
---

# From a story file to slides

The instructor describes an **episode** in a story file (`story-template.md` next to this skill is the format, `story-template-sample.md` a filled-in example). You turn it into one presentation. Read `build-presentation` first for the commands and the rules every slide follows.

## Where the files go

Under the project, each section is a folder. In a section folder, **each story file sits next to the presentation folder built from it, with the same name**:

```
project/
  08-EDD-Acme-Home/                              a section
    section.md
    01-acmehome-set-the-stage.story.md           the instructor's story: what goes in
    01-acmehome-set-the-stage/                   the presentation built from it
      presentation.json
      01-portal-today.json  01-portal-today.svg  the slides
      ...
    02-golden-data.story.md
    02-golden-data/
```

- The name is `NN-short-name` (`# Prefix` then `# Name` in the story file). The story file is `<name>.story.md`; the presentation folder is `<name>/`.
- `dp new-story <section-dir> "Title"` creates the story file with the next number and the Title, Prefix and Name filled in. `dp new-presentation <section-dir> --story <file>` creates the matching folder. Never rename one without the other; `dp validate` notes a story with no folder and a `# Name` that does not match its file name.
- The instructor can write the story in the app (a section's **+ New story**, a guided editor); it saves this same file, so read it exactly like a hand-written one.
- Rebuilding or changing a presentation starts from its story file: edit the story, then update the slides to match it.

## The story file

| Part | Meaning | You produce |
|---|---|---|
| `# Title` | The episode title. | The presentation's title (`dp new-presentation`). |
| `# Prefix` | A running number in the section. | The folder prefix. |
| `# Name` | `<prefix>-<short-hyphenated-name>`. | The presentation folder name and the slide name stem. |
| `# Episode` | What the episode achieves. | The thread that every scene serves. |
| `## Scene n: name` | One idea, and what the learner should conclude. It may say it builds on the previous scene or starts fresh. | One slide, or a few related slides. |
| `#### Page n.m: name` (optional) | One slide of the scene. **On screen** has one bullet per click. **Footnote** is optional. **Slide** names the slide that shows the page (written by you or the app, not the instructor). | One slide, one step per bullet. |
| `#### Walkthrough n.m: name` (optional) | The instructor leaves the slides to show something live. **Description** says what it is for, **Objectives** are the learning objectives, **References** are the components demonstrated. **Suggested** marks one the AI proposed that the instructor has not accepted. **Slide** names its slide. | One walkthrough slide (see "Walkthroughs"). |

The instructor does not write narration. **You write it** (see below).

## The first slide is always a title slide

Every presentation starts with a title slide (rule in `build-presentation`), even though the story file has no scene for it. Build it before scene 1, named `00-title`, from the project's `title-slide-dark` or `title-slide-light` template (`dp title-init $PROJECT` if the project has none), and fill it from the story file:

- `title`: the story's `# Title`.
- `subtitle`: one line from `# Episode`: what the episode is about.
- `learn-1` to `learn-3`: what the learner will be able to do after it, in the words of the scenes' summaries, one outcome per scene (merge or pick the three that matter if there are more scenes; remove unused `learn-N` elements with an empty text, `--text learn-3=`). Outcomes, not slide titles.
- Two steps, two spoken narrations: a welcome that names the topic, then what the learner will be able to do.

## Walkthroughs

A walkthrough is where the presenter stops presenting and shows something live (a notebook, a console, a dashboard). It is a slide of its own kind, and it looks different from a regular slide so the audience and the presenter can tell:

- **Build one for each walkthrough that is not `**Suggested**`**, after the scene's pages, from `walkthrough-slide-dark` or `walkthrough-slide-light` (`dp walkthrough-init $PROJECT` writes them if the project has none): `dp new-slide $PDIR NN-name --template walkthrough-slide-dark --project $PROJECT --text title=".." --text description=".." --text objective-1=".." --text ref-1=".." --notes @1=".." --notes @2=".." --notes @3=".."`. It marks the slide as a walkthrough by itself (the presenter screen and the slide list show a Walkthrough badge). Fill `objective-1` to `objective-3` and `ref-1` to `ref-4` from the story's Objectives and References (remove an element you do not use with an empty text: `--text objective-3= --text ref-4=`); more than three objectives or four references: keep the three or four that matter and say so when you hand over.
- The three steps are spoken in the instructor's voice: leaving the slides (what it is for), what the learner will be able to do, what is on the screen. Never "open the notebook now" as an instruction to the presenter.
- **Do not build a slide for a walkthrough marked `**Suggested**`.** It waits for the instructor to accept it in the story screen.
- **Suggest walkthroughs** when a scene is about something that is better shown than drawn (a notebook, a tool, a real record) and the story has none: `dp suggest-walkthrough <story-file> --scene <n> --title ".." --description ".." --objective ".." --reference ".."`. It writes the walkthrough into the story file marked `**Suggested**`. Suggest at most one or two per episode, say why in the hand-over, and never build them until accepted.
- Record the slide's name under the walkthrough with `**Slide**`, as for a page.

## Steps

1. **Read the whole file first.** List the scenes. Mark anything `TBD` or missing. If a fact is missing that you cannot avoid (a name, a number, an image), ask the user once, in one message; do not invent it.
2. **Find the story's place.** The story file is already in its section's folder (see "Where the files go"): the section is the folder it sits in, and the project is the folder above that (`$PROJECT`, the one with `project.yaml`). If you were handed a story file that is not in a section folder, or only a description, list the project's `NN-Name` section folders and **ask once** which to use (or whether to create a new section); never choose silently, then run `dp new-story <section-dir> "Title"` and put the content in the file it makes. The palette comes from the user's request or `project.yaml` (`dp palettes`).
3. **Decide the pages.**
   - A scene with pages: one slide per page, in order. Keep the instructor's order and wording of the bullets.
   - A scene **without pages**: you decide. One idea per slide, 3 to 7 clicks per slide. If a scene needs more than 7 clicks or two separate pictures, split it into pages named after what each shows; if it is one small idea, use one page. Say what you chose in the hand-over.
4. **Choose a slide type for each page.** Slides must be catchy, not text heavy: default to a **visual pattern** (`visual-patterns`: hero, journey, bignumber, beforeafter, chat, checklist) with picture and motion built in, and keep the words on screen to a few; what the speaker says goes in the narration. Architecture and structure pictures are the diagram kit; a story that needs custom motion is an animated scene; use a text template or custom card rows only when no pattern fits. Mix patterns across the deck.
5. **Carry over.** When a scene builds on the previous one, make the next slide start from the same picture: use the same slide type, the same node ids and positions for the things that stay, and add only the new parts. Do not recolour or move what stays; only new things get the `new` role (`color-palette`). Then set the transition: `dp set-transition <pdir> <slide> --effect morph` on each slide that continues the previous one. A scene that starts fresh gets no transition.
6. **Steps are clicks.** Each `On screen` bullet becomes one step, in the same order. Name the step in 1 to 4 words from the bullet. A bullet naming an arrow ("A connects to B") is the step that reveals that arrow with its target.
7. **Write the narration** for every step as the words the instructor says aloud, in their voice (`write-narration`): 20 to 50 words, spoken, connected to the previous step, never an instruction to the instructor ("Ask the learners...", "Pause"). Use only facts that are in the story file or are common knowledge you are sure of.
8. **Effects and motion.** Read `effects` and use any of the 24 effects where a bullet calls for one: a number that grows (`count`), something that moves, a part that is dimmed so another stands out, a pulse on the thing being discussed, a zoom of the view into a detail, an answer covered until the room has guessed (`cover`). Words in the bullet such as "highlight", "zoom in on", "count up to", "hide until", "move to" are cues. Where the story gives no cue, add an effect only if it helps the learner see the point (for example a pulse on the new part of a carried-over diagram); do not decorate. A scene that should tell a story with motion can be an animated scene (`animated-scene`). Add effects with `dp add-effect`, `dp swap`, `dp cover`; check them with `dp effects`.
9. **Footnote.** Put each page's `Footnote` on the step it belongs to: `dp set-footnote <pdir> <slide> --footnote @N="one line"`. Do not invent footnotes for pages that have none.
10. **Build** the section and presentation (`dp new-section`, `dp new-presentation`), then the title slide, then each slide in order with the command for its type, passing `--palette` if the user named one.
11. **Check**: `dp validate`, `dp outline`, `dp preview`, as in `build-presentation`. Read the outline against the story file: every scene is covered, every bullet is a step, the order matches, no placeholder text or instruction-style narration is left.
12. **Record the slides.** Under each page of the story file add `**Slide**` and the slide's name on the next line (for example `06-the-rewrite`), after its `**Footnote**`; the story screen in the app shows that slide's thumbnail beside the page, or a TBD picture when the page has no slide. A page you split across slides names the first. Do the same for each walkthrough you built. Do not add the line for the title slide, and leave a scene without pages as it is.
13. **Hand over** in a few lines: where the files are, the scene-to-slide mapping, the pages you decided yourself, what you assumed, and anything to confirm.

## Mistakes

- Dropping or reordering the instructor's bullets. They are the script of the clicks.
- Putting narration in the slide text, or copying the bullets as narration. Narration is spoken; bullets are what appears.
- Splitting a scene into many tiny slides that each have one click, or packing a whole scene onto one slide with 12 clicks.
- Changing a carried-over picture between slides, so the morph shows things jumping or recolouring.
- Ignoring a cue in a bullet ("zoom in on the store", "count up to 50") or leaving every slide as plain appear-in-order steps.
- Guessing a missing fact. Ask, or leave the item out and say so.
