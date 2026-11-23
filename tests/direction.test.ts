import { describe, expect, it } from "vitest";
import { applyLayout, writtenLayout } from "../src/diagram/direction";

describe("applyLayout", () => {
  it("flips the header between vertical and horizontal", () => {
    expect(applyLayout("flowchart TD\n  A --> B", "horizontal")).toBe("flowchart LR\n  A --> B");
    expect(applyLayout("flowchart LR\n  A --> B", "vertical")).toBe("flowchart TD\n  A --> B");
    expect(applyLayout("graph BT\n  A --> B", "horizontal")).toBe("graph LR\n  A --> B");
    expect(applyLayout("flowchart RL\n  A --> B", "vertical")).toBe("flowchart TD\n  A --> B");
    expect(applyLayout("flowchart TB\n  A --> B", "horizontal")).toBe("flowchart LR\n  A --> B");
  });

  it("leaves the source alone for 'written' and when already in that direction", () => {
    const src = "flowchart TD\n  A --> B";
    expect(applyLayout(src, "written")).toBe(src);
    expect(applyLayout(src, "vertical")).toBe(src);
  });

  it("adds a direction to a header that has none", () => {
    expect(applyLayout("flowchart\n  A --> B", "horizontal")).toBe("flowchart LR\n  A --> B");
  });

  it("keeps a trailing semicolon and the elk variant", () => {
    expect(applyLayout("graph LR;\n  A --> B", "vertical")).toBe("graph TD;\n  A --> B");
    expect(applyLayout("flowchart-elk TD\n  A --> B", "horizontal")).toBe("flowchart-elk LR\n  A --> B");
  });

  it("skips front matter, directives, comments, and blank lines before the header", () => {
    const src = "---\ntitle: Demo\n---\n%%{init: {'theme': 'neutral'}}%%\n\n%% a comment\n  flowchart TD\n  A --> B";
    expect(applyLayout(src, "horizontal")).toBe("---\ntitle: Demo\n---\n%%{init: {'theme': 'neutral'}}%%\n\n%% a comment\n  flowchart LR\n  A --> B");
  });

  it("changes only the header: later direction lines and node text are untouched", () => {
    const src = "flowchart TD\n  subgraph S\n    direction LR\n    A[go LR flowchart TD] --> B\n  end";
    expect(applyLayout(src, "horizontal")).toBe("flowchart LR\n  subgraph S\n    direction LR\n    A[go LR flowchart TD] --> B\n  end");
  });

  it("returns the source unchanged when there is no flowchart header", () => {
    expect(applyLayout("sequenceDiagram\n  A->>B: hi", "horizontal")).toBe("sequenceDiagram\n  A->>B: hi");
    expect(applyLayout("", "vertical")).toBe("");
  });

  it("does not mistake an identifier that starts with graph or flowchart for a header", () => {
    expect(applyLayout("graphite TD\n", "horizontal")).toBe("graphite TD\n");
  });
});

describe("writtenLayout", () => {
  it("reads the direction of the source", () => {
    expect(writtenLayout("flowchart TD\n A --> B")).toBe("vertical");
    expect(writtenLayout("graph TB;\n A --> B")).toBe("vertical");
    expect(writtenLayout("flowchart BT\n A --> B")).toBe("vertical");
    expect(writtenLayout("flowchart LR\n A --> B")).toBe("horizontal");
    expect(writtenLayout("flowchart RL\n A --> B")).toBe("horizontal");
    expect(writtenLayout("flowchart\n A --> B")).toBe("vertical");
    expect(writtenLayout("")).toBe("vertical");
  });
});
