import { useRef, useState, type ReactNode } from "react";
import { Icon, type IconName } from "./icons";

/** The command ribbon of the setup screen (Phase 35): tabs along the top, grouped icon commands below, like PowerPoint's. */
export type RibbonTab = "home" | "insert" | "animations" | "view";
const TABS: { id: RibbonTab; label: string }[] = [
  { id: "home", label: "Home" },
  { id: "insert", label: "Insert" },
  { id: "animations", label: "Animations" },
  { id: "view", label: "View" },
];

export function RibbonButton(p: { icon: IconName; label: string; onClick: () => void; disabled?: boolean; pressed?: boolean; title?: string; testId?: string }) {
  return (
    <button className="rb-btn" onClick={p.onClick} disabled={p.disabled} aria-pressed={p.pressed} title={p.title ?? p.label} data-testid={p.testId}>
      <Icon name={p.icon} />
      <span>{p.label}</span>
    </button>
  );
}

export function RibbonGroup({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="rb-group" role="group" aria-label={label}>
      <div className="rb-items">{children}</div>
      <div className="rb-label">{label}</div>
    </div>
  );
}

export function Ribbon({ render }: { render: (tab: RibbonTab) => ReactNode }) {
  const [tab, setTab] = useState<RibbonTab>("home");
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const onKey = (e: React.KeyboardEvent, i: number) => {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    const n = (i + (e.key === "ArrowRight" ? 1 : TABS.length - 1)) % TABS.length;
    setTab(TABS[n].id);
    refs.current[n]?.focus();
  };
  return (
    <div className="ribbon" data-testid="ribbon">
      <div className="ribbon-tabs" role="tablist" aria-label="Ribbon">
        {TABS.map((t, i) => (
          <button key={t.id} ref={(el) => { refs.current[i] = el; }} role="tab" aria-selected={tab === t.id} tabIndex={tab === t.id ? 0 : -1} onClick={() => setTab(t.id)} onKeyDown={(e) => onKey(e, i)}>
            {t.label}
          </button>
        ))}
      </div>
      <div className="ribbon-body" role="toolbar" aria-label={`${tab} commands`}>{render(tab)}</div>
    </div>
  );
}
