import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ThemeToggle } from "./ThemeToggle";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import type { DiagramIndex } from "../diagram/elements";
import type { RevealMode } from "../diagram/apply";
import { writtenLayout, type Layout } from "../diagram/direction";
import { DEFAULT_PEN, type PenSettings } from "../model/drawing";
import { PenControls } from "./PenControls";
import { activeGroup, groupStates } from "../model/playback";
import { displayName, roundZoom, setSavedPositions, setSavedState, setSavedZoom, sourceKind, type Meta, type PresenterState, type Presentation } from "../model/presentation";
import { BASE_ID, reconcile } from "../model/reconcile";
import { visibleKeys } from "../model/reveal";
import { allEffects, allElements, allProps } from "../model/tree";
import { FxStrip } from "./FxStrip";
import { SlideStrip } from "./SlideStrip";
import { describeNext } from "./describe";
import { useObjectUrls } from "./useObjectUrls";
import { useAssetBlobs } from "./useAssetBlobs";
import { usePages } from "./usePages";
import { FlowStrip } from "./FlowStrip";
import { countsOf, effectiveAt, thumbnailAt } from "./useFlow";
import { runAt, stageRuns } from "../model/flowMap";
import { FlowMapOverlay } from "./FlowMapOverlay";
import { StageThumb } from "./StageThumb";
import { MAX_THUMB_SIZE, MIN_THUMB_SIZE } from "../model/presentation";
import { hostCursor, identity } from "../model/flow";
import { describeProblem, flowProblems } from "../model/flow";
import type { PageSnapshot, ThumbState } from "../sync/channel";
import { useEffectView } from "./useEffectView";
import { effectProblems, isPinned, withReveals, withoutHidden } from "../model/effects";
import { useLibrary } from "../storage/library";
import { useScope, useSlideOrder } from "./useScope";
import { PlaybackChannel } from "../sync/channel";
import { colorOf } from "./colors";
import { describeKey } from "./describe";
import { propKindWord, propName } from "./propText";
import type { FlowStyle } from "../sync/channel";
import { ElementMenu } from "./ElementMenu";
import { StaticDiagram } from "./StaticDiagram";
import { PinnedProps } from "./PinnedProps";
import { ExpandIcon, FullDiagramOverlay } from "./FullDiagramOverlay";
import { useRendered } from "./useRendered";
import { DEFAULT_CAPABILITIES } from "../diagram/sources";
import { NarrationWindow } from "./NarrationWindow";
import { GroupLabelLayer } from "./GroupLabelLayer";
import { Modal } from "./Modal";
import { SlideThemes, themeLookup } from "./SlideThemes";
import { usePresentationStyle, useStyles } from "./useStyles";
import { themeOfSlide } from "../model/style/library";
import { groupColorMap } from "../model/style/groupColors";
import type { Theme } from "../model/style/theme";
import { closePresentationWindow, currentPresentationWindow, openPresentationWindow } from "./presentationWindow";

const WINDOW_POLL_MS = 500;

export function ControlPage() {
  const name = decodeURIComponent(useParams().name ?? "");
  const scope = useScope();
  const phase = useLibrary((l) => l.phase);
  const [presentation, setPresentation] = useState<Presentation | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    if (useLibrary.getState().phase === "loading") void useLibrary.getState().init();
  }, []);
  useEffect(() => {
    const repo = useLibrary.getState().repo;
    if (phase !== "ready" || !repo) return;
    setLoadError(null);
    repo.get(name).then(
      (l) => setPresentation(l.presentation),
      (e) => setLoadError(e instanceof Error ? e.message : String(e)),
    );
  }, [phase, name]);

  if (phase !== "ready") {
    return <div className="page"><div className="notice">The library folder is not connected. <Link to={scope.home}>Go to the library</Link> to choose or reconnect it.</div></div>;
  }
  if (loadError) return <div className="page"><div className="error" role="alert">{loadError}</div><Link to={scope.home}>Back to library</Link></div>;
  if (!presentation) return <div className="page">Loading…</div>;
  return <Control key={presentation.name} presentation={presentation} />;
}

function Control({ presentation: loaded }: { presentation: Presentation }) {
  const scope = useScope();
  const slideOrder = useSlideOrder(scope, loaded.name);
  const [host, setHost] = useState(loaded); // the saved zoom changes it while presenting
  // A flow (Phase 41): `pos` is a flat position across the host's groups and its pages. `presentation`, `meta` and `step` below are
  // those of what is on stage now (the host, or a page), so everything that follows works on one diagram as it always did.
  const [pos, setPos] = useState(0);
  const [reloadPages, setReloadPages] = useState(0);
  const { pages, loading: pagesLoading } = usePages(host.meta, true, reloadPages);
  const pagesObj = useMemo(() => Object.fromEntries([...pages].filter(([, p]) => p) as [string, PageSnapshot][]), [pages]);
  const flowIssues = useMemo(() => flowProblems(host.meta, host.name, new Map([...pages].map(([n, p]) => [n, p?.presentation.meta]))), [host.meta, host.name, pages]);
  const { blobs: hostAssets } = useAssetBlobs(host.name, host.meta.props);
  const eff = useMemo(() => effectiveAt(host, hostAssets, pagesObj, pos), [host, hostAssets, pagesObj, pos]);
  const presentation = eff.presentation;
  const { meta } = presentation;
  const step = eff.step;
  const stageId = identity(eff.stage);
  /** What the presentation window shows, so the audience view here can match it. */
  const [audienceView, setAudienceView] = useState<{ zoom: number; w: number; h: number; cx: number; cy: number } | null>(null);
  const partialFrame = useRef<HTMLDivElement>(null);
  const [frameW, setFrameW] = useState(0);
  const [frameH, setFrameH] = useState(0);
  const [audienceZoom, setAudienceZoom] = useState<number | null>(null); // what the presentation window is zoomed to now
  const [zoomError, setZoomError] = useState<string | null>(null);
  const [mode, setMode] = useState<RevealMode>(loaded.meta.defaultRevealMode);
  const [layout, setLayout] = useState<Layout>(loaded.meta.state?.layout ?? "written");
  const [pen, setPen] = useState<PenSettings>(() => ({ ...DEFAULT_PEN, ...(loaded.meta.state?.pen ?? {}) }));
  const [fullOpen, setFullOpen] = useState(false);
  const expandButton = useRef<HTMLButtonElement>(null);
  const closeFull = () => {
    setFullOpen(false);
    expandButton.current?.focus(); // back to the icon that opened it
  };
  const [index, setIndex] = useState<DiagramIndex | null>(null);
  const [audienceIndex, setAudienceIndex] = useState<DiagramIndex | null>(null);
  // The diagram style (Phase 50.7): each slide's own, or the presentation's. Waiting until both are read draws the slide once, in its style.
  const styleLib = useStyles();
  const presStyle = usePresentationStyle(scope.section, scope.presentation);
  const stylesReady = styleLib.ready && presStyle.ready;
  const slideStyles = useMemo(() => {
    const names: Record<string, string> = {};
    const themes: Record<string, Theme> = {};
    for (const p of [host, ...Object.values(pagesObj).map((x) => x.presentation)]) {
      const r = themeOfSlide(p.meta.style, presStyle.style, styleLib.files);
      if (r) { names[p.name.toLowerCase()] = r.name; themes[r.name] = r.theme; }
    }
    return { names, themes };
  }, [host, pagesObj, presStyle.style, styleLib.files]);
  const themeFor = useMemo(() => themeLookup(slideStyles.names, slideStyles.themes), [slideStyles]);
  const stageTheme = themeFor(presentation.name);
  const { rendered, error } = useRendered(stylesReady ? presentation.source : null, 2, layout, sourceKind(presentation.meta), presentation.meta.props, stageTheme, groupColorMap(presentation.meta));
  const caps = rendered?.[0].capabilities ?? DEFAULT_CAPABILITIES; // what this kind of diagram supports
  const canRepositionRef = useRef(caps.reposition);
  canRepositionRef.current = caps.reposition;

  // Everything the presentation window needs, kept in a ref so message handlers always see the latest.
  const [highlights, setHighlights] = useState<string[]>([]); // elements with a shadow; lasts for this session of the screen
  const [flows, setFlows] = useState<Record<string, FlowStyle>>({}); // animated arrows, by element key
  // Auto emphasis: with the switches on, the newest group's elements are highlighted and its arrows animated (dashed). They
  // follow the step, so the earlier group's are gone as soon as the next group appears. Hand-made ones are kept as they are.
  const [autoHighlight, setAutoHighlight] = useState(loaded.meta.state?.autoHighlight ?? false);
  const [autoArrows, setAutoArrows] = useState(loaded.meta.state?.autoArrows ?? false);
  // a prop's reveal style is shown in the strip as the effect it stands for
  const revealed = useMemo(() => withReveals(meta), [meta]);
  const activeNow = activeGroup(meta, step);
  const activeRevealed = activeGroup(revealed, step);
  const newest = activeNow ? allElements(activeNow) : [];
  // The newest group's props count as well (a slide made from a template has props only): a prop is marked `prop:<id>`, and a
  // line or arrow drawn as a prop is animated like an arrow of the diagram.
  const newestProps = activeNow ? allProps(activeNow) : [];
  const effectiveHighlights = useMemo(
    () => [...new Set([...highlights, ...(autoHighlight ? [...newest, ...newestProps.map((id) => `prop:${id}`)] : [])])],
    [highlights, autoHighlight, newest.join("\n"), newestProps.join("\n")], // eslint-disable-line react-hooks/exhaustive-deps
  );
  // An arrow is an element of kind "edge" in the diagram's index (a Mermaid edge, or an SVG connector), whatever its key looks like.
  const isArrow = (k: string) => audienceIndex?.elements.get(k)?.kind === "edge";
  const effectiveFlows = useMemo(() => {
    const auto: Record<string, FlowStyle> = {};
    if (autoArrows) for (const k of newest) if (audienceIndex?.elements.get(k)?.kind === "edge") auto[k] = "dashed";
    if (autoArrows) for (const id of newestProps) if (meta.props?.find((p) => p.id === id)?.kind === "drawing") auto[`prop:${id}`] = "dashed";
    return { ...auto, ...flows };
  }, [flows, autoArrows, audienceIndex, newest.join("\n"), newestProps.join("\n"), meta.props]); // eslint-disable-line react-hooks/exhaustive-deps
  // Nodes the presenter dragged, in diagram units. Session only; a layout flip moves everything, so it clears them.
  const [positions, setPositions] = useState<Record<string, { dx: number; dy: number }>>({});
  // Highlights, animated arrows and moved nodes belong to one page's elements, so they start afresh on another stage
  useEffect(() => {
    setHighlights([]);
    setFlows({});
    setPositions({});
  }, [stageId]);
  const positionsRef = useRef(positions);
  positionsRef.current = positions;
  const { blobs: assets, missing: missingAssets } = useAssetBlobs(presentation.name, meta.props);
  const thumbs = useObjectUrls(assets);
  // Click-triggered effects the presenter has fired, remembered per step so that going back shows what was already done
  const [firedAt, setFiredAt] = useState<Record<number, string[]>>({});
  const fired = useMemo(() => firedAt[pos] ?? [], [firedAt, pos]);
  // Group 0 (always-visible elements and pinned props) can be switched off for now, during the presentation only; it is not saved.
  const [group0Hidden, setGroup0Hidden] = useState(false);
  // The sequence list is collapsed by default (the narration says where you are); the choice is remembered.
  const [sequenceOpen, setSequenceOpen] = useState(() => {
    try { return localStorage.getItem("dp-sequence-open") === "1"; } catch { return false; }
  });
  // The narration window can be hidden, for example when presenting to someone who can see this screen; remembered between sessions.
  const [narrationHidden, setNarrationHidden] = useState(() => {
    try { return localStorage.getItem("dp-narration-hidden") === "1"; } catch { return false; }
  });
  const changeNarrationHidden = (hidden: boolean) => {
    setNarrationHidden(hidden);
    try { if (hidden) localStorage.setItem("dp-narration-hidden", "1"); else localStorage.removeItem("dp-narration-hidden"); } catch { /* storage unavailable: it just is not remembered */ }
  };
  // The previous page as a thumbnail (Phase 42): its place and size come from the page group; the presenter can resize it and bring it up.
  const thumbInfo = useMemo(() => thumbnailAt(host, hostAssets, pagesObj, pos), [host, hostAssets, pagesObj, pos]);
  const thumbGroup = thumbInfo?.groupId ?? null;
  const [thumbSize, setThumbSize] = useState<{ groupId: string; size: number } | null>(null);
  const [thumbOpen, setThumbOpen] = useState(false);
  useEffect(() => setThumbOpen(false), [thumbGroup]); // a new page starts with its thumbnail down
  // The flow map (Phase 43.5): the presentation window shows every stage of the flow side by side. Held here, like everything else.
  const [mapOpen, setMapOpen] = useState(false);
  const mapRef = useRef(mapOpen);
  mapRef.current = mapOpen;
  const mapToggleRef = useRef<() => void>(() => undefined);
  // The glow (Phase 43.6) is off until the presenter switches it on, and remembered. It loads a 3D library in the presentation window.
  const [glowOn, setGlowOn] = useState(() => {
    const saved = loaded.meta.state?.glow;
    if (saved !== undefined) return saved;
    try { return localStorage.getItem("dp-flow-glow") === "1"; } catch { return false; }
  });
  const changeGlow = (on: boolean) => {
    setGlowOn(on);
    try { if (on) localStorage.setItem("dp-flow-glow", "1"); else localStorage.removeItem("dp-flow-glow"); } catch { /* not remembered */ }
  };
  useEffect(() => {
    channel.current?.send({ type: "glow", on: glowOn });
  }, [glowOn]);
  useEffect(() => {
    channel.current?.send({ type: "map", open: mapOpen });
  }, [mapOpen]);
  // The presenter's copy of the map, and the page the presenter highlighted on it (shown on both screens).
  const [mapShown, setMapShown] = useState(false);
  const viewsRef = useRef<HTMLElement>(null);
  const [mapBox, setMapBox] = useState({ w: 800, h: 500 });
  useLayoutEffect(() => {
    const el = viewsRef.current;
    if (!el || !mapShown) return;
    const measure = () => setMapBox({ w: Math.max(200, el.clientWidth), h: Math.max(150, el.clientHeight) });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [mapShown]);
  const [mapHi, setMapHi] = useState<number | null>(null);
  const [mapMenu, setMapMenu] = useState<{ run: number; x: number; y: number } | null>(null);
  useEffect(() => { if (mapOpen) setMapShown(true); else setMapMenu(null); }, [mapOpen]);
  useEffect(() => { channel.current?.send({ type: "mapHi", run: mapHi }); }, [mapHi]);
  const [mapScales, setMapScales] = useState<Record<number, number>>({});
  const mapScaleList = useMemo(() => {
    const n = Math.max(-1, ...Object.keys(mapScales).map(Number)) + 1;
    return Array.from({ length: n }, (_, i) => mapScales[i] ?? 1);
  }, [mapScales]);
  const scalesKey = mapScaleList.join(",");
  useEffect(() => { channel.current?.send({ type: "mapScales", scales: mapScaleList }); }, [scalesKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const thumb: ThumbState | undefined = thumbInfo ? { size: thumbSize?.groupId === thumbInfo.groupId ? thumbSize.size : thumbInfo.size, open: thumbOpen } : undefined;
  const thumbKey = thumb ? `${thumb.size}:${thumb.open}` : "";
  // The depth view (Phase 45): the presentation window draws the diagram as 3D layers. Off until chosen, and remembered.
  const [depthOn, setDepthOn] = useState(() => {
    const saved = loaded.meta.state?.depth;
    if (saved !== undefined) return saved;
    try { return localStorage.getItem("dp-depth") === "1"; } catch { return false; }
  });
  const changeDepth = (on: boolean) => {
    setDepthOn(on);
    try { if (on) localStorage.setItem("dp-depth", "1"); else localStorage.removeItem("dp-depth"); } catch { /* not remembered */ }
  };
  useEffect(() => {
    channel.current?.send({ type: "depth", on: depthOn });
  }, [depthOn]);
  const [packetsOn, setPacketsOn] = useState(() => {
    const saved = loaded.meta.state?.packets;
    if (saved !== undefined) return saved;
    try { return localStorage.getItem("dp-packets") === "1"; } catch { return false; }
  });
  const changePackets = (on: boolean) => {
    setPacketsOn(on);
    try { if (on) localStorage.setItem("dp-packets", "1"); else localStorage.removeItem("dp-packets"); } catch { /* not remembered */ }
  };
  useEffect(() => {
    channel.current?.send({ type: "packets", on: packetsOn });
  }, [packetsOn]);
  const [footnotes, setFootnotes] = useState(() => {
    const saved = loaded.meta.state?.footnotes;
    if (saved !== undefined) return saved;
    try { return localStorage.getItem("dp-no-footnotes") !== "1"; } catch { return true; }
  });
  const changeFootnotes = (on: boolean) => {
    setFootnotes(on);
    try { if (on) localStorage.removeItem("dp-no-footnotes"); else localStorage.setItem("dp-no-footnotes", "1"); } catch { /* not remembered */ }
  };
  useEffect(() => {
    channel.current?.send({ type: "footnotes", on: footnotes });
  }, [footnotes]);
  const [transparent, setTransparent] = useState(() => {
    const saved = loaded.meta.state?.transparent;
    if (saved !== undefined) return saved;
    try { return localStorage.getItem("dp-transparent") === "1"; } catch { return false; }
  });
  const changeTransparent = (on: boolean) => {
    setTransparent(on);
    try { if (on) localStorage.setItem("dp-transparent", "1"); else localStorage.removeItem("dp-transparent"); } catch { /* not remembered */ }
  };
  useEffect(() => {
    channel.current?.send({ type: "transparent", on: transparent });
  }, [transparent]);
  const arrivedBack = useRef(/[?&]end=1\b/.test(window.location.hash)); // reached with Previous: the slide opens with a cut, not a morph
  // Slide transitions (Phase 65): on unless the presenter switches them off, and remembered. A slide that asks for a morph then opens with a cut.
  const [noTransitions, setNoTransitions] = useState(() => {
    if (loaded.meta.state?.transitions !== undefined) return !loaded.meta.state.transitions;
    try { return localStorage.getItem("dp-no-transitions") === "1"; } catch { return false; }
  });
  const changeTransitions = (off: boolean) => {
    setNoTransitions(off);
    try { if (off) localStorage.setItem("dp-no-transitions", "1"); else localStorage.removeItem("dp-no-transitions"); } catch { /* not remembered */ }
  };
  useEffect(() => {
    channel.current?.send({ type: "noTransitions", off: noTransitions });
  }, [noTransitions]);
  const state = useRef({ presentation: host, step: pos, mode, layout, pen, highlights: effectiveHighlights, flows: effectiveFlows, positions, assets: hostAssets, fired: firedAt, group0Hidden, pages: pagesObj, thumb, map: mapOpen, mapHi: mapHi ?? undefined, mapScales: mapScaleList, glow: glowOn, depth: depthOn, packets: packetsOn, transparent, footnotes, noTransitions: noTransitions || arrivedBack.current, styleNames: slideStyles.names, themes: slideStyles.themes });
  state.current = { presentation: host, step: pos, mode, layout, pen, highlights: effectiveHighlights, flows: effectiveFlows, positions, assets: hostAssets, fired: firedAt, group0Hidden, pages: pagesObj, thumb, map: mapOpen, mapHi: mapHi ?? undefined, mapScales: mapScaleList, glow: glowOn, depth: depthOn, packets: packetsOn, transparent, footnotes, noTransitions: noTransitions || arrivedBack.current, styleNames: slideStyles.names, themes: slideStyles.themes };
  useEffect(() => {
    if (thumb) channel.current?.send({ type: "thumb", thumb });
  }, [thumbKey]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    channel.current?.send({ type: "group0", hidden: group0Hidden });
  }, [group0Hidden]);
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
  // Props ignore the mouse (they are drawn in a layer with pointer events off), so a click is matched to a shown prop by where it fell:
  // the smallest one under the pointer, leaving out one that covers the whole slide (a background picture).
  const propAt = (x: number, y: number): string | null => {
    const svg = document.querySelector('[data-testid="partial-view"] .static-diagram svg')?.getBoundingClientRect();
    let best: { id: string; area: number } | null = null;
    for (const g of document.querySelectorAll<SVGGElement>('[data-testid="partial-view"] [data-dp-props] [data-prop-id]')) {
      if (Number(g.style.opacity || 1) < 0.5) continue; // not shown yet
      const r = g.getBoundingClientRect();
      if (r.width === 0 || x < r.left || x > r.right || y < r.top || y > r.bottom) continue;
      const area = r.width * r.height;
      if (svg && area > svg.width * svg.height * 0.9) continue;
      if (!best || area < best.area) best = { id: g.getAttribute("data-prop-id")!, area };
    }
    return best ? `prop:${best.id}` : null;
  };
  const propOf = (key: string) => (key.startsWith("prop:") ? meta.props?.find((p) => p.id === key.slice(5)) : undefined);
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
      else if (m.type === "thumbOpen") setThumbOpen(m.open);
      else if (m.type === "mapToggle") mapToggleRef.current();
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
  // a page's own diagram is not checked until it is on stage; the host's is checked while the host is
  const ready = (eff.stage.kind === "page" || (recon?.playable ?? false)) && !pagesLoading && flowIssues.length === 0;

  // the map needs a flow (more than one stage) that can be played
  const flowRuns = useMemo(() => stageRuns(host.meta, countsOf(pagesObj)), [host.meta, pagesObj]);
  const flowRunsRef = useRef(flowRuns);
  flowRunsRef.current = flowRuns;
  const canMap = flowRuns.length > 1 && ready;
  mapToggleRef.current = () => canMap && setMapOpen((o) => !o);
  useEffect(() => {
    if (flowRuns.length < 2) setMapOpen(false); // not on `ready`: that dips while the host diagram is re-drawn on the way back from a page
  }, [flowRuns.length]);

  const go = useCallback(
    (to: number) => {
      const next = Math.max(0, Math.min(totalRef.current, Math.trunc(to) || 0));
      setPos(next);
      channel.current?.send({ type: "step", step: next });
    },
    [],
  );
  const totalRef = useRef(eff.total);
  totalRef.current = eff.total;
  const stepRef = useRef(pos);
  stepRef.current = pos;
  // an arrow key pressed in the presentation window moves the step, as on this screen (only once the presentation is playable)
  const navRef = useRef<(d: 1 | -1) => void>(() => undefined);
  // The page with focus is the stage the flow is in. The presenter changes it by clicking a page on the map, or with [ and ]; Next and Previous
  // then step inside it. A page remembers where it was left, so coming back to it carries on from there.
  const lastInRun = useRef(new Map<number, number>());
  const focusRun = useRef<(r: number) => void>(() => undefined);
  focusRun.current = (r) => {
    const target = flowRuns[Math.max(0, Math.min(flowRuns.length - 1, r))];
    if (!target) return; // not gated on `ready`: it dips while the host diagram is re-drawn on the way back from a page
    go(lastInRun.current.get(target.index) ?? target.from);
  };
  if (flowRuns.length > 0) lastInRun.current.set(runAt(flowRuns, pos), pos);
  // Past the last step the next slide of the presentation opens, and before the first step the previous slide opens at its end (`?end=1`).
  const slideNav = useNavigate();
  const [search] = useSearchParams();
  const crossRef = useRef({ next: slideOrder?.next, prev: slideOrder?.prev, control: scope.control });
  crossRef.current = { next: slideOrder?.next, prev: slideOrder?.prev, control: scope.control };
  const stepBy = useCallback((d: 1 | -1) => {
    const to = stepRef.current + d;
    const c = crossRef.current;
    if (to > totalRef.current && c.next) slideNav(c.control(c.next));
    else if (to < 0 && c.prev) slideNav(`${c.control(c.prev)}?end=1`);
    else go(to);
  }, [go, slideNav]);
  navRef.current = (d) => ready && stepBy(d);
  const next = () => stepBy(1);
  const prev = () => stepBy(-1);
  const arrivedAtEnd = useRef(false);
  useEffect(() => {
    if (!ready || arrivedAtEnd.current || search.get("end") !== "1") return;
    arrivedAtEnd.current = true;
    go(totalRef.current);
  }, [ready, search, go]);

  useEffect(() => {
    if (!ready) return;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (/^(input|textarea|select)$/i.test(t.tagName) || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "ArrowRight" || e.key === " " || e.key === "PageDown") (e.preventDefault(), stepBy(1));
      else if (e.key === "ArrowLeft" || e.key === "PageUp") (e.preventDefault(), stepBy(-1));
      else if (e.key === "m" || e.key === "M") mapToggleRef.current();
      else if (e.key === "]") focusRun.current(runAt(flowRunsRef.current, stepRef.current) + 1);
      else if (e.key === "[") focusRun.current(runAt(flowRunsRef.current, stepRef.current) - 1);
      else if (e.key === "Escape" && mapRef.current) setMapOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [ready, go, stepBy]);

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
    const ro = new ResizeObserver(() => { setFrameW(el.clientWidth); setFrameH(el.clientHeight); });
    ro.observe(el);
    setFrameW(el.clientWidth);
    setFrameH(el.clientHeight);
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
    setTimeout(() => navigate(scope.home), 150); // let the message go out before this page's channel closes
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
      if (presentation.name === host.name) setHost((p) => ({ ...p, meta: change(p.meta) }));
      else setReloadPages((n) => n + 1); // a page's zoom: read the pages again
    } catch (e) {
      setZoomError(`Could not save the ${what}: ${e instanceof Error ? e.message : String(e)}`);
    }
  };
  // ---- saving the state (Phase 67): the zoom and the control screen's other settings, so the next presentation starts the same way ----
  const currentState: PresenterState = { layout, glow: glowOn, depth: depthOn, packets: packetsOn, footnotes, transparent, transitions: !noTransitions, autoHighlight, autoArrows, pen: { color: pen.color, width: pen.width } };
  const stateKey = (s: PresenterState | undefined) => JSON.stringify([s?.layout ?? "written", !!s?.glow, !!s?.depth, !!s?.packets, s?.footnotes ?? true, !!s?.transparent, s?.transitions ?? true, !!s?.autoHighlight, !!s?.autoArrows, s?.pen?.color ?? DEFAULT_PEN.color, s?.pen?.width ?? DEFAULT_PEN.width]);
  const savedState = meta.state;
  const stateDiffers = stateKey(currentState) !== stateKey(savedState);
  const saveState = () => persistMeta((m) => {
    let next = setSavedState(m, currentState);
    if (audienceZoom !== null && windowOpen) next = setSavedZoom(next, audienceZoom);
    return next;
  }, "state");
  const clearState = () => persistMeta((m) => setSavedZoom(setSavedState(m, undefined), undefined), "state");
  const savePositions = (p: Record<string, { dx: number; dy: number }> | undefined) =>
    persistMeta((m) => setSavedPositions(m, p ? { layout, offsets: p } : undefined), "positions");
  const savedHere = presentation.meta.positions?.layout === layout ? presentation.meta.positions.offsets : undefined;
  const sameAsSaved = (() => {
    const norm = (o: Record<string, { dx: number; dy: number }> | undefined) =>
      JSON.stringify(Object.keys(o ?? {}).sort().map((k) => [k, Math.round(o![k].dx * 10), Math.round(o![k].dy * 10)]));
    return norm(positions) === norm(savedHere);
  })();
  // a window that reloads later asks for a snapshot, which must carry the zoom just saved
  useEffect(() => snapshot(), [host, hostAssets, pagesObj, slideStyles, snapshot]); // eslint-disable-line react-hooks/exhaustive-deps
  const percent = (z: number) => `${Math.round(z * 100)}%`;
  const canSaveZoom = windowOpen && audienceZoom !== null && roundZoom(audienceZoom) !== (savedZoom ?? 1);
  const canSave = canSaveZoom || stateDiffers;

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
    const next = { ...firedAt, [pos]: [...fired, id] };
    setFiredAt(next);
    channel.current?.send({ type: "fired", fired: next });
  };
  // clicking the highlighted slide in the strip starts it again from its initial state: step 0, and every click effect waiting again
  const restartSlide = () => {
    setFiredAt({});
    channel.current?.send({ type: "fired", fired: {} });
    go(0);
  };
  const stepEffects = activeRevealed ? allEffects(activeRevealed) : [];
  const fxState = useEffectView(meta, step, assets, mode === "instant", fxReplay, fired);
  const visibleNow = useMemo(() => withoutHidden(visibleKeys(meta, step, group0Hidden), fxState.hidden), [meta, step, fxState.hidden, group0Hidden]);
  const hasGroup0 = !!meta.base?.length || (meta.props ?? []).some(isPinned);
  const states = groupStates(host.meta, hostCursor(host.meta, Object.fromEntries(Object.entries(pagesObj).map(([n, p]) => [n, p.presentation.meta.groups.length])), pos));
  const active = activeGroup(meta, step);
  // what the next press of Next brings in: the next step of this page, or the first of the next page of the flow
  const nextEff = useMemo(() => (pos < eff.total ? effectiveAt(host, hostAssets, pagesObj, pos + 1) : null), [host, hostAssets, pagesObj, pos, eff.total]);
  const nextGroup = nextEff?.presentation.meta.groups[nextEff.step - 1];
  const nextUp = nextEff && nextGroup ? describeNext(nextGroup, nextEff.step - 1, nextEff.presentation.meta.props, nextEff.presentation.name === presentation.name ? audienceIndex : null) : null;

  return (
    <SlideThemes.Provider value={themeFor}>
    <div className="control">
      <header className="ctl-head">
        <div className="ctl-zone ctl-id">
          <Link className="ctl-back" to={scope.home}>{scope.homeLabel}</Link>
          <div className="ctl-name">
            <h1 title={host.name}>{host.name}</h1>
            <Link className="ctl-edit" to={scope.setup(host.name)} title="Back to editing this presentation">Edit</Link>
          </div>
          {slideOrder && slideOrder.total > 1 && (
            <div className="ctl-slides" data-testid="slide-nav">
              {slideOrder.prev ? <Link to={scope.control(slideOrder.prev)} title={`Previous slide: ${slideOrder.prev}`}>◀ Previous slide</Link> : <span className="off">◀ Previous slide</span>}
              <span className="ctl-slide-pos">Slide {slideOrder.index + 1} of {slideOrder.total}</span>
              {slideOrder.next ? <Link to={scope.control(slideOrder.next)} title={`Next slide: ${slideOrder.next}`}>Next slide ▶</Link> : <span className="off">Next slide ▶</span>}
            </div>
          )}
        </div>

        <div className="ctl-zone ctl-settings" role="group" aria-label="Display settings">
          <ThemeToggle />
          <label className="ctl-field">
            <span>Reveal style</span>
            <select className="ctl-select" value={mode} onChange={(e) => changeMode(e.target.value as RevealMode)}>
              <option value="animated">Animated</option>
              <option value="instant">Instant</option>
            </select>
          </label>
          <label className="ctl-field">
            <span>View</span>
            <select className="ctl-select" data-testid="depth-select" value={depthOn ? "depth" : "flat"} onChange={(e) => changeDepth(e.target.value === "depth")} title="Depth draws each group as a layer in 3D and flies the camera to the newest one (needs WebGL)">
              <option value="flat">Flat</option>
              <option value="depth">Depth (3D layers)</option>
            </select>
          </label>
          {depthOn && (
            <label className="check" title="Dots travel along the connectors toward their arrowheads, more and faster on the newest group's">
              <input type="checkbox" data-testid="packets" checked={packetsOn} onChange={(e) => changePackets(e.target.checked)} /> Packets
            </label>
          )}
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

      {flowIssues.length > 0 && (
        <div className="error" role="alert" data-testid="flow-problems">{flowIssues.map((p) => <p key={p.groupId}>{describeProblem(p)}</p>)}</div>
      )}

      {(missingAssets.length > 0 || fxProblems.length > 0) && (
        <div className="fx-warning" role="status" data-testid="fx-warning">
          {missingAssets.length > 0 && <p>These images are not in the presentation's assets folder, so they are not shown: {missingAssets.join(", ")}.</p>}
          {fxProblems.map((p) => <p key={p.effectId}>An effect of "{meta.groups.find((g) => g.id === p.groupId)?.name}": {p.message}</p>)}
        </div>
      )}
      {recon && !ready && (
        <div className="blocked" role="alert" data-testid="blocked">
          <strong>This presentation can't be played yet.</strong>
          {host.meta.groups.length === 0 && <p>It has no groups. Create groups in the setup screen.</p>}
          {recon.ungrouped.length > 0 && (
            <p>Not in any group: {recon.ungrouped.map((k) => describeKey(k, index)).join(", ")}.</p>
          )}
          {recon.impacted.map((i) => (
            <p key={i.groupId}>
              {i.groupId === BASE_ID ? "The always-visible elements" : `Group "${meta.groups.find((g) => g.id === i.groupId)?.name}"`} {i.groupId === BASE_ID ? "include" : "has"} missing elements: {i.missing.map((k) => describeKey(k, index)).join(", ")}.
            </p>
          ))}
          <Link to={scope.setup(presentation.name)}>Fix in the setup screen</Link>
        </div>
      )}

      <main>
        <section className="views" data-testid="views" ref={viewsRef}>
          <div className="view">
            <div className="view-head">
              <h2>Audience sees</h2>
              <button ref={expandButton} className="icon-btn" aria-label="Show full diagram" title="Show the full diagram" aria-haspopup="dialog" onClick={() => setFullOpen(true)}>
                <ExpandIcon />
              </button>
            </div>
            <div className="frame-wrap">
            <div
              ref={partialFrame}
              className={`frame${matching ? " matching" : ""}`}
              data-testid="partial-view"
              onClick={(e) => {
                if (movedRef.current) return;
                const hit = document.elementFromPoint(e.clientX, e.clientY)?.closest("[data-dp-key]"); // not e.target: panning captures the pointer
                const key = hit?.getAttribute("data-dp-key") ?? propAt(e.clientX, e.clientY);
                setElementMenu(key ? { key, x: e.clientX, y: e.clientY } : null);
              }} tabIndex={0} role="region" aria-label="What the audience sees (scrollable)">
              <PinnedProps props={group0Hidden ? undefined : fxState.view?.props} urls={fxState.view?.urls ?? {}} />
              {rendered && <StaticDiagram rendered={rendered[1]} visible={visibleNow} fx={fxState.view} mode={mode} natural={matching} scale={scale} highlighted={highlightSet} flows={effectiveFlows} offsets={positions} onIndex={setAudienceIndex} />}
              <GroupLabelLayer index={audienceIndex} group={active} color={active ? colorOf(active, step - 1) : "#2563eb"} />
            </div>
            {thumbInfo && thumb && frameW > 0 && frameH > 0 && (
              // the previous page's thumbnail, where it is in the presentation window (same corner, same share of the width)
              <div className="thumb-overlay">
                <StageThumb
                  key={thumbInfo.groupId}
                  within={{ w: frameW, h: frameH }}
                  eff={thumbInfo.eff}
                  layout={layout}
                  corner={thumbInfo.corner}
                  size={thumb.size}
                  open={thumb.open}
                  fired={firedAt[thumbInfo.pos]}
                  onToggle={() => setThumbOpen(!thumb.open)}
                />
              </div>
            )}
            </div>
          </div>
          {mapShown && flowRuns.length > 1 && (
            <>
              <FlowMapOverlay
                open={mapOpen}
                runs={flowRuns}
                current={runAt(flowRuns, pos)}
                effs={flowRuns.map((r, i) => effectiveAt(host, hostAssets, pagesObj, i === runAt(flowRuns, pos) ? pos : r.to))}
                layout={layout}
                box={mapBox}
                glow={glowOn}
                highlight={mapHi}
                scales={mapScaleList}
                onScale={(run, scale) => setMapScales((m) => ({ ...m, [run]: scale }))}
                onContext={(run, x, y) => setMapMenu({ run, x, y })}
                onSelect={(run) => focusRun.current(run)}
                onGone={() => setMapShown(false)}
              />
              {mapOpen && (
                <div className="map-bar" data-testid="map-bar">
                  <span>Flow map · click a page to focus it, right-click for more · [ ] change page</span>
                  <button onClick={() => setMapOpen(false)}>Close map (M)</button>
                </div>
              )}
              {mapOpen && mapMenu && (
                <div className="map-menu" role="menu" data-testid="map-menu" style={{ left: Math.min(mapMenu.x, window.innerWidth - 210), top: Math.min(mapMenu.y, window.innerHeight - 90) }} onMouseLeave={() => setMapMenu(null)}>
                  <button role="menuitem" onClick={() => { setMapHi(mapHi === mapMenu.run ? null : mapMenu.run); setMapMenu(null); }}>{mapHi === mapMenu.run ? "Remove highlight" : "Highlight"}</button>
                  <button role="menuitem" onClick={() => { go(flowRuns[mapMenu.run]!.from); setMapMenu(null); setMapOpen(false); }}>Expand to full screen</button>
                  {(mapScales[mapMenu.run] ?? 1) !== 1 && (
                    <button role="menuitem" onClick={() => { setMapScales((m) => { const n = { ...m }; delete n[mapMenu.run]; return n; }); setMapMenu(null); }}>Shrink to original</button>
                  )}
                </div>
              )}
            </>
          )}
        </section>

        {elementMenu && (
          <ElementMenu
            title={propOf(elementMenu.key) ? propKindWord(propOf(elementMenu.key)!) + ": " + propName(propOf(elementMenu.key)!) : audienceIndex ? describeKey(elementMenu.key, audienceIndex) : elementMenu.key}
            at={elementMenu}
            isArrow={isArrow(elementMenu.key) || propOf(elementMenu.key)?.kind === "drawing"}
            flow={flows[elementMenu.key] ?? null}
            onFlow={(style) => changeFlow(elementMenu.key, style && elementMenu.key.startsWith("prop:") ? "dashed" : style)}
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
          {narrationHidden ? (
            <button className="show-narration" data-testid="show-narration" onClick={() => changeNarrationHidden(false)}>Show narration</button>
          ) : (
            <NarrationWindow step={pos} active={eff.narration} onHide={() => changeNarrationHidden(true)} />
          )}

          <details className="sequence" data-testid="sequence" open={sequenceOpen}>
            <summary
              onClick={(e) => {
                e.preventDefault(); // the state below decides, so the choice is saved at the moment of the click
                const open = !sequenceOpen;
                setSequenceOpen(open);
                try { if (open) localStorage.setItem("dp-sequence-open", "1"); else localStorage.removeItem("dp-sequence-open"); } catch { /* not remembered */ }
              }}
            >
              <h2>Sequence ({host.meta.groups.length})</h2></summary>
          <ol className="steps" data-testid="steps">
            {host.meta.groups.map((g, i) => (
              <li key={g.id} className={states[i]} style={{ borderLeftColor: colorOf(g, i) }} data-state={states[i]}>
                {displayName(g, i)}
              </li>
            ))}
          </ol>
          </details>

          <FlowStrip host={host.meta} pages={pagesObj} pos={pos} ready={ready} onJump={(p) => { go(p); setMapOpen(false); }} mapOpen={mapOpen} onMap={canMap ? setMapOpen : undefined} glow={glowOn} onGlow={changeGlow} />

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

          {thumbInfo && thumb && (
            <section className="thumb-panel" data-testid="thumb-panel" aria-label="Previous page thumbnail">
              <h2>Previous page</h2>
              <p className="hint">Shrunk into the {({ tl: "top left", tr: "top right", bl: "bottom left", br: "bottom right" } as const)[thumbInfo.corner]} of the presentation window. Click it there, or use the button, to bring it up.</p>
              <StageThumb inline eff={thumbInfo.eff} layout={layout} corner={thumbInfo.corner} size={thumb.size} open={false} fired={firedAt[thumbInfo.pos]} />
              <div className="thumb-actions">
                <button className="primary" data-testid="thumb-open" aria-pressed={thumb.open} onClick={() => setThumbOpen(!thumb.open)}>{thumb.open ? "Put back as thumbnail" : "Bring it up"}</button>
              </div>
              <label className="thumb-size">
                Thumbnail size <strong data-testid="thumb-size-value">{Math.round(thumb.size * 100)}%</strong>
                <input
                  type="range"
                  aria-label="Thumbnail size"
                  data-testid="thumb-size"
                  min={Math.round(MIN_THUMB_SIZE * 100)}
                  max={Math.round(MAX_THUMB_SIZE * 100)}
                  step={1}
                  value={Math.round(thumb.size * 100)}
                  onChange={(e) => setThumbSize({ groupId: thumbInfo.groupId, size: Number(e.target.value) / 100 })}
                />
              </label>
            </section>
          )}

          {hasGroup0 && (
            <>
              <h2>Group 0</h2>
              <label className="check" title="Hide the always-visible elements and the pinned logos and text, in both windows, until you switch it on again">
                <input type="checkbox" data-testid="group0-toggle" checked={!group0Hidden} onChange={(e) => setGroup0Hidden(!e.target.checked)} />
                Show Group 0 (always visible)
              </label>
            </>
          )}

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
            <label className="check" title="Show each step's footnote, the one line at the bottom of the presentation window">
              <input type="checkbox" data-testid="footnotes-toggle" checked={footnotes} onChange={(e) => changeFootnotes(e.target.checked)} />
              Footnote
            </label>
            <label className="check" title="Make the presentation window's background transparent: the slide's own background is left out, so a screen capture or browser source that keys out transparency shows only the content">
              <input type="checkbox" data-testid="transparent-bg" checked={transparent} onChange={(e) => changeTransparent(e.target.checked)} />
              Transparent background
            </label>
            <label className="check" title="Slide transitions such as Morph: when this is off every slide opens with a plain cut, whatever the slides ask for">
              <input type="checkbox" data-testid="slide-transitions" checked={!noTransitions} onChange={(e) => changeTransitions(!e.target.checked)} />
              Slide transitions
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
              disabled={!canSave}
              data-testid="save-state"
              onClick={() => void saveState()}
              title={canSave ? "Save the zoom and these settings (layout, glow, depth view, packets, footnotes, transparent background, transitions, auto highlight, arrow animation, pen color and width) with this presentation, so it starts the same way every time" : "Nothing has changed since the saved state"}
            >
              Save state
            </button>
            <span className="saved-zoom" data-testid="saved-zoom">
              {savedZoom !== undefined ? `Saved zoom: ${percent(savedZoom)}` : "No saved zoom (opens at 100%)"}
            </span>
            <span className="saved-zoom" data-testid="saved-state">{savedState ? "Settings saved" : "No saved settings"}</span>
            {(savedZoom !== undefined || savedState) && (
              <button className="small" aria-label="Clear saved state" title="Remove the saved zoom and settings: the presentation starts at 100% with your own remembered settings" onClick={() => void clearState()}>Clear</button>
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

      {stepEffects.length > 0 && activeRevealed && (
        <FxStrip meta={revealed} group={activeRevealed} stepNumber={step} fired={fired} onFire={fire} onReplay={replayEffects} index={audienceIndex} thumbs={thumbs} />
      )}
      <footer>
        <button className="cue-prev" disabled={!ready || (pos === 0 && !slideOrder?.prev)} onClick={prev}>{pos === 0 && slideOrder?.prev ? "◀ Previous slide" : "◀ Previous"}</button>
        <div className="cue-progress" data-testid="progress">
          <div className="cue-slides">
            {slideOrder && scope.scoped
              ? <SlideStrip section={scope.section} presentation={scope.presentation} entries={slideOrder.entries} current={host.name} hrefFor={scope.control} onRestart={restartSlide} />
              : <div className="slide-strip single" data-testid="slide-strip"><span className="slide-card current"><span className="slide-cap"><b>1</b> {host.name}</span></span></div>}
          </div>
          <div className="cue-where">
            <span className="cue-label" data-testid="step-label">{pos === 0 ? "Not started" : `Step ${pos} of ${eff.total}`}</span>
            <span className="cue-next-up" data-testid="next-up">
              <small>Next</small>
              {nextUp ? (
                <>
                  <b title={nextUp.title}>{nextUp.title}</b>
                  {nextUp.items.length > 0 && <span className="cue-items">{nextUp.items.join(", ")}{nextUp.more > 0 ? `, +${nextUp.more} more` : ""}</span>}
                </>
              ) : slideOrder?.next ? <b>Slide: {slideOrder.next.replace(/^\d+[-_ ]*/, "")}</b> : <b>The end</b>}
            </span>
          </div>
        </div>
        <button className="primary cue-next" disabled={!ready || (pos >= eff.total && !slideOrder?.next)} onClick={next}>{pos >= eff.total && slideOrder?.next ? "Next slide ▶" : "Next ▶"}</button>
      </footer>
    </div>
    </SlideThemes.Provider>
  );
}
