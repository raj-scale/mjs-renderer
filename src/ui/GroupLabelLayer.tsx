import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { collectObstacles, groupAnchor, viewBoxOfSvg, type ViewBox } from "../diagram/obstacles";
import type { DiagramIndex } from "../diagram/elements";
import { LABEL_FONT_PX, LABEL_PAD, lineBox, offsetFor, offsetPlacement, overlapsObstacles, placeLabel, type Obstacles, type Rect } from "../model/labelPlacement";
import { labelVisible, type Group } from "../model/presentation";
import { allElements } from "../model/tree";
import { readableOnWhite } from "./colors";

const FONT_FAMILY = 'system-ui, -apple-system, "Segoe UI", sans-serif';
let canvas: CanvasRenderingContext2D | null | undefined;
/** Measures text in the same font the label is drawn in. */
function measure(text: string): number {
  if (canvas === undefined) canvas = document.createElement("canvas").getContext("2d");
  if (!canvas) return text.length * LABEL_FONT_PX * 0.6;
  canvas.font = `700 ${LABEL_FONT_PX}px ${FONT_FAMILY}`;
  return canvas.measureText(text).width;
}

const NUDGE = 4;
const NUDGE_BIG = 20;

interface Props {
  /** The element index of the diagram this layer sits on. */
  index: DiagramIndex | null;
  /** The group whose label to show: the active one. Nothing is drawn for no group or a group without a label. */
  group: Group | undefined;
  color: string;
  /** Bumped when the diagram is rebuilt, so the label is placed again. */
  version?: number;
  /**
   * In the editor: the label can be dragged (or moved with the arrow keys) to place it by hand, and it is
   * shown, dimmed, even when it is switched off for the presentation.
   */
  editable?: boolean;
  /** Called with the new offset from the group when the label is moved by hand. */
  onMove?: (offset: { dx: number; dy: number }) => void;
  /** Called whenever the label's position changes, saying whether it covers part of the diagram. */
  onCovers?: (covers: boolean) => void;
}

interface Frame {
  left: number;
  top: number;
  width: number;
  height: number;
  vb: ViewBox;
}
interface Geometry {
  obstacles: Obstacles;
  anchor: Rect;
  groupId: string;
}

/**
 * The label of the active group: one line of bold text, larger than the diagram's own text, drawn on top of
 * the diagram in the diagram's units so it scales with it. By default it goes in the nearest free space beside
 * the group, where it covers no node, edge, edge label, or subgraph border or title (`placeLabel`). A group
 * can instead carry an offset from its own centre (placed by hand in the editor), which is respected exactly.
 * Put the layer inside a `position: relative` box that holds the diagram. Only one label exists at a time.
 */
export function GroupLabelLayer({ index, group, color, version = 0, editable = false, onMove, onCovers }: Props) {
  const layer = useRef<HTMLDivElement>(null);
  const [frame, setFrame] = useState<Frame | null>(null);
  const [geo, setGeo] = useState<Geometry | null>(null);
  const text = group?.label?.trim() ?? "";
  const wanted = !!group && !!text && (editable || labelVisible(group));
  const offset = group?.labelOffset;

  const findSvg = () => layer.current?.parentElement?.querySelector<SVGSVGElement>(".static-diagram svg, .diagram-host svg") ?? null;

  // What the label must avoid and where the group is. Depends on the diagram and the group, not on the text or its offset.
  useLayoutEffect(() => {
    const svg = findSvg();
    if (!group || !wanted || !index || !svg) return setGeo(null);
    const obstacles = collectObstacles(svg, index);
    const anchor = groupAnchor(svg, index, allElements(group));
    setGeo(obstacles && anchor ? { obstacles, anchor, groupId: group.id } : null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index, version, group?.id, wanted, group && allElements(group).join("|")]);

  // Where the label is, in diagram units: by hand if the group has an offset, otherwise the nearest free space.
  const placed = useMemo(() => {
    if (!geo || !group || geo.groupId !== group.id || !text) return null;
    const box = lineBox(text, measure);
    const pos = offset ? offsetPlacement(geo.anchor, box, offset) : placeLabel(geo.anchor, box, geo.obstacles);
    const rect: Rect = { left: pos.x, top: pos.y, right: pos.x + box.w, bottom: pos.y + box.h };
    return { x: pos.x, y: pos.y, box, hand: !!offset, covers: overlapsObstacles(rect, geo.obstacles) };
  }, [geo, group?.id, text, offset?.dx, offset?.dy]); // eslint-disable-line react-hooks/exhaustive-deps

  // Tell the editor whether the label covers something.
  const coversRef = useRef<boolean | null>(null);
  useEffect(() => {
    const now = placed ? placed.covers : false;
    if (coversRef.current !== now) {
      coversRef.current = now;
      onCovers?.(now);
    }
  }, [placed, onCovers]);

  // Where the diagram is on screen, relative to this layer; follows resizing and zooming.
  useLayoutEffect(() => {
    const svg = findSvg();
    const el = layer.current;
    if (!svg || !el) return;
    const update = () => {
      const s = svg.getBoundingClientRect(), l = el.getBoundingClientRect();
      const next: Frame = { left: s.left - l.left, top: s.top - l.top, width: s.width, height: s.height, vb: viewBoxOfSvg(svg) };
      setFrame((f) => (f && Math.abs(f.left - next.left) < 0.5 && Math.abs(f.top - next.top) < 0.5 && Math.abs(f.width - next.width) < 0.5 && Math.abs(f.height - next.height) < 0.5 && f.vb.w === next.vb.w ? f : next));
    };
    update();
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(update) : null;
    ro?.observe(svg);
    ro?.observe(el);
    window.addEventListener("resize", update);
    return () => {
      ro?.disconnect();
      window.removeEventListener("resize", update);
    };
  }, [index, version]);

  // ---- moving it by hand (editor only) ----
  const moveTo = (x: number, y: number) => {
    if (!geo || !placed) return;
    onMove?.(offsetFor(geo.anchor, placed.box, { x, y }));
  };
  const onPointerDown = (e: React.PointerEvent<SVGGElement>) => {
    if (!editable || e.button !== 0 || !frame || !placed) return;
    e.stopPropagation();
    e.preventDefault();
    const target = e.currentTarget;
    target.setPointerCapture(e.pointerId);
    target.focus();
    const scale = frame.width / frame.vb.w; // screen pixels per diagram unit
    const from = { x: e.clientX, y: e.clientY, at: { x: placed.x, y: placed.y } };
    let moved = false;
    const move = (m: PointerEvent) => {
      const dx = m.clientX - from.x, dy = m.clientY - from.y;
      if (!moved && Math.hypot(dx, dy) < 3) return; // a click does not place it by hand
      moved = true;
      moveTo(from.at.x + dx / scale, from.at.y + dy / scale);
    };
    const up = () => {
      target.removeEventListener("pointermove", move);
      target.removeEventListener("pointerup", up);
      target.removeEventListener("pointercancel", up);
    };
    target.addEventListener("pointermove", move);
    target.addEventListener("pointerup", up);
    target.addEventListener("pointercancel", up);
  };
  const onKeyDown = (e: React.KeyboardEvent) => {
    const d = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, [number, number]>)[e.key];
    if (!d || !placed) return;
    e.preventDefault();
    e.stopPropagation();
    const n = e.shiftKey ? NUDGE_BIG : NUDGE;
    moveTo(placed.x + d[0] * n, placed.y + d[1] * n);
  };

  const show = !!(frame && placed && group && wanted);

  // In the editor, selecting a group brings its label into view if it is off the visible part of the diagram.
  const labelEl = useRef<SVGGElement>(null);
  const shownFor = useRef<string | null>(null);
  useEffect(() => {
    const id = show && group ? group.id : null;
    if (id && id !== shownFor.current && editable) labelEl.current?.scrollIntoView({ block: "nearest", inline: "nearest" });
    shownFor.current = id;
  }, [show, group?.id, editable]); // eslint-disable-line react-hooks/exhaustive-deps
  const ink = readableOnWhite(color);
  const dimmed = editable && !!group && !labelVisible(group);
  return (
    <div ref={layer} className={`label-layer${editable ? " editable" : ""}`} aria-hidden={editable ? undefined : true} data-testid="group-label-layer">
      {show && (
        <svg className="group-label-svg" style={{ left: frame.left, top: frame.top, width: frame.width, height: frame.height }} viewBox={`${frame.vb.x} ${frame.vb.y} ${frame.vb.w} ${frame.vb.h}`}>
          <g
            ref={labelEl}
            key={group.id}
            className="group-label"
            data-testid="group-label"
            data-group={group.id}
            data-placement={placed.hand ? "hand" : "auto"}
            data-color={color}
            data-dimmed={dimmed ? "true" : "false"}
            data-x={placed.x}
            data-y={placed.y}
            data-w={placed.box.w}
            data-h={placed.box.h}
            opacity={dimmed ? 0.5 : 1}
            {...(editable ? { tabIndex: 0, role: "button", "aria-label": `Label “${placed.box.text}”. Drag to place it, or use the arrow keys.`, onPointerDown, onKeyDown, onMouseDown: (e: React.MouseEvent) => e.stopPropagation(), onClick: (e: React.MouseEvent) => e.stopPropagation() } : {})}
          >
            {editable && <rect x={placed.x} y={placed.y} width={placed.box.w} height={placed.box.h} fill="transparent" data-hit="true" />}
            <text
              x={placed.x + LABEL_PAD}
              y={placed.y + LABEL_PAD}
              fontFamily={FONT_FAMILY}
              fontSize={LABEL_FONT_PX}
              fontWeight={700}
              fill={ink}
              stroke="#ffffff"
              strokeWidth={5}
              strokeLinejoin="round"
              paintOrder="stroke"
              dominantBaseline="hanging"
            >
              {placed.box.text}
            </text>
          </g>
        </svg>
      )}
    </div>
  );
}
