# Skills for AI-built presentations

Diagram Player presentations are built by an AI that the user prompts ("make a 10-slide talk on RAG using the project templates"). These skills tell the AI what the app can do, which files to write, and how to check its work. They are plain Markdown, so any agent that can read files and run shell commands can use them.

## The skills

| Skill | Read it when |
|---|---|
| [`build-presentation`](build-presentation/SKILL.md) | **Always first.** The workflow, the folder layout, the commands, the rules that apply to every slide. |
| [`story-to-slides`](story-to-slides/SKILL.md) | The user gives you a filled-in story file (title, episode, scenes, optional pages) to turn into a presentation. Format: `story-to-slides/story-template.md`. It also builds walkthrough slides and suggests walkthroughs. The story file sits in the section folder beside its presentation folder, same name. |
| [`write-narration`](write-narration/SKILL.md) | Planning the outline of a talk and writing the step names and narration. |
| [`fill-templates`](fill-templates/SKILL.md) | A slide can start from a template (most slides should). Choosing one, filling it, adding stages or rows. |
| [`choose-images`](choose-images/SKILL.md) | Putting a picture, icon or logo on a slide from the project's image library. |
| [`mermaid-slides`](mermaid-slides/SKILL.md) | The slide is a flowchart the presenter reveals piece by piece. |
| [`color-palette`](color-palette/SKILL.md) | **Before choosing any colour.** The palette standard: roles (new, people, logic, service, record, context), `$tokens`, how slides are checked against it, how to add a palette. |
| [`diagram-kit`](diagram-kit/SKILL.md) | The slide is a process or pipeline that should look designed: cards, icons, curved connectors. Also: asking for a missing icon, colour or edge type. |
| [`visual-patterns`](visual-patterns/SKILL.md) | The default for a story page: a catchy, picture-first slide (hero, journey, big numbers, before and after, chat, checklist) from a few words. |
| [`animated-scene`](animated-scene/SKILL.md) | The slide should tell a story with motion: pictures and text that enter, move, scale, count up, and a camera that flies to them. |
| [`effects`](effects/SKILL.md) | A step should do more than appear: count up, move, dim, pulse, zoom the view. The list of all 24 effects and how to add any of them to any slide. |
| [`custom-slides`](custom-slides/SKILL.md) | No template fits: build a slide from text, shapes, images, lines and effects. |
| [`author-templates`](author-templates/SKILL.md) | Adding a new template to the project's `templates/` folder. |

## The tool

`tools/dp.mjs` is the one command line behind all of them. Run it from the repository root:

```bash
node skills/tools/dp.mjs            # prints the command list
node skills/tools/dp.mjs templates "$PROJECT" roadmap
```

It loads the app's own model code, so what it writes passes the same schemas the app checks. From the repository it needs `npm install` to have been run once. For Mermaid slides and SVG icons it uses Playwright's Chromium (`npx playwright install chromium`).

## Installing them in a project (from the app)

The app's **AI skills** link (project screen, top bar) installs the skills and the tool into the open project folder:

```
<project>/.claude/skills/<name>/SKILL.md      the skills
<project>/.claude/tools/dp.mjs                the command line, self-contained (needs only Node 20+)
<project>/.claude/tools/vendor/mermaid.min.js Mermaid, for flowchart checks
<project>/.claude/diagram-player-skills.json  what was installed (version, sha-256 of each file)
<project>/AGENTS.md                           a marked block pointing other agents at the skills
```

Claude Code finds `.claude/skills/` by itself; start it in the project folder. The page also offers a starter prompt. Update later from the same page: files that are older and unchanged are replaced, files the user edited are kept (unless they tick the box), and any file the install did not write is never touched.

Mermaid flowcharts and SVG icons also need Playwright with Chromium, once, in the project folder: `npm i -D playwright && npx playwright install chromium`. Without it every other command works, and `validate` says which flowcharts it could not check.

`dp preview` and `dp lint` draw slides with the app's own code, so they run only from the app's repository (`node skills/tools/dp.mjs ...`), not from an installed copy of the skills; there they say so, and the slide can be looked at in the app instead.

## Working on the skills in this repository

`node skills/tools/dp.mjs` runs the tool straight from `src/` (no build). The installable copy is built by `npm run build:skills` (also run before `npm run dev` and `npm run build`) into `public/ai-skills/`, which is not committed. The build rewrites the tool's path in the skills for an installed project and fails if text it expects to rewrite has changed. `tests/skillsDocs.test.ts` fails when a skill names a command or option that `dp.mjs` does not have.

To use the skills in this repository with Claude Code without installing, link them once:

```bash
mkdir -p .claude/skills
for d in skills/*/; do n=$(basename "$d"); [ "$n" = tools ] || ln -sfn "../../skills/$n" ".claude/skills/$n"; done
```

## Keeping these true

The skills describe the formats in `src/model/` (`presentation.ts`, `effects.ts`, `template.ts`, `project.ts`, `images.ts`). When one of those changes, update the matching skill and run `node skills/tools/dp.mjs validate samples/project`, which must still report no problems.

`dp set-transition` makes a slide morph in from the one before (things with the same id glide); the presenter can switch transitions off. See `build-presentation`.
