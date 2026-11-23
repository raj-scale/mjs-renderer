import { describe, expect, it } from "vitest";
import { tokenizeJson, type JsonToken } from "../src/model/jsonHighlight";
import { emptyMeta } from "../src/model/presentation";

const join = (t: JsonToken[]) => t.map((x) => x.text).join("");
const kinds = (text: string) => tokenizeJson(text).filter((t) => t.kind !== "space" && t.kind !== "punct").map((t) => `${t.kind}:${t.text}`);

describe("tokenizeJson", () => {
  it("gives back the exact text, for any JSON", () => {
    const samples = [
      JSON.stringify({ a: 1, b: [true, false, null, -2.5e3, "x"], c: { d: "e\\\"f", g: "h: { [ , ] }" } }, null, 2),
      JSON.stringify(emptyMeta(), null, 2),
      JSON.stringify({ notes: "line one\nline two\ttabbed — “quoted” ✎ 日本語", n: 0, m: -0.5 }, null, 2),
      JSON.stringify([], null, 2),
      JSON.stringify({}, null, 2),
      JSON.stringify([[1, 2], [3, [4, [5]]]], null, 2),
    ];
    for (const s of samples) expect(join(tokenizeJson(s)), s).toBe(s);
  });

  it("tells keys from string values", () => {
    expect(kinds('{\n  "name": "Intro",\n  "notes": ""\n}')).toEqual(['key:"name"', 'string:"Intro"', 'key:"notes"', 'string:""']);
  });

  it("recognises numbers, including negative, decimal, and exponent forms", () => {
    expect(kinds('[1, -2, 3.5, -0.25, 1e3, 2E-4]')).toEqual(["number:1", "number:-2", "number:3.5", "number:-0.25", "number:1e3", "number:2E-4"]);
  });

  it("recognises true, false, and null", () => {
    expect(kinds('{"a": true, "b": false, "c": null}')).toEqual(['key:"a"', "boolean:true", 'key:"b"', "boolean:false", 'key:"c"', "null:null"]);
  });

  it("does not mistake the inside of a string for anything else", () => {
    const t = kinds('{"k": "true, 12, null, {x}: [y]"}');
    expect(t).toEqual(['key:"k"', 'string:"true, 12, null, {x}: [y]"']);
  });

  it("handles escaped quotes and backslashes inside strings", () => {
    expect(kinds('{"a": "say \\"hi\\" \\\\ done", "b": 1}')).toEqual(['key:"a"', 'string:"say \\"hi\\" \\\\ done"', 'key:"b"', "number:1"]);
  });

  it("keeps the colon with the key, and treats braces and commas as punctuation", () => {
    const t = tokenizeJson('{"a": [1, 2]}');
    expect(t.filter((x) => x.kind === "punct").map((x) => x.text)).toEqual(["{", ":", "[", ",", "]", "}"]);
  });

  it("copes with empty input and text that is not JSON without losing any of it", () => {
    expect(tokenizeJson("")).toEqual([]);
    for (const odd of ["not json at all", "{ unterminated \"string", "}}{{"]) expect(join(tokenizeJson(odd))).toBe(odd);
  });
});
