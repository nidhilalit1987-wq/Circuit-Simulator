import { useRef, useState } from "react";
import { fmt, type PropDef } from "@/lib/circuit/model";
import { PREFIXES, baseToT, join, parseValue, rarity, split, tToBase, validate } from "@/lib/circuit/values";

const COMPACT = 132; // ≈ 3.5 cm

/** Custom touch track: drag to change, single tap toggles length, double tap opens the keyboard. */
function Track({ t, onT, ticks, labels, expanded, onTap, onDouble, snapSteps }: {
  t: number; onT: (t: number) => void; ticks: number[]; labels?: string[]; expanded: boolean;
  onTap: () => void; onDouble: () => void; snapSteps?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const g = useRef<{ x: number; y: number; t0: number; moved: boolean; time: number } | null>(null);
  const lastTap = useRef(0);
  const tapTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const q = (v: number) => (snapSteps ? Math.round(v * (snapSteps - 1)) / (snapSteps - 1) : v);

  return (
    <div
      ref={ref}
      className="relative h-9 cursor-pointer select-none rounded-md bg-muted transition-[width] duration-300 ease-out"
      style={{ width: expanded ? "100%" : COMPACT, touchAction: "none" }}
      onPointerDown={(e) => {
        e.stopPropagation();
        (e.target as HTMLElement).setPointerCapture(e.pointerId);
        g.current = { x: e.clientX, y: e.clientY, t0: t, moved: false, time: Date.now() };
      }}
      onPointerMove={(e) => {
        const s = g.current; const el = ref.current;
        if (!s || !el) return;
        const dx = e.clientX - s.x;
        if (!s.moved && Math.abs(dx) < 6) return;
        s.moved = true;
        // Fine-tune: drag a finger away from the track vertically to slow it down.
        const fine = Math.abs(e.clientY - s.y) > 40 ? 0.2 : 1;
        onT(q(Math.max(0, Math.min(1, s.t0 + (dx / el.clientWidth) * fine))));
      }}
      onPointerUp={(e) => {
        e.stopPropagation();
        const s = g.current; g.current = null;
        if (!s || s.moved) return;
        const now = Date.now();
        if (now - lastTap.current < 300) {
          if (tapTimer.current) clearTimeout(tapTimer.current);
          lastTap.current = 0; onDouble(); return;
        }
        lastTap.current = now;
        tapTimer.current = setTimeout(onTap, 300);
      }}
    >
      {ticks.map((k, i) => (
        <div key={i} className="pointer-events-none absolute bottom-0 h-2 w-px bg-muted-foreground/60" style={{ left: `${k * 100}%` }}>
          {labels?.[i] !== undefined && expanded && <span className="absolute -top-3.5 -translate-x-1/2 font-mono text-[9px] text-muted-foreground">{labels[i]}</span>}
        </div>
      ))}
      <div className="pointer-events-none absolute inset-y-0 left-0 rounded-md bg-primary/25" style={{ width: `${t * 100}%` }} />
      <div className="pointer-events-none absolute top-1/2 h-7 w-3 -translate-x-1/2 -translate-y-1/2 rounded-sm bg-primary shadow" style={{ left: `${t * 100}%` }} />
    </div>
  );
}

export function ValueControl({ def, value, onChange }: { def: PropDef; value: number; onChange: (v: number) => void }) {
  const [expanded, setExpanded] = useState(false);
  const [typing, setTyping] = useState(false);
  const [text, setText] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [e12, setE12] = useState(false);
  const note = rarity(def.q, value);
  const openKb = () => { setText(String(+value.toPrecision(6))); setErr(null); setTyping(true); };
  const readoutTap = useRef(0);
  const isWl = def.q === "wavelength";
  const { base, pi } = split(value);
  const sign = value < 0 ? -1 : 1;

  const commit = () => {
    const v = parseValue(def.q === "temperature" ? text.replace(/K\s*$/, "") : text);
    const e = v === null ? "Please type a number, e.g. 4.7k or 2.2e-6." : validate(def.q, v);
    if (e || v === null) { setErr(e); return; }
    onChange(v); setTyping(false);
  };

  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-xs text-muted-foreground">{def.label}</span>
        {typing ? (
          <form className="flex items-center gap-1" onSubmit={(e) => { e.preventDefault(); commit(); }}>
            <input
              autoFocus inputMode="text" value={text} onChange={(e) => { setText(e.target.value); setErr(null); }}
              aria-label={`Type ${def.label}`}
              className="w-28 rounded border border-input bg-background px-2 py-1 text-right font-mono text-sm"
            />
            <span className="font-mono text-xs">{def.unit}</span>
            <button type="submit" className="rounded bg-primary px-2 py-1 text-xs font-medium text-primary-foreground">Set</button>
            <button type="button" onClick={() => setTyping(false)} className="px-1 text-xs text-muted-foreground">✕</button>
          </form>
        ) : (
          <button
            type="button"
            className="font-mono text-sm font-semibold"
            onClick={() => { const n = Date.now(); if (n - readoutTap.current < 300) openKb(); readoutTap.current = n; }}
            title="Double-tap to type any value"
          >{fmt(value, def.unit)}</button>
        )}
      </div>
      {err && <p className="text-xs text-destructive">{err}</p>}
      {isWl ? (
        <Track
          expanded={expanded} onTap={() => setExpanded((x) => !x)} onDouble={openKb}
          t={Math.max(0, Math.min(1, Math.log10(value / 1e-9) / 3))}
          onT={(t) => onChange(+(1e-9 * 10 ** (t * 3)).toPrecision(3))}
          ticks={[0, 1 / 3, 2 / 3, 1]} labels={["1n", "10n", "100n", "1μ"]}
        />
      ) : (
        <div className="space-y-2">
          <Track
            expanded={expanded} onTap={() => setExpanded((x) => !x)} onDouble={openKb}
            t={baseToT(base)} onT={(t) => onChange(sign * join(tToBase(t, e12), pi))}
            ticks={[0, baseToT(10), baseToT(100), 1]} labels={["1", "10", "100", "999"]}
          />
          <Track
            expanded={expanded} onTap={() => setExpanded((x) => !x)} onDouble={openKb}
            t={pi / 13} snapSteps={14} onT={(t) => onChange(sign * join(base, Math.round(t * 13)))}
            ticks={PREFIXES.map((_, i) => i / 13)} labels={PREFIXES.map((p) => p || "·")}
          />
          <label className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
            <input type="checkbox" checked={e12} onChange={(e) => setE12(e.target.checked)} className="accent-primary" /> Snap to E12 values
          </label>
        </div>
      )}
      {def.q === "charge" && <p className="font-mono text-xs text-muted-foreground">= {(value / 3600).toFixed(2)} Ah</p>}
      {def.q === "temperature" && <p className="font-mono text-xs text-muted-foreground">= {(value - 273.15).toFixed(2)} °C</p>}
      {def.q === "irradiance" && <p className="font-mono text-xs text-muted-foreground">= {(value * 683).toFixed(2)} lux (photopic estimate)</p>}
      {def.q === "angular" && <p className="font-mono text-xs text-muted-foreground">= {(value * 180 / Math.PI).toFixed(2)} °/s</p>}
      {note && <p className="rounded bg-muted px-2 py-1 text-[11px] text-muted-foreground">💡 {note}</p>}
    </div>
  );
}
