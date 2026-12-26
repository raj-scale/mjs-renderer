# EDD, the big picture: the eRetailer app from first label to release verdict

- Kind: topic (the map of the whole course app; read it first, come back to it between sections)
- Covers: every Workbench step, in sidebar order, from Annotate to EDD
- Files: `web/workbench/*.html` (one page per step), `evals/`, `data/golden/`, `settings/`, `components/`
- Sources: each page's help (the **?** button, `web/js/workbench-help.js`), [../design.md](../design.md),
  [../eval-design-specifications.md](../eval-design-specifications.md), [../versions.md](../versions.md)
- Status: draft (2026-12-10)

---

## Background: the app, and the problem it is used to teach

### What the app is

**Acme Home** is a fictitious online store for home goods (furniture, lighting, outdoor sets). Its website has a chat window on every
page: the **support assistant**, the app this course is built around. A shopper types a question, and the assistant answers:

- "Is the Northcote sectional weatherproof?" (a **product** question)
- "Where is my order A-10044?" (an **order status** question)
- "Can I send back the bistro set?" (a **returns** question)
- "Do you ship to Canada?" (a **general** question)

Behind the chat window it is not one model but a small team of **AI agents**. A **supervisor** agent reads each message and hands it
to the right **specialist**: product, order status, returns, or general. The specialist answers using **tools**: read-only functions
over Acme's data, such as searching the product catalog, searching the store's policies (returns, shipping, price adjustments),
looking up an order, or handing the chat to a human support agent. Everything is stored in one small database; the models are called
through a gateway or directly, by role ("app", "judge", "embedding"), never by a hard-coded model name.

The store has a seeded world to talk about: 40 customers (5 you can log in as), 300 products, 126 orders, and Acme's policy
documents. The store's "today" is fixed, so dates and return windows always work out the same way.

### Why it is weak on purpose

The first version of the assistant (**bot version `v1-baseline`**) is deliberately flawed. Nine failures are planted in it, the kind
real support bots have: it answers return questions from memory instead of reading the policy, approves returns of final-sale items,
sends order questions to the wrong specialist, shows another customer's order, forgets what was said earlier, quotes a stale price,
does not hand an angry customer to a person, misses products when the shopper uses a synonym, and never greets a logged-in shopper by
name. Nobody tells the student which is which: they have to find them with evidence.

### What EDD means here

**Evaluation Driven Development** is building an AI application the way you would build any software that must be correct, except that
the "tests" have to be designed, because there is no single right answer to a chat message. The loop is:

```mermaid
flowchart LR
  A["Collect real examples<br/>and label them"] --> B["Run the bot on them,<br/>read the failures"]
  B --> C["Turn failures into<br/>metrics and gates"]
  C --> D["Change one thing<br/>(a new version)"]
  D --> E["Evaluate the new version<br/>and compare"]
  E -->|not good enough| D
  E -->|every gate passes| F["Release"]
```

The **Workbench** (`/workbench`) is the app's back office, where every step of that loop has its own page. Its sidebar is the course
in order:

| Sidebar section | Question it answers | Steps |
|---|---|---|
| **Annotate** | What does a good answer look like, according to people who know the business? | 1 to 6 |
| **Voice to Chat** | How do we turn phone calls into chat test cases, and fill the gaps? | 1 to 5 |
| **Development** | What is the bot getting wrong, and did my change fix it without breaking anything? | 1 to 2 |
| **Evals · RAG** | Is the product search, on its own, finding the right products? | 1 to 3 |
| **Evals · Code** | Which numbers do we track, what is the minimum to release, and what do cheap code checks say? | 1 to 4 |
| **Evals · Judges** | How do we grade what code cannot (is the reply faithful, does it follow policy) with an LLM we can trust? | 1 to 4 |
| **EDD** | For a new version: evaluate it end to end, compare it, and decide whether it can ship. | 1 |

Three pages sit above the sections and are used throughout: the **Inspector** (every step of every chat: what each agent was given,
the exact prompt, the tools it called, tokens, cost, time), **Settings** (the bot's parts and their versions; see "Versions" below)
and the **Workspace** (the student's own working copy of the datasets, with the course's reference copies beside it).

### Four ideas that run through every step

- **Versions, one change at a time.** The bot is made of **components** (each agent, each group of tools, the conversation history,
  the search settings). A change of any kind (a prompt line, a model, a knob, some code) is saved as a new **component version**, and a
  new **bot version** pins one exact version of every component (`v1-baseline`, `v2`, ..., `v13`). Nothing is edited in place, so any
  result can be traced to exactly what produced it, and a version can be compared with its parent knowing what changed.
- **Dev and held-out.** The test chats are split in two. **Dev** chats are for working: read failures, try fixes. **Held-out** chats are
  the exam: nobody tunes on them, and they are run once a decision has been made. A score on chats you tuned on says little about chats
  you did not.
- **Checkpoint and scripted runs.** In a **checkpoint** run each customer message is answered with the real chat so far as its history,
  so every reply is graded on its own and an early mistake does not change a later reply; the gates are read on it. In a **scripted**
  run the bot replays a whole chat with its own earlier replies, which shows how its mistakes compound.
- **Agree the bar before the result.** Metrics are chosen from evidence, and thresholds are agreed before any run is seen. A threshold
  set after looking at a score is a target, not a standard.

---

## Annotate: from raw calls to a labelled golden set (golden v1)

**Why this section exists.** You cannot evaluate a bot without knowing what a good answer is, and that knowledge belongs to the
business, not to the engineer or the model. Acme has a history of **support phone calls** (200 synthetic transcripts, cleaned and
filtered to the 72 that are in scope). Annotation turns them into labelled examples: what the customer wanted, what the right outcome
was, and where things went wrong. People label a sample; an LLM, checked against those people, labels the rest; a person reviews the
LLM. The result is **golden v1**, the reference everything later is measured against.

```mermaid
flowchart LR
  H["1. Human pass<br/>(experts, ~40%)"] --> C["2. LLM calibration"] --> T["3. Test LLM"] --> L["4. Annotation by LLM<br/>(~60%)"] --> R["5. Human review"] --> G["6. Golden v1"]
```

### 1. Human pass
- **Purpose:** Acme's experts annotate the calls set aside for people (about 40% of the draft): the customer's intent, the right
  decision (for a return: eligible, not eligible, needs a person), and notes.
- **Outcome:** expert annotations in the database. They become three things: worked examples for the LLM annotator, a calibration set
  to tune it, and a test set to check it.
- **Why it is needed:** the experts' labels are the ground truth. Without them, "the bot is wrong" is only an opinion.
- **What the student learns:** how to write an annotation guide and label consistently; that labelling is slow, and why only a sample
  is labelled by hand; that the labels encode business rules (final sale, return windows) the bot must follow.

### 2. LLM calibration
- **Purpose:** run an LLM annotator (a prompt plus a model) on the calibration calls the experts labelled, without showing it their
  answers, and score its agreement with them. Change the prompt or the model and try again; **Adopt** the setup that agrees best.
- **Outcome:** calibration sessions with agreement numbers, a log line per session, and the adopted setup (`llm_annotator_setup.yaml`).
- **Why it is needed:** an LLM can label hundreds of calls cheaply, but only if it labels the way the experts do. Calibration measures
  that instead of assuming it.
- **What the student learns:** agreement metrics, reading disagreements, iterating on a prompt with evidence; the first appearance of
  the core EDD idea: an LLM that grades or labels must itself be evaluated.

### 3. Test LLM
- **Purpose:** run the adopted setup once on the test calls, which were never used for tuning.
- **Outcome:** one test result, logged.
- **Why it is needed:** a setup tuned on the calibration calls looks better on them than it really is. The untouched test calls give
  an honest number, the same idea as held-out chats later.
- **What the student learns:** overfitting to your own tuning set, and why you keep a set you never look at while tuning.

### 4. Annotation by LLM
- **Purpose:** the adopted, tested setup annotates the calls people did not (about 60%).
- **Outcome:** LLM annotations, each marked "pending review".
- **Why it is needed:** scale: people label a sample, the calibrated LLM does the rest.
- **What the student learns:** using an LLM as a labelling tool, with its cost and its limits.

### 5. Human review
- **Purpose:** a person accepts or corrects each LLM annotation.
- **Outcome:** every LLM label is either accepted or overridden by a human label.
- **Why it is needed:** even a calibrated LLM makes mistakes; nothing reaches the golden set without a person's check.
- **What the student learns:** human-in-the-loop review, and how much faster it is to review than to label from scratch.

### 6. Golden v1
- **Purpose:** combine the experts' labels (~40%) and the reviewed LLM labels (~60%) into one set.
- **Outcome:** `06_transcripts_golden.jsonl`: golden v1, still phone calls.
- **Why it is needed:** one versioned reference that every later step builds on.
- **What the student learns:** a golden dataset is versioned and traceable (every label says who made it), and it changes over time
  with a changelog.

---

## Voice to Chat: from phone calls to chat test cases (golden v1.2, dev and held-out)

**Why this section exists.** The bot is a chat assistant, but the labelled examples are phone calls. People speak differently from how
they type, so the calls are rewritten as chats, checked, and the scenarios the calls never covered are added. The result is the test
set the evals run: **golden v1.2**, 111 chats split into **30 dev** and **81 held-out**.

```mermaid
flowchart LR
  G1["Golden v1<br/>(calls)"] --> C["1. Convert to chat"] --> R["2. Review chat<br/>conversions"] --> A["3. Gap augmentation"] --> S["4. Seed data"] --> G12["5. Golden v1.2<br/>dev + held-out"]
```

### 1. Convert to chat
- **Purpose:** an LLM rewrites each golden call as the chat the same customer would have typed, with a customer card and **grading
  criteria** (should / should not rules, each checked later in code or by a judge). Labels follow each message from the call turns it
  came from; code checks every conversion.
- **Outcome:** a draft set of chats (`07_chats_draft.jsonl`).
- **Why it is needed:** the test cases must look like what the bot will really see.
- **What the student learns:** using an LLM to transform data while keeping its labels; writing "should / should not" criteria that a
  check can verify; automatic checks on generated data.

### 2. Review chat conversions
- **Purpose:** a person accepts, changes or drops the LLM's conversions: every one flagged for review, plus a seeded sample of the rest.
- **Outcome:** reviewed chats, golden v1.1 (`08_chats_reviewed.jsonl`).
- **Why it is needed:** the same rule as Human review: generated data is checked by a person before it becomes ground truth.
- **What the student learns:** sampling for review (all flagged plus a random sample), and recording review outcomes.

### 3. Gap augmentation
- **Purpose:** the reviewed chats leave gaps (scenarios the old calls never had, such as another customer's order, a stale promotion
  price, a guest who is not logged in). For each gap an expert describes a scenario in plain words, generates sample chats for it with a
  model, reviews each one and accepts the good ones.
- **Outcome:** accepted gap chats (`09_gaps_accepted.jsonl`, 46 of them).
- **Why it is needed:** a test set built only from history tests only what has already happened; the planted failures and the risky
  cases have to be covered on purpose.
- **What the student learns:** coverage analysis (which scenarios have too few cases), synthetic data generation, and why synthetic
  cases are still reviewed by a person.

### 4. Seed data
- **Purpose:** the evals run the real assistant against the seeded store, so the store must hold what each chat needs (the customer,
  the order, the product, in the right state). This page checks the data against the chats.
- **Outcome:** a check, no new file; any mismatch is fixed before the set is written.
- **Why it is needed:** a test that fails because the data behind it is missing measures nothing about the bot.
- **What the student learns:** test fixtures for AI systems: the eval data and the app's data must agree.

### 5. Golden v1.2
- **Purpose:** combine the reviewed chats (golden v1.1) and the accepted gap chats into one set, split into dev and held-out.
- **Outcome:** golden v1.2: 111 chats, 30 dev and 81 held-out, each saying where it came from.
- **Why it is needed:** this is the set every eval from here on runs; the split keeps an honest exam aside.
- **What the student learns:** how to split a dataset, and why held-out is used rarely and never tuned on.

---

## Development: the inner loop, reading the bot's failures

**Why this section exists.** Before choosing metrics, you have to know what goes wrong. Development is the hands-on loop: run a few
chats, read every reply, rate it, form a hypothesis, change one thing, run the same chats again. Metrics chosen later come from what
was found here.

### 1. Sample runs
- **Purpose:** pick a scenario, run its chats against a bot version, and read each reply with the history the agent had, the tools it
  called, and what the case says a good reply should do. Rate each reply (thumbs up or down, a failure category, the first step that
  went wrong, the component to blame) and write down what to change. Change it as a new component version and bot version, run the same
  chats in a new session, and compare the two sessions.
- **Outcome:** sessions of rated replies, with notes; every run is a traced conversation in the Inspector and in LangFuse.
- **Why it is needed:** this is **error analysis**: the evidence the metrics, the rubrics and the judge's calibration labels all come
  from. Nothing is scored here; people judge.
- **What the student learns:** reading traces; open coding of failures into categories; tracing a failure to the component that caused
  it; one hypothesis per change; comparing two versions reply by reply.

### 2. Regression runs
- **Purpose:** after a change, repeat a reference session on the new bot version and see which replies stayed good, which regressed and
  which improved.
- **Outcome:** a regression session with its comparison.
- **Why it is needed:** a fix in one place often breaks something elsewhere (a new routing rule can steal messages from another agent).
- **What the student learns:** regression testing for a non-deterministic system, and why "it fixed my case" is not enough.

---

## Evals · RAG: testing the product search on its own

**Why this section exists.** Several planted failures start in **retrieval**: the search returns the wrong products or the wrong policy
passage, and the agent then answers from the wrong facts. Testing the search on its own, without calling the answer model, is fast,
cheap and tells you whether to fix the search or the agent.

### 1. Search dataset
- **Purpose:** search queries with the products that are a good answer to each (relevant, partly relevant). See the starting set, what
  it lacks, add queries and label their candidates. Some queries are held out for a final check.
- **Outcome:** a versioned query set.
- **Why it is needed:** a retrieval metric needs labelled right answers, like any other eval.
- **What the student learns:** building a retrieval test set; relevance labels; held-out queries for search too.

### 2. Retrieval metrics
- **Purpose:** see five retrieval metrics (such as recall at k, precision at k, MRR, nDCG) worked out on one real query, choose the
  ones to use and k, and save the choice.
- **Outcome:** a retrieval metric set.
- **Why it is needed:** a ranked list has to be turned into numbers you can compare across settings.
- **What the student learns:** what each metric rewards (finding everything, ranking the best first), and choosing metrics for the job
  (a bot that reads the top two results needs the right product in the top two).

### 3. Retrieval run
- **Purpose:** run the queries through one version of the product search and score the results with the saved metrics.
- **Outcome:** a scored retrieval run; runs of different search versions side by side.
- **Why it is needed:** to tune the search (keyword vs semantic vs hybrid, chunk size, top-k, reranking) on evidence, before touching the
  agents.
- **What the student learns:** component-level evaluation; tuning retrieval knobs; that the search a bot uses is a component with
  versions like any other.

---

## Evals · Code: metrics, the release gate, and cheap repeatable checks

**Why this section exists.** Sample runs read a handful of chats; a release decision needs numbers on all of them. This section turns
the failures found in Development into **metrics**, agrees the **release gate** (the minimum a version must meet), runs the bot once
on the golden set, and scores the run with **code checks**: instant, free, and the same answer every time.

```mermaid
flowchart LR
  M["1. Metrics<br/>(from the failures)"] --> G["2. Release gate<br/>(agreed first)"] --> I["3. Inference run<br/>(the bot answers once)"] --> D["4. Deterministic checks<br/>(code scores the run)"]
```

### 1. Metrics
- **Purpose:** choose the metrics from evidence: start from the failures rated in Sample runs, see which metrics would catch them, check
  each metric has enough chats to score, and keep a small set. Each metric is scored either by **code** (e.g. did the agent search the
  policy before deciding; did it hand over when the case needs a person) or by an **LLM judge** (e.g. is every claim supported by what
  the tools returned).
- **Outcome:** a metric set. Metric set v1 has four code metrics (`policy_searched`, `intent_accuracy`, `missed_escalation`,
  `unnecessary_escalation`) and two judge metrics (`policy_compliance`, `faithfulness`).
- **Why it is needed:** measuring everything is noise; a metric nobody acts on is waste. Metrics should follow observed failures.
- **What the student learns:** metric selection from error analysis; code metrics vs judge metrics, and when each fits; pairing metrics
  so a bot cannot game one (handing everything to a person would make `missed_escalation` perfect, so `unnecessary_escalation` is read
  beside it).

### 2. Release gate
- **Purpose:** agree, before any run is seen, the minimum a bot version must meet: one critical behavior per gate, a threshold, and the
  minimum number of scored replies the rate must rest on. Agreed by the business and technical owners.
- **Outcome:** a gate file. Release gate v1 has five gates: `policy_compliance` and `faithfulness` at 90%, `policy_searched` at 90%,
  `missed_escalation` at 80%, `unnecessary_escalation` at 90%.
- **Why it is needed:** it gives everyone a clear go / no-go answer. A version is ready only when **every** gate passes; one weak
  critical behavior holds the release whatever the average says. A missing measurement is never a pass.
- **What the student learns:** the difference between "did my change help" (compare runs), "did this change make it worse" (a CI
  check) and "is it good enough to release" (an absolute floor); sample size and uncertainty (a rate on 19 cases can move a lot).

### 3. Inference run
- **Purpose:** the bot answers the golden chats once (dev or held-out; checkpoint, and optionally scripted), and every reply, tool call
  and trace is saved. Nothing is scored here.
- **Outcome:** a saved run file (and its traces), named like `v12-checkpoint-heldout-repeat1`.
- **Why it is needed:** separating "run the bot" from "score the run" means the expensive part happens once, and the run can be scored
  again and again (new checks, new judges) at no cost.
- **What the student learns:** reproducible eval runs; checkpoint vs scripted runs; repeats (the same version can score differently on
  two runs); cost and response caching.

### 4. Deterministic checks
- **Purpose:** apply the code metrics of the set to saved runs, side by side, with the release gate's code gates.
- **Outcome:** a results file per run; pass rates with their uncertainty ranges; the failing replies, each linked to its trace.
- **Why it is needed:** code checks are the cheapest and most reliable evals there are: use them for everything code can decide, and
  keep judges for what it cannot.
- **What the student learns:** writing readable metric functions; comparing runs against a baseline; reading a change against the
  noise (a few points on a small set may be chance).

---

## Evals · Judges: grading what code cannot, with an LLM you can trust

**Why this section exists.** Some failures can only be seen by reading the reply: does it follow the policy it was given? Is every
claim backed by what the tools returned? An **LLM judge** can read thousands of replies, but a judge is itself a model that can be
wrong, too lenient, or too strict. This section designs a judge, agrees how good it must be, measures it against people's ratings, and
only then lets it score the bot.

```mermaid
flowchart LR
  R["1. Rubric design<br/>(what pass and fail mean)"] --> JG["2. Judge release gate<br/>(how good the judge must be)"] --> JC["3. Judge calibration<br/>(judge vs people)"] --> JS["4. Judge scoring<br/>(score the bot's runs)"]
  JC -->|not good enough: change one thing| R
```

### 1. Rubric design
- **Purpose:** write the rubric a judge grades one metric with: what a pass looks like and what a fail looks like, each with real
  replies. It starts from Acme's experts' version; the student checks each criterion against real replies, revises, writes the judge
  prompt and its answer format, and saves a **judge version** (prompt, answer schema, model).
- **Outcome:** versioned judges, e.g. `faithfulness` judge v1 to v4, `policy_compliance` judge v1 to v2.
- **Why it is needed:** a judge with a vague rubric grades inconsistently; a judge that is not versioned cannot be trusted or compared.
- **What the student learns:** rubric writing (criteria, examples, "does not apply" and "cannot determine" as honest answers); structured
  judge output; that a judge is a component with versions, just like the bot.

### 2. Judge release gate
- **Purpose:** before measuring a judge, agree how good it must be when it grades the dev replies people already rated: for example
  agreement (kappa), and how many of the real failures it catches.
- **Outcome:** a judge gate file per metric.
- **Why it is needed:** the same rule as the bot's release gate: the bar comes before the result, or it becomes a target.
- **What the student learns:** measuring a classifier (precision, recall, agreement beyond chance) and which errors matter most for a
  judge (a judge that misses failures makes a bad bot look good).

### 3. Judge calibration
- **Purpose:** a judge version grades the dev replies rated in Sample runs, and code compares its verdicts with the people's. If it
  misses the gate, change one thing in Rubric design, save the next version, and run again. When one is trusted, mark it **calibrated**.
- **Outcome:** calibration runs per judge version, and one calibrated judge per metric (`judges.yaml`); a judge can be accepted with a
  recorded override reason if it misses its gate, and is then marked as overridden everywhere its numbers appear.
- **Why it is needed:** an uncalibrated judge's pass rate is a number nobody has checked.
- **What the student learns:** judge calibration; reading judge-vs-human disagreements; why a smaller model can agree better than a
  larger one; the cost of judging.

### 4. Judge scoring
- **Purpose:** score the saved runs of Inference run with the calibrated judges, for the judge metrics of the set. The bot is not called
  again; the judge reads what the run recorded (the reply, the tool outputs, the policy, the order). It is paid, so the cost is shown
  first.
- **Outcome:** a judge score file beside each run; pass rates with ranges; every failing reply with the judge's reason; the judge gates
  of the release gate.
- **Why it is needed:** this is the half of the evaluation code cannot do.
- **What the student learns:** running judges at scale; reading judge reasons; that changing what the judge is shown changes its
  scores (the judges were later given the order the bot looked up, and runs scored before that were scored again so versions are
  compared on the same footing).

---

## EDD: the outer loop, evaluate a version and decide

**Why this section exists.** Everything before builds the instruments. This is where they are used together, every time the bot
changes.

### 1. Evaluation runs
- **Purpose:** choose a bot version, a split (dev to iterate, held-out to decide), a run type, repeats, the metric set, the release gate
  and the calibrated judges, then press **Evaluate**. It runs, in turn, the inference run, the code checks and the judges, and saves
  each where its own step saves it. Anything already saved is reused, never run again, and the cost of what would run is shown first.
  Then read the scores (code and judge metrics side by side with their ranges), the **release gate** (every gate, and the verdict), and
  **what changed** against another version, reply by reply: which replies were fixed, which broke, and which components differ.
- **Outcome:** the evaluations of every version, comparable; and for a held-out checkpoint evaluation a saved **verdict**, Ready or
  Held, never edited (`data/evals/releases/`). Each held-out attempt is counted; after three Held verdicts the page advises refreshing
  the held-out chats rather than lowering a threshold.
- **Why it is needed:** this is the loop the course is named after: change one thing, evaluate, compare against the noise, check nothing
  else regressed, and only release when every gate passes.
- **What the student learns:** the full EDD cycle in practice: hypotheses written before results, comparing versions honestly
  (overlapping ranges are not a change), regressions as part of every comparison, and that a release is a decision made against a
  standard agreed in advance, not a feeling.

### Where the course's bot stands (a worked example)

- **v12** (prompt fixes for routing, return hand-offs and order disputes) passes the three code gates on held-out but is **Held** on
  the two judge gates: `policy_compliance` 90 of 124 = 73% and `faithfulness` 286 of 346 = 83%, against 90% for each.
- Reading the judges' failures showed two causes code can fix better than a prompt: the agents work out dates themselves and get them
  wrong, and an order looked up earlier in a chat is forgotten by the next turn. **v13** (built, not yet run) changes only the order
  lookup (it refuses other shoppers' orders and returns the days already counted) and the conversation history (orders named earlier are
  looked up again and given to the agents). **v14** (planned) carries the prompt fixes. Each is one evaluation on this page.

---

## How the pieces fit: what each step hands to the next

| Step | Hands on | Used by |
|---|---|---|
| Annotate | golden v1 (labelled calls) | Voice to Chat |
| Voice to Chat | golden v1.2 (dev and held-out chats, with criteria) | Development, Evals · Code, Evals · Judges, EDD |
| Development › Sample runs | rated replies, failure categories, notes | Metrics (which to choose), Rubric design (examples), Judge calibration (the people's ratings) |
| Evals · RAG | a tuned product search version | the bot's `catalog_search` component |
| Evals · Code › Metrics, Release gate | the metric set and the gates | every later step |
| Evals · Code › Inference run | saved runs | Deterministic checks, Judge scoring, EDD |
| Evals · Judges › Judge calibration | one calibrated judge per judge metric | Judge scoring, EDD |
| EDD › Evaluation runs | scores, comparisons, the saved verdict | the decision to release, and the next change |

## Pitfalls and likely student questions

- **"Why not just use an LLM judge for everything?"** Judges cost money, vary between runs and must be calibrated; code checks are free
  and exact. Use code for what code can decide.
- **"Why can't I tune on held-out?"** Because then it stops measuring how the bot does on chats nobody tuned on. Every look at it leaks a
  little; that is why held-out attempts are counted.
- **"My change moved a metric by 3 points. Did it help?"** Check the ranges: on a few dozen cases, a few points is often chance. Look at
  what changed reply by reply, and run repeats.
- **"Why one change per version?"** So a change in a score can be tied to its cause. When several components change at once (a
  "bundle"), the page warns, and the reply-by-reply comparison becomes the main evidence.
- **"Why agree the gates before running?"** A threshold set after seeing the score tends to be set just below it.
- **"The judge says fail but I think it is fine."** Then either the rubric or the judge needs work: that disagreement is exactly what
  Judge calibration is for.

## Takeaways for students

1. Evaluation starts with people's judgment of real examples; models scale it, people check it.
2. Every grader, human or LLM, is measured before it is trusted.
3. Choose metrics from observed failures, and agree the release bar before seeing results.
4. Change one thing at a time, keep every version, and compare against the noise, not just the last number.
5. Release when every gate passes on chats nobody tuned on, and not before.

## Glossary

| Term | Meaning here |
|---|---|
| Agent | One model with a prompt and tools (supervisor, product, order status, returns, general) |
| Component / component version | One independently changing part of the bot, and one immutable saved version of it |
| Bot version | A list pinning one exact version of every component (e.g. `v13`) |
| Golden set | The labelled chats the bot is tested on (golden v1.2: 30 dev, 81 held-out) |
| Checkpoint run / scripted run | Each message answered with the real chat so far / whole chats replayed with the bot's own replies |
| Code check / LLM judge | A metric scored by a function / by a model with a rubric |
| Calibration | Measuring a judge (or annotator) against people's labels before trusting it |
| Release gate | The minimum standard per critical behavior, agreed beforehand; Ready only if every gate passes |
| Verdict | Ready or Held, saved for each held-out evaluation, never edited |
| Trace | The record of one chat turn: every agent, prompt, tool call, cost and time (Inspector, LangFuse) |
