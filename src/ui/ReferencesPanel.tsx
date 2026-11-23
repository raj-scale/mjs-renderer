import { useState } from "react";
import { validateUrl, type Meta, type Reference } from "../model/presentation";
import { useSetup } from "./useSetup";

/** External links shown to the presenter during playback. They are not part of the diagram. */
export function ReferencesPanel({ meta }: { meta: Meta }) {
  const { addRef } = useSetup();
  const [label, setLabel] = useState("");
  const [url, setUrl] = useState("");
  const [error, setError] = useState<string | null>(null);

  const add = () => {
    const err = addRef(label, url);
    setError(err);
    if (!err) {
      setLabel("");
      setUrl("");
    }
  };

  return (
    <div className="references">
      <h2>References</h2>
      <p className="hint">Links for the presenter. They appear on the control screen, not on the diagram.</p>
      <div className="ref-form">
        <input aria-label="Reference label" placeholder="Label (optional)" value={label} onChange={(e) => setLabel(e.target.value)} />
        <input aria-label="Reference URL" placeholder="https://…" value={url} onChange={(e) => setUrl(e.target.value)} onKeyDown={(e) => e.key === "Enter" && add()} />
        <button className="primary" disabled={!url.trim()} onClick={add}>Add</button>
      </div>
      {error && <div className="msg-error" role="alert">{error}</div>}
      {meta.references.length === 0 && <p className="hint">No references yet.</p>}
      {meta.references.map((r) => <RefRow key={r.id} reference={r} />)}
    </div>
  );
}

function RefRow({ reference }: { reference: Reference }) {
  const { editRef, deleteRef } = useSetup();
  const [url, setUrl] = useState(reference.url);
  const error = validateUrl(url);

  return (
    <div className="ref" data-testid="reference">
      <input aria-label={`Label of ${reference.label}`} value={reference.label} onChange={(e) => editRef(reference.id, { label: e.target.value })} />
      <input
        aria-label={`URL of ${reference.label}`}
        value={url}
        aria-invalid={!!error}
        onChange={(e) => {
          setUrl(e.target.value);
          if (!validateUrl(e.target.value)) editRef(reference.id, { url: e.target.value }); // only valid URLs reach the saved data
        }}
      />
      <a href={reference.url} target="_blank" rel="noopener noreferrer" aria-label={`Open ${reference.label}`}>↗</a>
      <button className="small danger" aria-label={`Remove ${reference.label}`} onClick={() => deleteRef(reference.id)}>×</button>
      {error && <div className="msg-error" role="alert">{error} The last valid link is kept.</div>}
    </div>
  );
}
