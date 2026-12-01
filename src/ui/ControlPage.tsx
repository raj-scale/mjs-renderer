import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import type { DiagramIndex } from "../diagram/elements";
import type { RevealMode } from "../diagram/apply";
import { writtenLayout, type Layout } from "../diagram/direction";
import { DEFAULT_PEN, type PenSettings } from "../model/drawing";
import { PenControls } from "./PenControls";
import { activeGroup, clampStep, groupStates } from "../model/playback";
import { displayName, roundZoom, setSavedPositions, setSavedZoom, sourceKind, type Meta, type Presentation } from "../model/presentation";
import { BASE_ID, reconcile } from "../model/reconcile";
import { visibleKeys } from "../model/reveal";
import { allEffects, allElements } from "../model/tree";
import { useAssetBlobs } from "./useAssetBlobs";
import { useEffectView } from "./useEffectView";
import { effectProblems, isElementTarget, withoutHidden } from "../model/effects";
import { useLibrary } from "../storage/library";
import { PlaybackChannel } from "../sync/channel";
import { colorOf } from "./colors";
import { describeKey } from "./describe";
import type { FlowStyle } from "../sync/channel";
import { ElementMenu } from "./ElementMenu";
import { StaticDiagram } from "./StaticDiagram";
import { ExpandIcon, FullDiagramOverlay } from "./FullDiagramOverlay";
import { useRendered } from "./useRendered";
import { DEFAULT_CAPABILITIES } from "../diagram/sources";
import { NarrationWindow } from "./NarrationWindow";
import { GroupLabelLayer } from "./GroupLabelLayer";
import { Modal } from "./Modal";
import { closePresentationWindow, currentPresentationWindow, openPresentationWindow } from "./presentationWindow";

const WINDOW_POLL_MS = 500;

export function ControlPage() {
  const name = decodeURIComponent(useParams().name ?? "");
  const phase = useLibrary((l) => l.phase);
  const [presentation, setPresentation] = useState<Presentation | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    if (useLibrary.getState().phase === "loading") void useLibrary.getState().init();
  }, []);
  useEffect(() => {
    const repo = useLibrary.getState().repo;
    if (phase !== "ready" || !repo) return;
    repo.get(name).then(
      (l) => setPresentation(l.presentation),
      (e) => setLoadError(e instanceof Error ? e.message : String(e)),
    );
  }, [phase, name]);

  if (phase !== "ready") {
    return <div className="page"><div className="notice">The library folder is not connected. <Link to="/library">Go to the library</Link> to choose or reconnect it.</div></div>;
  }
  if (loadError) return <div className="page"><div className="error" role="alert">{loadError}</div><Link to="/library">Back to library</Link></div>;
  if (!presentation) return <div className="page">Loading…</div>;
  return <Control presentation={presentation} />;
}

function Control({ presentation: loaded }: { presentation: Presentation }) {
  const [presentation, setPresentation] = useState(loaded); // the saved zoom changes it while presenting
  const { meta } = presentation;
  /** What the presentation window shows, so the audience view here can match it. */
  const [audienceView, setAudienceView] = useState<{ zoom: number; w: number; h: number; cx: number; cy: number } | null>(null);
  const partialFrame = useRef<HTMLDivElement>(null);
  const [frameW, setFrameW] = useState(0);
  const [audienceZoom, setAudienceZoom] = useState<number | null>(null); // what the presentation window is zoomed to now
  const [zoomError, setZoomError] = useState<string | null>(null);
  const [step, setStep] = useState(0);
  const [mode, setMode] = useState<RevealMode>(meta.defaultRevealMode);
  const [layout, setLayout] = useState<Layout>("written");
  const [pen, setPen] = useState<PenSettings>(DEFAULT_PEN);
  const [fullOpen, setFullOpen] = useState(false);
  const expandButton = useRef<HTMLButtonElement>(null);
  const closeFull = () => {
    setFullOpen(false);
    expandButton.current?.focus(); // back to the icon that opened it
  };
  const [index, setIndex] = useState<DiagramIndex | null>(null);
  const [audienceIndex, setAudienceIndex] = useState<DiagramIndex | null>(null);
  const { rendered, error } = useRendered(presentation.source, 2, layout, sourceKind(presentation.meta), presentation.meta.props);
  const caps = rendered?.[0].capabilities ?? DEFAULT_CAPABILITIES; // what this kind of diagram supports
  const canRepositionRef = useRef(caps.reposition);
  canRepositionRef.current = caps.reposition;

  // Everything the presentation window needs, kept in a ref so message handlers always see the latest.
  const [highlights, setHighlights] = useState<string[]>([]); // elements with a shadow; lasts for this session of the screen
  const [flows, setFlows] = useState<Record<string, FlowStyle>>({}); // animated arrows, by element key
  // Auto emphasis: with the switches on, the newest group's elements are highlighted and its arrows animated (dashed). They
  // follow the step, so the earlier group's are gone as soon as the next group appears. Hand-made ones are kept as they are.
  const [autoHighlight, setAutoHighlight] = useState(false);
  const [autoArrows, setAutoArrows] = useState(false);
  const activeNow = activeGroup(meta, step);
  const newest = activeNow ? allElements(activeNow) : [];
  const effectiveHighlights = useMemo(
    () => [...new Set([...highlights, ...(autoHighlight ? newest : [])])],
    [highlights, autoHighlight, newest.join("\n")], // eslint-disable-line react-hooks/exhaustive-deps
  );
  // An arrow is an element of kind "edge" in the diagram's index (a Mermaid edge, or an SVG connector), whatever its key looks like.
  const isArrow = (k: string) => audienceIndex?.elements.get(k)?.kind === "edge";
  const effectiveFlows = useMemo(() => {
    const auto: Record<string, FlowStyle> = {};
    if (autoArrows) for (const k of newest) if (audienceIndex?.elements.get(k)?.kind === "edge") auto[k] = "dashed";
    return { ...auto, ...flows };
  }, [flows, autoArrows, audienceIndex, newest.join("\n")]); // eslint-disable-line react-hooks/exhaustive-deps
  // Nodes the presenter dragged, in diagram units. Session only; a layout flip moves everything, so it clears them.
  const [positions, setPositions] = useState<Record<string, { dx: number; dy: number }>>({});
  const positionsRef = useRef(positions);
  positionsRef.current = positions;
  const { blobs: assets, missing: missingAssets } = useAssetBlobs(presentation.name, meta.props);
  // Click-triggered effects the presenter has fired, remembered per step so that going back shows what was already done
  const [firedAt, setFiredAt] = useState<Record<number, string[]>>({});
  const fired = useMemo(() => firedAt[step] ?? [], [firedAt, step]);
  const state = useRef({ presentation, step, mode, layout, pen, highlights: effectiveHighlights, flows: effectiveFlows, positions, assets, fired: firedAt });
  state.current = { presentation, step, mode, layout, pen, highlights: effectiveHighlights, flows: effectiveFlows, positions, assets, fired: firedAt };
  useEffect(() => {
    channel.current?.send({ type: "positions", positions });
  }, [positions]);
  // The saved positions belong to one layout: they come back with it, and any other layout starts with nothing moved.
  const savedPositionsRef = useRef(meta.positions);
  savedPositionsRef.current = presentation.meta.positions;
  useEffect(() => {
    const saved = savedPositionsRef.current;
    setPositions(saved && saved.layout === layout ? saved.offsets : {});
  }, [layout]);
  // The presentation window is told whenever what is emphasised changes (by hand or by the step).
  useEffect(() => {
    channel.current?.send({ type: "highlight", keys: effectiveHighlights });
  }, [effectiveHighlights]);
  useEffect(() => {
    channel.current?.send({ type: "flows", flows: effectiveFlows });
  }, [effectiveFlows]);
  const changeFlow = (key: string, style: FlowStyle | null) => {
    const next = { ...flows };
    if (style) next[key] = style;
    else delete next[key];
    setFlows(next);
  };
  const highlightSet = useMemo(() => new Set(effectiveHighlights), [effectiveHighlights]);
  const [elementMenu, setElementMenu] = useState<{ key: string; x: number; y: number } | null>(null);
  const changeHighlights = (keys: string[]) => {
    setHighlights(keys);
  };
  const movedRef = useRef(false); // a drag that panned the view is not a click on an element
  const channel = useRef<PlaybackChannel | null>(null);
  const snapshot = useCallback(() => channel.current?.send({ type: "snapshot", ...state.current }), []);

  useEffect(() => {
    const ch = new PlaybackChannel();
    channel.current = ch;
    ch.listen((m) => {
      if (m.type === "hello") snapshot();
      else if (m.type === "nav") navRef.current(m.delta);
      else if (m.type === "zoom") setAudienceZoom(m.zoom);
      else if (m.type === "viewport") setAudienceView({ zoom: m.zoom, w: m.w, h: m.h, cx: m.cx, cy: m.cy });
    });
    snapshot(); // a presentation window that is already open picks up this presentation
    return () => {
      ch.close();
      channel.current = null;
    };
  }, [snapshot]);

  // Pre-flight: every element grouped and no group pointing at missing elements.
  const recon = useMemo(() => (index ? reconcile(meta, new Set(index.elements.keys())) : null), [meta, index]);
  const ready = recon?.playable ?? false;

  const go = useCallback(
    (to: number) => {
      const next = clampStep(to, meta);
      setStep(next);
      channel.current?.send({ type: "step", step: next });
    },
    [meta],
  );
  const stepRef = useRef(step);
  stepRef.current = step;
  // an arrow key pressed in the presentation window moves the step, as on this screen (only once the presentation is playable)
  const navRef = useRef<(d: 1 | -1) => void>(() => undefined);
  navRef.current = (d) => ready && go(stepRef.current + d);
  const next = () => go(stepRef.current + 1);
  const prev = () => go(stepRef.current - 1);

  useEffect(() => {
    if (!ready) return;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (/^(input|textarea|select)$/i.test(t.tagName) || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "ArrowRight" || e.key === " " || e.key === "PageDown") (e.preventDefault(), go(stepRef.current + 1));
      else if (e.key === "ArrowLeft" || e.key === "PageUp") (e.preventDefault(), go(stepRef.current - 1));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [ready, go]);

  const changeMode = (m: RevealMode) => {
    setMode(m);
    channel.current?.send({ type: "mode", mode: m });
  };

  const changePen = (p: PenSettings) => {
    setPen(p);
    channel.current?.send({ type: "pen", pen: p });
  };
  const windowOpenRef = useRef(false);
  const viewWRef = useRef(0);
  const penToolRef = useRef("hand");
  // The audience view here behaves like the presentation window: the wheel zooms it (it does not scroll) around the
  // pointer, and dragging pans it, with the pen tool on "hand". Both are sent to the presentation window, which
  // reports back what it shows. Shift + wheel keeps plain scrolling. Without a presentation window it scrolls as usual.
  useEffect(() => {
    const el = partialFrame.current;
    if (!el) return;
    const wheel = (e: WheelEvent) => {
      if (e.shiftKey || !windowOpenRef.current) return;
      e.preventDefault();
      const r = el.querySelector(".static-diagram svg")?.getBoundingClientRect();
      const at = r && r.width > 0 && r.height > 0 ? { fx: (e.clientX - r.left) / r.width, fy: (e.clientY - r.top) / r.height } : undefined;
      channel.current?.send({ type: "zoomBy", factor: Math.exp(-e.deltaY * 0.0025), at });
    };
    const down = (e: PointerEvent) => {
      movedRef.current = false;
      if (e.button !== 0 || penToolRef.current !== "hand") return;
      // Pressing on a node and dragging moves that node (E5-S13); pressing on empty space pans.
      const hit = document.elementFromPoint(e.clientX, e.clientY)?.closest("[data-dp-key]");
      const nodeKey = hit?.getAttribute("data-dp-key");
      const svg = el.querySelector(".static-diagram svg");
      if (canRepositionRef.current && nodeKey?.startsWith("n:") && svg) {
        el.setPointerCapture(e.pointerId);
        const k = svg.getBoundingClientRect().width / (svg as SVGSVGElement).viewBox.baseVal.width; // pixels per diagram unit
        const start = positionsRef.current[nodeKey] ?? { dx: 0, dy: 0 };
        const move = (m: PointerEvent) => {
          if (Math.hypot(m.clientX - e.clientX, m.clientY - e.clientY) <= 4 && !movedRef.current) return;
          movedRef.current = true;
          setPositions((p) => ({ ...p, [nodeKey]: { dx: start.dx + (m.clientX - e.clientX) / k, dy: start.dy + (m.clientY - e.clientY) / k } }));
        };
        const up = () => {
          el.removeEventListener("pointermove", move);
          el.removeEventListener("pointerup", up);
          el.removeEventListener("pointercancel", up);
        };
        el.addEventListener("pointermove", move);
        el.addEventListener("pointerup", up);
        el.addEventListener("pointercancel", up);
        return;
      }
      if (!windowOpenRef.current) return; // panning the presentation window needs it to be open
      el.setPointerCapture(e.pointerId);
      let x = e.clientX, y = e.clientY;
      const move = (m: PointerEvent) => {
        if (Math.hypot(m.clientX - e.clientX, m.clientY - e.clientY) > 4) movedRef.current = true;
        const k = el.clientWidth / (viewWRef.current || el.clientWidth); // frame pixels per presentation-window pixel
        channel.current?.send({ type: "panBy", dx: -(m.clientX - x) / k, dy: -(m.clientY - y) / k });
        x = m.clientX;
        y = m.clientY;
      };
      const up = () => {
        el.removeEventListener("pointermove", move);
        el.removeEventListener("pointerup", up);
        el.removeEventListener("pointercancel", up);
      };
      el.addEventListener("pointermove", move);
      el.addEventListener("pointerup", up);
      el.addEventListener("pointercancel", up);
    };
    el.addEventListener("wheel", wheel, { passive: false });
    el.addEventListener("pointerdown", down);
    const ro = new ResizeObserver(() => setFrameW(el.clientWidth));
    ro.observe(el);
    setFrameW(el.clientWidth);
    return () => {
      el.removeEventListener("wheel", wheel);
      el.removeEventListener("pointerdown", down);
      ro.disconnect();
    };
  }, []);
  // + - 0 zoom and reset the presentation window from here, so the pointer need not go there.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (/^(input|textarea|select)$/i.test(t.tagName) || e.metaKey || e.ctrlKey || e.altKey || document.querySelector(".modal-bg")) return;
      const action = e.key === "+" || e.key === "=" ? "in" : e.key === "-" || e.key === "_" ? "out" : e.key === "0" ? "reset" : null;
      if (action) channel.current?.send({ type: "view", action });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const clearDrawings = () => channel.current?.send({ type: "clearDrawings" });
  // P, E and H choose the pen, the eraser and the hand (Escape too), unless you are typing in a field.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (/^(input|textarea|select)$/i.test(t.tagName) || e.metaKey || e.ctrlKey || e.altKey) return;
      const tool = ({ p: "pen", e: "eraser", h: "hand", Escape: "hand" } as const)[e.key.length === 1 ? (e.key.toLowerCase() as "p") : (e.key as "Escape")];
      if (tool && !fullOpen && !document.querySelector(".modal-bg")) changePen({ ...state.current.pen, tool }); // not while a dialog is open
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // changePen only reads refs and stable setters
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fullOpen]);

  const changeLayout = (l: Layout) => {
    setLayout(l);
    channel.current?.send({ type: "layout", layout: l });
  };
  const written = writtenLayout(presentation.source);
  const cap = (l: string) => l[0].toUpperCase() + l.slice(1);

  // ---- presentation window ----
  const win = useRef<Window | null>(currentPresentationWindow()); // already open if it was started from the edit screen
  const [windowOpen, setWindowOpen] = useState(() => !!win.current);
  windowOpenRef.current = windowOpen;
  penToolRef.current = pen.tool;
  viewWRef.current = audienceView?.w ?? 0;
  // With the presentation window open and reporting, the audience view here is drawn at the same zoom and position.
  const matching = windowOpen && audienceView !== null && frameW > 0;
  const scale = matching ? audienceView.zoom * (frameW / audienceView.w) : 1;
  useLayoutEffect(() => {
    const frame = partialFrame.current;
    const svg = frame?.querySelector(".static-diagram svg");
    if (!matching || !frame || !svg || !audienceView) return;
    const r = svg.getBoundingClientRect(), f = frame.getBoundingClientRect();
    frame.scrollLeft = r.left - f.left + frame.scrollLeft + audienceView.cx * r.width - frame.clientWidth / 2;
    frame.scrollTop = r.top - f.top + frame.scrollTop + audienceView.cy * r.height - frame.clientHeight / 2;
  });
  const [everOpened, setEverOpened] = useState(() => !!win.current);
  useEffect(() => {
    const t = setInterval(() => {
      win.current = currentPresentationWindow() ?? (win.current && !win.current.closed ? win.current : null);
      const open = !!win.current && !win.current.closed;
      setWindowOpen(open);
      if (!open) setAudienceZoom(null);
    }, WINDOW_POLL_MS);
    return () => clearInterval(t);
  }, []);
  const openWindow = () => {
    win.current = openPresentationWindow(); // brings it to the front if it is already open, without reloading it
    setEverOpened(true);
    setWindowOpen(!!win.current);
  };
  // ---- ending the presentation ----
  const navigate = useNavigate();
  const [ending, setEnding] = useState(false);
  /** Closes the presentation window and goes back to the library. */
  const endPresentation = () => {
    channel.current?.send({ type: "end" }); // closes the window even if this page lost track of it (for example after a reload)
    closePresentationWindow();
    win.current = null;
    setEnding(false);
    setWindowOpen(false);
    setTimeout(() => navigate("/library"), 150); // let the message go out before this page's channel closes
  };
  // ---- saving the zoom ----
  const savedZoom = meta.zoom;
  /** Writes the zoom into the presentation's JSON (or removes it). Merges into the latest file on disk. */
  const persistMeta = async (change: (m: Meta) => Meta, what: string) => {
    setZoomError(null);
    const repo = useLibrary.getState().repo;
    if (!repo) return setZoomError("The library folder is not connected.");
    try {
      const { presentation: latest, lastModified } = await repo.get(presentation.name);
      await repo.save({ ...latest, meta: change(latest.meta) }, lastModified);
      setPresentation((p) => ({ ...p, meta: change(p.meta) }));
    } catch (e) {
      setZoomError(`Could not save the ${what}: ${e instanceof Error ? e.message : String(e)}`);
    }
  };
  const saveZoom = (zoom: number | undefined) => persistMeta((m) => setSavedZoom(m, zoom), "zoom");
  const savePositions = (p: Record<string, { dx: number; dy: number }> | undefined) =>
    persistMeta((m) => setSavedPositions(m, p ? { layout, offsets: p } : undefined), "positions");
  const savedHere = presentation.meta.positions?.layout === layout ? presentation.meta.positions.offsets : undefined;
  const sameAsSaved = (() => {
    const norm = (o: Record<string, { dx: number; dy: number }> | undefined) =>
      JSON.stringify(Object.keys(o ?? {}).sort().map((k) => [k, Math.round(o![k].dx * 10), Math.round(o![k].dy * 10)]));
    return norm(positions) === norm(savedHere);
  })();
  // a window that reloads later asks for a snapshot, which must carry the zoom just saved
  useEffect(() => snapshot(), [presentation, assets, snapshot]); // eslint-disable-line react-hooks/exhaustive-deps
  const percent = (z: number) => `${Math.round(z * 100)}%`;
  const canSaveZoom = windowOpen && audienceZoom !== null && roundZoom(audienceZoom) !== (savedZoom ?? 1);

  const sendToOtherDisplay = async () => {
    try {
      // Window Management API (Chromium). Asks for permission the first time.
      const details = await (window as unknown as { getScreenDetails(): Promise<{ screens: { left: number; top: number; width: number; height: number }[]; currentScreen: object }> }).getScreenDetails();
      const other = details.screens.find((s) => s !== details.currentScreen);
      if (other && win.current && !win.current.closed) {
        win.current.moveTo(other.left, other.top);
        win.current.resizeTo(other.width, other.height);
      }
    } catch {
      /* unsupported or denied: drag the window to the other monitor instead */
    }
  };

  const fxProblems = useMemo(() => (index ? effectProblems(meta, new Set(index.elements.keys())) : []), [meta, index]);
  const [fxReplay, setFxReplay] = useState<{ n: number; kind: "play" | "skip" }>({ n: 0, kind: "play" });
  const replayEffects = (kind: "play" | "skip") => {
    const next = { n: fxReplay.n + 1, kind };
    setFxReplay(next);
    channel.current?.send({ type: "fxReplay", ...next });
  };
  const fire = (id: string) => {
    if (fired.includes(id)) return;
    const next = { ...firedAt, [step]: [...fired, id] };
    setFiredAt(next);
    channel.current?.send({ type: "fired", fired: next });
  };
  const stepEffects = activeNow ? allEffects(activeNow) : [];
  const fxState = useEffectView(meta, step, assets, mode === "instant", fxReplay, fired);
  const visibleNow = useMemo(() => withoutHidden(visibleKeys(meta, step), fxState.hidden), [meta, step, fxState.hidden]);
  const states = groupStates(meta, step);
  const active = activeGroup(meta, step);

  return (
    <div className="control">
      <header className="ctl-head">
        <div className="ctl-zone ctl-id">
          <Link className="ctl-back" to="/library">← Library</Link>
          <div className="ctl-name">
            <h1 title={presentation.name}>{presentation.name}</h1>
            <Link className="ctl-edit" to={`/setup/${encodeURIComponent(presentation.name)}`} title="Back to editing this presentation">Edit</Link>
          </div>
        </div>

        <div className="ctl-zone ctl-settings" role="group" aria-label="Display settings">
          <label className="ctl-field">
            <span>Reveal style</span>
            <select className="ctl-select" value={mode} onChange={(e) => changeMode(e.target.value as RevealMode)}>
              <option value="animated">Animated</option>
              <option value="instant">Instant</option>
            </select>
          </label>
          {caps.flip && (
            <label className="ctl-field">
              <span>Layout</span>
              <select className="ctl-select" value={layout} onChange={(e) => changeLayout(e.target.value as Layout)}>
                <option value="written">As written ({cap(written)})</option>
                <option value="vertical">Vertical (top to bottom)</option>
                <option value="horizontal">Horizontal (left to right)</option>
              </select>
            </label>
          )}
        </div>

        <div className="ctl-zone ctl-window" role="group" aria-label="Presentation window">
          <span className={`ctl-status ${windowOpen ? "open" : everOpened ? "closed" : "none"}`} data-testid="window-status">
            <i className="ctl-dot" aria-hidden="true" />
            {windowOpen ? "Presentation window open" : everOpened ? "Presentation window closed" : "No presentation window"}
          </span>
          {windowOpen && (
            <button className="ctl-btn" onClick={() => void sendToOtherDisplay()} title="Move the presentation window to another monitor (needs permission)">
              <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <rect x="2" y="4" width="14" height="10" rx="1.5" />
                <path d="M6 18h6M9 14v4" />
                <path d="M15 17h7m0 0-3-3m3 3-3 3" />
              </svg>
              Send to other display
            </button>
          )}
          <button className="primary ctl-btn" disabled={!ready} onClick={openWindow}>
            {windowOpen ? "Focus presentation window" : everOpened ? "Reopen presentation window" : "Open presentation window"}
          </button>
        </div>

        <div className="ctl-zone ctl-end">
          <button className="danger ctl-btn" onClick={() => setEnding(true)} title="Close the presentation window and go back to the library">End presentation</button>
        </div>
      </header>

      {error && <div className="error" role="alert">{error}</div>}

      {(missingAssets.length > 0 || fxProblems.length > 0) && (
        <div className="fx-warning" role="status" data-testid="fx-warning">
          {missingAssets.length > 0 && <p>These images are not in the presentation's assets folder, so they are not shown: {missingAssets.join(", ")}.</p>}
          {fxProblems.map((p) => <p key={p.effectId}>An effect of "{meta.groups.find((g) => g.id === p.groupId)?.name}": {p.message}</p>)}
        </div>
      )}
      {recon && !ready && (
        <div className="blocked" role="alert" data-testid="blocked">
          <strong>This presentation can't be played yet.</strong>
          {meta.groups.length === 0 && <p>It has no groups. Create groups in the setup screen.</p>}
          {recon.ungrouped.length > 0 && (
            <p>Not in any group: {recon.ungrouped.map((k) => describeKey(k, index)).join(", ")}.</p>
          )}
          {recon.impacted.map((i) => (
            <p key={i.groupId}>
              {i.groupId === BASE_ID ? "The always-visible elements" : `Group "${meta.groups.find((g) => g.id === i.groupId)?.name}"`} {i.groupId === BASE_ID ? "include" : "has"} missing elements: {i.missing.map((k) => describeKey(k, index)).join(", ")}.
            </p>
          ))}
          <Link to={`/setup/${encodeURIComponent(presentation.name)}`}>Fix in the setup screen</Link>
        </div>
      )}

      <main>
        <section className="views" data-testid="views">
          <div className="view">
            <div className="view-head">
              <h2>Audience sees</h2>
              <button ref={expandButton} className="icon-btn" aria-label="Show full diagram" title="Show the full diagram" aria-haspopup="dialog" onClick={() => setFullOpen(true)}>
                <ExpandIcon />
              </button>
            </div>
            <div
              ref={partialFrame}
              className={`frame${matching ? " matching" : ""}`}
              data-testid="partial-view"
              onClick={(e) => {
                if (movedRef.current) return;
                const hit = document.elementFromPoint(e.clientX, e.clientY)?.closest("[data-dp-key]"); // not e.target: panning captures the pointer
                setElementMenu(hit ? { key: hit.getAttribute("data-dp-key")!, x: e.clientX, y: e.clientY } : null);
              }} tabIndex={0} role="region" aria-label="What the audience sees (scrollable)">
              {rendered && <StaticDiagram rendered={rendered[1]} visible={visibleNow} fx={fxState.view} mode={mode} natural={matching} scale={scale} highlighted={highlightSet} flows={effectiveFlows} offsets={positions} onIndex={setAudienceIndex} />}
              <GroupLabelLayer index={audienceIndex} group={active} color={active ? colorOf(active, step - 1) : "#2563eb"} />
            </div>
          </div>
        </section>

        {elementMenu && (
          <ElementMenu
            title={audienceIndex ? describeKey(elementMenu.key, audienceIndex) : elementMenu.key}
            at={elementMenu}
            isArrow={isArrow(elementMenu.key)}
            flow={flows[elementMenu.key] ?? null}
            onFlow={(style) => changeFlow(elementMenu.key, style)}
            highlighted={highlights.includes(elementMenu.key)}
            count={highlights.length}
            onToggle={() =>
              changeHighlights(highlights.includes(elementMenu.key) ? highlights.filter((k) => k !== elementMenu.key) : [...highlights, elementMenu.key])
            }
            onClearAll={() => changeHighlights([])}
            onClose={() => setElementMenu(null)}
          />
        )}

        {/* Always rendered, only hidden, so the pre-flight check can read every element of the diagram. */}
        <FullDiagramOverlay open={fullOpen} onClose={closeFull}>
          <div className="frame" data-testid="full-view" tabIndex={0} role="region" aria-label="Full diagram (scrollable)">
            {rendered && <StaticDiagram rendered={rendered[0]} visible={null} mode="instant" onIndex={setIndex} />}
          </div>
        </FullDiagramOverlay>

        <aside>
          <NarrationWindow step={step} active={active} />

          <h2>Sequence</h2>
          <ol className="steps" data-testid="steps">
            {meta.groups.map((g, i) => (
              <li key={g.id} className={states[i]} style={{ borderLeftColor: colorOf(g, i) }} data-state={states[i]}>
                {displayName(g, i)}
              </li>
            ))}
          </ol>

          {meta.references.length > 0 && (
            <>
              <h2>References</h2>
              <ul className="refs">
                {meta.references.map((r) => (
                  <li key={r.id}><a href={r.url} target="_blank" rel="noopener noreferrer">{r.label}</a></li>
                ))}
              </ul>
            </>
          )}
          <PenControls pen={pen} onChange={changePen} onClear={clearDrawings} />

          <h2>Emphasis</h2>
          <div className="auto-emphasis" role="group" aria-label="Automatic emphasis">
            <label className="check" title="Highlight the elements of the newest group with a shadow; the previous group's are removed when the next one appears">
              <input type="checkbox" checked={autoHighlight} onChange={(e) => setAutoHighlight(e.target.checked)} />
              Auto highlight
            </label>
            <label className="check" title="Animate the arrows of the newest group (running dashes); the previous group's stop when the next one appears">
              <input type="checkbox" checked={autoArrows} onChange={(e) => setAutoArrows(e.target.checked)} />
              Arrow animation
            </label>
          </div>

          {Object.keys(flows).length > 0 && (
            <>
              <h2>Animated arrows ({Object.keys(flows).length})</h2>
              <ul className="highlight-list" data-testid="flow-list">
                {Object.entries(flows).map(([k, style]) => {
                  const name = audienceIndex ? describeKey(k, audienceIndex) : k;
                  return (
                    <li key={k}>
                      <span>{name} ({style})</span>
                      <button className="small" aria-label={`Stop animating ${name}`} title="Stop this animation" onClick={() => changeFlow(k, null)}>×</button>
                    </li>
                  );
                })}
              </ul>
            </>
          )}

          {(Object.keys(positions).length > 0 || savedHere) && (
            <>
              <h2>Moved elements ({Object.keys(positions).length})</h2>
              <div className="zoom-save">
                <button onClick={() => setPositions({})} disabled={Object.keys(positions).length === 0}>Reset positions</button>
                <button className="primary small" disabled={sameAsSaved} onClick={() => void savePositions(positions)} title="Save these positions with the presentation">Save positions</button>
                {savedHere && (
                  <button className="small" onClick={() => void savePositions(undefined)} title="Remove the saved positions from the file">Clear saved positions</button>
                )}
              </div>
              <p className="hint" data-testid="saved-positions">{savedHere ? "Saved positions are applied when this layout opens." : "Not saved: positions last for this session."}</p>
            </>
          )}

          {highlights.length > 0 && (
            <>
              <h2>Highlighted ({highlights.length})</h2>
              <ul className="highlight-list" data-testid="highlight-list">
                {highlights.map((k) => {
                  const name = audienceIndex ? describeKey(k, audienceIndex) : k;
                  return (
                    <li key={k}>
                      <span>{name}</span>
                      <button className="small" aria-label={`Remove highlight from ${name}`} title="Remove this highlight" onClick={() => changeHighlights(highlights.filter((x) => x !== k))}>×</button>
                    </li>
                  );
                })}
              </ul>
              <button className="small" onClick={() => changeHighlights([])}>Remove all highlights</button>
            </>
          )}

          <h2>Audience view</h2>
          <div className="view-buttons" role="group" aria-label="Audience view">
            <button disabled={!windowOpen} onClick={() => channel.current?.send({ type: "view", action: "out" })} aria-label="Zoom out">−</button>
            <span className="zoom-readout" data-testid="zoom-readout" aria-live="polite" title="The presentation window's zoom">
              {windowOpen && audienceZoom !== null ? percent(audienceZoom) : "—"}
            </span>
            <button disabled={!windowOpen} onClick={() => channel.current?.send({ type: "view", action: "in" })} aria-label="Zoom in">+</button>
            <button disabled={!windowOpen} onClick={() => channel.current?.send({ type: "view", action: "reset" })} title={savedZoom !== undefined ? `Back to the saved zoom (${percent(savedZoom)}), centered` : "Back to 100%, centered"}>Reset view</button>
          </div>
          <div className="zoom-save">
            <button
              className="primary small"
              disabled={!canSaveZoom}
              onClick={() => void saveZoom(audienceZoom!)}
              title={windowOpen ? (canSaveZoom ? `Save ${percent(audienceZoom!)} as this presentation's zoom` : "The window is already at the saved zoom") : "Open the presentation window first"}
            >
              Save zoom
            </button>
            <span className="saved-zoom" data-testid="saved-zoom">
              {savedZoom !== undefined ? `Saved zoom: ${percent(savedZoom)}` : "No saved zoom (opens at 100%)"}
            </span>
            {savedZoom !== undefined && (
              <button className="small" aria-label="Clear saved zoom" title="Remove the saved zoom: the window opens at 100% again" onClick={() => void saveZoom(undefined)}>Clear</button>
            )}
          </div>
          {zoomError && <p className="msg-error" role="alert">{zoomError}</p>}
          <p className="hint">
            To keep the address bar out of a recording, press <strong>Go fullscreen</strong> at the top of the presentation window (or <kbd>F</kbd> in it) and wait a few seconds for Chrome's "Press Esc" notice to disappear. In the presentation window: drag to pan, <kbd>Ctrl</kbd>/<kbd>⌘</kbd> + scroll or <kbd>+</kbd> <kbd>−</kbd> to zoom, <kbd>0</kbd> to go back to the saved zoom (100% if none), <kbd>F</kbd> or double-click for fullscreen.
          </p>
        </aside>
      </main>

      {ending && (
        <Modal title="End the presentation?" onClose={() => setEnding(false)}>
          <p>This closes the presentation window, including anything you drew on it, and takes you back to the library.</p>
          <div className="buttons">
            <button onClick={() => setEnding(false)}>Keep presenting</button>
            <button className="danger" onClick={endPresentation}>End presentation</button>
          </div>
        </Modal>
      )}

      {stepEffects.length > 0 && (
        <div className="fx-strip" data-testid="fx-strip">
          <span>Effects at this step: {stepEffects.filter((e) => e.trigger !== "click").map((e) => `${EFFECT_WORDS[e.type]} ${targetName(e.target, meta, audienceIndex)}`).join(", ") || "none that start by themselves"}.</span>
          {stepEffects.filter((e) => e.trigger === "click").map((e) => (
            <button key={e.id} className="small primary" disabled={fired.includes(e.id)} onClick={() => fire(e.id)} data-testid="fx-fire" title="Waits for your click">
              {fired.includes(e.id) ? "✓" : "▶"} {EFFECT_WORDS[e.type]} {targetName(e.target, meta, audienceIndex)}
            </button>
          ))}
          <button className="small" onClick={() => replayEffects("play")} data-testid="fx-replay">Replay effects</button>
          <button className="small" onClick={() => replayEffects("skip")} data-testid="fx-skip" title="Finish any effect that is still running">Skip animation</button>
        </div>
      )}
      <footer>
        <button disabled={!ready || step === 0} onClick={prev}>◀ Previous</button>
        <span data-testid="step-label">{step === 0 ? "Not started" : `Step ${step} of ${meta.groups.length}`}</span>
        <button className="primary" disabled={!ready || step >= meta.groups.length} onClick={next}>Next ▶</button>
      </footer>
    </div>
  );
}


const EFFECT_WORDS = { type: "type out", pop: "pop up", show: "fade in", hide: "fade out" } as const;

/** A readable name for what an effect acts on: a prop's text or file, or the diagram element's label. */
function targetName(target: string, meta: Meta, index: DiagramIndex | null): string {
  if (isElementTarget(target)) return index ? describeKey(target, index) : target;
  const p = meta.props?.find((x) => x.id === target);
  return p ? (p.kind === "text" ? `"${p.text.split("\n")[0].slice(0, 24)}"` : p.asset) : target;
}
