import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { parseTagsInput } from "../model/project";

const enc = encodeURIComponent;

/** Keywords for the search: typed as words separated by commas, kept as chips once saved. */
export function TagsField({ tags, onChange, label }: { tags: string[]; onChange: (t: string[]) => void; label: string }) {
  const [text, setText] = useState(tags.join(", "));
  useEffect(() => { setText((cur) => (parseTagsInput(cur).join("|") === tags.join("|") ? cur : tags.join(", "))); }, [tags]);
  return (
    <label>Tags<input value={text} onChange={(e) => { setText(e.target.value); onChange(parseTagsInput(e.target.value)); }} aria-label={label} placeholder="Keywords separated by commas, such as sales, onboarding" /></label>
  );
}

export function TagChips({ tags }: { tags: readonly string[] }) {
  if (tags.length === 0) return null;
  return (
    <span className="chips">
      {tags.map((t) => <Link key={t} className="chip" to={`/project?q=${enc(t)}`} title={`Search for ${t}`} onClick={(e) => e.stopPropagation()}>{t}</Link>)}
    </span>
  );
}

