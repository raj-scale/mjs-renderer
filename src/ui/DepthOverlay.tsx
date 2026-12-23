import { useEffect, useMemo, useRef, useState, type MutableRefObject } from "react";
import type { Rendered } from "../diagram/render";
import type { Offsets } from "../diagram/reposition";
import { layerKeys } from "../model/depth";
import type { ElementKey, Meta } from "../model/presentation";
import type { DepthView } from "./depthView";
import { rasterHighlights, rasterLayers, rasterProps, type Raster } from "./depthRaster";
import type { EffectView } from "./propLayer";

const FLY_SECONDS = 1.1;

interface Props {
  rendered: Rendered;
  meta: Pick<Meta, "base" | "groups">;
  step: number;
  hideBase: boolean;
  offsets?: Offsets;
  instant: boolean;
  /** The step's props, drawn as one plane in front of the newest layer (Phase 46.1). */
  fx?: EffectView;
  /** Highlighted elements (a glow) and animated arrows, owned by the control screen. */
  highlighted?: ReadonlySet<ElementKey>;
  flows?: Readonly<Record<ElementKey, "dots" | "dashed">>;
  /** The window's zoom (Phase 46.3). */
  zoom: number;
  /** Packets along the connectors (Phase 46.4). */
  packets: boolean;
  /** What the packets stand for (Phase 48). */
  traffic?: Meta["traffic"];
  /** The view, once it exists, for the pen to read the pointer through (Phase 46.2). */
  apiRef: MutableRefObject<DepthView | null>;
  /** True once the 3D picture is up (the flat diagram can go), false if it cannot be made (no WebGL): the flat diagram stays. */
  onReady(ok: boolean): void;
}

/**
 * The depth view (Phase 45): the diagram as layers in depth, drawn with Three.js over the whole window. It is built once per diagram (each
 * layer rasterised to an image), then a step only moves the camera. The flat diagram stays mounted underneath; this takes its place only
 * after the first frame, so there is never a blank window.
 */
export function DepthOverlay({ rendered, meta, step, hideBase, offsets, instant, fx, highlighted, flows, zoom, packets, traffic, apiRef, onReady }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<DepthView | null>(null);
  const [raster, setRaster] = useState<Raster | null>(null);
  const [built, setBuilt] = useState(0); // counts scenes made, so the props are drawn into each new one
  const latest = useRef({ step, hideBase, instant, onReady, zoom, packets, traffic });
  latest.current = { step, hideBase, instant, onReady, zoom, packets, traffic };
  const flowsRef = useRef(flows);
  flowsRef.current = flows;
  const keys = layerKeys(meta);
  const signature = JSON.stringify(keys);

  useEffect(() => {
    let dead = false;
    setRaster(null);
    rasterLayers(rendered, keys, offsets, () => dead).then(
      (r) => { if (!dead) { if (r) setRaster(r); else latest.current.onReady(false); } },
      () => { if (!dead) latest.current.onReady(false); },
    );
    return () => { dead = true; };
  }, [rendered, signature, offsets]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!raster || !host.current) return;
    let dead = false;
    void import("./depthView").then((m) => {
      if (dead || !host.current) return;
      const l = latest.current;
      const v = m.createDepthView({ host: host.current, images: raster.images, boxes: raster.boxes, edges: raster.edges, traffic: l.traffic, size: raster.size, vb: raster.vb, step: l.step, hideBase: l.hideBase, seconds: 0 });
      view.current = v;
      apiRef.current = v;
      v?.setZoom(l.zoom);
      v?.setPackets(l.packets);
      v?.setFlows(flowsRef.current ?? {});
      setBuilt((n) => n + 1);
      l.onReady(!!v);
    });
    const onResize = () => view.current?.resize();
    addEventListener("resize", onResize);
    return () => {
      dead = true;
      removeEventListener("resize", onResize);
      view.current?.dispose();
      view.current = null;
      apiRef.current = null;
    };
  }, [raster]);

  useEffect(() => {
    view.current?.setStep(step, hideBase, instant ? 0 : FLY_SECONDS);
  }, [step, hideBase, instant]);

  useEffect(() => { view.current?.setZoom(zoom); }, [zoom]);
  useEffect(() => { view.current?.setPackets(packets); }, [packets]);
  useEffect(() => { view.current?.setFlows(flows ?? {}); }, [flows, built]);

  // The glow plane: only highlighted elements of the groups shown so far, redrawn when they or the step change.
  const hlKey = useMemo(() => {
    const shown = new Set(keys.slice(0, step + 1).flat());
    return [...(highlighted ?? [])].filter((k) => shown.has(k)).sort().join("|");
  }, [highlighted, step, signature]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!built) return;
    let dead = false;
    const t = setTimeout(() => {
      rasterHighlights(rendered, new Set(hlKey ? hlKey.split("|") : []), offsets, keys.length, () => dead).then(
        (img) => { if (!dead) view.current?.setHighlights(img); },
        () => { /* no glow */ },
      );
    }, 60);
    return () => { dead = true; clearTimeout(t); };
  }, [built, hlKey, rendered, offsets]); // eslint-disable-line react-hooks/exhaustive-deps

  // The props plane: redrawn when what the step shows changes, a moment after, so a burst of changes is one picture.
  const fxKey = useMemo(() => (fx ? JSON.stringify([fx.props, [...fx.shown], Object.keys(fx.urls)]) : ""), [fx]);
  const fxRef = useRef(fx);
  fxRef.current = fx;
  useEffect(() => {
    if (!built) return;
    let dead = false;
    const t = setTimeout(() => {
      rasterProps(rendered, fxRef.current, keys.length, () => dead).then(
        (img) => { if (!dead) view.current?.setProps(img); },
        () => { /* the props are simply not drawn */ },
      );
    }, 90);
    return () => { dead = true; clearTimeout(t); };
  }, [built, fxKey, rendered]); // eslint-disable-line react-hooks/exhaustive-deps

  const meaningful = packets && !!traffic && Object.keys(traffic).length > 0;
  return (
    <div ref={host} className="depth-overlay" data-testid="depth-overlay" data-no-draw data-no-flight aria-hidden="true">
      {meaningful && (
        <div className="depth-legend" data-testid="depth-legend">
          <span><i style={{ background: "#2563eb" }} /> moving</span>
          <span><i style={{ background: "#f59e0b" }} /> waiting</span>
          <span><i style={{ background: "#dc2626" }} /> failed</span>
        </div>
      )}
    </div>
  );
}
