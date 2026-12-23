// The WebGL layer of the flow map (Phase 43.6, DESIGN.md section 30): glowing connectors with pulses travelling along them, and a ring that
// spreads when a page is entered. This is the only file that imports Three.js, and it is only ever loaded with a dynamic `import()` when
// the presenter switches the glow on, so the library is not part of the app's own bundle.
//
// It uses the same camera as the CSS 3D scene (a perspective camera that only translates, looking down -z, with the same vertical field
// of view and the same units: one world unit is one page height), so a point drawn here lands exactly where the CSS planes put it.
import { CircleGeometry, DoubleSide, Mesh, MeshBasicMaterial, PerspectiveCamera, RingGeometry, Scene, Vector2, Vector3, WebGLRenderer } from "three";
import { Line2 } from "three/addons/lines/Line2.js";
import { LineGeometry } from "three/addons/lines/LineGeometry.js";
import { LineMaterial } from "three/addons/lines/LineMaterial.js";
import { pointAlong, type FlowLink, type Vec3 } from "../model/flowMap";
import { reducedMotion } from "./propLayer";

const ACCENT = 0x2563eb;
const QUIET = 0x94a3b8;
const PULSE_PERIOD = 2.2; // seconds for a pulse to cross a connector

export interface FlowFxOptions {
  /** The element the canvas is added to (positioned, as large as the window). */
  host: HTMLElement;
  W: number;
  H: number;
  fov: number;
  links: readonly FlowLink[];
  /** The run the flow is in: its outgoing connector is the lit one. */
  current: number;
  camera: Vec3;
}

export interface FlowFx {
  readonly canvas: HTMLCanvasElement;
  setCamera(c: Vec3): void;
  setCurrent(run: number): void;
  /** A ring that spreads from the middle of the window and fades, over `ms`. */
  pulse(ms?: number): void;
  dispose(): void;
}

interface Drawn {
  link: FlowLink;
  halo: Line2;
  core: Line2;
  dot: Mesh;
  dotHalo: Mesh;
}

/** Creates the layer, or returns null when WebGL is not available (the map is then just without the glow). */
export function createFlowFx(o: FlowFxOptions): FlowFx | null {
  let renderer: WebGLRenderer;
  try {
    renderer = new WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true }); // the scene is tiny; keeping the buffer lets the tests read the pixels
  } catch {
    return null;
  }
  const { W, H } = o;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(W, H, false);
  renderer.setClearColor(0x000000, 0);
  const canvas = renderer.domElement;
  canvas.className = "flowfx";
  canvas.dataset.fx = "ready";
  canvas.setAttribute("aria-hidden", "true");
  o.host.append(canvas);

  const scene = new Scene();
  const camera = new PerspectiveCamera(o.fov, W / H, 0.01, 200);
  camera.position.set(o.camera.x, o.camera.y, o.camera.z);
  const resolution = new Vector2(W, H);
  const still = reducedMotion();

  const drawn: Drawn[] = o.links.map((link) => {
    const positions = [link.a.x, link.a.y, link.a.z, link.b.x, link.b.y, link.b.z];
    const line = (width: number) => {
      const g = new LineGeometry();
      g.setPositions(positions);
      const m = new LineMaterial({ color: QUIET, linewidth: width, transparent: true, opacity: 0.5, depthTest: false });
      m.resolution.copy(resolution);
      const l = new Line2(g, m);
      l.renderOrder = 1;
      return l;
    };
    const dotMat = () => new MeshBasicMaterial({ color: ACCENT, transparent: true, opacity: 0.9, depthTest: false });
    const dot = new Mesh(new CircleGeometry(0.03, 24), dotMat());
    const dotHalo = new Mesh(new CircleGeometry(0.075, 24), dotMat());
    dot.renderOrder = 3;
    dotHalo.renderOrder = 2;
    const d = { link, halo: line(16), core: line(3), dot, dotHalo };
    scene.add(d.halo, d.core, dotHalo, dot);
    return d;
  });

  let current = o.current;
  const style = () => {
    for (const d of drawn) {
      const lit = d.link.from === current; // the connector leaving the stage the flow is in
      const color = lit ? ACCENT : QUIET;
      (d.core.material as LineMaterial).color.setHex(color);
      (d.core.material as LineMaterial).opacity = lit ? 0.95 : 0.55;
      (d.halo.material as LineMaterial).color.setHex(color);
      (d.halo.material as LineMaterial).opacity = lit ? 0.22 : 0.08;
      (d.dot.material as MeshBasicMaterial).color.setHex(color);
      (d.dot.material as MeshBasicMaterial).opacity = lit ? 0.95 : 0.55;
      (d.dotHalo.material as MeshBasicMaterial).color.setHex(color);
      (d.dotHalo.material as MeshBasicMaterial).opacity = lit ? 0.28 : 0.1;
    }
  };
  style();

  // where the connector ends are on screen, in pixels: a diagnostic that the tests compare with the CSS planes
  const v = new Vector3();
  const report = () => {
    canvas.dataset.endpoints = JSON.stringify(
      drawn.map((d) => [d.link.a, d.link.b].map((p) => { v.set(p.x, p.y, p.z).project(camera); return [((v.x + 1) / 2) * W, ((1 - v.y) / 2) * H]; })),
    );
  };

  // the ring of an entry pulse, one at a time, in front of the camera so that one page height is one screen height
  let ring: { mesh: Mesh; t0: number; ms: number } | null = null;
  const removeRing = () => {
    if (!ring) return;
    scene.remove(ring.mesh);
    ring.mesh.geometry.dispose();
    (ring.mesh.material as MeshBasicMaterial).dispose();
    ring = null;
  };

  let raf = 0;
  let alive = true;
  const eye = 1 / (2 * Math.tan((o.fov * Math.PI) / 360)); // distance at which a page height fills the window
  const frame = (now: number) => {
    if (!alive) return;
    drawn.forEach((d, i) => {
      const t = still ? 0.5 : (((now / 1000 + i * 0.37) % PULSE_PERIOD) / PULSE_PERIOD);
      const e = t * t * (3 - 2 * t);
      const p = pointAlong(d.link, e);
      d.dot.position.set(p.x, p.y, p.z);
      d.dotHalo.position.set(p.x, p.y, p.z);
    });
    if (ring) {
      const u = Math.min(1, (now - ring.t0) / ring.ms);
      const s = 0.2 + 0.95 * (1 - (1 - u) * (1 - u));
      ring.mesh.scale.setScalar(s);
      ring.mesh.position.set(camera.position.x, camera.position.y, camera.position.z - eye);
      (ring.mesh.material as MeshBasicMaterial).opacity = 0.65 * (1 - u);
      if (u >= 1) removeRing();
    }
    renderer.render(scene, camera);
    raf = requestAnimationFrame(frame);
  };
  report();
  raf = requestAnimationFrame(frame);

  return {
    canvas,
    setCamera(c) {
      camera.position.set(c.x, c.y, c.z);
      camera.updateMatrixWorld();
      report();
    },
    setCurrent(run) {
      current = run;
      style();
    },
    pulse(ms = 800) {
      removeRing();
      const mesh = new Mesh(new RingGeometry(0.97, 1, 96), new MeshBasicMaterial({ color: ACCENT, transparent: true, opacity: 0.65, depthTest: false, side: DoubleSide }));
      mesh.renderOrder = 4;
      scene.add(mesh);
      ring = { mesh, t0: performance.now(), ms: Math.max(1, ms) };
    },
    dispose() {
      alive = false;
      cancelAnimationFrame(raf);
      removeRing();
      scene.traverse((obj) => {
        const m = obj as Mesh;
        m.geometry?.dispose?.();
        const mat = m.material as MeshBasicMaterial | MeshBasicMaterial[] | undefined;
        if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
        else mat?.dispose?.();
      });
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    },
  };
}
