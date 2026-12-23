import { bundledThemeNames } from "../model/style/themes";

/**
 * Chooses a diagram style (Phase 50.6). `value` is a style name, "none", or "" for "follow the presentation" (slides only).
 * `inherit` is the label for that last choice, and its presence makes it available.
 */
export function StylePicker({ value, onChange, project, inherit, label }: { value: string; onChange: (v: string) => void; project: readonly string[]; inherit?: string; label: string }) {
  const known = new Set([...bundledThemeNames(), ...project, "none", ""]);
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)} aria-label={label} data-testid="style-picker">
      {inherit !== undefined && <option value="">{inherit}</option>}
      <option value="none">Plain Mermaid (no style)</option>
      <optgroup label="Built in">{bundledThemeNames().map((n) => <option key={n} value={n}>{n}</option>)}</optgroup>
      {project.length > 0 && <optgroup label="This project">{project.map((n) => <option key={n} value={n}>{n}</option>)}</optgroup>}
      {!known.has(value) && <option value={value}>{value} (missing)</option>}
    </select>
  );
}
