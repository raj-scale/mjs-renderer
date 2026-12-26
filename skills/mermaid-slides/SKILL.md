---
name: mermaid-slides
description: Build a Diagram Player slide from a Mermaid flowchart whose nodes, arrows and subgraphs are revealed step by step. Use when a slide is a process, architecture or decision flow that should build up piece by piece, and the user wants the revealed order and narration written for it.
---

# Mermaid flowchart slides

The diagram is drawn once from Mermaid text; each **step** reveals a set of its parts (nodes, arrows, subgraph boxes). The parts are named by **keys**, and your job is to write the flowchart, find the real keys, and assign **every** part to exactly one step in a good order.

Use this when the slide *is* a flow with decisions or many parts. For a pipeline or process of 4 to 14 parts that should look designed, use `diagram-kit` instead. For cards, lists and statements use a template (`fill-templates`).

## 1. Write the Mermaid

Save it as a `.mmd` file (a scratch location, e.g. next to your notes). Only **flowcharts** work: first line `flowchart TD` (top-down) or `flowchart LR` (left to right). Not `sequenceDiagram`, `classDiagram`, etc.

```mermaid
flowchart LR
    Q([User question]) --> E[Embed the question]
    E --> S[(Vector store)]
    S -- top 3 chunks --> P[Build the prompt]
    Q --> P
    P --> L[Language model]
    L --> A([Answer])
```

Rules:

- **Size**: 5 to 14 nodes. More than that is unreadable on a projector; split into two slides (or use subgraphs for the overview, then a second slide for the detail).
- **Node ids** are letters/digits (`Embed`, `S`); the text is in brackets. Quote labels that contain punctuation: `A["Retry (3 times)"]`. Use `<br/>` for a line break. Keep labels to 1 to 4 words.
- **Shapes** carry meaning: `[box]` step, `([stadium])` start/end, `{decision}`, `[(cylinder)]` data store, `((circle))` event.
- **Subgraphs** (`subgraph Name ... end`) group related nodes in a labelled box. Give them ids with a title when the name has spaces: `subgraph Build["Build stage"]`. A subgraph is its own revealable element, separate from the nodes inside.
- **Direction**: `LR` suits a wide slide and a pipeline; `TD` suits hierarchies and decisions. The presenter can flip it at show time; nothing in your steps depends on it.
- **Styling**: `classDef` / `style` / `linkStyle` colours work (`classDef bad fill:#fecaca,stroke:#dc2626`). Keep it to two or three colours that mean something. Avoid `click` lines and HTML in labels (the renderer is in strict mode and ignores them).
- **Comments**: a `# text` after whitespace and outside quotes/brackets is stripped before rendering (it is not Mermaid). Prefer Mermaid's own `%% comment`.
- Do not use node ids that merely differ in case, and do not reuse an id for two different boxes.

**Give the slide a title.** Every Mermaid slide opens with a headline (a statement, not a topic: `Answers that come from your documents.`), the same frame the diagram-kit slides have. Pass `--title "..."` to `dp new-mermaid-slide`, or add it later with `dp add-title <presentation-dir> <slide> --title "..."`. It is always visible, above the diagram, and needs no step.

## 2. Get the keys

```bash
dp mermaid-elements flow.mmd
```

It renders in Chromium (so it also proves the diagram is valid) and prints every key:

```
NODES
  n:Q  "User question"
ARROWS (use these exact keys; the numbers are Mermaid's)
  e:L_Q_E_0   Q -> E
  e:L_S_P_0   S -> P  "top 3 chunks"
SUBGRAPHS
  s:Build  "Build stage"  holds Lint, Compile
```

Keys are `n:<id>`, `e:<Mermaid's own arrow id>`, `s:<subgraph id>`. **Copy arrow keys exactly**; never build one yourself, because the numbering and the underscores do not follow a rule you can rely on. If it errors, fix the Mermaid (the message is Mermaid's) and run again.

## 3. Plan the steps

Every node, every arrow and every subgraph must be in **exactly one** step. An element in no step blocks playback; one in two steps is an error. Steps are cumulative: at step N, steps 1..N are visible.

How to order them:

- **Follow the story**, which is usually the data's path. Start with where it begins, then reveal each hop.
- **A hop = the arrow and the node it leads to** go in the same step (`e:L_Q_E_0` with `n:E`), so the audience never sees an arrow pointing at nothing. The first step is the start node alone (or with its subgraph box).
- A **subgraph box** goes in the step where its first node appears, unless you want to introduce the stage as a whole first (then give it a step of its own, with the title, before its contents).
- **Branches** (a decision): reveal the decision, then each branch in its own step ("Yes path", "No path"). **Loops back**: the return arrow gets its own step so you can say "and then it starts over".
- **Fan-in** (two arrows into one node): put each arrow with the step that explains where it comes from.
- 4 to 9 steps for a flow of 8 to 14 nodes. Group two or three small hops into one step when they are one idea.
- Optionally list always-visible parts in `base` (a title node, a backdrop subgraph): they show from the start and need no step.

## 4. Write the groups file

`groups.json` holds the steps in order. `elements` are the keys; `notes` is the narration (see `write-narration`).

**Narration rule**: every `notes`/`narration` is the words the instructor says aloud, in their voice, never an instruction to the instructor ("Ask the learners...", "Pause", "Point out..."). `dp validate` notes sentences that read as instructions; rewrite them (see `write-narration`).

```json
{
  "groups": [
    { "id": "ask",    "name": "The question", "notes": "Everything starts with a user's question, in their own words.",
      "elements": ["n:Q"] },
    { "id": "embed",  "name": "Embed it",     "notes": "We turn the question into a vector, so we can search by meaning rather than keywords.",
      "elements": ["e:L_Q_E_0", "n:E"] },
    { "id": "search", "name": "Search",       "notes": "The vector store returns the three closest chunks of our documents.",
      "elements": ["e:L_E_S_0", "n:S"] }
  ],
  "references": []
}
```

- `id`: short, unique, letters/digits/`-`/`_`. `name`: 1 to 4 words.
- Optional per group: `label` (one line of up to 60 characters drawn next to the step on the diagram, for a short callout), `color` (`#rrggbb`; the app assigns colours if you leave it out, which is fine).
- Optional top level: `references: [{ "id": "r1", "label": "Paper", "url": "https://..." }]` (http(s) links shown to the presenter), `base: ["n:Title"]`, `defaultRevealMode: "animated" | "instant"`.

## 5. Create and check

```bash
dp new-mermaid-slide "$PRES" 04-rag-flow --source flow.mmd --groups groups.json --title "Answers that come from your documents."
dp validate "$PRES"
dp preview "$PRES"       # draw every step as a PNG and run the lint (overlaps, text out of its box); look at the images
```

`new-mermaid-slide` renders the diagram and refuses to write if a key is not in the diagram, an element is in two steps, or any element is in no step, and tells you which. After it succeeds, the files are `04-rag-flow.mmd` and `04-rag-flow.json` in the presentation folder.

## 6. Quality bar

- Read `dp outline` and trace the story: can you narrate the slide by pressing Next and nothing else?
- No step reveals more than about three new boxes; a step that reveals six is two steps.
- The last step should land the point (often the output node plus the loop or the result).
- If the diagram is too crowded to read at 1280 pixels wide, it is too big. Cut nodes or split.

**Effects.** A step can run any of the 24 effects (count up, move, dim, pulse, zoom the view and more), added with `dp add-effect` after the slide is built. The list, fields and pacing rules are in the `effects` skill.
