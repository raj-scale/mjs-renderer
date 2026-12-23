/** Light/dark app theme, kept in this browser (localStorage). Defaults to the OS preference. The diagram itself is never recoloured. */
export type Theme = "light" | "dark";
const KEY = "dp.theme";

export function getTheme(): Theme {
  try {
    const v = localStorage.getItem(KEY);
    if (v === "light" || v === "dark") return v;
  } catch {
    /* storage blocked: fall through to the OS preference */
  }
  return typeof matchMedia === "function" && matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

export function applyTheme(t: Theme): void {
  document.documentElement.dataset.theme = t;
}

export function setTheme(t: Theme): void {
  try {
    localStorage.setItem(KEY, t);
  } catch {
    /* applies for this session only */
  }
  applyTheme(t);
}
