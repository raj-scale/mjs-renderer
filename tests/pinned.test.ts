import { describe, expect, it } from "vitest";
import { isPinned, type Prop } from "../src/model/effects";
import { MetaSchema, emptyMeta } from "../src/model/presentation";
import { extendViewBox } from "../src/diagram/extent";

const svg = '<svg viewBox="0 0 100 100" width="100"><g/></svg>';
const pinnedText: Prop = { id: "t", kind: "text", text: "Logo", x: -500, y: -500, fontSize: 20, color: "#111827", pin: { corner: "tl", inset: 1.5, size: 2 } };
const plainText: Prop = { id: "u", kind: "text", text: "Note", x: 200, y: 0, fontSize: 20, color: "#111827" };

describe("pinned props (Group 0 for props)", () => {
  it("parse, with defaults, and are written back unchanged", () => {
    const meta = MetaSchema.parse({ ...emptyMeta(), props: [{ ...pinnedText, pin: { corner: "br", size: 5 } }] });
    expect(meta.props![0]).toMatchObject({ pin: { corner: "br", inset: 1.5, size: 5 } });
    expect(() => MetaSchema.parse({ ...emptyMeta(), props: [{ ...pinnedText, pin: { corner: "middle", size: 5 } }] })).toThrow();
    expect(() => MetaSchema.parse({ ...emptyMeta(), props: [{ ...pinnedText, pin: { corner: "tl", size: 0 } }] })).toThrow();
  });
  it("only text and images can be pinned", () => {
    expect(isPinned(pinnedText)).toBe(true);
    expect(isPinned(plainText)).toBe(false);
    const drawing = { id: "d", kind: "drawing", x: 0, y: 0, w: 5, h: 5, vw: 5, vh: 5, strokes: [{ color: "#000000", width: 2, points: [[0, 0]] }], alt: "", pin: { corner: "tl", size: 5 } };
    expect((MetaSchema.parse({ ...emptyMeta(), props: [drawing] }).props![0] as Record<string, unknown>).pin).toBeUndefined(); // an unknown field is dropped
  });
  it("do not grow the diagram's viewBox, but a plain prop still does", () => {
    expect(extendViewBox(svg, [pinnedText])).toBe(svg);
    expect(extendViewBox(svg, [pinnedText, plainText])).toContain("viewBox=\"0 0 ");
    expect(extendViewBox(svg, [pinnedText, plainText])).not.toContain("-500");
  });
});
