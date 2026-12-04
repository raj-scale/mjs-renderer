/**
 * The presentation window is opened by whichever screen asks first (the edit screen's Present button or the
 * control screen), and the app is a single page, so the handle is kept here and shared.
 */
let handle: Window | null = null;

/** The presentation window if it is open. */
export function currentPresentationWindow(): Window | null {
  return handle && !handle.closed ? handle : null;
}

/**
 * Brings the presentation window to the front if it is already open (without reloading it, so anything drawn on
 * it stays), otherwise opens it. Call it from a click: browsers only allow pop-ups from a user gesture.
 * Returns null if the browser blocked the pop-up.
 */
export function openPresentationWindow(): Window | null {
  const open = currentPresentationWindow();
  if (open) {
    open.focus();
    return open;
  }
  // As big as the screen, at its top left: the window then covers it even when fullscreen is refused (the presentation window asks
  // for fullscreen itself; a browser only grants that after a click or key press in that window, so it also tries on the first one).
  const { availWidth: w, availHeight: h, availLeft: l = 0, availTop: t = 0 } = window.screen as Screen & { availLeft?: number; availTop?: number };
  handle = window.open("#/present", "dp-present", `popup,left=${l},top=${t},width=${w},height=${h}`);
  return handle;
}

export function closePresentationWindow() {
  try {
    handle?.close();
  } catch {
    /* already gone */
  }
  handle = null;
}
