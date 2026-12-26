import { describe, expect, it } from "vitest";
import { directionsIn } from "../src/model/narration";

describe("directionsIn", () => {
  it("accepts words the instructor speaks", () => {
    expect(directionsIn("So the retriever hands those three chunks to the model. Let's see why that matters.")).toEqual([]);
    expect(directionsIn("What requirement would you add? Say it out loud.")).toEqual([]);
  });
  it("flags instructions to the instructor", () => {
    expect(directionsIn("Pause here. Then it moves on.")).toEqual(["Pause here."]);
    expect(directionsIn("Ask the learners what they think.")).toHaveLength(1);
    expect(directionsIn("Reveal which are correct.")).toHaveLength(1);
    expect(directionsIn("The instructor describes the scene.")).toHaveLength(1);
    expect(directionsIn("Now we look. [pause] Then go.")).toHaveLength(1);
  });
  it("caps the list at five", () => {
    expect(directionsIn(Array(8).fill("Pause here.").join(" "))).toHaveLength(5);
  });
});
