// Phase 65: the Morph slide transition in the presentation window. `captureForMorph` is called while the old slide is still on screen:
// it measures every visible thing and takes a frozen copy of the window. `playMorph` is called once the new slide has drawn: things in
// both slides glide from their old box to their new one, a thing whose look changed crossfades on the way, what only the old slide had
// fades out, what only the new one has fades in. Everything is Web Animations on the real elements (and on the frozen copy), so there
// is nothing to clean up in the new slide when it ends, and a morph that fails leaves the new slide exactly as it would be without one.
import { captureWindow } from "./windowSnapshot";
import { cssMatrix, matrixBetween, planMorph, type Box, type Matrix, type Measured } from "../model/morph";

const EASE = "cubic-bezier(0.4, 0, 0.2, 1)";

/** One thing on screen: all the parts of a diagram element (or one prop, or one pinned item), outermost parts only. */
interface Item {
  id: string;
  els: Element[];
  box: Box;
  look: string;
  /** The SVG the parts are drawn in (null for a pinned item, which is plain HTML). */
  svg: SVGSVGElement | null;
}

export interface MorphSource {
  /** A frozen copy of the window as it was. */
  copy: HTMLElement;
  /** Holds the copy over the window from the moment it is taken until the morph has played, so the new slide never shows before it moves. */
  overlay: HTMLElement;
  items: Map<string, Item>;
}

const visible = (el: Element) => {
  const own = (el as HTMLElement | SVGElement).style?.opacity;
  const o = own !== "" && own != null ? parseFloat(own) : parseFloat(getComputedStyle(el).opacity);
  return !(o < 0.05);
};

/** The outermost keyed parts: a part inside another thing (a node inside a subgraph) moves with that thing. */
function outermost(els: Element[], attr: string): Element[] {
  return els.filter((el) => {
    const up = el.parentElement?.closest(`[${attr}]`);
    return !up || up.getAttribute(attr) === el.getAttribute(attr) ? !up || !els.includes(up) : false;
  });
}

function look(els: Element[]): string {
  const bits: string[] = [];
  for (const el of els) {
    bits.push(el.textContent ?? "");
    for (const n of [el, ...Array.from(el.querySelectorAll("*"))]) {
      const s = (n as HTMLElement).style;
      bits.push(`${n.getAttribute("fill") ?? ""}${n.getAttribute("stroke") ?? ""}${n.getAttribute("fill-opacity") ?? ""}${n.getAttribute("stop-color") ?? ""}${s?.fill ?? ""}${s?.color ?? ""}${s?.background ?? ""}`);
    }
  }
  return bits.join("|").slice(0, 4000);
}

function union(els: Element[]): Box | null {
  let l = Infinity, t = Infinity, r = -Infinity, b = -Infinity;
  for (const el of els) {
    const q = el.getBoundingClientRect();
    if (q.width <= 0 && q.height <= 0) continue;
    l = Math.min(l, q.left); t = Math.min(t, q.top); r = Math.max(r, q.right); b = Math.max(b, q.bottom);
  }
  return l <= r && t <= b && Number.isFinite(l) ? { x: l, y: t, w: r - l, h: b - t } : null;
}

/** Everything in `root` that can morph, by id: `k:` diagram elements, `p:` props, `pin:` pinned props. */
export function collectItems(root: ParentNode): Map<string, Item> {
  const out = new Map<string, Item>();
  const add = (id: string, els: Element[], svg: SVGSVGElement | null) => {
    const parts = els.filter(visible);
    const box = parts.length ? union(parts) : null;
    if (!box || (box.w < 1 && box.h < 1)) return;
    out.set(id, { id, els: parts, box, look: look(parts), svg });
  };
  const keyed = new Map<string, Element[]>();
  for (const el of Array.from(root.querySelectorAll(".static-diagram [data-dp-key]"))) {
    const k = el.getAttribute("data-dp-key")!;
    (keyed.get(k) ?? keyed.set(k, []).get(k)!).push(el);
  }
  const all = Array.from(root.querySelectorAll(".static-diagram [data-dp-key]"));
  for (const [k, els] of keyed) {
    const top = outermost(els, "data-dp-key").filter((e) => !all.some((o) => o !== e && o.contains(e) && o.getAttribute("data-dp-key") !== k));
    if (top.length) add(`k:${k}`, top, (top[0] as SVGElement).ownerSVGElement);
  }
  for (const g of Array.from(root.querySelectorAll("[data-dp-props] > [data-prop-id]"))) add(`p:${g.getAttribute("data-prop-id")}`, [g], (g as SVGElement).ownerSVGElement);
  for (const d of Array.from(root.querySelectorAll("[data-pinned-id]"))) add(`pin:${d.getAttribute("data-pinned-id")}`, [d], null);
  return out;
}

/** What the old window looks like, taken before the slide changes. The copy goes over the window at once. */
export function captureForMorph(root: HTMLElement): MorphSource {
  const items = collectItems(root);
  const copy = captureWindow(root);
  const overlay = document.createElement("div");
  overlay.setAttribute("data-no-draw", "");
  overlay.setAttribute("data-testid", "morph-overlay");
  overlay.style.cssText = "position:fixed;inset:0;z-index:60;pointer-events:none;overflow:hidden";
  overlay.append(copy);
  document.body.append(overlay);
  return { copy, overlay, items };
}

/** Takes the frozen copy away (a morph that will not play). */
export function dropMorph(source: MorphSource): void {
  source.overlay.remove();
}

/** The fill of the rectangle that is the slide's own background, or null when the slide has none. */
function backdropOf(root: ParentNode): { el: SVGRectElement; fill: string } | null {
  const rect = root.querySelector<SVGRectElement>(".static-diagram svg > rect:first-of-type");
  const svg = rect?.ownerSVGElement;
  if (!rect || !svg) return null;
  const covers = Number(rect.getAttribute("width")) >= svg.viewBox.baseVal.width * 0.98 && Number(rect.getAttribute("height")) >= svg.viewBox.baseVal.height * 0.98;
  return covers ? { el: rect, fill: (rect.getAttribute("fill") ?? "").toLowerCase() } : null;
}

const measured = (items: Map<string, Item>): Map<string, Measured> => new Map([...items].map(([id, i]) => [id, { box: i.box, look: i.look }]));

/** The units of the space an item is drawn in: an SVG's user units (from its screen matrix), or plain pixels for HTML. */
function spaceOf(svg: SVGSVGElement | null): { k: number; ox: number; oy: number } {
  const m = svg?.getScreenCTM();
  return m && m.a > 0 ? { k: m.a, ox: m.e, oy: m.f } : { k: 1, ox: 0, oy: 0 };
}

/**
 * The keyframe that puts an item at `m` (from the new box to the old, or the other way), and the one that leaves it alone. A diagram
 * element can carry a `transform` attribute of its own (a card's icon is placed with one), and a CSS `transform` would replace it, so
 * those use the separate `translate` and `scale` properties, which are applied on top of it. A prop or a pinned item has none.
 */
const IDENT_SEPARATE: Keyframe = { translate: "0px 0px", scale: "1 1" };
const separate = (it: Item) => !!it.svg && it.id.startsWith("k:");
const frameAt = (it: Item, m: Matrix): Keyframe => (separate(it) ? { translate: `${m.tx}px ${m.ty}px`, scale: `${m.a} ${m.d}` } : { transform: cssMatrix(m) });
const frameRest = (it: Item): Keyframe => (separate(it) ? { ...IDENT_SEPARATE } : { transform: "none" });

/** Animates every part of the items between two keyframes, setting the origin the matrix is about for the length of the animation. */
function run(items: Item[], frames: (i: Item) => Keyframe[], ms: number, delay = 0): Animation[] {
  const anims: Animation[] = [];
  for (const it of items) {
    for (const el of it.els) {
      const h = el as HTMLElement | SVGElement;
      const prevBox = h.style.transformBox, prevOrigin = h.style.transformOrigin;
      if (it.svg) h.style.transformBox = "view-box";
      h.style.transformOrigin = "0 0";
      const a = h.animate(frames(it), { duration: ms, delay, easing: EASE, fill: "both" });
      const restore = () => { h.style.transformBox = prevBox; h.style.transformOrigin = prevOrigin; };
      a.addEventListener("finish", () => { a.cancel(); restore(); });
      a.addEventListener("cancel", restore);
      anims.push(a);
    }
  }
  return anims;
}

const fade = (els: Element[], from: number, to: number, ms: number, delay = 0): Animation[] =>
  els.map((el) => { const a = (el as HTMLElement).animate([{ opacity: from }, { opacity: to }], { duration: ms, delay, easing: "ease", fill: "both" }); a.addEventListener("finish", () => a.cancel()); return a; });

/**
 * Plays the morph from `source` into the window now showing the new slide, over `seconds`. Resolves when it has finished and the frozen
 * copy is gone. Never throws: if anything goes wrong the copy is removed and the new slide is simply there.
 */
export async function playMorph(source: MorphSource, root: HTMLElement, seconds: number): Promise<void> {
  const overlay = source.overlay;
  try {
    const ms = Math.max(1, seconds * 1000);
    const next = collectItems(root);
    const plan = planMorph(measured(source.items), measured(next));
    const copy = collectItems(source.copy);
    const finish: Promise<unknown>[] = [];
    // the old slide's page colour and backdrop would hide the new slide underneath: the same colour is simply taken away, a different one fades
    source.copy.style.background = "transparent";
    const was = backdropOf(source.copy), now = backdropOf(root);
    if (was) {
      if (now && now.fill === was.fill) was.el.style.display = "none";
      else finish.push(...fade([was.el], 1, 0, ms * 0.7).map((a) => a.finished));
    }

    // the old slide's own background goes at the start only when the new one is a different colour; otherwise it is simply not drawn
    const old = Array.from(source.copy.querySelectorAll(".static-diagram")) as HTMLElement[];

    const moving = plan.moves.filter((m) => !m.still || m.changed);
    const movers = moving.map((m) => ({ m, now: next.get(m.id)!, was: copy.get(m.id) })).filter((x) => x.now);
    // the new copy of a moved thing glides from where the old one was; if its look changed the old copy glides to the new place and fades out
    for (const { m, now, was } of movers) {
      const toNew = (i: Item) => matrixBetween(m.from, m.to, spaceOf(i.svg));
      if (!m.still) finish.push(...run([now], (i) => [{ ...frameAt(i, toNew(i)), ...(m.changed ? { opacity: 0 } : {}) }, { ...frameRest(i), ...(m.changed ? { opacity: 1 } : {}) }], ms).map((a) => a.finished));
      else if (m.changed) finish.push(...fade(now.els, 0, 1, ms).map((a) => a.finished));
      if (was) {
        if (m.changed) {
          // runs the other way: from the old box to the new one, fading out
          const toOld = (i: Item) => matrixBetween(m.to, m.from, spaceOf(i.svg));
          finish.push(...run([was], (i) => [{ ...frameRest(i), opacity: 1 }, { ...frameAt(i, toOld(i)), opacity: 0 }], ms).map((a) => a.finished));
        } else for (const el of was.els) (el as HTMLElement).style.visibility = "hidden";
      }
    }
    // a thing that stayed put and did not change is drawn by the new slide alone
    for (const m of plan.moves) if (m.still && !m.changed) for (const el of copy.get(m.id)?.els ?? []) (el as HTMLElement).style.visibility = "hidden";
    // what only the old slide had fades out with the rest of the old slide; what only the new slide has fades in
    for (const id of plan.entering) finish.push(...fade(next.get(id)!.els, 0, 1, ms, ms * 0.3).map((a) => a.finished));
    for (const el of old) finish.push(...fade([el], 1, 0, ms * 0.7).map((a) => a.finished));
    // pinned items and anything else in the copy that is not a diagram: fade the frozen copy's pinned layer
    for (const id of plan.leaving) if (id.startsWith("pin:")) finish.push(...fade(copy.get(id)?.els ?? [], 1, 0, ms * 0.7).map((a) => a.finished));
    await Promise.race([Promise.allSettled(finish), new Promise((r) => setTimeout(r, ms + 1500))]);
  } catch {
    /* the new slide is already there */
  } finally {
    overlay.remove();
  }
}
