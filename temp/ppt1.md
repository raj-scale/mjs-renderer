# Plan
I have built a web application that will help the me instructor demonstrate and teach the EDD concepts by example. 
The application is an eretailer customer facing portal. The product data comes from the open source Wands database (wayfair)

Here is a sequence in which app will be used to teach the concepts:

## Lesson #1  : Acme Home Scenario:

### 1
Objective is to set the stage, to create a mental model that.

* You (learner) are an AI application engineer 
* You are assigned to build a chatbot capability into the existing customer facing portal
* Your organization is following the "Evaluation Driven Development" practices
* Show the current architecture - Typical architecture block diagaram
* Show users interacting with the portal UI
* Portal UI connects with a middle tier (web app). 
* The web app connects to a set of API via API gateway
* API connects to a set of databases that hold the product, orders, ..... data
* Also show the call center integration via the API integration
* Show the generation of the call center transcriptions and its saving in a persistent store

### 2
* Extends the architecture to demonstrate how the app will be extended with a chatbot capability
* Show the target architecture with chatbot UI and AI components such as LiteLLM gateway, Langfuse, Model providers etc
* The chatbot UI will use the same set of API as the existing app
* The chatbot traces will be saved to a database for analysis etc


### 3
* Lets think about where we can get the data from for the golden dataset?
* Give a closer look at the end state illustration - do you see it?
* If you guessed the call center recorded transcripts can be used then you are are right
* The transcripts can be a starting point as they are are for customers talking to call center agent not for chatbot interactions
* But in essence the transcripts carry the same kind of conversations a customer would have with a chatbot
* To prepare the data for chatbot golden dataset we will transform the call transcripts data to chatbot data