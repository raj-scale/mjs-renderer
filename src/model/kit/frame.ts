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
