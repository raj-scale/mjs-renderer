# Title
Convert call transcripts to chat

# Prefix
04

# Name
04-convert-calls-transcripts-to-chat

# Episode
The learner sees how the 72 labelled phone calls of golden v1 become the chats the same customers would have typed, with every expert label kept: what the LLM writes for each call, the rules it follows and why, how each conversion is graded by code and not by another model, and how to improve the prompt or the model one change at a time. An LLM drafts, code checks, a person decides.

## Scene 1: Why a phone call is not a chat

The learner concludes that a chat bot must be tested on chats, because replaying phone lines tests the replay and not the bot. Starts fresh.

#### Page 1.1: Calls are not chats
**On screen**
* Golden v1: 72 labelled phone calls, each turn with the experts' labels and a thumbs up or down verdict
* Acme's assistant is a chat bot
* A call is full of phone talk: "[inaudible]", spelled-out order numbers, "can you hear me", holds
* The customer's lines answer a human agent's questions, which the bot will never ask
* Replaying a call at the bot tests the replay, not the bot

**Footnote**
Source: Voice to Chat, step 1, Convert to chat.

**Slide**
01-calls-are-not-chats

## Scene 2: One call in, one chat out

The learner understands what the conversion produces for each call and the one promise it keeps: it changes how the customer talks, not what they said. Builds on scene 1.

#### Page 2.1: What is in a golden call
**On screen**
* A golden v1 call: one phone call with everything the experts and the build added
* The numbered turns: the cleaned transcript, customer and agent, in spoken words
* On every customer turn: the intent, the return decision, whether it goes to a person, and the order it is about
* On the call: the scenario, and the exceptions that make it hard (Final Sale, refund over $1,000, international, freight, an angry customer)
* The verdict: thumbs up or down on how the agent handled it, with a comment
* For a thumbs down, the expected behaviour: what the agent should have done
* Every label is signed: who made it, a person or an LLM, and who reviewed it

**Slide**
02-inside-a-golden-call

#### Page 2.2: What the LLM writes for each call
**On screen**
* Golden v1 call plus its labels go in, one model call per call, given the whole call
* Customer messages: a message that stands on its own, or an answer to what the assistant just asked
* The assistant's replies: what a correct Acme assistant would say, corrected and marked where the agent was wrong
* Removed turns, each with the reason (a goodbye, an echo of the agent, a question that followed a wrong answer)
* A customer card: the private facts given only because they were asked
* Grading criteria: one to four "should / should not" statements
* A flag for a call that cannot fully happen in a chat, and unsure with a reason

**Slide**
03-one-call-in-one-chat-out

#### Page 2.3: The rules in the prompt, and why
**On screen**
* Keep every fact, add none, keep uncertainty ("i don't remember")
* Keep the labels true: never join turns labelled differently
* Change the channel, not the person: short, casual, typos, tone kept
* Every message must make sense without the human agent's line
* When the right answer changes the conversation, stop there
* Account for every call turn: in one message, or removed with why
* Sound like Acme's assistant: greet by first name, never ask what the profile shows, never show private data

**Slide**
04-the-rules-in-the-prompt

#### Page 2.4: An example: CALL-0004
**On screen**
* A Canada customer returning a rug and maybe a coffee table; thumbs down, the agent quoted the wrong return shipping
* "A-10054 i think" becomes an answer, and also goes on the customer card
* Uncertainty stays: "i think we didn't. i don't remember"
* The chat stops at the question about the fee, because the agent's answer was wrong
* The later turn "ninety nine dollars for the freight pickup" is removed: it follows the agent's wrong answer
* The first assistant reply opens "Hi Casey!"

**Slide**
05-an-example-call-0004

## Scene 3: The grading criteria

The learner concludes that the criteria are the answer key for the bot's reply later, so a wrong criterion fails a good bot or passes a bad one. Builds on scene 2.

#### Page 3.1: What the criteria are for and how they are written
**On screen**
* They are the answer key: later the bot's reply is graded against them, by a person or an LLM judge
* One to four per chat, on every chat, each starting with "should" or "should not"
* On a thumbs-down call, the expert's comment about the agent becomes statements about the assistant that name the policy rule
* On a thumbs-up call, the assistant must get the same things right that the agent got right

**Slide**
06-the-grading-criteria

#### Page 3.2: What makes a good criterion
**On screen**
* Specific to this chat: "should be polite" fits every chat, so it tests nothing
* What must be true, not the wording or the route: "should ask for the order number" fails a correct answer that looks through the orders
* Only what the customer needs: a short, correct answer must pass
* Only from the sources: the call, the order facts or the policies
* Reachable: nothing after a hand-over or after a removed turn
* Code only checks that a chat has at least one; a person checks that each one is right

**Footnote**
Reviewers changed criteria in 18 of the 28 chats they changed.

**Slide**
07-what-makes-a-good-criterion

## Scene 4: How a conversion is graded

The learner concludes that no model grades a conversion: the model reports on itself, code checks everything, and a person reads what the checks cannot see. Builds on scene 2.

#### Page 4.1: Three things decide where each chat goes
**On screen**
* The converting model reports on itself: a flag, and unsure with a reason
* Code runs 13 checks on every conversion, with no model call
* Code puts each chat in a group: close review, quick check or passed
* Close review: a check failed, or the model set a flag or unsure
* Quick check: a seeded 20% sample of the rest
* Passed: everything else, trusted on the sample's change rate

**Slide**
08-three-things-decide

#### Page 4.2: The 13 code checks
**On screen**
* Nothing lost: turns accounted, facts kept, labels kept, condition kept
* Nothing added: nothing invented, replies from the call
* Chat-shaped: no phone talk, shape, opening
* Sounds like Acme's assistant: greets by name, doesn't ask what is known, no private data
* Usable for grading later: has criteria

**Slide**
09-the-13-code-checks

#### Page 4.3: The seeded 20% sample
**On screen**
* The pool: only the chats that need no review, 68 of 72 in the instructor's session
* 20% of 68 is 13.6, so 14 chats
* Random, not chosen by quality, so the change rate is a fair estimate for the unread ones
* Seeded (42): every call gets a scrambled number from the seed and its call id, so everyone sees the same 14
* A fresh sample each time would change on every page load

**Slide**
10-the-seeded-20-percent-sample

#### Walkthrough 4.1: See the grading in the notebook
**Description**
Open the grading sample notebook and watch the app's own checks catch a dozen mistakes made on purpose.

**Objectives**
* Read one conversion next to its call
* See which check catches each deliberate mistake
* See the chats sorted into the three review groups

**References**
* voice-to-chat-grading-sample notebook
* The 13 code checks
* The draft chats file

**Suggested**

## Scene 5: Making the conversion better

The learner concludes that every improvement is one change, a new prompt version or another model, in a new session that is compared with the others, and that every rule gets a check. Builds on scene 4.

#### Page 5.1: The prompt went through four versions
**On screen**
* v1: the call, the customer, the order facts, the verdict, the policies
* v2: adds the experts' labels on every customer turn
* v3: adds the profile the chat assistant sees, so replies greet by name and never ask for it
* v4: a sensible opening and replies only from call turns, found by reading the quick-check sample where every check had passed
* Each fix came with a code check that shows it

**Slide**
11-four-versions-of-the-prompt

#### Page 5.2: Same prompt, different models
**On screen**
* DeepSeek V4 Pro, v3: 28 of 72 need close review, about $2.10, about 85 s per call
* GPT-4o-mini, v3: 57 of 72 need close review, about $0.13, about 7 s per call
* The cheap model is 16 times cheaper, but twice as many of its chats need a person
* The cost moves from the model bill to the reviewer's time
* Style held for all three: words per customer message stayed close to the calls' 16.9

**Footnote**
Counts as saved when each run was made; the page re-runs today's checks, so it may show slightly different numbers.

**Slide**
12-same-prompt-different-models

## Scene 6: The process in the app

The learner concludes that the loop is set up, try a few, grade, decide, run all, judge the full run, then hand over the draft to the review step. Builds on scene 5.

#### Page 6.1: From a new session to the draft
**On screen**
* Set up: a new session with a prompt version and a model
* Try: convert a few varied calls (thumbs-down calls, hand-overs, two-item returns, an unsure customer)
* Grade: the code checks run automatically; you read the chat next to the call
* Decide: good enough, run all; if not, change one thing in a new session
* Judge the full run: summary and style, close-review reasons, a couple of quick-check chats, compare sessions
* Hand over: the chosen run writes the draft chats and the review groups for step 2

**Slide**
13-from-a-new-session-to-the-draft

#### Page 6.2: What comes out
**On screen**
* A draft chat for every call: messages with source turns and labels, removed turns, the customer card, the criteria, any flag or unsure, and every check
* A review group for each call
* The session record (prompt, model, cost, per-call results) so runs can be compared
* The instructor's v4 run: 72 calls became 304 customer messages, 232 assistant replies and 204 grading criteria
* 4 calls for close review, 14 in the quick-check sample, 54 passed

**Slide**
14-what-comes-out

#### Walkthrough 6.1: Run a conversion session in the app
**Description**
Start a session, try a few calls, read a chat next to its call and compare two sessions.

**Objectives**
* Set up a session with a prompt version and a model
* Read a converted chat against its call
* Compare two sessions side by side

**References**
* Voice to Chat, Convert to chat page
* A conversion session
* Compare

**Suggested**

## Scene 7: What to take away

The learner leaves with the seven key messages. Builds on the previous scenes.

#### Page 7.1: Key messages
**On screen**
* Test the product's channel
* Change the channel, not the person, and not the facts
* Labels travel with the text
* Give the model what the output depends on
* Every rule gets a check
* Read the sample even when every check passes
* A cheaper model is not free: compare the model bill plus the people's time

**Slide**
15-what-to-take-away
