// The template a kit diagram sits in (Phase 57). A slide made by the kit is an ordinary template slide: the template says the canvas (size and
// background), the title (Group 0 text pinned to a corner of the window) and anything else on the page, and where the diagram goes (`diagram:`); the kit only supplies the flow. Two defaults
// ship: dark with a white title, light with a black title. A project can edit them or add its own (`templates/<name>/template.yaml` with a
// `diagram:` region and a text element called `title`), and pass it as `--template`.
import { emptyTemplate, templateSvg, templateToMeta, type Template } from "../template";
import type { Meta } from "../presentation";
import type { BuiltDiagram } from "./build";

export const DIAGRAM_TITLE_ELEMENT = "title";
export const DEFAULT_DIAGRAM_TEMPLATE = "diagram-dark";
const MAX_SCALE = 1.5;

function diagramTemplate(title: string, background: string, ink: string, extra: string[]): Template {
  const t = emptyTemplate(title);
  t.type = "diagram";
  t.description = `A title on top and a space for a diagram from the diagram kit, on a ${extra[0]} background with a ${extra[1]} title. \`dp new-diagram-slide\` fills it; the title text and the diagram change per slide.`;
  t.whenToUse = ["Every slide drawn by the diagram kit (a process, pipeline or data flow)", `Choose this one when the rest of the deck is ${extra[0]}`];
  t.tags = ["diagram", "kit", extra[0]!];
  t.canvas = { width: 1600, height: 900, background };
  t.diagram = { x: 62, y: 190, w: 1476, h: 640 };
  // The title is Group 0 text: pinned to the window's top-left corner (3.75% of the window's width tall), so it is always visible, sized by the window and not moved by pan or zoom.
  t.elements = { [DIAGRAM_TITLE_ELEMENT]: { kind: "text", x: 0, y: 0, text: "Title", fontSize: 60, color: ink, bold: true, font: "serif", pin: { corner: "tl", inset: 3.9, size: 3.75 } } };
  return t;
}

/** The templates that ship with the kit, by folder name. */
export const DEFAULT_DIAGRAM_TEMPLATES: Record<string, Template> = {
  "diagram-dark": diagramTemplate("Diagram on dark", "#0b1020", "#ffffff", ["dark", "white"]),
  "diagram-light": diagramTemplate("Diagram on light", "#ffffff", "#111111", ["light", "black"]),
};

/** The title slide every presentation starts with (Phase 73): what the deck is called and what the learner will be able to do after it. Elements: `title`, `subtitle`, `learn-heading`, `learn-1`..`learn-3`. */
export const TITLE_SLIDE_ELEMENTS = ["title", "subtitle", "learn-heading", "learn-1", "learn-2", "learn-3"] as const;
export const DEFAULT_TITLE_TEMPLATE = "title-slide-dark";

function titleTemplate(title: string, background: string, ink: string, soft: string, accent: string, extra: string): Template {
  const t = emptyTemplate(title);
  t.type = "title";
  t.description = `The first slide of every presentation, on a ${extra} background: the presentation's title, one line on what it is about, and up to three things the learner will be able to do after it (\`learn-1\` to \`learn-3\`; delete the ones you do not need).`;
  t.whenToUse = ["The first slide of every presentation: it tells the learner what they will learn", `Choose this one when the rest of the deck is ${extra}`];
  t.tags = ["title", "opener", "learning goals", extra];
  t.canvas = { width: 1600, height: 900, background };
  const text = (y: number, text: string, fontSize: number, color: string, bold = false) => ({ kind: "text" as const, x: 120, y, text, fontSize, color, w: 1360, ...(bold ? { bold: true } : {}) });
  t.elements = {
    accent: { kind: "shape", form: "rect", x: 120, y: 150, w: 96, h: 10, fill: accent, radius: 5 },
    title: text(190, "Presentation title", 84, ink, true),
    subtitle: text(330, "One line on what this is about", 36, soft),
    "learn-heading": text(500, "What you will learn", 30, accent, true),
    "learn-1": text(560, "1. The first thing you will be able to do", 34, ink),
    "learn-2": text(620, "2. The second thing you will be able to do", 34, ink),
    "learn-3": text(680, "3. The third thing you will be able to do", 34, ink),
  };
  t.groups = {
    welcome: { name: "Welcome", notes: "Welcome. In this lesson we look at the topic named on the screen.", elements: ["title", "subtitle"] },
    goals: { name: "What you will learn", notes: "By the end of this lesson you will be able to do these things.", elements: ["learn-heading", "learn-1", "learn-2", "learn-3"] },
  };
  return t;
}

export const DEFAULT_TITLE_TEMPLATES: Record<string, Template> = {
  "title-slide-dark": titleTemplate("Title slide on dark", "#0b1020", "#ffffff", "#9aa7c7", "#7aa2ff", "dark"),
  "title-slide-light": titleTemplate("Title slide on light", "#ffffff", "#111111", "#4b5563", "#2f5fd0", "light"),
};

/**
 * The slide for a walkthrough (Phase 75), where the instructor leaves the slides to show something live. It looks unlike a regular slide on purpose:
 * a full-width coloured band that says WALKTHROUGH, the title and what it is for, the learning objectives, and a "screen" panel listing the components
 * that will be shown. Elements: `title`, `description`, `objectives-heading`, `objective-1..3`, `see-heading`, `ref-1..4`.
 */
export const WALKTHROUGH_ELEMENTS = ["title", "description", "objectives-heading", "objective-1", "objective-2", "objective-3", "see-heading", "ref-1", "ref-2", "ref-3", "ref-4"] as const;
export const DEFAULT_WALKTHROUGH_TEMPLATE = "walkthrough-slide-dark";

function walkthroughTemplate(title: string, c: { bg: string; ink: string; soft: string; band: string; bandInk: string; panel: string; accent: string }, extra: string): Template {
  const t = emptyTemplate(title);
  t.type = "walkthrough";
  t.description = `A walkthrough slide, on a ${extra} background: a coloured WALKTHROUGH band, the title, what the walkthrough is for, up to three learning objectives and a panel listing up to four components that will be shown on screen. Delete the \`objective-N\` and \`ref-N\` elements you do not need.`;
  t.whenToUse = ["Where the instructor leaves the slides to show something live (a notebook, a tool, a console)", `Choose this one when the rest of the deck is ${extra}`];
  t.tags = ["walkthrough", "live demo", "learning objectives", extra];
  t.canvas = { width: 1600, height: 900, background: c.bg };
  const text = (x: number, y: number, text: string, fontSize: number, color: string, w: number, bold = false) => ({ kind: "text" as const, x, y, text, fontSize, color, w, ...(bold ? { bold: true } : {}) });
  t.elements = {
    band: { kind: "shape", form: "rect", x: 0, y: 0, w: 1600, h: 112, fill: c.band },
    badge: text(120, 30, "WALKTHROUGH", 44, c.bandInk, 700, true),
    title: text(120, 160, "Walkthrough title", 72, c.ink, 1360, true),
    description: text(120, 270, "What this walkthrough is for", 32, c.soft, 1300),
    "objectives-heading": text(120, 440, "What you will learn", 30, c.accent, 700, true),
    "objective-1": text(120, 500, "1. First learning objective", 30, c.ink, 700),
    "objective-2": text(120, 580, "2. Second learning objective", 30, c.ink, 700),
    "objective-3": text(120, 660, "3. Third learning objective", 30, c.ink, 700),
    panel: { kind: "shape", form: "rect", x: 900, y: 420, w: 580, h: 380, fill: c.panel, radius: 20 },
    "see-heading": text(940, 450, "You will see", 30, c.accent, 500, true),
    "ref-1": text(940, 510, "First component", 28, c.ink, 500),
    "ref-2": text(940, 570, "Second component", 28, c.ink, 500),
    "ref-3": text(940, 630, "Third component", 28, c.ink, 500),
    "ref-4": text(940, 690, "Fourth component", 28, c.ink, 500),
  };
  t.groups = {
    walkthrough: { name: "Walkthrough", notes: "Now we leave the slides and look at this live.", elements: ["title", "description"] },
    objectives: { name: "What you will learn", notes: "By the end of this walkthrough you will be able to do these things.", elements: ["objectives-heading", "objective-1", "objective-2", "objective-3"] },
    see: { name: "You will see", notes: "Here is what we will have open on the screen.", elements: ["panel", "see-heading", "ref-1", "ref-2", "ref-3", "ref-4"] },
  };
  return t;
}

export const DEFAULT_WALKTHROUGH_TEMPLATES: Record<string, Template> = {
  "walkthrough-slide-dark": walkthroughTemplate("Walkthrough on dark", { bg: "#0b1020", ink: "#ffffff", soft: "#9aa7c7", band: "#2dd4bf", bandInk: "#062b27", panel: "#16213e", accent: "#2dd4bf" }, "dark"),
  "walkthrough-slide-light": walkthroughTemplate("Walkthrough on light", { bg: "#ffffff", ink: "#111111", soft: "#4b5563", band: "#0f766e", bandInk: "#ffffff", panel: "#e6f4f1", accent: "#0f766e" }, "light"),
};

export interface KitSlide {
  svg: string;
  /** Props (the template's, title filled in) and the steps; the caller adds the rest of the Meta. */
  props: NonNullable<Meta["props"]>;
  groups: BuiltDiagram["groups"];
  warnings: string[];
}

const r1 = (n: number) => Math.round(n * 10) / 10;

/** The slide: the template's page with the flow placed in its diagram region (scaled to fit, a little above centre), and the title put in the title element. */
export function buildKitSlide(built: BuiltDiagram, t: Template, title: string): KitSlide {
  if (!t.diagram) throw new Error("This template has no diagram region. Add a `diagram:` entry with x, y, w and h to its template.yaml.");
  if (t.elements[DIAGRAM_TITLE_ELEMENT]?.kind !== "text") throw new Error(`This template has no text element called "${DIAGRAM_TITLE_ELEMENT}", so the slide would have no title.`);
  const warnings: string[] = [];
  const r = t.diagram;
  const scale = Math.min(r.w / built.width, r.h / built.height, MAX_SCALE);
  if (scale < 0.75) warnings.push(`The diagram is ${built.width}x${built.height}, so it is shown at ${Math.round(scale * 100)}% and its text will be small; use fewer columns or rows.`);
  const tx = r.x + (r.w - built.width * scale) / 2, ty = r.y + (r.h - built.height * scale) * 0.4;
  const group = `<g id="diagram" transform="translate(${r1(tx)} ${r1(ty)}) scale(${Math.round(scale * 1000) / 1000})">\n${built.body}</g>\n`;
  // The template's own page (a full-canvas rect is the background to the SVG importer), then the markers and the flow.
  const svg = templateSvg(t).replace("</svg>", `${built.defs}\n${group}</svg>`);
  const props = (templateToMeta(t).props ?? []).map((p) => (p.id === DIAGRAM_TITLE_ELEMENT && p.kind === "text" ? { ...p, text: title } : p));
  const el = t.elements[DIAGRAM_TITLE_ELEMENT] as { fontSize: number; pin?: { size: number; inset: number } };
  const em = el.pin ? (el.pin.size / 100) * t.canvas.width : el.fontSize, room = t.canvas.width * (1 - (el.pin ? (2 * el.pin.inset) / 100 : 0.08));
  if (title.length * em * 0.5 > room) warnings.push("The title is probably wider than the window; shorten it.");
  return { svg, props, groups: built.groups, warnings };
}
