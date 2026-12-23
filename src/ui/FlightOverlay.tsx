import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { cameraBetween, cssPerspective, cssPlaneTransform, cssSceneTransform, flowLayout } from "../model/flowMap";

/** How far the camera pulls back in the middle of a fly, in page heights: enough to see both pages side by side. */
const ARC = 1.1;

interface Props {
  /** What the window showed when the change began, and what it shows once it has arrived (null until it is ready). */
  from: HTMLElement;
  to: HTMLElement | null;
  /** Where the two stages are in the flow (indexes of the runs) and how many runs there are, so the scene matches the map. */
  fromRun: number;
  toRun: number;
  runs: number;
  /** Seconds the flight takes, from the moment `to` is there. */
  seconds: number;
  onDone(): void;
}

/**
 * The fly transition (Phase 43.4, DESIGN.md section 30): two frozen copies of the window in a CSS 3D scene, and a camera that moves
 * from the first to the second (`cameraBetween`, pulled back in the middle) and rests flat on the second, which is exactly what the live
 * window shows, so taking the overlay away changes nothing. Until `to` is ready the first copy sits at rest, covering the window
 * while the new page is drawn underneath. It takes no input and is ignored by the pan and pen handlers.
 */
export function FlightOverlay({ from, to, fromRun, toRun, runs, seconds, onDone }: Props) {
  const scene = useRef<HTMLDivElement>(null);
  const a = useRef<HTMLDivElement>(null);
  const b = useRef<HTMLDivElement>(null);
  const done = useRef(onDone);
  done.current = onDone;
  const W = window.innerWidth;
  const H = window.innerHeight;
  const layout = useMemo(() => flowLayout(Math.max(runs, fromRun + 1, toRun + 1, 2), { aspect: W / H }), [runs, fromRun, toRun, W, H]);

  // the first copy is in place, at rest, before the first paint
  useLayoutEffect(() => {
    a.current!.replaceChildren(from);
    scene.current!.style.transform = cssSceneTransform(layout.rest[fromRun], layout.fov, H);
  }, [from, layout, fromRun, H]);

  // once the second copy is ready, fly
  useEffect(() => {
    if (!to) return;
    b.current!.replaceChildren(to);
    const ms = Math.max(0, seconds * 1000);
    const t0 = performance.now();
    let raf = 0;
    const frame = (now: number) => {
      const t = ms === 0 ? 1 : Math.min(1, (now - t0) / ms);
      scene.current!.style.transform = cssSceneTransform(cameraBetween(layout.rest[fromRun], layout.rest[toRun], t, ARC), layout.fov, H);
      if (t < 1) raf = requestAnimationFrame(frame);
      else done.current();
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [to, seconds, layout, fromRun, toRun, H]);

  const box = (run: number): React.CSSProperties => ({ left: -W / 2, top: -H / 2, width: W, height: H, transform: cssPlaneTransform(layout.planes[run], H) });
  return (
    <div className="flight" data-testid="flight" data-phase={to ? "fly" : "prepare"} data-no-draw data-no-flight aria-hidden="true" style={{ perspective: `${cssPerspective(layout.fov, H)}px` }}>
      <div className="flight-scene" ref={scene}>
        <div className="flight-box" data-testid="flight-from" ref={a} style={box(fromRun)} />
        <div className="flight-box" data-testid="flight-to" ref={b} style={box(toRun)} />
      </div>
    </div>
  );
}
