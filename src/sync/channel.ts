import type { Presentation } from "../model/presentation";
import type { RevealMode } from "../diagram/apply";
import type { Layout } from "../diagram/direction";
import type { PenSettings } from "../model/drawing";
import type { Theme } from "../model/style/theme";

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
  /** The presenter's thumbnail settings (Phase 42): its width as a fraction of the window, and whether it is brought up large. Absent means the page's own size, not open. */
  thumb?: ThumbState;
  /** The pages the presentation's page groups show, by page name (Phase 41). A page that could not be read is left out. */
  pages?: Record<string, PageSnapshot>;
  /** The presenter has the flow map open (Phase 43.5): the window shows every stage of the flow side by side. Absent means closed. */
  map?: boolean;
  /** The page (run index) the presenter highlighted on the flow map. Absent means none. */
  mapHi?: number;
  /** Page sizes the presenter pulled on the map, by run (absent is all normal). */
  mapScales?: number[];
  /** The presenter switched the glow on (Phase 43.6): glowing connectors on the map and a ring when a page is entered. Absent means off. */
  glow?: boolean;
  /** The presenter chose the depth view (Phase 45): the diagram is drawn as 3D layers. Absent means the flat view. */
  depth?: boolean;
  /** Packets along the connectors in the depth view (Phase 46.4). Absent means off. */
  packets?: boolean;
  /** The diagram style of each slide that has one (Phase 50.7): the resolved style name by lower-case slide name, with each style's theme below. A slide with no entry is plain Mermaid. */
  styleNames?: Record<string, string>;
  themes?: Record<string, Theme>;
  /** The presentation window has a transparent background (for a screen capture or a browser source that keys it out). Absent means the slide's own. */
  transparent?: boolean;
  /** Show each step's footnote at the bottom of the presentation window. Absent means yes. */
  footnotes?: boolean;
  /** The presenter switched slide transitions off for now (Phase 65): a slide that asks for a morph opens with a plain cut. Absent means on. */
  noTransitions?: boolean;
}

/** The thumbnail of the previous page (Phase 42), as the presenter has set it. */
export interface ThumbState {
  /** Width as a fraction of the window. */
  size: number;
  /** Brought up large over the page. */
  open: boolean;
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
  /** Control screen -> presentation window: the thumbnail's size and whether it is open (absolute). */
  | { type: "thumb"; thumb: ThumbState }
  /** Presentation window -> control screen: the presenter clicked the thumbnail there; open or close it. */
  | { type: "thumbOpen"; open: boolean }
  /** Control screen -> presentation window: the flow map is open or closed (absolute). */
  | { type: "map"; open: boolean }
  /** Control screen -> presentation window: the page highlighted on the flow map, or none (absolute). */
  | { type: "mapHi"; run: number | null }
  /** Control screen -> presentation window: how large each page is drawn on the map (absolute, by run). */
  | { type: "mapScales"; scales: number[] }
  /** Control screen -> presentation window: the glow is on or off (absolute). */
  | { type: "glow"; on: boolean }
  /** Control screen -> presentation window: the depth view is on or off (absolute). */
  | { type: "depth"; on: boolean }
  /** Control screen -> presentation window: packets in the depth view are on or off (absolute). */
  | { type: "packets"; on: boolean }
  | { type: "transparent"; on: boolean }
  | { type: "footnotes"; on: boolean }
  /** Control screen -> presentation window: slide transitions are switched off (true) or on (false), absolute. */
  | { type: "noTransitions"; off: boolean }
  /** Presentation window -> control screen: the presenter pressed M there; open the map or close it (the control screen owns the state). */
  | { type: "mapToggle" }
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
