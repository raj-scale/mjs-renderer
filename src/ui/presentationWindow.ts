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
  // Opened at once, inside the click (browsers only allow a pop-up from a user gesture), then moved: onto another screen when there is one,
  // otherwise to a window of its own beside the control screen instead of on top of it.
  const { availWidth: w, availHeight: h, availLeft: l = 0, availTop: t = 0 } = window.screen as Screen & { availLeft?: number; availTop?: number };
  // One monitor (Chromium's screen.isExtended is false): the presentation window takes the right half and the control screen is moved to the
  // left half, so both are visible. The presentation window then scales its content to match (`half=1`) so it looks as it would full size.
  const single = (window.screen as Screen & { isExtended?: boolean }).isExtended === false;
  if (single) {
    const hw = Math.round(w / 2);
    try {
      window.moveTo(l, t);
      window.resizeTo(hw, h); // only honoured for a window the app opened; a normal tab stays as it is
    } catch {
      /* not allowed */
    }
    handle = window.open("#/present?half=1", "dp-present", `popup,left=${l + hw},top=${t},width=${w - hw},height=${h}`);
    return handle;
  }
  const pw = Math.round(w * 0.6), ph = Math.round(h * 0.75);
  handle = window.open("#/present", "dp-present", `popup,left=${l + w - pw},top=${t + Math.round((h - ph) / 2)},width=${pw},height=${ph}`);
  if (handle) void moveToOtherScreen(handle);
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

interface ScreenDetail { availLeft: number; availTop: number; availWidth: number; availHeight: number; isPrimary?: boolean }

/** With a second screen (Window Management API, Chromium; asks permission once) the presentation window fills it, ready for fullscreen. */
async function moveToOtherScreen(win: Window): Promise<void> {
  try {
    const get = (window as unknown as { getScreenDetails?: () => Promise<{ screens: ScreenDetail[]; currentScreen: ScreenDetail }> }).getScreenDetails;
    if (!get) return;
    const d = await get.call(window);
    const other = d.screens.find((s) => s !== d.currentScreen && (s.availLeft !== d.currentScreen.availLeft || s.availTop !== d.currentScreen.availTop));
    if (!other || win.closed) return;
    win.moveTo(other.availLeft, other.availTop);
    win.resizeTo(other.availWidth, other.availHeight);
  } catch {
    /* permission refused or not supported: the window stays where it opened */
  }
}
