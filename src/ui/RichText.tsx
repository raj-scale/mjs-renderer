import { useEffect, useLayoutEffect, useRef } from "react";
import { htmlToMd, mdToHtml } from "./inlineMarkdown";

/**
 * A small rich text field (Phase 72): a contenteditable with Bold, Italic and Code, whose value is inline Markdown. Paste is plain text.
 * `multiline` false keeps it to one line (Enter does nothing, or calls `onEnter`).
 */
export function RichText({ value, onChange, label, multiline = false, placeholder, onEnter, testId }: { value: string; onChange: (md: string) => void; label: string; multiline?: boolean; placeholder?: string; onEnter?: () => void; testId?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const last = useRef(value);
  useLayoutEffect(() => { if (ref.current) ref.current.innerHTML = mdToHtml(value); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (ref.current && value !== last.current) { ref.current.innerHTML = mdToHtml(value); last.current = value; }
  }, [value]);
  const read = () => { const md = htmlToMd(ref.current!); last.current = md; onChange(md); };
  const run = (cmd: "bold" | "italic") => { ref.current?.focus(); document.execCommand(cmd); read(); };
  const code = () => {
    ref.current?.focus();
    const sel = window.getSelection()?.toString() ?? "";
    if (sel) document.execCommand("insertHTML", false, `<code>${sel.replace(/&/g, "&amp;").replace(/</g, "&lt;")}</code>`);
    read();
  };
  return (
    <div className={`rt${multiline ? " rt-multi" : ""}`}>
      <div
        ref={ref}
        className="rt-box"
        contentEditable
        suppressContentEditableWarning
        role="textbox"
        aria-multiline={multiline}
        aria-label={label}
        data-placeholder={placeholder}
        data-testid={testId}
        onInput={read}
        onPaste={(e) => {
          e.preventDefault();
          const text = e.clipboardData.getData("text/plain");
          document.execCommand("insertText", false, multiline ? text : text.replace(/\s*\n\s*/g, " "));
        }}
        onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !multiline) { e.preventDefault(); onEnter?.(); } }}
      />
      <span className="rt-bar" role="toolbar" aria-label={`${label} formatting`}>
        <button type="button" tabIndex={-1} title="Bold (Ctrl/Cmd+B)" onMouseDown={(e) => { e.preventDefault(); run("bold"); }}><b>B</b></button>
        <button type="button" tabIndex={-1} title="Italic (Ctrl/Cmd+I)" onMouseDown={(e) => { e.preventDefault(); run("italic"); }}><i>I</i></button>
        <button type="button" tabIndex={-1} title="Code" onMouseDown={(e) => { e.preventDefault(); code(); }}>{"</>"}</button>
      </span>
    </div>
  );
}
