import { useEffect, useId, useRef, useState } from "react";
import { renderDiagram } from "../diagram/render";
import type { Theme } from "../model/style/theme";

/** A small flowchart that shows what a style does: a start, decisions, rejects with chips, a zone, an end and a feedback edge. */
export const PREVIEW_SOURCE = `flowchart TB
  IN[("120 calls")]
  subgraph P1["Pass 1 · One call at a time"]
    Q1{"Caller hung up?"}
    D1["abandoned<br/>− 9"]
    Q2{"No customer id?"}
    D2["no_customer_id<br/>− 3"]
  end
  K[("Kept: 108")]
  IN --> Q1
  Q1 -->|YES| D1
  Q1 -->|NO| Q2
  Q2 -->|YES| D2
  Q2 -->|NO| K
  K -.->|audit| IN
`;

/** Draws the sample with `theme`, a quarter of a second after the theme last changed. */
export function StylePreview({ theme }: { theme: Theme | null }) {
  const host = useRef<HTMLDivElement>(null);
  const uid = useId().replace(/\W/g, "");
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let dead = false;
    const t = setTimeout(() => {
      void (async () => {
        try {
          const r = await renderDiagram(PREVIEW_SOURCE, "written", "mermaid", theme);
          if (dead || !host.current) return;
          host.current.innerHTML = r.svg;
          const svg = host.current.querySelector("svg") as unknown as SVGSVGElement;
          svg.style.maxWidth = "100%";
          svg.style.height = "auto";
          r.styled?.(svg, r.buildIndex(svg), uid);
          setError(null);
        } catch (e) {
          if (!dead) setError(e instanceof Error ? e.message : String(e));
        }
      })();
    }, 250);
    return () => { dead = true; clearTimeout(t); };
  }, [theme, uid]);
  return (
    <div className="style-preview" data-testid="style-preview">
      {error && <div className="error" role="alert">{error}</div>}
      <div ref={host} />
    </div>
  );
}
