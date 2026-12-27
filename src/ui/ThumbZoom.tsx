import { useState } from "react";
import { Modal } from "./Modal";

/** A slide thumbnail that opens large in a dialog when clicked, so its text can be read. `className` styles the small picture. */
export function ThumbZoom({ url, name, className }: { url: string; name: string; className?: string }) {
  const [big, setBig] = useState(false);
  return (
    <>
      <button type="button" className="story-thumb-zoom" onClick={() => setBig(true)} title="Click to enlarge" aria-label={`Enlarge slide ${name}`}>
        <img src={url} alt={`Slide ${name}`} className={className} draggable={false} />
      </button>
      {big && (
        <Modal wide title={`Slide ${name}`} onClose={() => setBig(false)}>
          <img src={url} alt={`Slide ${name}, large`} className="story-thumb-big" />
          <div className="buttons"><button onClick={() => setBig(false)}>Close</button></div>
        </Modal>
      )}
    </>
  );
}
