# Sample diagrams

Mermaid flowcharts to try the app with. Each `.mmd` file is a valid library entry, and each now comes with a `.json` of the same name holding the groups, a narration for every step, and (for some) reference links and short on-diagram labels (`request-flow`, `user-signup`, `incident-response`), so you can present them straight away and see the narration on the control screen. There are two ways to use them:

- **As a library:** choose this `samples` folder as your library folder. Every sample appears as a finished presentation. Saving writes back into the same files, so to keep the samples pristine, copy the folder first.
- **One at a time:** open a `.mmd` file, copy its text, and paste it into the setup screen of a new presentation (you then group it yourself).

| File | What it shows |
|---|---|
| `request-flow.mmd` | The example from the original brief, with `# group-N` annotations that are ignored when rendering. Suggested grouping order is 1, 2, 5, 3, 4, 7, 6, 8. |
| `user-signup.mmd` | Left-to-right flow with decisions and a loop back. |
| `ci-pipeline.mmd` | Subgraphs (Build, Test, Release). Subgraphs are groupable on their own, separately from the nodes inside them. |
| `incident-response.mmd` | Node ids with underscores and several branches rejoining. |
| `order-fulfilment.mmd` | Loops and a split path that rejoins. |
| `sequence-login.mmd` | A UML sequence-diagram look: one lane (subgraph) per participant and numbered, labelled messages between them, dashed arrows for replies. The app renders flowcharts only, so a real `sequenceDiagram` is rejected; this imitates one. |
| `colored-boxes.mmd` | The simplest example: four boxes in a row, each given a color with `classDef` (yellow, blue, blue, green). Use it to see how colors from the source look next to the app's own group colors. |
| `revenue-leakage.mmd` | How the 2013 to 2015 fake-invoice scam on Google and Facebook worked, step by step, with image and text props (a look-alike company, a bank card, a forged invoice, an FBI badge) that appear with each step. Images are in `revenue-leakage.assets/`. |
| `revenue-leakage-prevention-with-ai.mmd` | The same invoice meeting AI agents: a guard agent, three-way match, sender checks, bank-account check, a mailbox watch agent, and the human call-back that still matters. Images are in `revenue-leakage-prevention-with-ai.assets/`. |
| `revenue-leakage-story.mmd` | A multi-page flow (Phase 41): a two-box diagram whose sequence is two groups and two page groups. Playing it shows the scam page (`revenue-leakage`), fades to the fix page (`revenue-leakage-prevention-with-ai`), and Back reverses it. It needs those two samples in the same folder. |

## SVG samples

`svg/` holds standard SVG diagrams to try SVG import with (choose `samples/svg` as the library folder, or import a file with *New presentation*), including `hostile.svg`, which is unsafe on purpose and must never be opened in a browser tab directly. See `svg/README.md`.
