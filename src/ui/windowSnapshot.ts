/**
 * A frozen copy of what the presentation window shows right now (Phase 43.4), for the fly transition: the diagram with its reveal state,
 * props, labels and pen strokes, the pinned props, and the thumbnail. It is a clone of the live elements, so it is exactly what the
 * audience sees, with no second render. It is as large as the window and shows the part the window is scrolled to.
 *
 * Elements marked `data-no-flight` (the fullscreen hint) are left out. Cloned ids duplicate the live ones for a moment; both are
 * identical copies and the live ones are never `display: none`, so references such as gradients and clip paths still resolve.
 */
export function captureWindow(root: HTMLElement): HTMLElement {
  const plane = document.createElement("div");
  plane.className = "present flight-plane"; // `.present` so the stylesheet's `.present .canvas` rules apply to the clone
  const flow = document.createElement("div"); // what scrolls with the document
  flow.className = "flight-flow";
  flow.style.transform = `translate(${-window.scrollX}px, ${-window.scrollY}px)`;
  plane.append(flow);
  for (const child of Array.from(root.children)) {
    const el = child as HTMLElement;
    if (el.matches(".fs-hint, .waiting, [data-no-flight]")) continue;
    const clone = el.cloneNode(true) as HTMLElement;
    (getComputedStyle(el).position === "fixed" ? plane : flow).append(clone); // fixed things stay where they are in the window
  }
  return plane;
}
