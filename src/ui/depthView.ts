// The WebGL scene of the depth view (Phase 45, DESIGN.md section 31): the diagram as a stack of layers in depth, one plane per group, a
// perspective camera that swoops to the newest group on each step, and a shader that blurs the layers away from the focus. Together with
// flowFx.ts this is where Three.js is used; it is loaded with a dynamic `import()` only when the presenter picks the depth view.
//
// Everything that can be computed without a GPU is in src/model/depth.ts (layer plan, camera pose and path, blur, raster size) and unit tested.
import { CanvasTexture, CircleGeometry, Color, InstancedMesh, LinearMipmapLinearFilter, LinearFilter, LinearSRGBColorSpace, Matrix4, Mesh, MeshBasicMaterial, PerspectiveCamera, PlaneGeometry, Scene, ShaderMaterial, Texture, Vector3, WebGLRenderer } from "three";
import { blurLod, DEFAULT_FOV, DEFAULT_GAP, layerOpacity, layerShade, layerZ, MAX_PACKETS, MAX_QUEUED, packetAt, packetPlan, pathBetween, pointOnPolyline, polylineLength, poseAt, queueLength, waitingAt, type DiagramBox, type PacketEdge, type PacketRun, type Pose, type TrafficMap } from "../model/depth";
import type { Stroke } from "../model/drawing";
import { reducedMotion } from "./propLayer";

const VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

// A texture read at a chosen mipmap level is a blur: the farther a layer is from the focus plane, the higher the level.
// The image is premultiplied by alpha, so the blur does not drag dark fringes in from the transparent pixels.
const FRAG = /* glsl */ `
uniform sampler2D map;
uniform float lod;
uniform float opacity;
uniform float shade;
varying vec2 vUv;
void main() {
  vec4 c = textureLod(map, vUv, lod);
  gl_FragColor = vec4(c.rgb * shade, c.a) * opacity;
}`;

export interface DepthViewOptions {
  host: HTMLElement;
  images: readonly (HTMLImageElement | null)[];
  boxes: readonly (DiagramBox | null)[];
  edges: readonly PacketEdge[];
  /** What the traffic stands for (Phase 48). */
  traffic?: TrafficMap;
  /** Pixel size for the pen texture. */
  size: { w: number; h: number };
  vb: DiagramBox;
  step: number;
  hideBase: boolean;
  /** Seconds a step takes to fly; 0 jumps. */
  seconds: number;
}

export interface DepthView {
  readonly canvas: HTMLCanvasElement;
  setStep(step: number, hideBase: boolean, seconds: number): void;
  resize(): void;
  /** The step's props as one image the size of the diagram, or null for none (Phase 46.1). */
  setProps(img: HTMLImageElement | null): void;
  /** The pen strokes, and the one being drawn, in diagram units (Phase 46.2). */
  setStrokes(strokes: readonly Stroke[], live: Stroke | null): void;
  /** A window point as a diagram point on the newest layer, and how many screen pixels one diagram unit covers there (Phase 46.2). */
  unproject(clientX: number, clientY: number): { p: [number, number]; scale: number } | null;
  /** The window's zoom (1 is the framing the step gives): above 1 the camera comes nearer (Phase 46.3). */
  setZoom(z: number): void;
  /** Packets along the connectors on or off (Phase 46.4). */
  setPackets(on: boolean): void;
  /** The highlighted elements as one image the size of the diagram (a glow), or null for none. */
  setHighlights(img: HTMLImageElement | null): void;
  /** Animated arrows: dots or dashes marching along the chosen connectors, by element key. */
  setFlows(flows: Readonly<Record<string, "dots" | "dashed">>): void;
  dispose(): void;
}

interface Layer {
  mesh: Mesh;
  mat: ShaderMaterial;
  tex: Texture;
  opacity: number;
  shade: number;
}

/** Creates the scene, or returns null when WebGL is not available (the flat diagram then stays on screen). */
export function createDepthView(o: DepthViewOptions): DepthView | null {
  let renderer: WebGLRenderer;
  try {
    renderer = new WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true }); // keeping the buffer lets the tests read the pixels
  } catch {
    return null;
  }
  renderer.outputColorSpace = LinearSRGBColorSpace; // the layers are already in display colours; nothing to convert
  renderer.setClearColor(0x000000, 0);
  const canvas = renderer.domElement;
  canvas.className = "depthview";
  canvas.dataset.depth = "ready";
  canvas.setAttribute("aria-hidden", "true");
  o.host.append(canvas);

  const scene = new Scene();
  const camera = new PerspectiveCamera(DEFAULT_FOV, 1, 0.01, 100);
  const aspect = o.vb.w / o.vb.h;
  const maxAniso = renderer.capabilities.getMaxAnisotropy();
  const layers: (Layer | null)[] = o.images.map((img, i) => {
    if (!img) return null;
    const tex = new Texture(img);
    tex.premultiplyAlpha = true;
    tex.generateMipmaps = true;
    tex.minFilter = LinearMipmapLinearFilter;
    tex.magFilter = LinearFilter;
    tex.anisotropy = maxAniso;
    tex.needsUpdate = true;
    const mat = new ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, depthTest: false, uniforms: { map: { value: tex }, lod: { value: 0 }, opacity: { value: 0 }, shade: { value: 1 } } });
    mat.premultipliedAlpha = true;
    const mesh = new Mesh(new PlaneGeometry(aspect, 1), mat);
    mesh.position.z = layerZ(i, DEFAULT_GAP);
    mesh.renderOrder = i;
    scene.add(mesh);
    return { mesh, mat, tex, opacity: 0, shade: 1 };
  });

  // props and pen: one plane each, in front of the newest layer
  const overlayMat = (tex: Texture) => {
    const m = new ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, depthTest: false, uniforms: { map: { value: tex }, lod: { value: 0 }, opacity: { value: 1 }, shade: { value: 1 } } });
    m.premultipliedAlpha = true;
    return m;
  };
  const planeGeo = new PlaneGeometry(aspect, 1);
  let propsPlane: { mesh: Mesh; tex: Texture } | null = null;
  const pen = document.createElement("canvas");
  pen.width = o.size.w;
  pen.height = o.size.h;
  const penTex = new CanvasTexture(pen);
  penTex.premultiplyAlpha = true;
  penTex.minFilter = LinearFilter;
  penTex.generateMipmaps = false;
  const penMesh = new Mesh(planeGeo, overlayMat(penTex));
  penMesh.renderOrder = 1000;
  scene.add(penMesh);

  // packets: one instanced mesh, every dot a small disc that rides a connector toward its arrowhead
  const packetMesh = new InstancedMesh(new CircleGeometry(1, 10), new MeshBasicMaterial({ transparent: true, depthTest: false, depthWrite: false }), MAX_PACKETS + MAX_QUEUED);
  packetMesh.renderOrder = 900;
  packetMesh.count = 0;
  packetMesh.frustumCulled = false;
  scene.add(packetMesh);
  let packetsOn = false;
  // animated arrows: a train of dots or dashes on each flagged connector, drawn over the newest layer
  const MAX_FLOW = 3000;
  const flowMesh = new InstancedMesh(new CircleGeometry(1, 10), new MeshBasicMaterial({ transparent: true, depthTest: false, depthWrite: false }), MAX_FLOW);
  flowMesh.renderOrder = 950;
  flowMesh.count = 0;
  flowMesh.frustumCulled = false;
  scene.add(flowMesh);
  let flowMap: Readonly<Record<string, "dots" | "dashed">> = {};
  let hlPlane: { mesh: Mesh; tex: Texture } | null = null;
  const FLOW_DOT = new Color().setHex(0xb7472a, LinearSRGBColorSpace), FLOW_DASH = new Color().setHex(0x111827, LinearSRGBColorSpace);
  /** When each layer was first shown, for how long its queues have been building. */
  const sinceLayer = new Map<number, number>();
  let runs: PacketRun[] = [];
  const mtx = new Matrix4();
  // the output is not colour-converted (the layers are already display colours), so the dots' colours are set as they are
  const ACCENT = new Color().setHex(0x2563eb, LinearSRGBColorSpace), QUIET = new Color().setHex(0x64748b, LinearSRGBColorSpace), WAIT = new Color().setHex(0xf59e0b, LinearSRGBColorSpace), FAIL = new Color().setHex(0xdc2626, LinearSRGBColorSpace);
  const rebuildPackets = () => {
    runs = packetsOn ? packetPlan(o.edges, step, { traffic: o.traffic }) : [];
    // a connector's packets are drawn from the first instance on, its waiting ones after them, so the count moves with the queues
    packetMesh.count = runs.reduce((n, r) => n + r.count, 0);
    for (let i = 0; i < MAX_PACKETS + MAX_QUEUED; i++) packetMesh.setColorAt(i, QUIET);
    if (packetMesh.instanceColor) packetMesh.instanceColor.needsUpdate = true;
    for (const k of [...sinceLayer.keys()]) if (k > step) sinceLayer.delete(k); // a layer shown again starts its queues over
  };
  let zoom = 1;
  const opts = () => ({ windowAspect: Math.max(0.2, innerWidth / Math.max(1, innerHeight)) });
  const poseFor = (s: number): Pose => {
    const base = poseAt(s, o.boxes, o.vb, opts());
    if (zoom === 1) return base; // nearer or farther along the line of sight
    const k = 1 / zoom;
    return { target: base.target, pos: { x: base.target.x + (base.pos.x - base.target.x) * k, y: base.target.y + (base.pos.y - base.target.y) * k, z: base.target.z + (base.pos.z - base.target.z) * k } };
  };
  let step = o.step;
  let hideBase = o.hideBase;
  let from: Pose = poseFor(step);
  let to: Pose = from;
  let startedAt = 0;
  let seconds = 0;
  let current: Pose = from;
  let raf = 0;
  let last = performance.now();
  const still = reducedMotion();
  let dead = false;
  let strokeCount = 0;

  const draw = (now: number) => {
    raf = 0;
    if (dead) return;
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    const t = seconds > 0 ? Math.min(1, (now - startedAt) / (seconds * 1000)) : 1;
    current = pathBetween(from, to, t);
    const fd = Math.hypot(current.pos.x - current.target.x, current.pos.y - current.target.y, current.pos.z - current.target.z);
    const sway = still ? 0 : Math.sin(now / 2600) * 0.012 * fd;
    camera.position.set(current.pos.x + sway, current.pos.y + (still ? 0 : Math.cos(now / 3100) * 0.006 * fd), current.pos.z);
    camera.lookAt(current.target.x, current.target.y, current.target.z);
    // Every layer is shrunk toward the camera's line of sight so that, from where the camera is, it covers exactly what the focused layer
    // covers. Layers still sit at different depths (blur, shade, the fly), but a box on one and an arrow on another stay joined.
    const camX = camera.position.x, camY = camera.position.y, camZ = camera.position.z, zFocus = current.target.z;
    const flat = (zi: number) => {
      const s = (camZ - zi) / Math.max(1e-3, camZ - zFocus);
      return { s, x: camX * (1 - s), y: camY * (1 - s), ok: camZ - zi > 1e-3 };
    };
    let moving = t < 1;
    const lods: number[] = [];
    layers.forEach((l, i) => {
      if (!l) { lods.push(0); return; }
      const goalOpacity = layerOpacity(i, step, hideBase);
      const goalShade = layerShade(i, step);
      const k = seconds > 0 ? Math.min(1, dt * 7) : 1;
      l.opacity += (goalOpacity - l.opacity) * k;
      l.shade += (goalShade - l.shade) * k;
      if (Math.abs(goalOpacity - l.opacity) > 0.004 || Math.abs(goalShade - l.shade) > 0.004) moving = true;
      else { l.opacity = goalOpacity; l.shade = goalShade; }
      const lod = blurLod(layerZ(i, DEFAULT_GAP), current.target.z, fd);
      lods.push(lod);
      l.mat.uniforms.lod.value = lod;
      l.mat.uniforms.opacity.value = l.opacity;
      l.mat.uniforms.shade.value = l.shade;
      const f = flat(layerZ(i, DEFAULT_GAP));
      l.mesh.scale.set(f.s, f.s, 1);
      l.mesh.position.set(f.x, f.y, layerZ(i, DEFAULT_GAP));
      l.mesh.visible = l.opacity > 0.002 && f.ok;
    });
    const zTop = layerZ(Math.min(step, layers.length - 1), DEFAULT_GAP);
    const fPen = flat(zTop + 0.004), fProps = flat(zTop + 0.002);
    penMesh.scale.set(fPen.s, fPen.s, 1);
    penMesh.position.set(fPen.x, fPen.y, zTop + 0.004);
    if (propsPlane) {
      propsPlane.mesh.scale.set(fProps.s, fProps.s, 1);
      propsPlane.mesh.position.set(fProps.x, fProps.y, zTop + 0.002);
    }
    if (hlPlane) {
      const fh = flat(zTop + 0.001);
      hlPlane.mesh.scale.set(fh.s, fh.s, 1);
      hlPlane.mesh.position.set(fh.x, fh.y, zTop + 0.001);
    }
    {
      // 16 units between marks, moving 22 units a second (the flat view's .7 to .8 s per 16-unit dash period)
      let n = 0;
      const ff = flat(zTop + 0.003);
      const phase = still ? 0 : ((now / 1000) * 22) % 16;
      for (const e of o.edges) {
        const style = e.key ? flowMap[e.key] : undefined;
        if (!style || e.layer > step) continue;
        const total = polylineLength(e.pts);
        const dash = style === "dashed";
        for (let d = phase; d < total && n < MAX_FLOW; d += 16) {
          const [x, y] = pointOnPolyline(e.pts, d);
          const [x2, y2] = pointOnPolyline(e.pts, Math.min(total, d + 1));
          const ang = Math.atan2(-(y2 - y), x2 - x);
          const wx = (x - (o.vb.x + o.vb.w / 2)) / o.vb.h, wy = -(y - (o.vb.y + o.vb.h / 2)) / o.vb.h;
          const sx = (dash ? 5 : 3) / o.vb.h, sy = (dash ? 1.8 : 3) / o.vb.h;
          mtx.makeRotationZ(ang).scale(new Vector3(sx * ff.s, sy * ff.s, 1)).setPosition(wx * ff.s + ff.x, wy * ff.s + ff.y, zTop + 0.003);
          flowMesh.setMatrixAt(n, mtx);
          flowMesh.setColorAt(n, dash ? FLOW_DASH : FLOW_DOT);
          n++;
        }
      }
      flowMesh.count = n;
      flowMesh.instanceMatrix.needsUpdate = true;
      if (flowMesh.instanceColor) flowMesh.instanceColor.needsUpdate = true;
    }
    let moods = { moving: 0, waiting: 0, failed: 0 };
    if (runs.length > 0) {
      const tNow = still ? 0 : now / 1000;
      let i = 0;
      const place = (e: PacketEdge, d: number, rad: number, z: number, color: Color) => {
        const [x, y] = pointOnPolyline(e.pts, d);
        const wx = (x - (o.vb.x + o.vb.w / 2)) / o.vb.h, wy = -(y - (o.vb.y + o.vb.h / 2)) / o.vb.h;
        const f = flat(z);
        mtx.makeScale(rad * f.s, rad * f.s, 1).setPosition(wx * f.s + f.x, wy * f.s + f.y, z);
        packetMesh.setMatrixAt(i, mtx);
        packetMesh.setColorAt(i, color);
        i++;
      };
      for (const r of runs) {
        const e = o.edges[r.edge]!;
        const l = layers[e.layer];
        if (!sinceLayer.has(e.layer) && l && l.opacity > 0.5) sinceLayer.set(e.layer, now);
        const age = still ? 12 : sinceLayer.has(e.layer) ? (now - sinceLayer.get(e.layer)!) / 1000 : 0;
        const q = queueLength(r, age);
        const vis = l ? Math.max(0, l.opacity - lods[e.layer]! / 4) : 0; // packets fade with their layer and are gone when it is blurred away
        const base = ((r.newest ? 3.6 : 2.4) / o.vb.h) * vis;
        const z = layerZ(e.layer, DEFAULT_GAP) + 0.003;
        for (let j = 0; j < r.count; j++) {
          const st = packetAt(r, j, tNow, q);
          moods[st.mood]++;
          place(e, st.d, base * st.scale, z, st.mood === "failed" ? FAIL : r.newest ? ACCENT : QUIET);
        }
        // the packets waiting in front of the node: standing still, bumper to bumper, a little bigger so the pile reads
        for (let w = 0; w < q && i < packetMesh.instanceMatrix.count; w++) {
          moods.waiting++;
          place(e, waitingAt(r, w), base * 1.25, z, WAIT);
        }
      }
      packetMesh.count = i;
      packetMesh.instanceMatrix.needsUpdate = true;
      if (packetMesh.instanceColor) packetMesh.instanceColor.needsUpdate = true;
    } else packetMesh.count = 0;

    renderer.render(scene, camera);
    // what the tests read: the step, the camera, and how blurred each layer is
    canvas.dataset.depthState = JSON.stringify({ step, moving, packets: packetMesh.count, moods, props: !!propsPlane, glow: !!hlPlane, flowMarks: flowMesh.count, strokes: strokeCount, zoom, pos: current.pos, target: current.target, lods: lods.map((x) => Math.round(x * 100) / 100), opacity: layers.map((l) => (l ? Math.round(l.opacity * 100) / 100 : 0)) });
    if (moving || !still || packetMesh.count > 0 && !still) raf = requestAnimationFrame(draw);
  };
  const kick = () => { if (!raf && !dead) { last = performance.now(); raf = requestAnimationFrame(draw); } };

  const resize = () => {
    const W = innerWidth, H = innerHeight;
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
    renderer.setSize(W, H, false);
    camera.aspect = W / H;
    camera.updateProjectionMatrix();
    to = poseFor(step);
    from = to;
    seconds = 0;
    kick();
  };
  resize();
  // the first picture is where the step says, without a flight
  kick();

  return {
    canvas,
    resize,
    setProps(img) {
      if (propsPlane) { scene.remove(propsPlane.mesh); propsPlane.tex.dispose(); (propsPlane.mesh.material as ShaderMaterial).dispose(); propsPlane = null; }
      if (img) {
        const tex = new Texture(img);
        tex.premultiplyAlpha = true;
        tex.minFilter = LinearFilter;
        tex.generateMipmaps = false;
        tex.needsUpdate = true;
        const mesh = new Mesh(planeGeo, overlayMat(tex));
        mesh.renderOrder = 990;
        scene.add(mesh);
        propsPlane = { mesh, tex };
      }
      kick();
    },
    setStrokes(strokes, live) {
      const c = pen.getContext("2d")!;
      c.clearRect(0, 0, pen.width, pen.height);
      const k = pen.width / o.vb.w;
      c.setTransform(k, 0, 0, k, -o.vb.x * k, -o.vb.y * k);
      c.lineCap = "round";
      c.lineJoin = "round";
      for (const st of live ? [...strokes, live] : strokes) {
        if (st.points.length === 0) continue;
        c.strokeStyle = st.color;
        c.fillStyle = st.color;
        c.lineWidth = st.width;
        if (st.points.length === 1) {
          c.beginPath();
          c.arc(st.points[0]![0], st.points[0]![1], st.width / 2, 0, Math.PI * 2);
          c.fill();
          continue;
        }
        c.beginPath();
        c.moveTo(st.points[0]![0], st.points[0]![1]);
        for (const q of st.points.slice(1)) c.lineTo(q[0], q[1]);
        c.stroke();
      }
      c.setTransform(1, 0, 0, 1, 0, 0);
      penTex.needsUpdate = true;
      strokeCount = strokes.length;
      kick();
    },
    unproject(clientX, clientY) {
      const r = canvas.getBoundingClientRect();
      if (!(r.width > 0 && r.height > 0)) return null;
      camera.updateMatrixWorld();
      const zPlane = layerZ(Math.min(step, layers.length - 1), DEFAULT_GAP) + 0.004;
      const hit = (px: number, py: number) => {
        const near = new Vector3(((px - r.left) / r.width) * 2 - 1, -(((py - r.top) / r.height) * 2 - 1), 0.5).unproject(camera);
        const dir = near.sub(camera.position).normalize();
        if (Math.abs(dir.z) < 1e-6) return null;
        const t = (zPlane - camera.position.z) / dir.z;
        return t > 0 ? camera.position.clone().addScaledVector(dir, t) : null;
      };
      const a = hit(clientX, clientY), b = hit(clientX + 1, clientY);
      if (!a || !b) return null;
      const unitsPerPx = Math.abs(b.x - a.x) * o.vb.h; // a world unit is one layer height
      if (!(unitsPerPx > 0)) return null;
      return { p: [o.vb.x + o.vb.w / 2 + a.x * o.vb.h, o.vb.y + o.vb.h / 2 - a.y * o.vb.h], scale: 1 / unitsPerPx };
    },
    setZoom(z) {
      const c = Math.min(4, Math.max(0.25, z));
      if (c === zoom) return;
      zoom = c;
      to = poseFor(step);
      from = to;
      seconds = 0;
      kick();
    },
    setHighlights(img) {
      if (hlPlane) { scene.remove(hlPlane.mesh); hlPlane.tex.dispose(); (hlPlane.mesh.material as ShaderMaterial).dispose(); hlPlane = null; }
      if (img) {
        const tex = new Texture(img);
        tex.premultiplyAlpha = true;
        tex.minFilter = LinearFilter;
        tex.generateMipmaps = false;
        tex.needsUpdate = true;
        const mesh = new Mesh(planeGeo, overlayMat(tex));
        mesh.renderOrder = 940;
        scene.add(mesh);
        hlPlane = { mesh, tex };
      }
      kick();
    },
    setFlows(flows) {
      flowMap = flows;
      kick();
    },
    setPackets(on) {
      if (on === packetsOn) return;
      packetsOn = on;
      rebuildPackets();
      kick();
    },
    setStep(s, hide, secs) {
      if (s === step && hide === hideBase) return;
      from = current;
      step = s;
      hideBase = hide;
      to = poseFor(s);
      seconds = still ? 0 : secs;
      startedAt = performance.now();
      rebuildPackets();
      kick();
    },
    dispose() {
      dead = true;
      cancelAnimationFrame(raf);
      penTex.dispose();
      packetMesh.dispose();
      flowMesh.dispose();
      if (hlPlane) hlPlane.tex.dispose();
      if (propsPlane) propsPlane.tex.dispose();
      for (const l of layers) if (l) { l.tex.dispose(); l.mat.dispose(); l.mesh.geometry.dispose(); }
      renderer.dispose();
      canvas.remove();
    },
  };
}
