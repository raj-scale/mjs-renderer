// The template a scene sits in (Phase 58). Same idea as the kit's diagram templates: the template is the page (canvas size and background) and
// the title, which is Group 0 text pinned to the window's top-left corner, so it is on screen at every step. The scene is the content under it:
// the template's `diagram:` region is the content area, and layer coordinates in a scene spec are measured from its top-left corner.
import { DEFAULT_DIAGRAM_TEMPLATES, DIAGRAM_TITLE_ELEMENT } from "../kit/frame";
import type { Template } from "../template";

export const SCENE_TITLE_ELEMENT = DIAGRAM_TITLE_ELEMENT;
export const DEFAULT_SCENE_TEMPLATE = "scene-dark";

function sceneTemplate(from: string, title: string, tone: string): Template {
  const t = structuredClone(DEFAULT_DIAGRAM_TEMPLATES[from]!);
  t.title = title;
  t.type = "scene";
  t.description = `A pinned title on top and a content area under it, on a ${tone} background with a ${tone === "dark" ? "white" : "black"} title. \`dp new-scene-slide\` fills it: the title changes per slide and the scene's layers are placed inside the content area (1476x640, layer x and y count from its top-left corner).`;
  t.whenToUse = ["Every animated scene built from a scene spec (images, text and shapes that enter, move, count and zoom)", `Choose this one when the rest of the deck is ${tone}`];
  t.tags = ["scene", "animation", tone];
  return t;
}

/** The scene templates that ship by default, by folder name. */
export const DEFAULT_SCENE_TEMPLATES: Record<string, Template> = {
  "scene-dark": sceneTemplate("diagram-dark", "Scene on dark", "dark"),
  "scene-light": sceneTemplate("diagram-light", "Scene on light", "light"),
};
