export type Theme = "lab" | "blueprint" | "paper" | "phosphor" | "breadboard";
export interface AppSettings {
  advanced: boolean; ieee: boolean; realistic: boolean; showV: boolean; showI: boolean;
  visible: boolean; dt: number; speed: number; curSpeed: number; theme: Theme;
}
export const DEFAULT_SETTINGS: AppSettings = {
  advanced: false, ieee: false, realistic: true, showV: true, showI: true, visible: false,
  dt: 1e-3, speed: 1, curSpeed: 1, theme: "lab",
};
export const THEMES: [Theme, string][] = [
  ["lab", "Classic Dark Lab"], ["blueprint", "Engineering Blueprint"], ["paper", "Clean Daylight Paper"],
  ["phosphor", "Retro Phosphor Oscilloscope"], ["breadboard", "High-Contrast Breadboard"],
];

/** Miniature SPDT schematic switch: the blade flips between the two throws. */
function Spdt({ label, a, b, on, onToggle }: { label: string; a: string; b: string; on: boolean; onToggle: () => void }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} onClick={onToggle}
      className="grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-2 rounded-md px-2 py-1.5 text-left hover:bg-muted">
      <span className="min-w-0">
        <span className="block text-[11px] uppercase tracking-wide text-muted-foreground">{label}</span>
        <span className="block truncate text-sm">
          <span className={on ? "text-muted-foreground" : "font-semibold text-primary"}>{a}</span>
          <span className="text-muted-foreground"> / </span>
          <span className={on ? "font-semibold text-primary" : "text-muted-foreground"}>{b}</span>
        </span>
      </span>
      <svg width="52" height="34" viewBox="0 0 52 34" className="shrink-0">
        <line x1="0" y1="17" x2="10" y2="17" className="part-stroke" strokeWidth={2} />
        <circle cx="12" cy="17" r="2.5" className="part-fill" />
        <circle cx="38" cy="7" r="2.5" className={on ? "part-stroke" : "part-fill"} strokeWidth={1.5} />
        <circle cx="38" cy="27" r="2.5" className={on ? "part-fill" : "part-stroke"} strokeWidth={1.5} />
        <line x1="41" y1="7" x2="52" y2="7" className="part-stroke" strokeWidth={2} />
        <line x1="41" y1="27" x2="52" y2="27" className="part-stroke" strokeWidth={2} />
        <line x1="12" y1="17" x2="36" y2="17" stroke="var(--primary)" strokeWidth={3} strokeLinecap="round"
          style={{ transformOrigin: "12px 17px", transform: `rotate(${on ? 22 : -22}deg)`, transition: "transform .2s" }} />
      </svg>
    </button>
  );
}

function Range({ label, value, min, max, step, onChange, fmt }: { label: string; value: number; min: number; max: number; step: number; onChange: (v: number) => void; fmt: string }) {
  return (
    <label className="block px-2 py-1">
      <span className="flex justify-between text-[11px] uppercase tracking-wide text-muted-foreground"><span>{label}</span><span className="font-mono normal-case">{fmt}</span></span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className="w-full accent-primary" />
    </label>
  );
}

export function SidePanel({ s, set, open, onClose, onClear }: { s: AppSettings; set: (p: Partial<AppSettings>) => void; open: boolean; onClose: () => void; onClear: () => void }) {
  const dtLog = Math.log10(s.dt);
  return (
    <>
      <div className={`fixed inset-0 z-30 bg-background/50 transition-opacity ${open ? "opacity-100" : "pointer-events-none opacity-0"}`} onClick={onClose} />
      <aside className={`fixed inset-y-0 left-0 z-40 w-72 max-w-[85vw] overflow-y-auto border-r border-border bg-card p-3 shadow-xl transition-transform duration-300 ${open ? "translate-x-0" : "-translate-x-full"}`}
        style={{ paddingTop: "max(0.75rem, env(safe-area-inset-top))" }}>
        <div className="mb-2 flex items-center justify-between px-2">
          <h2 className="font-mono text-lg font-bold tracking-tight">Circuit<span className="text-primary">Land</span></h2>
          <button onClick={onClose} aria-label="Close settings" className="px-2 text-lg text-muted-foreground">✕</button>
        </div>
        <Spdt label="Mode" a="Basic" b="Advanced" on={s.advanced} onToggle={() => set({ advanced: !s.advanced })} />
        <Spdt label="Symbols" a="IEC" b="IEEE" on={s.ieee} onToggle={() => set({ ieee: !s.ieee })} />
        <Spdt label="Physics" a="Ideal" b="Realistic" on={s.realistic} onToggle={() => set({ realistic: !s.realistic })} />
        <Spdt label="Show voltage" a="Off" b="On" on={s.showV} onToggle={() => set({ showV: !s.showV })} />
        <Spdt label="Show current" a="Off" b="On" on={s.showI} onToggle={() => set({ showI: !s.showI })} />
        <Spdt label="Default wavelength" a="900 nm IR" b="400 nm Visible" on={s.visible} onToggle={() => set({ visible: !s.visible })} />
        <div className="my-2 border-t border-border" />
        <Range label="Time step Δt" min={-5} max={-2} step={0.1} value={dtLog} onChange={(v) => set({ dt: +(10 ** v).toPrecision(2) })} fmt={`${+(s.dt * 1e3).toPrecision(2)} ms`} />
        <Range label="Simulation speed" min={-1} max={1} step={0.05} value={Math.log10(s.speed)} onChange={(v) => set({ speed: +(10 ** v).toPrecision(2) })} fmt={`${s.speed}×`} />
        <Range label="Current speed" min={0} max={5} step={0.1} value={s.curSpeed} onChange={(v) => set({ curSpeed: v })} fmt={`${s.curSpeed}×`} />
        <div className="my-2 border-t border-border" />
        <p className="px-2 text-[11px] uppercase tracking-wide text-muted-foreground">Theme</p>
        <div className="mt-1 space-y-1">
          {THEMES.map(([k, n]) => (
            <button key={k} onClick={() => set({ theme: k })} className={`theme-${k} flex w-full items-center gap-2 rounded-md border px-2 py-1.5 text-left text-sm ${s.theme === k ? "border-primary" : "border-transparent"}`}
              style={{ background: "var(--background)", color: "var(--foreground)" }}>
              <span className="h-3 w-3 rounded-full" style={{ background: "var(--wire)" }} />{n}
            </button>
          ))}
        </div>
        <div className="my-2 border-t border-border" />
        <button onClick={onClear} className="w-full rounded-md border border-destructive/50 px-2 py-1.5 text-sm text-destructive">Clear workspace</button>
        <p className="mt-3 px-2 text-[11px] text-muted-foreground">Everything runs on your device. Free, no account, works offline.</p>
      </aside>
    </>
  );
}
