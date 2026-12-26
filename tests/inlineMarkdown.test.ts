import { describe, expect, it } from "vitest";
import { htmlToMd, mdToHtml } from "../src/ui/inlineMarkdown";

const roundTrip = (md: string) => { const d = document.createElement("div"); d.innerHTML = mdToHtml(md); return htmlToMd(d); };

describe("inline markdown in the rich text field", () => {
  it("shows bold, italic and code", () => {
    expect(mdToHtml("a **b** *c* `d`")).toBe("a <b>b</b> <i>c</i> <code>d</code>");
  });
  it("escapes everything else", () => {
    expect(mdToHtml("<script>x</script> & y")).toBe("&lt;script&gt;x&lt;/script&gt; &amp; y");
  });
  it("round-trips", () => {
    for (const md of ["plain", "a **b** c", "*i* and `c` and **b**", "two\nlines", "5 < 6 & 7 > 3"]) expect(roundTrip(md)).toBe(md);
  });
  it("turns blocks into lines and drops empty marks", () => {
    const d = document.createElement("div");
    d.innerHTML = "one<div>two</div><div><b></b>three</div>";
    expect(htmlToMd(d)).toBe("one\ntwo\nthree");
  });
});
