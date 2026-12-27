# Title
Acme Home: Set the stage

# Prefix
02

# Name
02-acmehome-set-the-stage

# Episode
The learner sees the Acme Home portal as it is today, then the chatbot they will add, and starts to ask where the data for testing it will come from.

## Scene 1: The portal today

The learner can picture how the existing portal works, from the customer's screen down to the databases. Starts fresh.

#### Page 1.1: Customers and the portal
**On screen**
* Customers using the portal UI
* The portal UI connects to the web app (middle tier)
* The web app connects to the APIs through an API gateway

**Slide**
01-portal-today

#### Page 1.2: Data behind the APIs
**On screen**
* The APIs connect to the databases: products, orders, customers
* The call center connects through the API integration
* Call transcripts are generated and saved in a persistent store

**Footnote**
Product data comes from the open source WANDS dataset.

**Slide**
02-data-behind-apis

## Scene 2: The chatbot we will add

Extends the architecture: the same portal, now with a chatbot and the AI parts around it. Builds on scene 1 (the picture stays, the new parts are added and the slide morphs).

#### Page 2.1: The target architecture
**On screen**
* The existing architecture, unchanged, on the left
* A chatbot UI that uses the same APIs as the portal
* The AI parts: LiteLLM gateway, Langfuse, model providers
* Chatbot traces saved to a database for analysis

**Slide**
03-chatbot-architecture

## Scene 3: Where does the golden data come from?

Poses the question to the learner, then answers it: the call center transcripts can be turned into chatbot test data. Builds on scene 2.

#### Page 3.1: The question
**On screen**
* To evaluate the chatbot we need a golden dataset: real examples of what customers ask
* Where can we get that data from? A hint: look at the end-state architecture

**Slide**
04-golden-data

#### Page 3.2: Calls become chats
**On screen**
* The answer: the call center transcripts, turned into chats

**Slide**
05-calls-to-chats

#### Page 3.3: What is in a golden call
**On screen**
* A golden call is one phone call with everything the experts and the build added
* The numbered turns: the cleaned transcript, customer and agent, in spoken words
* On every customer turn: the intent, the return decision, whether it goes to a person, and the order it is about
* On the call: the scenario, and the exceptions that make it hard
* The verdict: thumbs up or down on the agent, with a comment, and the expected behaviour for a thumbs down
* Every label is signed: who made it, a person or an LLM, and who reviewed it

**Slide**
06-inside-a-golden-call

## Scene 4: How a call becomes a chat

Shows the process that turns a phone call into the chat the same customer would have typed, and how each result is checked. Builds on scene 3 (the call transcripts are the starting point).

#### Page 4.1: The rewrite
**On screen**
* A golden call, with the experts' labels, goes in
* An LLM rewrites the whole call, one call at a time
* Out come the chat messages with the assistant's replies, a customer card, and grading criteria

**Slide**
07-the-rewrite

#### Page 4.2: Change the channel, not the person
**On screen**
* Before, as spoken on the phone: "it's A-10054? A-10054 i think. like a dash a"
* After, as typed in a chat: the order number, once, as digits
* Every fact, label and doubt is kept; nothing is added

**Footnote**
The customer's words change, what they said does not.

**Slide**
08-change-the-channel

#### Page 4.3: Checking each chat
**On screen**
* Code runs 13 checks on every conversion, with no model call
* A failed check, a flag or "unsure" sends the chat to close review
* The rest: a random 20% get a quick check, and the others pass

**Slide**
09-checking-each-chat

#### Walkthrough 4.1: Inspect a converted chat
**Description**
Open one real call and the chat made from it, side by side, to see what the rewrite kept and what it changed.

**Objectives**
* Compare a call transcript with its chat
* Spot what the rewrite removed
* Judge whether the chat is still true to the call

**References**
* Call transcript store
* Chat rewrite step
* Chat transcript store
* Quality check results

**Slide**
10-inspect-a-converted-chat
