// Visual slide patterns (Phase 77): a few words in, an animated scene spec out. A pattern fixes the layout, the pictures and
// the motion, and caps the words on screen, so a slide built from one is a picture first and text second. The output is the
// same spec `compileScene` takes (see skills/animated-scene); icons are named, not drawn: the caller turns each `@icon:<name>:<tone>`
// asset into a picture (the kit's stroke icons in the tone's colour).
import { DEFAULT_ICONS } from "../kit/icons";

export const PATTERNS = ["hero", "journey", "bignumber", "beforeafter", "chat", "checklist"] as const;
export type PatternName = (typeof PATTERNS)[number];

export const TONES = ["amber", "indigo", "purple", "green", "pink", "grey"] as const;
export const ICON_NAMES = Object.keys(DEFAULT_ICONS);

/** The most words a piece of text on a pattern slide may have. */
export const WORD_LIMITS = { headline: 14, label: 5, note: 10, card: 24, bubble: 24, item: 9 } as const;

export interface PatternSpec {
  pattern: PatternName;
  title: string;
  [k: string]: unknown;
}
export interface PatternResult {
  scene: { title: string; layers: Record<string, unknown>[]; beats: Record<string, unknown>[] };
  /** Pictures the scene uses: the asset name in the layer is `@icon:<icon>:<tone>`. */
  icons: { icon: string; tone: string }[];
}

const W = 1476, H = 640;
const words = (s: string) => s.trim().split(/\s+/).filter(Boolean).length;

class Fail extends Error {}
function need(c: unknown, m: string): asserts c { if (!c) throw new Fail(m); }
const str = (v: unknown, where: string, max: number): string => {
  need(typeof v === "string" && v.trim(), `${where}: a text is required.`);
  need(words(v) <= max, `${where}: "${v}" has ${words(v)} words; at most ${max} on a pattern slide. Say less on screen and put the rest in the narration.`);
  return v.trim();
};
const say = (v: unknown, where: string): string => { need(typeof v === "string" && v.trim(), `${where}: "say" (the narration, in the speaker's voice) is required.`); return v.trim(); };
const tone = (v: unknown, dflt: string, where: string): string => {
  const t = typeof v === "string" ? v : dflt;
  need((TONES as readonly string[]).includes(t), `${where}: tone "${t}" is not one of ${TONES.join(", ")}.`);
  return t;
};
const icon = (v: unknown, where: string): string => {
  need(typeof v === "string" && ICON_NAMES.includes(v), `${where}: icon "${String(v)}" is not one of ${ICON_NAMES.join(", ")}.`);
  return v;
};
const list = (v: unknown, where: string, min: number, max: number): Record<string, unknown>[] => {
  need(Array.isArray(v) && v.length >= min && v.length <= max, `${where}: give ${min === max ? min : `${min} to ${max}`} entries.`);
  return v.map((x, i) => { need(x && typeof x === "object", `${where}[${i}] must be an object.`); return x as Record<string, unknown>; });
};

const card = (id: string, x: number, y: number, w: number, h: number, stroke = "$surface.cardStroke"): Record<string, unknown> =>
  ({ id, kind: "shape", form: "rect", x, y, w, h, fill: "$surface.card", stroke, radius: 28 });
const text = (id: string, t: string, x: number, y: number, fontSize: number, color: string, w?: number, extra: Record<string, unknown> = {}): Record<string, unknown> =>
  ({ id, kind: "text", text: t, x, y, fontSize, color, ...(w ? { w, align: extra.align ?? "left" } : {}), ...extra });
const pic = (id: string, name: string, tn: string, x: number, y: number, size: number): Record<string, unknown> =>
  ({ id, kind: "image", asset: `@icon:${name}:${tn}`, x, y, w: size, h: size, alt: name });

export function buildPattern(raw: PatternSpec): PatternResult {
  need(PATTERNS.includes(raw.pattern), `pattern "${String(raw.pattern)}" is not one of ${PATTERNS.join(", ")}.`);
  const title = str(raw.title, "title", 10);
  const layers: Record<string, unknown>[] = [];
  const beats: Record<string, unknown>[] = [];
  const icons: { icon: string; tone: string }[] = [];
  const use = (name: string, t: string) => { if (!icons.some((i) => i.icon === name && i.tone === t)) icons.push({ icon: name, tone: t }); };

  if (raw.pattern === "hero") {
    // One big picture and one sentence.
    const t = tone(raw.tone, "amber", "tone"), ic = icon(raw.icon ?? "sparkle", "icon");
    use(ic, t);
    layers.push({ id: "disc", kind: "shape", form: "ellipse", x: 70, y: 110, w: 420, h: 420, fill: "$surface.card", stroke: `$tone.${t}` });
    layers.push(pic("art", ic, t, 150, 190, 260));
    layers.push(text("headline", str(raw.headline, "headline", WORD_LIMITS.headline), 560, 190, 76, "$text.title", 880, { bold: true, font: "serif" }));
    beats.push({ name: "The idea", narration: say(raw.say, "say"), stagger: 0.35,
      moves: [{ do: "enter", layer: "disc", how: "pop" }, { do: "enter", layer: "art", how: "pop" }, { do: "enter", layer: "headline", how: "fade" }] });
    if (raw.sub) {
      layers.push(text("sub", str(raw.sub, "sub", WORD_LIMITS.card), 560, 420, 38, "$text.sub", 880));
      beats.push({ name: "More", narration: say(raw.saySub, "saySub"), moves: [{ do: "enter", layer: "sub", how: "slide", dir: "bottom" }] });
    }
  }

  if (raw.pattern === "journey") {
    // Icons on a line that fills from step to step.
    const steps = list(raw.steps, "steps", 3, 6), n = steps.length, sp = W / n;
    layers.push({ id: "track", kind: "shape", form: "rect", x: sp / 2, y: 247, w: W - sp, h: 8, fill: "$surface.cardStroke", radius: 4 });
    layers.push({ id: "line", kind: "shape", form: "rect", x: sp / 2, y: 247, w: W - sp, h: 8, fill: "$tone.amber", radius: 4 });
    steps.forEach((s, i) => {
      const t = tone(s.tone, i === 0 ? "indigo" : "green", `steps[${i}].tone`), ic = icon(s.icon, `steps[${i}].icon`);
      use(ic, t);
      const cx = sp * i + sp / 2;
      layers.push({ id: `c${i}`, kind: "shape", form: "ellipse", x: cx - 90, y: 161, w: 180, h: 180, fill: "$surface.card", stroke: `$tone.${t}` });
      layers.push(pic(`i${i}`, ic, t, cx - 52, 199, 104));
      layers.push(text(`l${i}`, str(s.label, `steps[${i}].label`, WORD_LIMITS.label), cx - sp / 2 + 10, 380, n > 4 ? 32 : 38, "$text.title", sp - 20, { bold: true, align: "center" }));
      if (s.note) layers.push(text(`n${i}`, str(s.note, `steps[${i}].note`, WORD_LIMITS.note), cx - sp / 2 + 10, 450, 28, "$text.sub", sp - 20, { align: "center" }));
      const moves: Record<string, unknown>[] = [];
      if (i > 0) moves.push({ do: "fill", layer: "line", to: i / (n - 1), start: (i - 1) / (n - 1), duration: 0.8 });
      moves.push({ do: "enter", layer: `c${i}`, how: "pop" }, { do: "enter", layer: `i${i}`, how: "pop" }, { do: "enter", layer: `l${i}`, how: "fade" });
      if (s.note) moves.push({ do: "enter", layer: `n${i}`, how: "fade" });
      beats.push({ name: String(s.label), narration: say(s.say, `steps[${i}].say`), stagger: 0.2, moves });
    });
  }

  if (raw.pattern === "bignumber") {
    // One to three numbers that count up.
    const items = list(raw.items, "items", 1, 3), n = items.length, gap = 40, cw = (W - gap * (n - 1)) / n;
    items.forEach((it, i) => {
      const t = tone(it.tone, (["green", "amber", "indigo"] as const)[i]!, `items[${i}].tone`);
      need(typeof it.value === "number" && Number.isFinite(it.value), `items[${i}].value: a number is required.`);
      const x = i * (cw + gap), dec = Number.isInteger(it.value) ? 0 : 1;
      const tpl = `${typeof it.prefix === "string" ? it.prefix : ""}{n}${typeof it.suffix === "string" ? it.suffix : ""}`;
      layers.push(card(`k${i}`, x, 50, cw, 500, `$tone.${t}`));
      if (it.icon) { const ic = icon(it.icon, `items[${i}].icon`); use(ic, t); layers.push(pic(`i${i}`, ic, t, x + cw / 2 - 40, 85, 80)); }
      layers.push(text(`v${i}`, tpl.replace("{n}", "0"), x, 210, n === 1 ? 190 : n === 2 ? 150 : 120, `$tone.${t}`, cw, { bold: true, font: "serif", align: "center" }));
      layers.push(text(`t${i}`, str(it.label, `items[${i}].label`, WORD_LIMITS.label), x + 20, 440, 38, "$text.title", cw - 40, { align: "center" }));
      const moves: Record<string, unknown>[] = [{ do: "enter", layer: `k${i}`, how: "pop" }];
      if (it.icon) moves.push({ do: "enter", layer: `i${i}`, how: "pop" });
      moves.push({ do: "enter", layer: `v${i}`, how: "fade" }, { do: "enter", layer: `t${i}`, how: "fade" },
        { do: "count", layer: `v${i}`, from: 0, to: it.value, text: tpl, decimals: dec, duration: 1.6 });
      beats.push({ name: String(it.label), narration: say(it.say, `items[${i}].say`), stagger: 0.2, moves });
    });
  }

  if (raw.pattern === "beforeafter") {
    // Two cards: the old way, then the new way arrives.
    const b = (raw.before ?? {}) as Record<string, unknown>, a = (raw.after ?? {}) as Record<string, unknown>, cw = 620, gx = 50;
    layers.push(card("bc", 0, 60, cw, 340, "$tone.grey"));
    layers.push(text("bh", str(b.label ?? "Before", "before.label", WORD_LIMITS.label), 40, 90, 30, "$tone.grey", cw - 80, { bold: true }));
    layers.push(text("bt", str(b.text, "before.text", WORD_LIMITS.card), 40, 170, 42, "$text.ink", cw - 80));
    layers.push(text("arrow", "→", cw + 20, 170, 120, "$tone.amber", W - 2 * cw - gx - 40, { bold: true, align: "center" }));
    layers.push(card("ac", W - cw - gx, 60, cw, 340, "$tone.green"));
    layers.push(text("ah", str(a.label ?? "After", "after.label", WORD_LIMITS.label), W - cw - gx + 40, 90, 30, "$tone.green", cw - 80, { bold: true }));
    layers.push(text("at", str(a.text, "after.text", WORD_LIMITS.card), W - cw - gx + 40, 170, 42, "$text.title", cw - 80, { bold: true }));
    beats.push({ name: String(b.label ?? "Before"), narration: say(b.say, "before.say"), stagger: 0.25,
      moves: [{ do: "enter", layer: "bc", how: "pop" }, { do: "enter", layer: "bh", how: "fade" }, { do: "enter", layer: "bt", how: "fade" }] });
    beats.push({ name: String(a.label ?? "After"), narration: say(a.say, "after.say"), stagger: 0.3,
      moves: [{ do: "dim", layer: "bc" }, { do: "enter", layer: "arrow", how: "pop" }, { do: "enter", layer: "ac", how: "slide", dir: "right" },
        { do: "enter", layer: "ah", how: "fade" }, { do: "enter", layer: "at", how: "fade" }, { do: "stamp", layer: "ac", form: "check", color: "$tone.green" }] });
    if (raw.takeaway) {
      layers.push(text("take", str(raw.takeaway, "takeaway", WORD_LIMITS.headline), 0, 490, 46, "$text.title", W, { bold: true, font: "serif", align: "center" }));
      beats.push({ name: "Takeaway", narration: say(raw.sayTakeaway, "sayTakeaway"),
        moves: [{ do: "enter", layer: "take", how: "fade" }, { do: "mark", layer: "take", form: "marker", color: "$tone.amber" }] });
    }
  }

  if (raw.pattern === "chat") {
    // A conversation: bubbles slide in from each side.
    const bs = list(raw.bubbles, "bubbles", 2, 8);
    const sizes = bs.map((x, i) => {
      const t = str(x.text, `bubbles[${i}].text`, WORD_LIMITS.bubble), lines = Math.max(1, Math.ceil(t.length / 52));
      return { t, lines, h: 36 + lines * 42 };
    });
    const total = sizes.reduce((s, z) => s + z.h + 54, 0);
    need(total <= H, `bubbles: they need ${total} high but the slide has ${H}. Use fewer or shorter bubbles.`);
    let y = Math.max(0, (H - total) / 2);
    bs.forEach((x, i) => {
      const side = x.who === "customer" ? "left" : "right", t = side === "left" ? "indigo" : "green", z = sizes[i]!;
      need(x.who === "customer" || x.who === "agent" || x.who === "bot", `bubbles[${i}].who must be customer, agent or bot.`);
      const bw = 900, bx = side === "left" ? 20 : W - bw - 20;
      layers.push(text(`w${i}`, String(x.who).toUpperCase(), bx + 24, y, 22, `$tone.${t}`, bw - 48, { bold: true, align: side === "left" ? "left" : "right" }));
      layers.push({ id: `b${i}`, kind: "shape", form: "rect", x: bx, y: y + 30, w: bw, h: z.h, fill: "$surface.card", stroke: `$tone.${t}`, radius: 30 });
      layers.push(text(`m${i}`, z.t, bx + 32, y + 30 + 20, 32, "$text.ink", bw - 64));
      beats.push({ name: `${x.who} ${i + 1}`, narration: say(x.say, `bubbles[${i}].say`), stagger: 0.15,
        moves: [{ do: "enter", layer: `w${i}`, how: "fade" }, { do: "enter", layer: `b${i}`, how: "slide", dir: side }, { do: "enter", layer: `m${i}`, how: "fade" }] });
      y += z.h + 54;
    });
  }

  if (raw.pattern === "checklist") {
    // Rows that get ticked one by one.
    const items = list(raw.items, "items", 2, 7), rh = Math.min(96, Math.floor(H / items.length) - 16);
    items.forEach((it, i) => {
      const y = i * (rh + 16);
      layers.push(card(`r${i}`, 0, y, W, rh, "$surface.cardStroke"));
      layers.push({ id: `x${i}`, kind: "shape", form: "rect", x: 36, y: y + rh / 2 - 22, w: 44, h: 44, fill: "$surface.bg", stroke: "$tone.green", radius: 10 });
      layers.push(text(`k${i}`, "✓", 44, y + rh / 2 - 26, 46, "$tone.green", 28, { bold: true, align: "center" }));
      layers.push(text(`t${i}`, str(it.text, `items[${i}].text`, WORD_LIMITS.item), 120, y + rh / 2 - 22, 40, "$text.title", W - 160));
      beats.push({ name: String(it.text), narration: say(it.say, `items[${i}].say`), stagger: 0.2,
        moves: [{ do: "enter", layer: `r${i}`, how: "slide", dir: "left" }, { do: "enter", layer: `x${i}`, how: "pop" }, { do: "enter", layer: `t${i}`, how: "fade" },
          { do: "enter", layer: `k${i}`, how: "pop", delay: 0.3 }] });
    });
  }

  return { scene: { title, layers, beats }, icons };
}

/** `buildPattern`, with a failed check as `{ error }` instead of a throw. */
export function tryBuildPattern(raw: PatternSpec): PatternResult | { error: string } {
  try { return buildPattern(raw); } catch (e) { if (e instanceof Fail) return { error: e.message }; throw e; }
}

/** A stroke icon as a file the scene can use: the kit's icon in the tone's colour. */
export function iconSvg(name: string, color: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="240" height="240" fill="none" stroke="${color}" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${DEFAULT_ICONS[name]}</svg>`;
}
