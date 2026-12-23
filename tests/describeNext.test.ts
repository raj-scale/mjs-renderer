import { describe, expect, it } from "vitest";
import { describeNext } from "../src/ui/describe";
import type { Group } from "../src/model/presentation";
import type { Prop } from "../src/model/effects";

const g = (patch: Partial<Group>): Group => ({ id: "1", name: "Inputs", notes: "", elements: [], ...patch }) as Group;
const props = [{ id: "t", kind: "text", text: "Hello there", x: 0, y: 0, fontSize: 30, color: "#ffffff" }, { id: "s", kind: "shape", form: "rect", x: 0, y: 0, w: 10, h: 10, fill: "#ffffff" }] as unknown as Prop[];

describe("describeNext", () => {
  it("names the step and lists what it brings in, with a count of the rest", () => {
    const n = describeNext(g({ elements: ["n:A", "n:B", "e:L_A_B_0", "n:C"], props: ["t"] }), 0, props, null);
    expect(n.title).toBe("Inputs");
    expect(n.items).toEqual(["A", "B", "A → B"]);
    expect(n.more).toBe(2);
  });
  it("falls back to a numbered name for an unnamed step and reads props and subgroups", () => {
    const n = describeNext(g({ name: " ", props: ["t", "s"], children: [{ id: "c", name: "sub", kind: "effects", props: ["s"] } as never] }), 2, props, null);
    expect(n.title).toBe("Group 3");
    expect(n.items.length).toBe(2);
    expect(n.more).toBe(0);
  });
  it("says a page step is a page", () => {
    expect(describeNext(g({ page: { name: "intro", effect: "fade" } as never }), 0, undefined, null).title).toBe("Page: intro");
  });
});
