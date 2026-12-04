import type { Presentation } from "../model/presentation";
import type { RevealMode } from "../diagram/apply";
import type { Layout } from "../diagram/direction";
import type { PenSettings } from "../model/drawing";

/** A page of a flow (Phase 41): the presentation and the images its image props use. */
export interface PageSnapshot {
  presentation: Presentation;
  assets: Record<string, Blob>;
}

export interface Snapshot {
  presentation: Presentation;
  step: number;
  mode: RevealMode;
  layout: Layout;
  pen: PenSettings;
  /** Elements the presenter marked with a shadow (element keys). */
  highlights?: string[];
  /** Arrows the presenter animates, by element key. */
  flows?: Record<string, FlowStyle>;
  /** Nodes the presenter moved, by element key, in diagram units. */
  positions?: Record<string, { dx: number; dy: number }>;
  /** The images of the presentation's image props, by asset name (Phase 24); the presentation window has no access to the folder. */
  assets?: Record<string, Blob>;
  /** The click-triggered effects the presenter has fired on the current step. */
  fired?: Record<number, string[]>;
  /** The presenter switched Group 0 (the always-visible elements and the pinned props) off for now. Absent means shown. */
  group0Hidden?: boolean;
  /** The pages the presentation's page groups show, by page name (Phase 41). A page that could not be read is left out. */
  pages?: Record<string, PageSnapshot>;
}

/** How an animated arrow looks: dots running along it, or the arrow itself turned into running dashes. */
export type FlowStyle = "dots" | "dashed";

/**
 * Control screen -> presentation window: `snapshot` (everything needed to render), `step`, `mode`, `layout` (vertical/horizontal), `pen` (tool, color, width), `clearDrawings`, `end` (close the window), `view` (zoom in/out/reset), `zoomBy`, `panBy`, `highlight`, `flows`, `positions`. Presentation window -> control screen: `hello`, `zoom` (the zoom it is at now, as a factor where 1 is 100%), and `viewport` (what it shows).
 * Presentation window -> control screen: `hello` (please send a snapshot).
 * `step` carries the absolute step, not a delta, so a lost message is repaired by the next one.
 */
export type Message =
  | { type: "hello" }
  | ({ type: "snapshot" } & Snapshot)
  | { type: "step"; step: number }
  /** Presentation window -> control screen: the presenter pressed an arrow key there; move one group (the control screen owns the step). */
  | { type: "nav"; delta: 1 | -1 }
  | { type: "mode"; mode: RevealMode }
  | { type: "layout"; layout: Layout }
  | { type: "pen"; pen: PenSettings }
  | { type: "clearDrawings" }
  /** The full set of highlighted elements (absolute, so a lost message is repaired by the next). */
  | { type: "highlight"; keys: string[] }
  /** The full set of animated arrows (absolute). */
  | { type: "flows"; flows: Record<string, FlowStyle> }
  /** Play the current step's effects again (`play`) or finish them at once (`skip`); `n` counts the requests (Phase 25). */
  | { type: "fxReplay"; n: number; kind: "play" | "skip" }
  /** The click-triggered effects fired so far, by step (absolute; a lost message is repaired by the next). */
  | { type: "fired"; fired: Record<number, string[]> }
  /** The full set of moved nodes (absolute). */
  | { type: "positions"; positions: Record<string, { dx: number; dy: number }> }
  /** Group 0 shown or hidden for now (absolute). */
  | { type: "group0"; hidden: boolean }
  | { type: "end" }
  | { type: "zoom"; zoom: number }
  | { type: "view"; action: "in" | "out" | "reset" }
  /** Zoom by a factor, keeping the diagram point `at` (fractions of the diagram's width and height) under the same spot. */
  /** Presentation window -> control screen: what the window shows, so the control screen can show the same. `cx`/`cy` are the diagram point (as fractions of its size) at the middle of the window. */
  | { type: "viewport"; zoom: number; w: number; h: number; cx: number; cy: number }
  /** Control screen -> presentation window: pan by this many window pixels. */
  | { type: "panBy"; dx: number; dy: number }
  | { type: "zoomBy"; factor: number; at?: { fx: number; fy: number } };

/** The part of BroadcastChannel we use, so tests can substitute a fake. */
export interface ChannelLike {
  postMessage(m: unknown): void;
  onmessage: ((e: { data: unknown }) => void) | null;
  close(): void;
}

export const CHANNEL_NAME = "diagram-player";

const isMessage = (d: unknown): d is Message => typeof d === "object" && d !== null && typeof (d as { type?: unknown }).type === "string";

/** Typed wrapper over a BroadcastChannel. Same-origin, same-browser-profile windows only. */
export class PlaybackChannel {
  private ch: ChannelLike;
  constructor(make: (name: string) => ChannelLike = (n) => new BroadcastChannel(n) as unknown as ChannelLike) {
    this.ch = make(CHANNEL_NAME);
  }
  send(m: Message) {
    this.ch.postMessage(m);
  }
  /** Replaces the current listener. Unknown or malformed messages are ignored. */
  listen(fn: (m: Message) => void) {
    this.ch.onmessage = (e) => {
      if (isMessage(e.data)) fn(e.data);
    };
  }
  close() {
    this.ch.onmessage = null;
    this.ch.close();
  }
}
