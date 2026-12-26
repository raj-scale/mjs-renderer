import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { visibleKeys } from "../model/reveal";
import { revealScrollTarget, unionRects } from "../model/view";
import type { DiagramIndex } from "../diagram/elements";
import { PlaybackChannel, type Snapshot } from "../sync/channel";
import { allElements, allProps } from "../model/tree";
import { useEffectView } from "./useEffectView";
import { effectsAt, withoutHidden } from "../model/effects";
import { StaticDiagram } from "./StaticDiagram";
import { PinnedProps } from "./PinnedProps";
import { useRendered } from "./useRendered";
import { SlideThemes, themeLookup } from "./SlideThemes";
import { groupColorMap } from "../model/style/groupColors";
import { countsOf, effectiveAt, thumbnailAt, useStagedPosition } from "./useFlow";
import { FlightOverlay } from "./FlightOverlay";
import { FlowMapOverlay } from "./FlowMapOverlay";
import { EntryPulse } from "./EntryPulse";
import { captureWindow } from "./windowSnapshot";
import { reducedMotion } from "./propLayer";
import { captureForMorph, dropMorph, playMorph, type MorphSource } from "./morph";
import { morphWanted } from "../model/morph";
import { DEFAULT_MORPH_SECONDS } from "../model/presentation";
import { runAt, stageRuns } from "../model/flowMap";
import { StageThumb } from "./StageThumb";
import { identity, stageAt } from "../model/flow";
import { useViewport } from "./useViewport";
import { DrawingLayer, viewBoxOf } from "./DrawingLayer";
import { GroupLabelLayer } from "./GroupLabelLayer";
import { colorOf } from "./colors";
import { sanitizePen } from "../model/drawing";
import { sourceKind } from "../model/presentation";
import { DepthOverlay } from "./DepthOverlay";
import type { DepthView } from "./depthView";
import type { Stroke } from "../model/drawing";

const HELLO_RETRY_MS = 1000;
const CURSOR_HIDE_MS = 2000;

/**
 * The audience screen. Shows only the diagram, revealed up to the step the control screen
 * reports. Press F or double-click for fullscreen (browsers only allow it from a gesture in this window).
 * When a step reveals a group that is not fully in view, the view shifts to it.
 * Drag to pan; spin the wheel, pinch, or + / - to zoom (Shift + wheel scrolls); 0 to reset the view.
 * With the Pen or Eraser chosen on the control screen, dragging draws or erases instead of panning (Alt pans).
 * Movement the app starts (following the newest group, zoom steps, reset) is eased over a visible time.
 */
/** Where to scroll so the middle of `r` is the middle of the window, or null when it is there already. */
function centerOn(r: { left: number; right: number; top: number; bottom: number }, viewport: { width: number; height: number }, scroll: { x: number; y: number }): { x: number; y: number } | null {
  const dx = (r.left + r.right) / 2 - viewport.width / 2;
  const dy = (r.top + r.bottom) / 2 - viewport.height / 2;
  if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return null;
  return { x: Math.max(0, scroll.x + dx), y: Math.max(0, scroll.y + dy) };
}

/** The zoom at which the diagram's own size (its width and height attributes) just fits the window, or null before it exists. */
function fitZoom(): number | null {
  const svg = document.querySelector<SVGSVGElement>(".present .canvas .static-diagram svg");
  const w = svg?.viewBox.baseVal.width ?? 0, h = svg?.viewBox.baseVal.height ?? 0; // the size at 100% is the view box
  if (!(w > 0) || !(h > 0)) return null;
  // The window's size in the page's own CSS px: when half-scaled (`html { zoom }`) the page is laid out larger than the window, and clientWidth
  // does not reliably say so (it reported the window's size), so divide by the zoom we set ourselves.
  const k = parseFloat(document.documentElement.style.zoom) || 1;
  const z = Math.min(4, Math.min(window.innerWidth / k / w, window.innerHeight / k / h));
  return z >= 0.5 ? z : null; // a tall or wide scroll of a diagram keeps its own size and is panned
}

export function PresentationPage() {
  const [snap, setSnap] = useState<Snapshot | null>(null);
  // Sharing one monitor with the control screen (opened with half=1): lay the page out as if on the whole screen and show it scaled down to the
  // window, so it looks the same as it would in a window on another monitor. Fullscreen needs no scaling.
  useEffect(() => {
    if (!/[?&]half=1\b/.test(window.location.hash)) return;
    const apply = () => {
      const scale = Math.min(1, window.innerWidth / window.screen.width);
      document.documentElement.style.zoom = scale < 0.98 ? String(scale) : "";
      if (scale < 0.98) document.documentElement.style.setProperty("--dp-zoom", String(scale));
      else document.documentElement.style.removeProperty("--dp-zoom");
    };
    apply();
    window.dispatchEvent(new Event("resize")); // measurements that depend on the layout size run again
    window.addEventListener("resize", apply);
    return () => {
      window.removeEventListener("resize", apply);
      document.documentElement.style.zoom = "";
      document.documentElement.style.removeProperty("--dp-zoom");
    };
  }, []);
  const [hideCursor, setHideCursor] = useState(false);
  const [clearToken, setClearToken] = useState(0);
  const penRef = useRef(sanitizePen(null));
  penRef.current = snap?.pen ?? penRef.current;
  // The pen has the mouse unless Alt is held; with the hand chosen, dragging pans.
  // The zoom saved with the presentation is where this window starts, and where Reset view goes back to.
  const savedZoom = useRef<number | undefined>(undefined);
  const fittedZoom = useRef<number | null>(null); // the zoom the slide was last fitted at, while it is still there
  const fittedFor = useRef<string | null>(null); // the stage (of the current slide) already fitted to the window
  const appliedFor = useRef<string | null>(null); // the presentation whose saved zoom has been applied in this window
  const [snapshots, setSnapshots] = useState(0);
  const morphRef = useRef<{ src: MorphSource; name: string; seconds: number; fromRendered: unknown; fromSource: string | null; at: number; started: boolean } | null>(null);
  const sourceRef = useRef<"mermaid" | "svg">("mermaid");
  const zoomLive = useRef(1); // the zoom as last rendered, for handlers that outlive a render
  const view = useViewport((e) => penRef.current.tool === "hand" || e.altKey, () => savedZoom.current ?? (sourceRef.current === "svg" ? fitZoom() ?? 1 : 1));
  zoomLive.current = view.zoom;
  const highlightSet = useMemo(() => new Set(snap?.highlights ?? []), [snap?.highlights]);
  const [indexVersion, setIndexVersion] = useState(0); // bumps when the diagram is (re)built, so the first reveal can scroll
  const channel = useRef<PlaybackChannel | null>(null);

  useEffect(() => {
    const ch = new PlaybackChannel();
    channel.current = ch;
    let retry: ReturnType<typeof setInterval> | undefined;
    ch.listen((m) => {
      if (m.type === "snapshot") {
        clearInterval(retry);
        // Morph (Phase 65): a different slide is arriving and it asks for one, so keep a frozen copy of what is on screen now; it is played
        // when the new slide has drawn. The presenter's switch, Back, Instant and reduced motion all use the plain cut.
        const before = liveRef.current;
        const pending = morphRef.current;
        const wants = !(pending && pending.name === m.presentation.name) && before.snap && rootRef.current && before.snap.presentation.name !== m.presentation.name
          && morphWanted({ effect: m.presentation.meta.transition?.effect, switchedOff: !!m.noTransitions || !!m.map, sameSlide: false, instant: m.mode === "instant", reducedMotion: reducedMotion() });
        if (!(pending && pending.name === m.presentation.name) && pending) dropMorph(pending.src); // a morph that never played
        if (!(pending && pending.name === m.presentation.name)) morphRef.current = wants
          ? { src: captureForMorph(rootRef.current!), name: m.presentation.name, seconds: m.presentation.meta.transition?.seconds ?? DEFAULT_MORPH_SECONDS, fromRendered: before.rendered, fromSource: before.source, at: Date.now(), started: false }
          : null;
        if (appliedFor.current !== m.presentation.name) {
          // the first time this window gets this presentation: start at its saved zoom. Later snapshots (a re-send, or
          // a save from the control screen) never override a zoom that was set during the session.
          appliedFor.current = m.presentation.name;
          fittedFor.current = null; // a new slide: fit it once its diagram is drawn
          view.setZoomNow(m.presentation.meta.zoom ?? 1);
        }
        setSnapshots((n) => n + 1);
        setSnap({ presentation: m.presentation, step: m.step, mode: m.mode, layout: m.layout, pen: sanitizePen(m.pen), highlights: m.highlights, flows: m.flows, positions: m.positions, assets: m.assets, fired: m.fired, group0Hidden: m.group0Hidden, pages: m.pages, thumb: m.thumb, map: m.map, mapHi: m.mapHi, mapScales: m.mapScales, glow: m.glow, depth: m.depth, packets: m.packets, transparent: m.transparent, footnotes: m.footnotes, styleNames: m.styleNames, themes: m.themes, noTransitions: m.noTransitions });
      }
      else if (m.type === "step") setSnap((s) => s && { ...s, step: m.step });
      else if (m.type === "mode") setSnap((s) => s && { ...s, mode: m.mode });
      else if (m.type === "layout") setSnap((s) => s && { ...s, layout: m.layout });
      else if (m.type === "pen") setSnap((s) => s && { ...s, pen: sanitizePen(m.pen) });
      else if (m.type === "flows") setSnap((s) => s && { ...s, flows: m.flows });
      else if (m.type === "positions") setSnap((s) => s && { ...s, positions: m.positions });
      else if (m.type === "highlight") setSnap((s) => s && { ...s, highlights: m.keys });
      else if (m.type === "thumb") setSnap((s) => s && { ...s, thumb: m.thumb });
      else if (m.type === "map") setSnap((s) => s && { ...s, map: m.open });
      else if (m.type === "mapScales") setSnap((s) => s && { ...s, mapScales: m.scales });
      else if (m.type === "mapHi") setSnap((s) => s && { ...s, mapHi: m.run ?? undefined });
      else if (m.type === "glow") setSnap((s) => s && { ...s, glow: m.on });
      else if (m.type === "depth") setSnap((s) => s && { ...s, depth: m.on });
      else if (m.type === "packets") setSnap((s) => s && { ...s, packets: m.on });
      else if (m.type === "transparent") setSnap((s) => s && { ...s, transparent: m.on });
      else if (m.type === "footnotes") setSnap((s) => s && { ...s, footnotes: m.on });
      else if (m.type === "noTransitions") setSnap((s) => s && { ...s, noTransitions: m.off });
      else if (m.type === "group0") setSnap((s) => s && { ...s, group0Hidden: m.hidden });
      else if (m.type === "fired") setSnap((s) => s && { ...s, fired: m.fired });
      else if (m.type === "fxReplay") setFxReplay({ n: m.n, kind: m.kind });
      else if (m.type === "clearDrawings") setClearToken((n) => n + 1);
      else if (m.type === "end") window.close(); // the control screen ended the presentation (works because this window was opened by a script)
      else if (m.type === "view") view.command(m.action);
      else if (m.type === "panBy") {
        view.stop();
        window.scrollBy({ left: m.dx, top: m.dy, behavior: "instant" });
      } else if (m.type === "zoomBy") {
        // the control screen zoomed around a point of the diagram; keep that point under the same spot here
        const r = view.diagramRect();
        const px = r && m.at ? r.left + m.at.fx * r.width : window.innerWidth / 2;
        const py = r && m.at ? r.top + m.at.fy * r.height : window.innerHeight / 2;
        view.zoomBy(m.factor, Math.min(window.innerWidth, Math.max(0, px)), Math.min(window.innerHeight, Math.max(0, py)));
      }
    });
    // Ask for a snapshot until one arrives, so opening or reloading this window resumes at the current step.
    ch.send({ type: "hello" });
    retry = setInterval(() => ch.send({ type: "hello" }), HELLO_RETRY_MS);
    return () => {
      clearInterval(retry);
      ch.close();
    };
  }, []);

  // ---- flows (Phase 41): the position is a flat position across the host's groups and its pages ----
  // Across a page change the page on screen fades out first, then the new page fades in; `staged.pos` is what is drawn.
  // A fly (Phase 43.4): the overlay holds a frozen copy of the page that was on screen while the new one is drawn underneath, then the
  // camera flies between the two copies. `prepare` waits for the new page; `fly` has both. Anything that cannot fly falls back to a fade.
  const rootRef = useRef<HTMLDivElement>(null);
  const [flight, setFlight] = useState<Flight | null>(null);
  // The glow (Phase 43.6): a ring when a page has just been entered by a fly or from the map. The 3D library is fetched as soon as it is switched on.
  const glow = !!snap?.glow;
  const glowRef = useRef(glow);
  glowRef.current = glow;
  const [pulse, setPulse] = useState<number | null>(null);
  const pulseSeq = useRef(0);
  const entered = () => { if (glowRef.current) setPulse(++pulseSeq.current); };
  useEffect(() => {
    if (glow) void import("./flowFx");
  }, [glow]);
  const flightRef = useRef<Flight | null>(null);
  flightRef.current = flight;
  const liveRef = useRef<{ snap: Snapshot | null; rendered: unknown; source: string | null }>({ snap: null, rendered: null, source: null });
  const flyHook = useMemo(
    () => ({
      start(from: number, to: number, seconds: number) {
        const { snap: s, rendered: r, source } = liveRef.current;
        const root = rootRef.current;
        if (flightRef.current) { setFlight(null); return false; } // a change while one is flying: end it and fade
        if (!root || !s || !r || reducedMotion()) return false;
        const runs = stageRuns(s.presentation.meta, countsOf(s.pages));
        const fromRun = runAt(runs, from);
        const toRun = runAt(runs, to);
        if (runs.length < 2 || fromRun === toRun) return false;
        setFlight({ id: ++flightSeq, phase: "prepare", from: captureWindow(root), to: null, fromRun, toRun, runs: runs.length, seconds, toKey: identity(stageAt(s.presentation.meta, countsOf(s.pages), to)), fromRendered: r, fromSource: source });
        return true;
      },
    }),
    [],
  );
  // The flow map (Phase 43.5): while it is up (and while it dives back) the window changes pages at once under it, with no fade or fly.
  const mapOpen = !!snap?.map;
  const [mapMounted, setMapMounted] = useState(false);
  const mapStartRun = useRef(0); // the stage the flow was in when the map opened
  const mapCurrentRef = useRef(0);
  useEffect(() => {
    if (mapOpen) setMapMounted(true);
  }, [mapOpen]);
  const staged = useStagedPosition(snap?.presentation ?? null, snap?.pages, snap?.step ?? 0, snap?.mode === "instant" || mapOpen || mapMounted, flyHook);
  const eff = useMemo(() => (snap ? effectiveAt(snap.presentation, snap.assets, snap.pages, staged.pos) : null), [snap, staged.pos]);
  const stageKey = eff ? identity(eff.stage) : "";
  savedZoom.current = eff?.presentation.meta.zoom; // a page has its own saved zoom
  sourceRef.current = eff ? sourceKind(eff.presentation.meta) : "mermaid";
  // A slide drawn on a fixed canvas (an SVG presentation) with no saved zoom is fitted to the window, once per stage,
  // as soon as its diagram exists, so it fills the screen instead of sitting at its own size.
  useEffect(() => {
    if (!eff || indexVersion === 0 || fittedFor.current === stageKey) return;
    if (sourceKind(eff.presentation.meta) !== "svg" || eff.presentation.meta.zoom !== undefined) return;
    const z = fitZoom();
    if (z === null) return;
    fittedFor.current = stageKey;
    fittedZoom.current = z;
    view.setZoomNow(z);
    requestAnimationFrame(() => view.centerNow());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stageKey, indexVersion, snapshots]);
  // The window behind a slide that is drawn on its own page (an SVG slide with a solid full-canvas background, such as a template slide) takes that colour,
  // so when the slide does not fill the window (a different shape) the rest is not white: a white title would vanish on it.
  useEffect(() => {
    const rect = document.querySelector<SVGRectElement>(".present .canvas .static-diagram svg > rect:first-of-type");
    const fill = rect?.getAttribute("fill") ?? "";
    const svg = rect?.ownerSVGElement;
    const covers = !!rect && !!svg && Number(rect.getAttribute("width")) >= svg.viewBox.baseVal.width * 0.98 && Number(rect.getAttribute("height")) >= svg.viewBox.baseVal.height * 0.98;
    const root = document.documentElement;
    if (covers && /^#[0-9a-fA-F]{6}$/.test(fill)) root.style.setProperty("--dp-page-bg", fill);
    else root.style.removeProperty("--dp-page-bg");
  }, [stageKey, indexVersion, snapshots]);
  useEffect(() => () => { document.documentElement.style.removeProperty("--dp-page-bg"); }, []);
  // While the slide sits at its fitted zoom the canvas has no padding, so the slide is flush with the window's edges and nothing scrolls.
  const fitted = fittedZoom.current !== null && Math.abs(view.zoom - fittedZoom.current) < 1e-6;
  // Going fullscreen (or resizing the window) refits the slide, as long as nobody has zoomed it by hand since.
  useEffect(() => {
    const onResize = () => {
      if (fittedZoom.current === null || Math.abs(zoomLive.current - fittedZoom.current) > 1e-6) return;
      const z = fitZoom();
      if (z === null) return;
      fittedZoom.current = z;
      view.setZoomNow(z);
      requestAnimationFrame(() => view.centerNow());
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const appliedStage = useRef<string | null>(null);
  useEffect(() => {
    if (!eff || snapshots === 0) return;
    if (appliedStage.current === null) { appliedStage.current = stageKey; return; } // the first stage: the snapshot handler set the zoom
    if (appliedStage.current === stageKey) return;
    appliedStage.current = stageKey;
    view.setZoomNow(eff.presentation.meta.zoom ?? 1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stageKey, snapshots]);

  // ---- follow the newest group: when it is not fully in view, shift the view to it ----
  const diagramIndex = useRef<DiagramIndex | null>(null);
  const lastStep = useRef<number | null>(null);
  const cameraOn = useRef(false); // the camera is zoomed in on a prop
  const step = eff?.step ?? 0;
  // A flip, or another page, changes where everything is, so the next layout of the diagram is treated like a fresh arrival at this step.
  const layout = snap?.layout;
  useEffect(() => {
    lastStep.current = null;
    diagramIndex.current = null; // the new diagram announces itself; until then there is nothing to follow
  }, [layout, stageKey]);
  useEffect(() => {
    const idx = diagramIndex.current;
    if (!snap || !idx) return;
    const previous = lastStep.current;
    lastStep.current = step;
    if (step === 0) {
      if (previous === null) view.centerNow(); // a fresh window, or a layout flip, with nothing revealed yet
      else if (cameraOn.current) view.camera(null, 1, 600); // back to step 0 from a zoomed-in step
      cameraOn.current = false;
      return;
    }
    if (previous === step) return;
    // A camera effect (Phase 58) points the view at a prop and zooms to it; a step without one after a zoomed-in step goes back to the whole slide.
    const cam = effectsAt(eff?.presentation.meta ?? { groups: [] }, step).find((e) => e.type === "camera");
    if (cam || cameraOn.current) {
      view.stop();
      const el = cam ? document.querySelector(`[data-dp-props] [data-prop-id="${CSS.escape(cam.target)}"]`) : null;
      const r = el?.getBoundingClientRect();
      const go = () => view.camera(r && (r.width || r.height) ? r : null, cam?.scale ?? 1, Math.max(0, (cam?.duration ?? 0.8) * 1000), el);
      cameraOn.current = !!cam && (cam.scale ?? 1) > 1;
      if (previous === null || !cam) go();
      else window.setTimeout(go, (cam.delay ?? 0) * 1000);
      return;
    }
    // Nothing to follow when the whole diagram already fits in the window (a slide on a fixed canvas, fitted): the view stays put.
    const whole = view.diagramRect();
    if (whole && whole.width <= window.innerWidth + 2 && whole.height <= window.innerHeight + 2) return;
    view.stop(); // measure from where the view is now, not from where an earlier glide was heading
    const group = eff?.presentation.meta.groups[step - 1];
    const all: DOMRect[] = [];
    const nodes: DOMRect[] = [];
    for (const key of group ? allElements(group) : []) {
      const entry = idx.elements.get(key);
      for (const el of entry?.els ?? []) {
        const r = el.getBoundingClientRect();
        if (r.width === 0 && r.height === 0) continue;
        all.push(r);
        if (entry!.kind !== "edge") nodes.push(r);
      }
    }
    const hadElements = all.length > 0;
    // The group's props count too: a slide made from a template reveals props only (no diagram elements), and a prop can sit well outside the diagram.
    for (const id of group ? allProps(group) : []) {
      const g = document.querySelector(`[data-dp-props] [data-prop-id="${CSS.escape(id)}"]`);
      const r = g?.getBoundingClientRect();
      if (!r || (r.width === 0 && r.height === 0)) continue;
      all.push(r);
      nodes.push(r);
    }
    const union = unionRects(all);
    // A step that reveals only props (a slide made from a template) is brought to the middle of the window, not just into view: the cards of a
    // tall infographic would otherwise sit at its edge.
    const target = !hadElements && union
      ? centerOn(union, { width: window.innerWidth, height: window.innerHeight }, { x: window.scrollX, y: window.scrollY })
      : revealScrollTarget(
      union,
      unionRects(nodes),
      { width: window.innerWidth, height: window.innerHeight },
      { x: window.scrollX, y: window.scrollY },
    );
    if (!target) return;
    // Glide when stepping (whatever the reveal style: that only controls the fade); jump when arriving at a step.
    if (previous === null) view.jumpTo(target.x, target.y);
    else view.glideTo(target.x, target.y);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, indexVersion]);

  // Tell the control screen what the zoom is, whenever it changes and whenever it sends a presentation.
  useEffect(() => {
    if (snapshots > 0) channel.current?.send({ type: "zoom", zoom: view.zoom });
  }, [view.zoom, snapshots]); // eslint-disable-line react-hooks/exhaustive-deps

  // Tell the control screen what this window shows (zoom and position), so its audience view can match it.
  useEffect(() => {
    if (snapshots === 0) return;
    let raf = 0;
    const report = () => {
      raf = 0;
      const m = view.measure();
      if (m) channel.current?.send({ type: "viewport", ...m });
    };
    const schedule = () => {
      if (!raf) raf = requestAnimationFrame(report);
    };
    window.addEventListener("scroll", schedule);
    window.addEventListener("resize", schedule);
    schedule();
    return () => {
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [view.zoom, snapshots, step, indexVersion]); // eslint-disable-line react-hooks/exhaustive-deps

  // Fullscreen on F or double-click; hide the cursor after a moment of inactivity.
  const [fullscreen, setFullscreen] = useState(() => !!document.fullscreenElement);
  const [hintHidden, setHintHidden] = useState(() => sessionStorage.getItem("dp-hide-fs-hint") === "1");
  const toggleFullscreen = () => {
    const p = document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen();
    p?.catch?.(() => undefined); // refused (for example without a user gesture): nothing to do
  };
  useEffect(() => {
    const onChange = () => setFullscreen(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", onChange);
    // Fullscreen by default: try at once (a browser may allow it because this window was just opened by a click), and otherwise on the
    // first click or key press, which is the earliest a browser grants it. Only once, so leaving fullscreen with Esc stays left.
    let autoAt = 0;
    const disarm = () => {
      window.removeEventListener("pointerdown", onFirst, true);
      window.removeEventListener("keydown", onFirst, true);
    };
    const onFirst = (e: Event) => {
      // F, Esc and the fullscreen button are fullscreen controls of their own; anything else is the first gesture
      const own = e instanceof KeyboardEvent ? e.key === "f" || e.key === "F" || e.key === "Escape" || e.metaKey || e.ctrlKey || e.altKey : !!(e.target as Element | null)?.closest?.("[data-no-draw]");
      disarm();
      if (own || document.fullscreenElement) return;
      autoAt = Date.now();
      document.documentElement.requestFullscreen?.()?.catch?.(() => undefined);
    };
    // allowed at once when the browser lets a window that was just opened by a click do it; otherwise the first click or key does it
    document.documentElement.requestFullscreen?.()?.then?.(disarm, () => undefined)?.catch?.(() => undefined);
    window.addEventListener("pointerdown", onFirst, true);
    window.addEventListener("keydown", onFirst, true);
    const key = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "f" || e.key === "F") toggleFullscreen();
      else if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
        e.preventDefault(); // the arrows would otherwise scroll the canvas
        channel.current?.send({ type: "nav", delta: e.key === "ArrowRight" ? 1 : -1 });
      }
      else if (e.key === "m" || e.key === "M") channel.current?.send({ type: "mapToggle" }); // the control screen owns the map
    };
    const dbl = () => penRef.current.tool === "hand" && Date.now() - autoAt > 800 && toggleFullscreen(); // a double-click while drawing is not a request for fullscreen
    let timer: ReturnType<typeof setTimeout>;
    const move = () => {
      setHideCursor(false);
      clearTimeout(timer);
      timer = setTimeout(() => setHideCursor(true), CURSOR_HIDE_MS);
    };
    window.addEventListener("keydown", key);
    window.addEventListener("dblclick", dbl);
    window.addEventListener("mousemove", move);
    move();
    return () => {
      document.removeEventListener("fullscreenchange", onChange);
      disarm();
      window.removeEventListener("keydown", key);
      window.removeEventListener("dblclick", dbl);
      window.removeEventListener("mousemove", move);
      clearTimeout(timer);
    };
  }, []);

  const source = eff?.presentation.source ?? null;
  const themeFor = useMemo(() => themeLookup(snap?.styleNames, snap?.themes), [snap?.styleNames, snap?.themes]);
  const stageTheme = eff ? themeFor(eff.presentation.name) : null;
  const { rendered, error } = useRendered(source, 1, snap?.layout ?? "written", eff ? sourceKind(eff.presentation.meta) : "mermaid", eff?.presentation.meta.props, stageTheme, eff ? groupColorMap(eff.presentation.meta) : undefined);
  liveRef.current = { snap, rendered: rendered?.[0] ?? null, source };
  // the new page is drawn (a new diagram, or the same one for the same source) and has settled: copy it and fly to the copy
  useEffect(() => {
    const f = flight;
    if (!f || f.phase !== "prepare" || stageKey !== f.toKey) return;
    if (!(source === f.fromSource || (rendered?.[0] ?? null) !== f.fromRendered)) return;
    let raf2 = 0;
    const raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => setFlight((cur) => (cur && cur === f && rootRef.current ? { ...cur, phase: "fly", to: captureWindow(rootRef.current) } : cur)));
    });
    return () => {
      cancelAnimationFrame(raf1);
      cancelAnimationFrame(raf2);
    };
  }, [flight, stageKey, rendered, source, indexVersion]);
  // Morph (Phase 65): the new slide is drawn and has settled (three frames, so the fit and centring have run): play the morph from the copy
  useEffect(() => {
    const pm = morphRef.current;
    if (!pm || pm.started || !rendered || !eff || indexVersion === 0 || eff.presentation.name !== pm.name || !rootRef.current) return;
    if (!(source === pm.fromSource || rendered[0] !== pm.fromRendered)) return;
    let raf = 0, n = 0, still = 0, last = "";
    const tick = () => {
      // settled: three frames at least, then until the window has stopped scrolling and the diagram has stopped moving (the view centres on the
      // new slide, and may glide there); the morph measures where things end up, so it must not start while they are still on their way
      const r = document.querySelector(".static-diagram svg")?.getBoundingClientRect();
      const here = `${window.scrollX},${window.scrollY},${Math.round((r?.left ?? 0) * 2)},${Math.round((r?.top ?? 0) * 2)},${Math.round((r?.width ?? 0) * 2)}`;
      still = here === last ? still + 1 : 0;
      last = here;
      if (++n < 3 || (still < 4 && n < 90)) { raf = requestAnimationFrame(tick); return; }
      if (morphRef.current !== pm || pm.started || !rootRef.current) return;
      pm.started = true;
      void playMorph(pm.src, rootRef.current, pm.seconds).then(() => { if (morphRef.current === pm) morphRef.current = null; });
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [rendered, eff, source, indexVersion, snapshots]);
  // a slide that does not arrive in time is shown with a cut
  useEffect(() => {
    const pm = morphRef.current;
    if (!pm || pm.started) return;
    const t = setTimeout(() => { if (morphRef.current === pm && !pm.started) { dropMorph(pm.src); morphRef.current = null; } }, 4000);
    return () => clearTimeout(t);
  }, [snapshots]);
  // a page that does not arrive: give up on the flight rather than cover the window
  useEffect(() => {
    if (!flight || flight.phase !== "prepare") return;
    const t = setTimeout(() => setFlight((cur) => (cur === flight ? null : cur)), FLIGHT_WAIT_MS);
    return () => clearTimeout(t);
  }, [flight]);
  const [fxReplay, setFxReplay] = useState<{ n: number; kind: "play" | "skip" }>({ n: 0, kind: "play" });
  const shownStep = step;
  const fxState = useEffectView(eff?.presentation.meta, shownStep, eff?.assets, snap?.mode === "instant", fxReplay, snap?.fired?.[staged.pos] ?? NO_FIRED);
  const visible = useMemo(
    () => (snap && eff ? withoutHidden(visibleKeys(eff.presentation.meta, shownStep, !!snap.group0Hidden), fxState.hidden) : null),
    [snap, eff, shownStep, fxState.hidden],
  );
  // the previous page, shrunk into a corner, when this page came in with the thumbnail effect (Phase 42)
  const thumb = useMemo(() => (snap ? thumbnailAt(snap.presentation, snap.assets, snap.pages, staged.pos) : null), [snap, staged.pos]);
  const fadeStyle = { opacity: staged.opacity, transition: staged.ms ? `opacity ${staged.ms}ms ease` : undefined };
  const flowRuns = useMemo(() => (snap ? stageRuns(snap.presentation.meta, countsOf(snap.pages)) : []), [snap?.presentation, snap?.pages]); // eslint-disable-line react-hooks/exhaustive-deps
  const mapCurrent = runAt(flowRuns, snap?.step ?? 0);
  useEffect(() => {
    if (mapOpen) mapStartRun.current = mapCurrentRef.current;
  }, [mapOpen]);
  mapCurrentRef.current = mapCurrent;
  useEffect(() => {
    if (mapMounted && flowRuns.length < 2) setMapMounted(false); // nothing to map: do not stay in the no-transition mode
  }, [mapMounted, flowRuns.length]);
  // what each run shows on the map: the stage as it was left, and the current one as it is now
  const mapEffs = useMemo(
    () => (snap && mapMounted ? flowRuns.map((r, i) => effectiveAt(snap.presentation, snap.assets, snap.pages, i === mapCurrent ? snap.step : r.to)) : []),
    [snap, flowRuns, mapCurrent, mapMounted],
  );

  // The depth view (Phase 45): the diagram drawn as 3D layers over the window. It stands aside during a fly and the map, which work on the flat
  // page, and it takes the flat diagram's place only once its first frame is up (and never, where WebGL is missing).
  const [depthOk, setDepthOk] = useState<{ key: string; ok: boolean } | null>(null);
  const depthWanted = !!snap?.depth && !!rendered && !!eff && !flight && !mapMounted;
  const depthKey = `${stageKey}:${snap?.layout}`;
  const depthApi = useRef<DepthView | null>(null);
  const depthSink = useCallback((strokes: readonly Stroke[], live: Stroke | null) => depthApi.current?.setStrokes(strokes, live), []);
  const depthProject = useCallback((e: PointerEvent) => depthApi.current?.unproject(e.clientX, e.clientY) ?? null, []);
  const depthShown = depthWanted && depthOk?.key === depthKey && depthOk.ok;

  return (
    <SlideThemes.Provider value={themeFor}>
    <div ref={rootRef} className={`present${snap?.transparent ? " transparent" : ""}${depthShown ? " depth-on" : ""}${hideCursor ? " no-cursor" : ""}${view.dragging ? " dragging" : ""}`} data-testid="presentation" data-tool={snap?.pen.tool ?? "hand"}>
      {/* Chrome always shows an address bar on a popup window and a page cannot hide it; fullscreen does.
          The hint exists only while the window is not fullscreen, so a fullscreen recording never contains it. */}
      {!fullscreen && !hintHidden && (
        <div className="fs-hint" data-no-draw data-testid="fullscreen-hint" onDoubleClick={(e) => e.stopPropagation()}>
          <button className="primary" onClick={toggleFullscreen}>Go fullscreen to hide the address bar</button>
          <button
            aria-label="Hide this hint"
            title="Hide this hint"
            onClick={() => {
              sessionStorage.setItem("dp-hide-fs-hint", "1");
              setHintHidden(true);
            }}
          >
            ×
          </button>
        </div>
      )}
      {snap?.footnotes !== false && step > 0 && eff?.presentation.meta.groups[step - 1]?.footnote && (
        <div className="footnote" data-no-draw data-testid="footnote">{eff.presentation.meta.groups[step - 1]!.footnote}</div>
      )}
      {depthWanted && rendered && eff && (
        <DepthOverlay
          key={depthKey}
          rendered={rendered[0]}
          meta={eff.presentation.meta}
          step={step}
          hideBase={!!snap?.group0Hidden}
          offsets={snap?.positions}
          instant={snap?.mode === "instant"}
          fx={fxState.view}
          highlighted={highlightSet}
          flows={snap?.flows}
          zoom={view.zoom}
          packets={!!snap?.packets}
          traffic={eff.presentation.meta.traffic}
          apiRef={depthApi}
          onReady={(ok) => setDepthOk({ key: depthKey, ok })}
        />
      )}
      {glow && pulse !== null && <EntryPulse key={pulse} onDone={() => setPulse(null)} />}
      {flight && (
        <FlightOverlay key={flight.id} from={flight.from} to={flight.to} fromRun={flight.fromRun} toRun={flight.toRun} runs={flight.runs} seconds={flight.seconds} onDone={() => { setFlight(null); entered(); }} />
      )}
      {snap && mapMounted && flowRuns.length > 1 && (
        <FlowMapOverlay
          open={mapOpen}
          runs={flowRuns}
          current={mapCurrent}
          effs={mapEffs}
          layout={snap.layout}
          glow={glow}
          highlight={snap.mapHi ?? null}
          scales={snap.mapScales}
          onGone={() => {
            setMapMounted(false);
            if (mapStartRun.current !== mapCurrent) entered(); // the map took the presenter to another stage
          }}
        />
      )}
      {!snap && <div className="waiting">Waiting for the control screen…</div>}
      {error && <div className="waiting">{error}</div>}
      {snap && thumb && (
        <StageThumb
          key={thumb.groupId}
          eff={thumb.eff}
          layout={snap.layout}
          corner={thumb.corner}
          size={snap.thumb?.size ?? thumb.size}
          open={!!snap.thumb?.open}
          fired={snap.fired?.[thumb.pos]}
          onToggle={() => channel.current?.send({ type: "thumbOpen", open: !snap.thumb?.open })}
        />
      )}
      {snap && rendered && <PinnedProps fixed opacity={fadeStyle} props={snap?.group0Hidden ? undefined : fxState.view?.props} urls={fxState.view?.urls ?? {}} />}
      {snap && rendered && (
        <div className={fitted ? "canvas fitted" : "canvas"} style={fadeStyle} data-stage={stageKey}>
          <div className="stack">
            <StaticDiagram
              rendered={rendered[0]}
              visible={visible}
              fx={fxState.view}
              mode={snap.mode}
              natural
              scale={view.zoom}
              highlighted={highlightSet}
              flows={snap.flows}
              offsets={snap.positions}
              onIndex={(idx) => {
                diagramIndex.current = idx;
                setIndexVersion((v) => v + 1);
              }}
            />
            <GroupLabelLayer
              index={diagramIndex.current}
              group={eff?.presentation.meta.groups[step - 1]}
              color={eff?.presentation.meta.groups[step - 1] ? colorOf(eff.presentation.meta.groups[step - 1], step - 1) : "#2563eb"}
              version={indexVersion}
            />
            <DrawingLayer
              box={viewBoxOf(rendered[0].svg)}
              pen={snap.pen}
              storageKey={`dp-drawing:${eff?.presentation.name ?? snap.presentation.name}:${snap.layout}${eff?.stage.kind === "page" ? `:${eff.stage.groupId}` : ""}`}
              clearToken={clearToken}
              project={depthShown ? depthProject : undefined}
              sink={depthShown ? depthSink : undefined}
            />
          </div>
        </div>
      )}
    </div>
    </SlideThemes.Provider>
  );
}

const NO_FIRED: string[] = [];
const FLIGHT_WAIT_MS = 2500;
let flightSeq = 0;

interface Flight {
  id: number;
  phase: "prepare" | "fly";
  from: HTMLElement;
  to: HTMLElement | null;
  fromRun: number;
  toRun: number;
  runs: number;
  seconds: number;
  /** The stage being flown to, and the diagram that was on screen before it: the new page is drawn once it is a different diagram. */
  toKey: string;
  fromRendered: unknown;
  fromSource: string | null;
}
