---
name: write-narration
description: Plan the outline of a Diagram Player talk and write each step's name and narration. Use when deciding how many slides and steps a topic needs, what each slide says, and what the presenter reads on the control screen. Read before filling any slide.
---

# Outline, step names and narration

## What the audience sees and what the presenter sees

- **Audience**: the slide, built up one step at a time. Only the words *on the slide* reach them.
- **Presenter** (control screen): the current step's **narration**, the step list, Next/Previous. The narration is a script to speak from, not slide text.

So a slide's words must stand alone as short labels, and the narration carries the explanation.

## Outline first

1. Write the talk's **one-sentence point**. Every slide must serve it.
2. Pick the slide count from the time: about **1 slide per 1.5 to 2 minutes**, each with 3 to 6 steps. A 20-minute talk is 10 to 14 slides. When the user gave no length, make 6 to 10 slides and say so.
3. Give each slide **one idea**, titled as a claim or a question, not a topic ("Retrieval fixes stale answers", not "Retrieval").
4. Shape: **opener** (why this matters) → **build** (2 to 3 slides per big idea: concept, mechanism, example) → **contrast or pitfall** → **takeaway**. Use a section-opener or statement template at the start of each part, a summary/checklist at the end.
5. Vary the slide types: do not use the same layout three times in a row; pair a statement slide with a diagram slide.
6. Check the outline reads as a story when you list only the slide titles.

## Steps

- **One step = one beat the presenter would pause at.** If a step introduces two unrelated things, split it. If you would say nothing new at a step, merge it.
- Reveal in the order the idea is *explained*, not the order it is laid out. Cause before effect, input before output, problem before fix.
- A first step that shows only the title and context is normal and good. End with a step that carries the takeaway.
- 3 to 6 steps per slide; up to 8 for a long process. More than 10 is a sign the slide should be two.
- **Step name**: 1 to 4 words, shown in the presenter's step list (`Input`, `Retrieve`, `Why it fails`). Distinct within a slide.

## Narration

- **20 to 50 words** per step, 1 to 3 sentences, spoken style: contractions, plain words, present tense.
- Say what the audience should *notice* or *conclude*, and connect it to the previous step ("So the retriever hands those three chunks to the model."). Do not read the label back to them.
- Name one concrete detail or example where you can. Numbers only if the user supplied them or they are common knowledge you are certain of; otherwise leave them out.
- The last step of a slide may end with a bridge to the next slide.
- No markdown, no bullet lists, no emoji, no stage directions in narration, and no instructions to the instructor ("Ask the learners…", "Pause here", "Give the hint", "Be honest about…"): write the words the instructor actually says, in their voice ("Let's think about it. Where can we get that data from?"); it is plain text (a newline starts a new paragraph). Keep it under 2000 characters.

**Weak**: `"Agent 2"` → "This is the second agent."
**Better**: "The second agent doesn't start from scratch: it builds on the first one's draft, which is why the order matters."

## Slide text

- A heading of up to 8 words. Labels of 1 to 4 words. A sentence of detail at most 15 words.
- Parallel phrasing across a row of cards (all verbs, or all nouns).
- Sentence case, no trailing full stops on labels.
- Do not put the whole narration on the slide. If a slide has more than about 40 words of text in total, cut.

## Checklist before moving on

- [ ] Every step has a name and narration; none is a template placeholder.
- [ ] The slide titles alone tell the story.
- [ ] No fact that you cannot stand behind; anything uncertain is flagged in your hand-over.
- [ ] Reading `dp outline` aloud takes about the time the user asked for.
