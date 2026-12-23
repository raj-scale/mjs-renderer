import { DEFAULT_THUMB_CORNER, DEFAULT_THUMB_SIZE, MAX_THUMB_SIZE, MIN_THUMB_SIZE, type ThumbCorner, type TransitionOut } from "../model/presentation";

interface Props {
  /** The setting now; absent means fade. */
  value: TransitionOut | undefined;
  /** The new setting, or null to go back to the default (fade). */
  onChange(out: TransitionOut | null): void;
  /** Names the thing that is left ("this page", "this presentation"). */
  what: string;
}

/**
 * How a page goes out (Phase 42): it fades away as the next page comes in, it shrinks into a thumbnail in a corner that the
 * presenter can bring back up, or (Phase 43) the camera flies from it to the next page. Used for a page group and, in the ribbon, for the host of a flow.
 */
export function TransitionOutForm({ value, onChange, what }: Props) {
  const effect = value?.effect ?? "fade";
  const size = value?.size ?? DEFAULT_THUMB_SIZE;
  const set = (patch: Partial<TransitionOut>) => onChange({ ...(value ?? { effect: "fade" }), ...patch } as TransitionOut);
  return (
    <>
      <label className="ed-field">
        Transition out{" "}
        <select aria-label={`Transition out of ${what}`} value={effect} onChange={(e) => (e.target.value === "fade" ? onChange(null) : set({ effect: e.target.value as TransitionOut["effect"] }))}>
          <option value="fade">Fade out</option>
          <option value="thumbnail">Shrink to a thumbnail</option>
          <option value="fly">Fly to the next page</option>
        </select>
      </label>
      {effect === "thumbnail" && (
        <>
          <label className="ed-field">
            Corner{" "}
            <select aria-label="Thumbnail corner" value={value?.corner ?? DEFAULT_THUMB_CORNER} onChange={(e) => set({ corner: e.target.value as ThumbCorner })}>
              <option value="tl">Top left</option>
              <option value="tr">Top right</option>
              <option value="bl">Bottom left</option>
              <option value="br">Bottom right</option>
            </select>
          </label>
          <label className="ed-field">
            Size{" "}
            <input
              type="range"
              aria-label="Thumbnail size"
              min={Math.round(MIN_THUMB_SIZE * 100)}
              max={Math.round(MAX_THUMB_SIZE * 100)}
              value={Math.round(size * 100)}
              onChange={(e) => set({ size: Number(e.target.value) / 100 })}
            />{" "}
            {Math.round(size * 100)}% of the window
          </label>
        </>
      )}
    </>
  );
}
