import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { MAX_PROP_TEXT, type Prop } from "../model/effects";
import { fontOf } from "./propLayer";

type TextProp = Extract<Prop, { kind: "text" }>;

/**
 * Edits a text prop where it sits on the slide: the text itself becomes the field. A see-through box with the same place, size, colour,
 * alignment and wrapping is laid over the slide and the drawn text is hidden while it is open, so the words are changed in view of everything
 * around them with nothing covering the card. Changes apply as they are typed. Escape, Ctrl/Cmd+Enter or clicking away ends it.
 */
export function InPlaceText({ prop, onChange, onDone }: { prop: TextProp; onChange(text: string): void; onDone(): void }) {
  const box = useRef<HTMLTextAreaElement>(null);
  const [frame, setFrame] = useState<{ left: number; top: number; width: number; height: number; scale: number } | null>(null);
  const measure = () => {
    const svg = (document.querySelector(`.diagram svg [data-prop-hit="${CSS.escape(prop.id)}"]`) as SVGGraphicsElement | null)?.ownerSVGElement;
    const ctm = svg?.getScreenCTM();
    if (!svg || !ctm) return setFrame(null);
    // the prop's own corner and width, in screen pixels (the drawn text's hit box is only an estimate)
    const hit = svg.querySelector(`[data-prop-hit="${CSS.escape(prop.id)}"]`)!.getBoundingClientRect();
    const scale = ctm.a;
    setFrame({ left: ctm.e + prop.x * scale, top: ctm.f + prop.y * scale, width: prop.w ? prop.w * scale : hit.width, height: hit.height, scale });
  };
  useLayoutEffect(measure, [prop.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const again = () => measure();
    window.addEventListener("resize", again);
    window.addEventListener("scroll", again, true);
    return () => { window.removeEventListener("resize", again); window.removeEventListener("scroll", again, true); };
  }, [prop.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { box.current?.focus(); box.current?.select(); }, [!!frame]);
  // the box grows with the text, as the text does on the slide
  useLayoutEffect(() => {
    const el = box.current;
    if (el) { el.style.height = "0"; el.style.height = `${el.scrollHeight}px`; }
  }, [prop.text, frame?.scale]);
  if (!frame) return null;
  const px = prop.fontSize * frame.scale;
  return (
    <>
      {/* the drawn text is hidden while its field is open, so the two do not double up */}
      <style>{`.diagram [data-dp-props] [data-prop-id="${CSS.escape(prop.id)}"] { visibility: hidden; }`}</style>
      <textarea
        ref={box}
        className="inplace-text"
        data-testid="inplace-text"
        aria-label="Edit text on the slide"
        maxLength={MAX_PROP_TEXT}
        value={prop.text}
        spellCheck
        wrap={prop.w ? "soft" : "off"}
        onChange={(e) => onChange(e.target.value)}
        onBlur={onDone}
        onKeyDown={(e) => {
          e.stopPropagation(); // the diagram's own keys (delete, arrows) must not act on the prop while typing
          if (e.key === "Escape" || (e.key === "Enter" && (e.ctrlKey || e.metaKey))) { e.preventDefault(); onDone(); }
        }}
        style={{
          position: "fixed",
          left: frame.left,
          top: frame.top,
          width: prop.w ? frame.width : Math.max(frame.width, 60 * frame.scale) + 4,
          fontSize: px,
          lineHeight: 1.25,
          fontFamily: fontOf(prop),
          fontWeight: prop.bold ? 700 : 400,
          color: prop.color,
          caretColor: prop.color,
          textAlign: prop.w ? prop.align ?? "left" : "left",
          background: "transparent", // inline, so a theme's own field colours cannot cover the slide
          whiteSpace: prop.w ? "pre-wrap" : "pre",
          zIndex: 30,
        }}
      />
    </>
  );
}
