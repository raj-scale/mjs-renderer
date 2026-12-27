# Title
Call center data analysis

# Prefix
03

# Name
03-call-center-data-analysis

# Episode
The learner looks at the call center history before anything is built: what is in the 200 phone calls, how the calls are distributed, and the bar the AI chatbot has to beat. The notebook that produced these numbers is walked through in a separate code walkthrough recording, which is not part of this presentation.

## Scene 1: The history we have

The learner knows what data there is: 200 phone calls with metadata, from before the chat assistant. Starts fresh.

#### Page 1.1: 200 phone calls
**On screen**
* 200 call transcripts, December 2025 to June 2026 (count up to 200)
* From 37 customers and 18 human agents
* Each call has metadata: queue wait, handle time, outcome, survey score, agent notes and the old system's contact-reason tag
* Messy on purpose: 27 angry callers, and 15 calls where the agent broke the policy

**Footnote**
The history is synthetic: code decides every fact, an LLM only writes the words.

**Slide**
01-200-phone-calls

## Scene 2: How the calls are distributed

The learner sees the shape of the data in charts and reads each one critically: what the numbers say and where they mislead. Builds on scene 1. Numbers marked TBD come from notebook 01 and are to be filled in.

#### Page 2.1: Why customers call
**On screen**
* A bar chart of calls by the old system's contact-reason tag (counts TBD)
* The tag is right about 79% of the time, and wrong for honest reasons, such as a customer who says "return" about a damaged item

**Footnote**
The old tags are good enough for charts, not for a golden set.

**Slide**
02-why-customers-call

#### Page 2.2: How long a call takes
**On screen**
* A distribution of the time to resolution (bins TBD)
* The median is 13.7 minutes (highlight it)
* The mean is 241.8 minutes, swamped by callbacks that take days

**Slide**
03-how-long-a-call-takes

#### Page 2.3: How calls end
**On screen**
* The outcomes: resolved, callback, transferred, abandoned (counts TBD; 10 transferred and 9 abandoned)
* 73% are marked resolved, but only 62% are solved on the first contact

**Slide**
04-how-calls-end

#### Page 2.4: Who answers the survey
**On screen**
* Satisfaction averages 3.99
* Only 39% of customers answer the survey, and unhappy callers answer more

**Slide**
05-who-answers-the-survey

#### Walkthrough 2.1: Explore the calls in the notebook
**Description**
Open the notebook and trace one number on a chart back to the calls it counts.

**Objectives**
* Find the call table in the notebook
* Trace a chart bar back to the rows it counts

**References**
* Notebook 01
* The call table

**Suggested**

## Scene 3: The bar to beat

The learner ends with the baseline the AI has to beat and the room it has to do it. Builds on scene 2.

#### Page 3.1: The baseline and the ceiling
**On screen**
* The baseline, one box at a time: $6.34 per contact
* 13.7 minutes median to resolution
* 62% solved on the first contact
* Satisfaction 3.99, answered by only 39%
* The automation ceiling: about 73% of calls an AI could resolve, 20% it could start and a person finish, 7% for a person only
* A ceiling, not a forecast: the AI breaks even at about 21% containment

**Slide**
06-the-bar-to-beat

## Scene 4: Over to the notebook

One closing slide that points to the code walkthrough. It is a bridge only: do not build slides that walk through the notebook, because that is a separate recording.

#### Page 4.1: The notebook
**On screen**
* The numbers came from notebook 01, the call center analysis: no model calls, about 10 seconds to run, saved with its results
* The walkthrough is a separate recording

**Slide**
07-over-to-the-notebook
