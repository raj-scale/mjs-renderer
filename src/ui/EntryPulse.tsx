import { useEffect, useRef } from "react";
import { flowLayout } from "../model/flowMap";
import { reducedMotion } from "./propLayer";

const PULSE_MS = 800;

/**
 * A ring that spreads from the middle of the window and fades (Phase 43.6), played when a page has just been entered by a fly or from the
 * map. It is drawn by the WebGL layer, which is loaded when the presenter has the glow on; where WebGL is missing, or the system asks for
 * reduced motion, it does nothing. It takes no input and is gone by itself.
 */
export function EntryPulse({ onDone }: { onDone(): void }) {
  const host = useRef<HTMLDivElement>(null);
  const done = useRef(onDone);
  done.current = onDone;
  useEffect(() => {
    if (reducedMotion()) { done.current(); return; }
    let dead = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let dispose: (() => void) | undefined;
    const W = window.innerWidth;
    const H = window.innerHeight;
    const lay = flowLayout(1, { aspect: W / H });
    void import("./flowFx").then((m) => {
      if (dead || !host.current) return;
      const fx = m.createFlowFx({ host: host.current, W, H, fov: lay.fov, links: [], current: 0, camera: lay.rest[0] });
      if (!fx) { done.current(); return; }
      dispose = fx.dispose;
      fx.pulse(PULSE_MS);
      timer = setTimeout(() => done.current(), PULSE_MS + 60);
    });
    return () => {
      dead = true;
      clearTimeout(timer);
      dispose?.();
    };
  }, []);
  return <div ref={host} className="entry-pulse" data-testid="entry-pulse" data-no-draw data-no-flight aria-hidden="true" />;
}
