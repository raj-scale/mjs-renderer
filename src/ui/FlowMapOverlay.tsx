import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { cameraBetween, cssPerspective, MAX_PAGE_SCALE, MIN_PAGE_SCALE, cssPlaneTransform, cssSceneTransform, flowLayout, flowLinks, transitionAfter, type StageRun, type Vec3 } from "../model/flowMap";
import type { FlowFx } from "./flowFx";
import type { Layout } from "../diagram/direction";
import type { Effective } from "./useFlow";
import { StageThumb } from "./StageThumb";
import { reducedMotion } from "./propLayer";

const IN_MS = 700;
const OUT_MS = 600;
const SCALE_MS = 420;
const NO_FIRED: string[] = [];

interface Props {
  /** True while the map is open; false makes it dive back into the current stage and go. */
  open: boolean;
  runs: readonly StageRun[];
  /** The run the flow is in now. */
  current: number;
  /** What each run shows: the stage as it was left, and the current one as it is now. */
  effs: readonly Effective[];
  layout: Layout;
  /** The glow (Phase 43.6): a WebGL layer with glowing connectors, loaded when it is first needed. */
  glow?: boolean;
  /** The page the presenter highlighted (a run index), shown with an amber frame. */
  highlight?: number | null;
  /** The presenter's own copy (control screen): pages take the pointer and a right click reports the page and where. */
  onContext?(run: number, x: number, y: number): void;
  /** Page sizes chosen by the presenter, by run (absent is 1). The pages make room for a bigger one. */
  scales?: readonly number[];
  /** The presenter clicked a page: it takes the focus (the presenter's copy only). */
  onSelect?(run: number): void;
  /** The presenter pulled a page's corner: its new scale. Present only on the presenter's copy, which shows the corner handles. */
  onScale?(run: number, scale: number): void;
  /** Draw inside a box of this size (the presenter's copy, in the main area) instead of over the whole window. */
  box?: { w: number; h: number };
  /** Called when the dive back has finished and the overlay can be taken away. */
  onGone(): void;
}

const effectWords = (effect: string, duration?: number) => {
  const secs = duration !== undefined ? ` ${duration}s` : "";
  return effect === "thumbnail" ? `Next: shrinks to a thumbnail${secs}` : effect === "fly" ? `Next: flies${secs}` : `Next: fades${secs}`;
};

/**
 * The flow map (Phase 43.5, DESIGN.md section 30): every stage of the flow as a read-only page in one CSS 3D scene, the camera pulled
 * back to see them all, the current stage lit and each one captioned with what it is and how it goes out. Opening eases the camera back
 * from the current stage; closing dives back into it and fades away. It takes no input (the presenter drives it from the control
 * screen), and the window under it changes pages at once while it is up. It uses `flowLayout` like the fly, without the depth offset.
 */
export function FlowMapOverlay({ open, runs, current, effs, layout, glow = false, highlight = null, onContext, scales, onScale, onSelect, box, onGone }: Props) {
  const W = box?.w ?? window.innerWidth;
  const H = box?.h ?? window.innerHeight;
  // a flat grid: the small depth that gives the fly its feel would make every other page look smaller and out of line on a map
  const base = useMemo(() => flowLayout(runs.length, { aspect: W / H, depthStagger: 0 }), [runs.length, W, H]);
  const scalesKey = (scales ?? []).join(",");
  const lay = useMemo(() => flowLayout(runs.length, { aspect: W / H, depthStagger: 0, scales }), [runs.length, W, H, scalesKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const layRef = useRef(lay);
  layRef.current = lay;
  const dragging = useRef(false);
  const root = useRef<HTMLDivElement>(null);
  const scene = useRef<HTMLDivElement>(null);
  const cam = useRef<Vec3>(lay.rest[Math.min(current, lay.rest.length - 1)]);
  const opacity = useRef(0);
  const raf = useRef(0);
  const currentRef = useRef(current);
  currentRef.current = current;
  const goneRef = useRef(onGone);
  goneRef.current = onGone;

  const fx = useRef<FlowFx | null>(null);
  const paint = () => {
    if (!scene.current || !root.current) return;
    scene.current.style.transform = cssSceneTransform(cam.current, lay.fov, H);
    root.current.style.opacity = String(opacity.current);
    fx.current?.setCamera(cam.current); // the WebGL layer follows the same camera
  };
  /** Moves the camera from where it is to `to` and the opacity to `fade`, then calls `then`. */
  const animate = (to: Vec3, fade: number, ms: number, then?: () => void) => {
    cancelAnimationFrame(raf.current);
    const from = cam.current;
    const o0 = opacity.current;
    const t0 = performance.now();
    const dur = reducedMotion() ? 0 : ms;
    const frame = (now: number) => {
      const t = dur === 0 ? 1 : Math.min(1, (now - t0) / dur);
      cam.current = cameraBetween(from, to, t, 0);
      opacity.current = o0 + (fade - o0) * t;
      paint();
      if (t < 1) raf.current = requestAnimationFrame(frame);
      else then?.();
    };
    raf.current = requestAnimationFrame(frame);
  };

  // start on the current stage (the window under it, so nothing seems to move), then ease back to see them all
  useLayoutEffect(() => {
    cam.current = layRef.current.rest[Math.min(currentRef.current, layRef.current.rest.length - 1)];
    opacity.current = 0;
    paint();
    return () => cancelAnimationFrame(raf.current);
  }, [base]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (open) animate(layRef.current.overview, 1, IN_MS);
    else animate(layRef.current.rest[Math.min(currentRef.current, layRef.current.rest.length - 1)], 0, OUT_MS, () => goneRef.current());
  }, [open, base]);
  // a page was made bigger or smaller: the pages glide to their new places (CSS transition) and the camera pulls back or in with them
  const openRef = useRef(open);
  openRef.current = open;
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    if (openRef.current) animate(lay.overview, 1, dragging.current ? 0 : SCALE_MS);
  }, [lay]); // eslint-disable-line react-hooks/exhaustive-deps // eslint-disable-line react-hooks/exhaustive-deps

  // the glow: the WebGL layer is loaded the first time it is needed, and without WebGL the map is simply without it
  useEffect(() => {
    if (!glow || !root.current) return;
    let dead = false;
    void import("./flowFx").then((m) => {
      if (dead || !root.current) return;
      const created = m.createFlowFx({ host: root.current, W, H, fov: lay.fov, links: flowLinks(lay), current: currentRef.current, camera: cam.current });
      if (created) fx.current = created;
    });
    return () => {
      dead = true;
      fx.current?.dispose();
      fx.current = null;
    };
  }, [glow, lay, W, H]);
  useEffect(() => {
    fx.current?.setCurrent(current);
  }, [current, glow]);

  return (
    <div ref={root} className="flowmap" data-testid="flow-map" data-open={open} data-no-draw data-no-flight data-interactive={!!onContext} aria-hidden={onContext ? undefined : true} style={{ perspective: `${cssPerspective(lay.fov, H)}px` }}>
      <div className="flowmap-scene" ref={scene}>
        {runs.map((run, i) => {
          const after = transitionAfter(runs, i);
          const isCurrent = i === current;
          return (
            <div
              key={run.index}
              className={`flowmap-plane${isCurrent ? " current" : ""}${highlight === i ? " hl" : ""}`}
              data-highlighted={highlight === i}
              onClick={onSelect ? () => onSelect(i) : undefined}
              onContextMenu={onContext ? (e) => { e.preventDefault(); onContext(i, e.clientX, e.clientY); } : undefined}
              data-testid="flow-map-plane"
              data-current={isCurrent}
              data-kind={run.stage.kind}
              style={{ left: -W / 2, top: -H / 2, width: W, height: H, transform: `${cssPlaneTransform(lay.planes[i], H)} scale(${lay.scale[i]})`, transition: dragging.current || reducedMotion() ? "none" : `transform ${SCALE_MS}ms cubic-bezier(.3,0,.7,1)`, fontSize: H * 0.07 }}
            >
              <div className="flowmap-body">
                <StageThumb inline eff={effs[i]} layout={layout} corner="br" size={0.22} open={false} fired={NO_FIRED} />
              </div>
              <div className="flowmap-caption" data-testid="flow-map-caption">
                <span className="flowmap-num">{i + 1}</span> {run.stage.kind === "page" ? run.stage.name : "This presentation"}
              </div>
              {onScale && (
                <div
                  className="flowmap-handle"
                  data-testid="flow-map-handle"
                  title="Drag to make this page bigger; the others make room"
                  onClick={(e) => e.stopPropagation()}
                  onPointerDown={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    const h = e.currentTarget;
                    h.setPointerCapture(e.pointerId);
                    dragging.current = true;
                    const el = h.closest<HTMLElement>(".flowmap-plane")!;
                    let px = e.clientX, py = e.clientY, loop = 0;
                    // follow the pointer: the handle is the page's corner, so the page grows by the ratio of (pointer to the page's far corner) over
                    // (handle to it). The map re-fits after each change, so this is repeated every frame and closes in on the pointer.
                    const tick = () => {
                      const r = el.getBoundingClientRect();
                      const hr = h.getBoundingClientRect();
                      const kx = (px - r.left) / Math.max(1, hr.left + hr.width / 2 - r.left);
                      const ky = (py - r.top) / Math.max(1, hr.top + hr.height / 2 - r.top);
                      const k = Math.max(0.2, Math.max(kx, ky));
                      if (Math.abs(k - 1) > 0.004) onScale(i, Math.max(MIN_PAGE_SCALE, Math.min(MAX_PAGE_SCALE, layRef.current.scale[i] * Math.pow(k, 0.5))));
                      loop = requestAnimationFrame(tick);
                    };
                    loop = requestAnimationFrame(tick);
                    const move = (ev: PointerEvent) => { px = ev.clientX; py = ev.clientY; };
                    const up = () => {
                      cancelAnimationFrame(loop);
                      dragging.current = false;
                      h.removeEventListener("pointermove", move);
                      h.removeEventListener("pointerup", up);
                      h.removeEventListener("pointercancel", up);
                    };
                    h.addEventListener("pointermove", move);
                    h.addEventListener("pointerup", up);
                    h.addEventListener("pointercancel", up);
                  }}
                />
              )}
              {after && <div className="flowmap-out" data-effect={after.effect}>{effectWords(after.effect, after.duration)}</div>}
            </div>
          );
        })}
      </div>
    </div>
  );
}
