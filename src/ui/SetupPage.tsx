import { allElements, allProps, findNode, numbering } from "../model/tree";
import { ThemeToggle } from "./ThemeToggle";
import { useObjectUrls } from "./useObjectUrls";
import { PropsPanel } from "./PropsPanel";
import { SketchBar } from "./SketchBar";
import { UNASSIGNED } from "./GroupTree";
import { addImageFiles } from "./addImages";
import { SharedImagePicker } from "./SharedImagePicker";
import { useAssetBlobs } from "./useAssetBlobs";
import { useEffectView } from "./useEffectView";
import { useGrownCanvas } from "./useRendered";
import { reducedMotion, type EffectView } from "./propLayer";
import { MAX_PROPS, withoutHidden } from "../model/effects";
import { viewBoxOfText } from "../diagram/extent";
import type { PropEdit } from "./DiagramView";
import { ReplaceDiagram } from "./ReplaceDiagram";
import { draftGroups } from "../diagram/svg/glue";
import { measureItems } from "../diagram/svg/measure";
import { draftFlag } from "./settings";
import { useEffect, useMemo, useRef, useState } from "react";
import { Ribbon, RibbonButton, RibbonGroup } from "./Ribbon";
import { TransitionOutForm } from "./TransitionOutForm";
import { Link, useBlocker, useNavigate, useParams } from "react-router-dom";
import { renderDiagram, type Rendered } from "../diagram/render";
import { DEFAULT_MORPH_SECONDS, newPropId, sourceKind } from "../model/presentation";
import type { DiagramIndex } from "../diagram/elements";
import { reconcile } from "../model/reconcile";
import { orderWarnings, visibleKeys } from "../model/reveal";
import { useLibrary } from "../storage/library";
import { useScope } from "./useScope";
import { StylePicker } from "./StylePicker";
import { usePresentationStyle, useStyles } from "./useStyles";
import { themeOfSlide } from "../model/style/library";
import { TemplateExtendGroup } from "./TemplateExtend";
import { DiagramView, type Decoration } from "./DiagramView";
import { GroupPanel } from "./GroupPanel";
import { usePages } from "./usePages";
import { describeProblem, flowProblems } from "../model/flow";
import { GroupEditor } from "./GroupEditor";
import { EditorSplitter, useEditorHeight } from "./EditorSplitter";
import { GroupLabelLayer } from "./GroupLabelLayer";
import { JsonPanel } from "./JsonPanel";
import { ReferencesPanel } from "./ReferencesPanel";
import { Modal } from "./Modal";
import { closePresentationWindow, currentPresentationWindow, openPresentationWindow } from "./presentationWindow";
import { colorOf } from "./colors";
import { describeKey } from "./describe";
import { useSetup } from "./useSetup";
import { InPlaceText } from "./InPlaceText";

const RENDER_DELAY_MS = 300;
const BASE_COLOR = "#64748b";

export function SetupPage() {
  const name = decodeURIComponent(useParams().name ?? "");
  const scope = useScope();
  const styleLib = useStyles();
  const presStyle = usePresentationStyle(scope.section, scope.presentation);
  const phase = useLibrary((l) => l.phase);
  const s = useSetup();
  const [editorHeight, setEditorHeight] = useEditorHeight();
  const [badgeMenu, setBadgeMenu] = useState<{ key: string; x: number; y: number } | null>(null);
  const [renderedBase, setRendered] = useState<Rendered | null>(null);
  const baseList = useMemo(() => (renderedBase ? [renderedBase] : null), [renderedBase]);
  const rendered = useGrownCanvas(baseList, s.meta?.props)?.[0] ?? null; // the canvas grows to hold props placed outside the diagram
  const [renderError, setRenderError] = useState<string | null>(null);
  const [index, setIndex] = useState<DiagramIndex | null>(null);
  const [tab, setTab] = useState<"groups" | "props" | "references">("groups");
  const [sharedOpen, setSharedOpen] = useState(false);
  const [focusText] = useState(0);
  const [inPlace, setInPlace] = useState<string | null>(null);
  const [propMsg, setPropMsg] = useState<string | null>(null);
  const [replay, setReplay] = useState(0);
  const [labelCovers, setLabelCovers] = useState(false);
  // The Mermaid source and the JSON view are out of the way until asked for, every time this screen opens. One at a time.
  const [leftPanel, setLeftPanel] = useState<"none" | "source" | "json">("none");
  const sourceOpen = leftPanel === "source";
  const sourceBox = useRef<HTMLTextAreaElement>(null);
  const openSource = () => {
    setLeftPanel("source");
    setTimeout(() => sourceBox.current?.focus(), 0); // after it is shown
  };

  useEffect(() => {
    if (useLibrary.getState().phase === "loading") void useLibrary.getState().init();
  }, []);
  useEffect(() => {
    if (phase === "ready") void useSetup.getState().load(name);
    return () => useSetup.getState().reset();
  }, [phase, name]);

  // Debounced render. The last good render stays on screen while the source is invalid.
  const source = s.source;
  const kind = s.meta ? sourceKind(s.meta) : "mermaid";
  // Nodes moved on the control screen are saved for one layout; the editor shows that layout with them moved, as the presentation does.
  const savedLayout = s.meta?.positions?.layout ?? "written";
  const savedOffsets = s.meta?.positions?.offsets;
  // The diagram style (Phase 50.7): drawn once both the styles and the presentation's setting are read. The same theme object is kept
  // until the style itself changes, so typing in the Mermaid source does not rebuild it.
  const stylesReady = styleLib.ready && presStyle.ready;
  const theme = useMemo(() => themeOfSlide(s.meta?.style, presStyle.style, styleLib.files)?.theme ?? null, [s.meta?.style, presStyle.style, styleLib.files]);
  useEffect(() => {
    if (s.status !== "ready" || !stylesReady) return;
    let stale = false;
    const t = setTimeout(
      () => {
        renderDiagram(source, savedLayout, kind, theme).then(
          (r) => !stale && (setRendered(r), setRenderError(null)),
          (e) => !stale && setRenderError(e instanceof Error ? e.message : String(e)),
        );
      },
      renderedBase ? RENDER_DELAY_MS : 0,
    );
    return () => {
      stale = true;
      clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [source, s.status, kind, savedLayout, theme, stylesReady]);

  // The badge menu closes on Escape or on any press outside it.
  useEffect(() => {
    if (!badgeMenu) return;
    const key = (e: KeyboardEvent) => e.key === "Escape" && setBadgeMenu(null);
    const down = (e: MouseEvent) => !(e.target as Element).closest?.(".badge-menu") && setBadgeMenu(null);
    window.addEventListener("keydown", key);
    window.addEventListener("mousedown", down, true);
    return () => {
      window.removeEventListener("keydown", key);
      window.removeEventListener("mousedown", down, true);
    };
  }, [badgeMenu]);

  const [showUngrouped, setShowUngrouped] = useState(true);
  const [replacing, setReplacing] = useState(false);
  const ribbonImages = useRef<HTMLInputElement>(null);
  const meta = s.meta;
  const labelAt = meta ? meta.groups.findIndex((g) => g.id === s.activeGroupId) : -1;
  const labelGroup = meta && labelAt >= 0 ? meta.groups[labelAt] : undefined;
  const labelColor = labelGroup ? colorOf(labelGroup, labelAt) : "#2563eb";
  const recon = useMemo(() => (meta && index ? reconcile(meta, new Set(index.elements.keys())) : null), [meta, index]);
  const warnings = useMemo(() => (meta && index ? orderWarnings(meta, index.structure) : []), [meta, index]);
  const decoration: Decoration = useMemo(() => {
    const colors = new Map<string, string>();
    const numbers = new Map<string, number | string>();
    const nums = meta ? numbering(meta) : null;
    meta?.groups.forEach((g, i) => allElements(g).forEach((k) => { colors.set(k, colorOf(g, i)); numbers.set(k, nums?.elements.get(k) ?? String(i + 1)); }));
    meta?.base?.forEach((k) => colors.set(k, BASE_COLOR)); // always visible: a neutral outline, no step number
    // The tint shows the group being edited, in the full diagram and in step view alike, but only on the Groups tab.
    const group = tab === "groups" ? meta?.groups.find((g) => g.id === s.activeGroupId) : undefined;
    const activeFound = group && meta && s.activeNodeId ? findNode(meta, s.activeNodeId) : null;
    const activeNode = activeFound && activeFound.path[0] === group?.id ? activeFound.node : undefined;
    return { colors, numbers, selected: s.selection, ungrouped: new Set(recon?.ungrouped ?? []), showUngrouped, active: new Set(activeNode ? allElements(activeNode) : group ? allElements(group) : []) };
  }, [meta, s.selection, recon, tab, s.activeGroupId, s.activeNodeId, showUngrouped]);

  // A just-imported SVG with "draft groups on import" on: draft once, as soon as the diagram is laid out and still empty.
  useEffect(() => {
    if (!meta || !index || !recon || sourceKind(meta) !== "svg" || meta.groups.length > 0) return;
    let flagged = false;
    try { flagged = sessionStorage.getItem(draftFlag(s.name)) === "1"; sessionStorage.removeItem(draftFlag(s.name)); } catch { /* no flag */ }
    if (flagged) s.addGroups(draftGroups(measureItems(index, recon.ungrouped), index.labels ?? new Map()));
  }, [meta, index, recon, s]);

  // Preview shows the cumulative reveal up to a step. It belongs to the Groups tab, so leave it when going elsewhere.
  const previewStep = s.previewStep;
  // Props and effects at the previewed step. With the whole diagram on screen every prop is shown so it can be placed; at a step the
  // props that are not on screen yet are drawn faint. Stepping forward by one, or Play, runs the effects.
  const { blobs: assets } = useAssetBlobs(s.name, meta?.props);
  const thumbs = useObjectUrls(assets);
  // The props of the prop group being edited are marked on the canvas (hooks stay above the early returns below)
  const activeNodeFound = meta && tab === "groups" && s.activeNodeId ? findNode(meta, s.activeNodeId) : null;
  const activeNodeProps = useMemo(() => new Set(activeNodeFound && activeNodeFound.node.kind === "effects" ? allProps(activeNodeFound.node) : []), [activeNodeFound?.node]); // eslint-disable-line react-hooks/exhaustive-deps
  const [replayKind, setReplayKind] = useState<"play" | "skip">("play");
  const fxState = useEffectView(meta ?? undefined, previewStep ?? meta?.groups.length ?? 0, assets, false, { n: replay, kind: replayKind });
  const editFx = useMemo<EffectView | undefined>(() => {
    // Without props there is still an (empty) layer, so an image can be dropped on the diagram to add the first one.
    if (!meta?.props?.length || !fxState.view) return { props: [], urls: {}, shown: new Set(), arriving: null, token: 0, revealMs: 0 };
    return previewStep === null
      ? { ...fxState.view, shown: new Set(meta.props.map((p) => p.id)), arriving: null, ghost: 0.3 }
      : { ...fxState.view, ghost: 0.3 };
  }, [meta?.props, fxState.view, previewStep]);
  const visible = useMemo(
    () => (meta && previewStep !== null ? withoutHidden(visibleKeys(meta, Math.min(previewStep, meta.groups.length)), fxState.hidden) : null),
    [meta, previewStep, fxState.hidden],
  );
  useEffect(() => {
    if (tab !== "groups") useSetup.getState().setPreview(null);
  }, [tab]);

  // Unsaved-change guards: tab close and in-app navigation.
  const dirty = s.isDirty();
  useEffect(() => {
    if (!dirty) return;
    const h = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [dirty]);
  // Presenting leaves this page on purpose, with its own prompt, so the generic "unsaved changes" prompt must stand aside.
  const leavingToPresent = useRef(false);
  const blocker = useBlocker(() => !leavingToPresent.current && useSetup.getState().isDirty());
  const navigate = useNavigate();
  const [asking, setAsking] = useState(false);

  // Presenting needs groups, and every element in one (the control screen would only say it cannot play it).
  const { pages: flowPages, loading: flowLoading } = usePages(meta, false);
  const flowIssues = useMemo(() => (meta ? flowProblems(meta, s.name, new Map([...flowPages].map(([n, p]) => [n, p?.presentation.meta]))) : []), [meta, s.name, flowPages]);
  const presentWhyNot = !meta ? "Nothing is open" : meta.groups.length === 0 ? "Create groups first" : recon && !recon.playable ? "Not ready: every element must be in a group, and no group may have missing elements" : flowLoading ? "Reading the pages…" : flowIssues.length ? describeProblem(flowIssues[0]) : null;
  const canPresent = presentWhyNot === null && !!meta;

  /** Opens the control screen, and the presentation window with it, for the version saved on disk. */
  const goPresent = (alreadyOpened?: Window | null) => {
    if (alreadyOpened === undefined) openPresentationWindow(); // from the click that asked for it; null means the browser blocked it
    leavingToPresent.current = true;
    setAsking(false);
    navigate(scope.control(name));
  };
  const onPresent = () => {
    if (useSetup.getState().isDirty()) setAsking(true);
    else goPresent();
  };
  const saveAndPresent = async () => {
    setAsking(false); // one dialog at a time: if the save needs an answer (files changed on disk), that dialog is the only one
    const winWasOpen = !!currentPresentationWindow();
    const win = openPresentationWindow(); // opened now, from the click, because a pop-up needs a user gesture
    const opened = !!win;
    const ok = await useSetup.getState().save();
    if (!ok) {
      // nothing is presented: close the window we just opened, unless it was open already before this click
      if (opened && !winWasOpen) closePresentationWindow();
      return;
    }
    goPresent(win);
  };

  if (phase !== "ready") {
    return (
      <div className="page">
        <div className="notice">
          The library folder is not connected. <Link to={scope.home}>Go to the library</Link> to choose or reconnect it.
        </div>
      </div>
    );
  }
  if (s.status === "loading" || s.status === "idle") return <div className="page">Loading…</div>;
  if (s.status === "error" || !meta) {
    return (
      <div className="page">
        <div className="error" role="alert">{s.loadError}</div>
        <Link to={scope.home}>Back to library</Link>
      </div>
    );
  }

  const isSvg = kind === "svg";
  const canvasBox = rendered ? viewBoxOfText(rendered.svg) : null;
  const addImages = async (files: File[], at?: { x: number; y: number }) => {
    const repo = useLibrary.getState().repo;
    if (!repo) return setPropMsg("The library folder is not connected.");
    const box = canvasBox ?? { x: 0, y: 0, w: 400, h: 300 };
    const r = await addImageFiles(repo, s.name, files, at ?? { x: box.x + box.w / 2, y: box.y + box.h / 2 }, box.w);
    r.props.forEach((p) => useSetup.getState().addProp(p));
    setPropMsg(r.errors.length ? r.errors.join(" ") : null);
  };
  // Preview of how a prop appears: its group's step is shown and the effects there are played
  const previewProp = (id: string) => {
    if (!meta) return;
    const at = meta.groups.findIndex((g) => allProps(g).includes(id));
    if (at < 0) return;
    useSetup.getState().setPreview(at + 1);
    setReplayKind("play");
    setReplay((n) => n + 1);
  };
  const propEdit: PropEdit | undefined = editFx
    ? {
        props: meta.props ?? [],
        fx: editFx,
        animate: !reducedMotion(),
        selectedId: s.selectedProp,
        numbers: numbering(meta).props,
        highlightIds: activeNodeProps,
        onSelect: (id) => { s.selectProp(id); s.select([]); },
        onChange: (id, patch) => s.patchProp(id, patch),
        onDelete: (id) => s.deleteProp(id),
        onEditText: (id) => { s.selectProp(id); setInPlace(id); },
        onDropOnNode: (id, nodeId) => (nodeId === UNASSIGNED ? s.unassignProp(id) : s.moveItem({ t: "prop", id }, nodeId)),
        onDropFiles: (files, at) => void addImages(files, at),
      }
    : undefined;
  const addTextProp = () => {
    const w = canvasBox?.w ?? 400, h = canvasBox?.h ?? 300;
    s.addProp({ id: newPropId(), kind: "text", text: "New text", x: Math.round((canvasBox?.x ?? 0) + w * 0.1), y: Math.round((canvasBox?.y ?? 0) + h * 0.1), fontSize: Math.max(12, Math.round(w / 18)), color: "#111827" });
  };
  const ungroupedCount = recon?.ungrouped.length ?? 0;
  const impactedCount = recon?.impacted.length ?? 0;

  return (
    <div className={`setup${leftPanel === "none" ? " src-collapsed" : leftPanel === "json" ? " json-open" : ""}`}>
      <header className="titlebar">
        <Link to={scope.home}>{scope.homeLabel}</Link>
        <h1>{s.name}{dirty && <span className="dirty"> • unsaved changes</span>}</h1>
        {s.saveError && <span className="error" role="alert">{s.saveError}</span>}
        <ThemeToggle />
        <button className="primary" disabled={!dirty} onClick={() => void s.save()}>Save</button>
        <button
          className="present-btn"
          disabled={!canPresent}
          title={presentWhyNot ?? "Open the control screen and the presentation window"}
          onClick={onPresent}
        >
          Present ▶
        </button>
      </header>
      <Ribbon
        render={(rt) => (
          <>
            {rt === "home" && (
              <>
                <RibbonGroup label="Groups">
                  <RibbonButton icon="newGroup" label="New group" title="Make a group from the selected elements" disabled={s.selection.size === 0} onClick={() => s.addGroup(`Group ${meta.groups.length + 1}`, [...s.selection])} />
                  <RibbonButton icon="group" label="Groups" pressed={tab === "groups"} onClick={() => setTab("groups")} />
                  <RibbonButton icon="props" label="Props" pressed={tab === "props"} onClick={() => setTab("props")} />
                  <RibbonButton icon="link" label="References" pressed={tab === "references"} onClick={() => setTab("references")} />
                </RibbonGroup>
                <TemplateExtendGroup meta={meta} />
                <RibbonGroup label="Selecting">
                  <RibbonButton icon="select" label="Select ungrouped" disabled={!ungroupedCount || !recon} onClick={() => recon && s.select(recon.ungrouped)} />
                </RibbonGroup>
                {isSvg && (
                  <RibbonGroup label="Diagram">
                    <RibbonButton icon="swap" label="Replace…" testId="replace-diagram" title="Swap in a re-exported SVG and keep the groups" onClick={() => setReplacing(true)} />
                  </RibbonGroup>
                )}
              </>
            )}
            {rt === "insert" && (
              <RibbonGroup label="Props">
                <RibbonButton icon="text" label="Text" disabled={(meta.props?.length ?? 0) >= MAX_PROPS} onClick={() => { addTextProp(); setTab("props"); }} />
                <RibbonButton icon="handwriting" label="Handwriting" title="Type text and have it written out by hand" disabled={(meta.props?.length ?? 0) >= MAX_PROPS} onClick={() => { const w = canvasBox?.w ?? 400, h = canvasBox?.h ?? 300; s.addHandwriting({ x: Math.round((canvasBox?.x ?? 0) + w * 0.1), y: Math.round((canvasBox?.y ?? 0) + h * 0.1) }, Math.max(8, Math.round(w / 30))); setTab("props"); }} />
                <RibbonButton icon="pen" label="Draw" title="Draw on the diagram with the mouse; the drawing becomes a prop" disabled={(meta.props?.length ?? 0) >= MAX_PROPS || !!s.sketch} onClick={() => s.startSketch()} />
                <RibbonButton icon="image" label="Image" disabled={(meta.props?.length ?? 0) >= MAX_PROPS} onClick={() => ribbonImages.current?.click()} />
                <RibbonButton icon="image" label="Shared image" title="Use an image from the shared image folder" disabled={(meta.props?.length ?? 0) >= MAX_PROPS} onClick={() => setSharedOpen(true)} />
                <input ref={ribbonImages} type="file" hidden multiple accept="image/png,image/jpeg,image/gif,image/webp,.png,.jpg,.jpeg,.gif,.webp" onChange={(e) => { const f = [...(e.target.files ?? [])]; e.target.value = ""; if (f.length) void addImages(f); }} />
              </RibbonGroup>
            )}
            {rt === "animations" && meta.groups.some((g) => g.page) && (
              <RibbonGroup label="Transition out of this presentation">
                <div className="rb-out" data-testid="host-out">
                  <TransitionOutForm what="this presentation" value={meta.transitionOut} onChange={(out) => s.setHostOut(out)} />
                </div>
              </RibbonGroup>
            )}
            {rt === "animations" && (
              <RibbonGroup label="Slide transition">
                <label className="rb-check">
                  Into this slide
                  <select data-testid="slide-transition" value={meta.transition?.effect ?? "none"} onChange={(e) => s.setSlideTransition(e.target.value === "morph" ? { effect: "morph", seconds: meta.transition?.seconds } : null)}>
                    <option value="none">None (cut)</option>
                    <option value="morph">Morph</option>
                  </select>
                </label>
                {meta.transition?.effect === "morph" && (
                  <label className="rb-check">
                    Seconds
                    <input type="number" min={0.2} max={3} step={0.1} data-testid="slide-transition-seconds" value={meta.transition.seconds ?? DEFAULT_MORPH_SECONDS} onChange={(e) => { const v = Number(e.target.value); if (v >= 0.2 && v <= 3) s.setSlideTransition({ effect: "morph", seconds: v }); }} />
                  </label>
                )}
              </RibbonGroup>
            )}
            {rt === "animations" && (
              <RibbonGroup label="Reveal">
                <label className="rb-check">
                  Default reveal
                  <select value={meta.defaultRevealMode} onChange={(e) => s.setMode(e.target.value as typeof meta.defaultRevealMode)}>
                    <option value="animated">Animated</option>
                    <option value="instant">Instant</option>
                  </select>
                </label>
              </RibbonGroup>
            )}
            {rt === "view" && (
              <>
                <RibbonGroup label="Show">
                  {!isSvg && <RibbonButton icon="code" label="Source" pressed={sourceOpen} onClick={() => (sourceOpen ? setLeftPanel("none") : openSource())} />}
                  <RibbonButton icon="braces" label="JSON" pressed={leftPanel === "json"} onClick={() => setLeftPanel(leftPanel === "json" ? "none" : "json")} />
                </RibbonGroup>
                {!isSvg && scope.scoped && (
                  <RibbonGroup label="Diagram style">
                    <label className="rb-check">
                      Style
                      <StylePicker
                        label="Diagram style for this slide"
                        value={meta.style ?? ""}
                        project={styleLib.project}
                        inherit={`Same as presentation (${presStyle.style && presStyle.style !== "none" ? presStyle.style : "plain Mermaid"})`}
                        onChange={(v) => s.setStyle(v === "" ? undefined : v)}
                      />
                    </label>
                  </RibbonGroup>
                )}
                {isSvg && (
                  <RibbonGroup label="Check">
                    <RibbonButton icon="warn" label="Ungrouped" pressed={showUngrouped} title="Draw an amber box around every element that is not in a group" onClick={() => setShowUngrouped(!showUngrouped)} />
                  </RibbonGroup>
                )}
              </>
            )}
          </>
        )}
      />
      {sharedOpen && <SharedImagePicker onClose={() => setSharedOpen(false)} onPick={(f) => void addImages(f)} />}
      {replacing && isSvg && (
        <ReplaceDiagram
          oldSource={s.source}
          meta={meta}
          onClose={() => setReplacing(false)}
          onApply={(source, map) => { s.replaceDiagram(source, map); setReplacing(false); }}
        />
      )}

      <aside className={`col src${leftPanel === "none" ? " collapsed" : ""}`}>
        {leftPanel === "none" ? (
          <>
            {!isSvg && <button
              className="src-toggle"
              aria-expanded="false"
              aria-controls="mermaid-source"
              aria-label="Show Mermaid source"
              title="Show the Mermaid source"
              onClick={openSource}
            >
              <span aria-hidden="true">»</span>
              <span className="src-toggle-text" aria-hidden="true">Mermaid source</span>
              {renderError && <span className="src-dot" aria-hidden="true" title="The source has an error" />}
            </button>}
            <button
              className="src-toggle"
              aria-expanded="false"
              aria-controls="json-view"
              aria-label="Show JSON"
              title="Show the presentation's JSON"
              onClick={() => setLeftPanel("json")}
            >
              <span aria-hidden="true">»</span>
              <span className="src-toggle-text" aria-hidden="true">JSON</span>
            </button>
          </>
        ) : (
          <div className="src-head">
            <button
              className="src-toggle"
              aria-expanded="true"
              aria-controls={sourceOpen ? "mermaid-source" : "json-view"}
              aria-label={sourceOpen ? "Hide Mermaid source" : "Hide JSON"}
              title={sourceOpen ? "Hide the Mermaid source" : "Hide the JSON"}
              onClick={() => setLeftPanel("none")}
            >
              <span aria-hidden="true">«</span>
              <span className="src-toggle-text" aria-hidden="true"> {sourceOpen ? "Hide source" : "Hide JSON"}</span>
            </button>
            {/* switch to the other panel without collapsing first */}
            {!isSvg && <button
              className="src-switch"
              aria-label={sourceOpen ? "Show JSON" : "Show Mermaid source"}
              onClick={() => (sourceOpen ? setLeftPanel("json") : openSource())}
            >
              {sourceOpen ? "JSON" : "Mermaid source"}
              {!sourceOpen && renderError && <span className="src-dot inline" aria-hidden="true" title="The source has an error" />}
            </button>}
          </div>
        )}
        {!isSvg && <textarea
          id="mermaid-source"
          ref={sourceBox}
          hidden={!sourceOpen}
          aria-label="Mermaid source"
          spellCheck={false}
          value={s.source}
          onChange={(e) => s.setSource(e.target.value)}
        />}
        {leftPanel === "json" && <JsonPanel meta={meta} name={s.name} dirty={dirty} />}
      </aside>

      <div className="col center" style={editorHeight ? { ["--editor-h" as string]: `${editorHeight}px` } : undefined}>
        <div className="statusbar">
          <div className="counts">
            {meta.groups.length} group{meta.groups.length === 1 ? "" : "s"} ·{" "}
            <span className={ungroupedCount ? "bad" : ""} data-testid="ungrouped-count">{ungroupedCount} ungrouped</span>
            {ungroupedCount > 0 && recon && <>
              {" "}<button className="small" data-testid="select-ungrouped" title="Select every element that is not in a group" onClick={() => s.select(recon.ungrouped)}>Select</button>
              {isSvg && <label className="inline-check" title="Draw an amber box around every element that is not in a group"> <input type="checkbox" data-testid="show-ungrouped" checked={showUngrouped} onChange={(e) => setShowUngrouped(e.target.checked)} /> Highlight</label>}
            </>}
            {impactedCount > 0 && <> · <span className="bad">{impactedCount} group{impactedCount > 1 ? "s" : ""} need fixing</span></>}
            {flowIssues.length > 0 && <span className="blocked-note" data-testid="flow-issues"> · {flowIssues.map(describeProblem).join(" ")}</span>}
            {recon && !recon.playable && meta.groups.length > 0 && (
              <span className="blocked-note"> · Playback is blocked until every element is in a group and no group has missing elements.</span>
            )}
          </div>
          {renderError && (
            <div className="render-error" role="alert">
              <span>{renderError}</span>
              {!sourceOpen && !isSvg && <button className="small" onClick={openSource}>Edit source</button>}
            </div>
          )}
        </div>
        {rendered?.warnings?.length ? (
          <ul className="import-notes" data-testid="import-notes" aria-label="Notes about this SVG">
            {rendered.warnings.map((w) => <li key={w}>{w}</li>)}
          </ul>
        ) : null}
        <SketchBar />
        {(() => {
          const p = inPlace ? meta.props?.find((x) => x.id === inPlace) : undefined;
          return p && p.kind === "text" ? <InPlaceText key={p.id} prop={p} onChange={(text) => s.patchProp(p.id, { text })} onDone={() => setInPlace(null)} /> : null;
        })()}
        {rendered ? (
          <DiagramView
            rendered={rendered}
            offsets={savedOffsets}
            visible={visible}
            mode={meta.defaultRevealMode}
            decoration={decoration}
            onIndex={setIndex}
            onClickElement={(key, additive) => {
              s.selectProp(null);
              if (additive) return s.toggle(key); // building up a multi-selection must not change the step on screen
              s.select([key]);
              // Clicking an element of a group makes that group active. While previewing a step the diagram follows to that step;
              // with the full diagram on screen it stays full, so a click does not collapse it to a build-up with dangling edges.
              s.setActive(meta.groups.find((g) => allElements(g).includes(key))?.id ?? null, s.previewStep === null);
            }}
            onClickEmpty={() => { s.select([]); s.selectProp(null); }}
            propEdit={propEdit}
            sketch={s.sketch ? { strokes: s.sketch.strokes, color: s.sketch.color, width: s.sketch.width, onStroke: (pts) => s.addSketchStroke(pts) } : undefined}
            onDropOnGroup={(keys, groupId) => s.addToGroup(groupId, keys)}
            onBadgeClick={(key, at) => setBadgeMenu({ key, ...at })}
            onMarquee={(keys, additive) => s.select(additive ? [...s.selection, ...keys] : keys)}
            overlay={
              <GroupLabelLayer
                index={index}
                group={tab === "groups" ? labelGroup : undefined}
                color={labelColor}
                editable
                onMove={(offset) => labelGroup && s.editGroup(labelGroup.id, { labelOffset: offset })}
                onCovers={setLabelCovers}
              />
            }
          />
        ) : (
          !renderError && <div className="empty">Rendering…</div>
        )}
        {badgeMenu && index && (() => {
          const gi = meta.groups.findIndex((g) => allElements(g).includes(badgeMenu.key));
          if (gi < 0) return null;
          const g = meta.groups[gi];
          return (
            <div className="badge-menu" role="menu" style={{ left: badgeMenu.x, top: badgeMenu.y }}>
              <div className="badge-menu-title">Group {gi + 1}: {g.name}</div>
              <button
                role="menuitem"
                autoFocus
                onClick={() => { s.removeFromGroup(g.id, [badgeMenu.key]); setBadgeMenu(null); }}
              >
                Remove {describeKey(badgeMenu.key, index)} from group
              </button>
            </div>
          );
        })()}
        <EditorSplitter height={editorHeight} onChange={setEditorHeight} />
        <GroupEditor
          meta={meta}
          index={index}
          recon={recon}
          warnings={warnings}
          labelCovers={labelCovers}
          onPreviewProp={previewProp}
          onPlayEffects={() => {
            const at = meta.groups.findIndex((g) => g.id === s.activeGroupId);
            if (at < 0) return;
            useSetup.getState().setPreview(at + 1);
            setReplayKind("play");
            setReplay((n) => n + 1);
          }}
        />
      </div>

      <div className="col">
        <div className="tabs" role="tablist">
          {(["groups", "props", "references"] as const).map((t) => (
            <button key={t} role="tab" aria-selected={tab === t} className={tab === t ? "on" : ""} onClick={() => setTab(t)}>
              {t === "groups" ? "Groups" : t === "props" ? `Props${meta.props?.length ? ` (${meta.props.length})` : ""}` : `References${meta.references.length ? ` (${meta.references.length})` : ""}`}
            </button>
          ))}
        </div>
        {tab === "groups" && <GroupPanel meta={meta} index={index} recon={recon} warnings={warnings} thumbs={thumbs} />}
        {tab === "props" && <PropsPanel meta={meta} box={canvasBox} onAddImages={(f, at) => void addImages(f, at)} onPickShared={() => setSharedOpen(true)} message={propMsg} focusText={focusText} onPreview={previewProp} />}
        {tab === "references" && <ReferencesPanel meta={meta} />}
      </div>

      {asking && (
        <Modal title="Save your changes before presenting?" onClose={() => setAsking(false)}>
          <p>
            The control screen shows the version saved on disk. You have unsaved changes, so presenting now without saving would show the
            older version.
          </p>
          <div className="buttons">
            <button onClick={() => setAsking(false)}>Cancel</button>
            <button
              className="danger"
              title="Present the version on disk. Your unsaved changes are lost."
              onClick={() => goPresent()} // the unsaved edits are dropped when this page closes
            >
              Discard changes and present
            </button>
            <button className="primary" onClick={() => void saveAndPresent()}>Save and present</button>
          </div>
        </Modal>
      )}

      {blocker.state === "blocked" && (
        <Modal title="Unsaved changes" onClose={() => blocker.reset()}>
          <p>Leave without saving your changes to "{s.name}"?</p>
          <div className="buttons">
            <button onClick={() => blocker.reset()}>Stay</button>
            <button className="danger" onClick={() => blocker.proceed()}>Discard changes</button>
            <button className="primary" onClick={() => void s.save().then((ok) => ok && blocker.proceed())}>Save and leave</button>
          </div>
        </Modal>
      )}

      {s.missing && (
        <Modal title="Files deleted outside the app" onClose={() => useSetup.setState({ missing: false })}>
          <p>The files for "{s.name}" are no longer in the library folder. Write them again from what is on screen, or keep editing without saving?</p>
          <div className="buttons">
            <button onClick={() => useSetup.setState({ missing: false })}>Keep editing</button>
            <button className="primary" onClick={() => void s.recreate()}>Recreate files</button>
          </div>
        </Modal>
      )}

      {s.conflict && (
        <Modal title="Files changed on disk" onClose={() => useSetup.setState({ conflict: false })}>
          <p>"{s.name}" was changed outside the app since you opened it. Overwrite those changes, or reload and lose your edits?</p>
          <div className="buttons">
            <button onClick={() => useSetup.setState({ conflict: false })}>Cancel</button>
            <button onClick={() => void s.load(s.name)}>Reload from disk</button>
            <button className="danger" onClick={() => void s.save({ overwrite: true })}>Overwrite</button>
          </div>
        </Modal>
      )}
    </div>
  );
}
