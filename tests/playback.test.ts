import { describe, expect, it } from "vitest";
import { clampStep, groupStates, activeGroup } from "../src/model/playback";
import { PlaybackChannel, type ChannelLike, type Message } from "../src/sync/channel";
import { sampleMeta } from "./helpers";

describe("playback steps", () => {
  it("clamps to 0..groups", () => {
    const m = sampleMeta();
    expect([-3, 0, 4, 8, 9, 99, NaN].map((s) => clampStep(s, m))).toEqual([0, 0, 4, 8, 8, 8, 0]);
  });
  it("labels groups done, active, upcoming", () => {
    const m = sampleMeta();
    expect(groupStates(m, 0)).toEqual(Array(8).fill("upcoming"));
    expect(groupStates(m, 3)).toEqual(["done", "done", "active", ...Array(5).fill("upcoming")]);
    expect(groupStates(m, 8).at(-1)).toBe("active");
  });
  it("finds the active group", () => {
    const m = sampleMeta();
    expect(activeGroup(m, 0)).toBeUndefined();
    expect(activeGroup(m, 1)!.id).toBe("1");
    expect(activeGroup(m, 3)!.id).toBe("5"); // third in sequence, not "group-3"
  });
});

/** Two ends of an in-memory channel, standing in for two windows. */
function pair(): [ChannelLike, ChannelLike] {
  const a: ChannelLike = { postMessage: (m) => b.onmessage?.({ data: structuredClone(m) }), onmessage: null, close() {} };
  const b: ChannelLike = { postMessage: (m) => a.onmessage?.({ data: structuredClone(m) }), onmessage: null, close() {} };
  return [a, b];
}

describe("PlaybackChannel", () => {
  it("delivers typed messages between two ends and ignores junk", () => {
    const [a, b] = pair();
    const control = new PlaybackChannel(() => a);
    const present = new PlaybackChannel(() => b);
    const got: Message[] = [];
    control.listen((m) => got.push(m));
    present.send({ type: "hello" });
    b.postMessage("junk");
    b.postMessage(null);
    b.postMessage({ nope: 1 });
    expect(got).toEqual([{ type: "hello" }]);

    const seen: Message[] = [];
    present.listen((m) => seen.push(m));
    control.send({ type: "step", step: 3 });
    control.send({ type: "mode", mode: "instant" });
    expect(seen).toEqual([{ type: "step", step: 3 }, { type: "mode", mode: "instant" }]);
  });
  it("stops delivering after close", () => {
    const [a, b] = pair();
    const x = new PlaybackChannel(() => a);
    const got: Message[] = [];
    x.listen((m) => got.push(m));
    x.close();
    b.postMessage({ type: "hello" });
    expect(got).toEqual([]);
  });
});
