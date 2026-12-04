import { useEffect, useMemo, useRef, useState } from "react";
import { visibleKeys } from "../model/reveal";
import { revealScrollTarget, unionRects } from "../model/view";
import type { DiagramIndex } from "../diagram/elements";
import { PlaybackChannel, type Snapshot } from "../sync/channel";
import { allElements } from "../model/tree";
import { useEffectView } from "./useEffectView";
import { withoutHidden } from "../model/effects";
import { StaticDiagram } from "./StaticDiagram";
import { PinnedProps } from "./PinnedProps";
import { useRendered } from "./useRendered";
import { effectiveAt, useStagedPosition } from "./useFlow";
import { identity } from "../model/flow";
import { useViewport } from "./useViewport";
import { DrawingLayer, viewBoxOf } from "./DrawingLayer";
import { GroupLabelLayer } from "./GroupLabelLayer";
import { colorOf } from "./colors";
import { sanitizePen } from "../model/drawing";
import { sourceKind } from "../model/presentation";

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
export function PresentationPage() {
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [hideCursor, setHideCursor] = useState(false);
  const [clearToken, setClearToken] = useState(0);
  const penRef = useRef(sanitizePen(null));
  penRef.current = snap?.pen ?? penRef.current;
  // The pen has the mouse unless Alt is held; with the hand chosen, dragging pans.
  // The zoom saved with the presentation is where this window starts, and where Reset view goes back to.
  const savedZoom = useRef<number | undefined>(undefined);
  const appliedFor = useRef<string | null>(null); // the presentation whose saved zoom has been applied in this window
  const [snapshots, setSnapshots] = useState(0);
  const view = useViewport((e) => penRef.current.tool === "hand" || e.altKey, () => savedZoom.current ?? 1);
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
        if (appliedFor.current !== m.presentation.name) {
          // the first time this window gets this presentation: start at its saved zoom. Later snapshots (a re-send, or
          // a save from the control screen) never override a zoom that was set during the session.
          appliedFor.current = m.presentation.name;
          view.setZoomNow(m.presentation.meta.zoom ?? 1);
        }
        setSnapshots((n) => n + 1);
        setSnap({ presentation: m.presentation, step: m.step, mode: m.mode, layout: m.layout, pen: sanitizePen(m.pen), highlights: m.highlights, flows: m.flows, positions: m.positions, assets: m.assets, fired: m.fired, group0Hidden: m.group0Hidden, pages: m.pages });
      }
      else if (m.type === "step") setSnap((s) => s && { ...s, step: m.step });
      else if (m.type === "mode") setSnap((s) => s && { ...s, mode: m.mode });
      else if (m.type === "layout") setSnap((s) => s && { ...s, layout: m.layout });
      else if (m.type === "pen") setSnap((s) => s && { ...s, pen: sanitizePen(m.pen) });
      else if (m.type === "flows") setSnap((s) => s && { ...s, flows: m.flows });
      else if (m.type === "positions") setSnap((s) => s && { ...s, positions: m.positions });
      else if (m.type === "highlight") setSnap((s) => s && { ...s, highlights: m.keys });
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
  const staged = useStagedPosition(snap?.presentation ?? null, snap?.pages, snap?.step ?? 0, snap?.mode === "instant");
  const eff = useMemo(() => (snap ? effectiveAt(snap.presentation, snap.assets, snap.pages, staged.pos) : null), [snap, staged.pos]);
  const stageKey = eff ? identity(eff.stage) : "";
  savedZoom.current = eff?.presentation.meta.zoom; // a page has its own saved zoom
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
      return;
    }
    if (previous === step) return;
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
    const target = revealScrollTarget(
      unionRects(all),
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
  const { rendered, error } = useRendered(source, 1, snap?.layout ?? "written", eff ? sourceKind(eff.presentation.meta) : "mermaid", eff?.presentation.meta.props);
  const [fxReplay, setFxReplay] = useState<{ n: number; kind: "play" | "skip" }>({ n: 0, kind: "play" });
  const shownStep = step;
  const fxState = useEffectView(eff?.presentation.meta, shownStep, eff?.assets, snap?.mode === "instant", fxReplay, snap?.fired?.[staged.pos] ?? NO_FIRED);
  const visible = useMemo(
    () => (snap && eff ? withoutHidden(visibleKeys(eff.presentation.meta, shownStep, !!snap.group0Hidden), fxState.hidden) : null),
    [snap, eff, shownStep, fxState.hidden],
  );
  const fadeStyle = { opacity: staged.opacity, transition: staged.ms ? `opacity ${staged.ms}ms ease` : undefined };

  return (
    <div className={`present${hideCursor ? " no-cursor" : ""}${view.dragging ? " dragging" : ""}`} data-testid="presentation" data-tool={snap?.pen.tool ?? "hand"}>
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
      {!snap && <div className="waiting">Waiting for the control screen…</div>}
      {error && <div className="waiting">{error}</div>}
      {snap && rendered && <PinnedProps fixed opacity={fadeStyle} props={snap?.group0Hidden ? undefined : fxState.view?.props} urls={fxState.view?.urls ?? {}} />}
      {snap && rendered && (
        <div className="canvas" style={fadeStyle} data-stage={stageKey}>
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
            />
          </div>
        </div>
      )}
    </div>
  );
}

const NO_FIRED: string[] = [];
