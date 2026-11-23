import { useMemo } from "react";
import { tokenizeJson } from "../model/jsonHighlight";
import type { Meta } from "../model/presentation";

/** The text Save writes to `<name>.json`: the presentation's metadata, pretty printed. */
export const metaJson = (meta: Meta) => JSON.stringify(meta, null, 2);

interface Props {
  meta: Meta;
  name: string;
  /** True when there are edits that are not saved yet, which this view includes. */
  dirty: boolean;
}

/** A read-only, colour-coded view of the presentation's JSON file as it would be saved right now. */
export function JsonPanel({ meta, name, dirty }: Props) {
  const tokens = useMemo(() => tokenizeJson(metaJson(meta)), [meta]);
  return (
    <section id="json-view" className="json-panel" aria-label="Presentation JSON">
      <div className="json-head">
        <strong className="json-file">{name}.json</strong>
        <span className={`json-note${dirty ? " dirty" : ""}`} data-testid="json-note">
          {dirty ? "Includes unsaved changes" : "As saved"}
        </span>
      </div>
      <pre className="json" tabIndex={0} aria-label={`Contents of ${name}.json, read only`} data-testid="json-text">
        {tokens.map((t, i) => (t.kind === "space" || (t.kind === "punct" && /^\s+$/.test(t.text)) ? t.text : <span key={i} className={`j-${t.kind}`}>{t.text}</span>))}
      </pre>
    </section>
  );
}
