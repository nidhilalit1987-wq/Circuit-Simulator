import { useMemo, useState } from "react";
import type { Part } from "@/lib/circuit/model";
import { transformTrace, type ScopeOperation, type TracePoint } from "@/lib/circuit/scope";

const OPERATIONS: { id: ScopeOperation; name: string }[] = [
  { id: "raw", name: "Raw" }, { id: "rms", name: "RMS" }, { id: "fft", name: "FFT" },
  { id: "integral", name: "∫ dt" }, { id: "derivative", name: "d/dt" }, { id: "mean", name: "Mean / DC" },
  { id: "peak", name: "Peak-to-Peak" }, { id: "formula", name: "Formula" },
];

function path(points: TracePoint[], xMin: number, xMax: number, yMin: number, yMax: number) {
  if (!points.length) return "";
  const dx = Math.max(1e-12, xMax - xMin), dy = Math.max(1e-12, yMax - yMin);
  return points.map((p, i) => `${i ? "L" : "M"} ${(20 + (p.t - xMin) / dx * 560).toFixed(1)} ${(195 - (p.v - yMin) / dy * 165).toFixed(1)}`).join(" ");
}

export function Oscilloscope({ open, probes, histories, tick, onClose }: { open: boolean; probes: Part[]; histories: Record<string, TracePoint[]>; tick: number; onClose: () => void }) {
  const [operations, setOperations] = useState<Record<string, ScopeOperation>>({});
  const [formulas, setFormulas] = useState<Record<string, string>>({});
  const channels = probes.map((p) => histories[p.id] ?? []);
  const traces = useMemo(() => probes.map((p, i) => {
    const operation = operations[p.id] ?? "raw";
    const own = channels[i] ?? [];
    return { part: p, result: transformTrace(operation, own, channels, formulas[p.id] ?? "CH1-CH2"), operation };
  }), [probes, histories, operations, formulas, tick, channels.map((c) => c.length).join(",")]);
  const all = traces.flatMap((t) => t.result.points);
  const xMin = all.length ? Math.min(...all.map((p) => p.t)) : 0;
  const xMax = all.length ? Math.max(...all.map((p) => p.t)) : 1;
  let yMin = all.length ? Math.min(...all.map((p) => p.v)) : -1;
  let yMax = all.length ? Math.max(...all.map((p) => p.v)) : 1;
  if (Math.abs(yMax - yMin) < 1e-9) { yMin -= 1; yMax += 1; }

  if (!open) return null;
  return <div className="fixed inset-0 z-50 grid place-items-end bg-background/70 p-0 sm:place-items-center sm:p-4" onClick={onClose}>
    <section className="max-h-[92dvh] w-full max-w-4xl overflow-y-auto rounded-t-2xl border border-border bg-card p-3 shadow-2xl sm:rounded-xl" onClick={(e) => e.stopPropagation()} aria-label="Oscilloscope">
      <div className="mb-2 flex items-center gap-2"><div className="flex-1"><h2 className="font-mono text-lg font-bold">Oscilloscope</h2><p className="text-[11px] text-muted-foreground">Rolling 512-sample channels · transforms update live</p></div><button onClick={onClose} className="rounded-md bg-secondary px-3 py-2 text-sm">Close</button></div>
      {!probes.length ? <div className="grid h-56 place-items-center rounded-lg border border-dashed border-border text-center text-sm text-muted-foreground"><p>Add an Oscilloscope Probe from Parts → Meters,<br />then wire its CH pin to a circuit node.</p></div> : <>
        <div className="overflow-hidden rounded-lg border border-border bg-background">
          <svg viewBox="0 0 600 220" className="block h-auto w-full" role="img" aria-label="Live oscilloscope traces">
            {[0, 1, 2, 3, 4].map((n) => <line key={`h${n}`} x1={20} x2={580} y1={30 + n * 41.25} y2={30 + n * 41.25} stroke="var(--grid)" />)}
            {[0, 1, 2, 3, 4, 5, 6].map((n) => <line key={`v${n}`} y1={25} y2={200} x1={20 + n * 93.33} x2={20 + n * 93.33} stroke="var(--grid)" />)}
            <line x1={20} x2={580} y1={195 - (0 - yMin) / Math.max(1e-12, yMax - yMin) * 165} y2={195 - (0 - yMin) / Math.max(1e-12, yMax - yMin) * 165} stroke="var(--muted-foreground)" opacity={0.45} />
            {traces.map((t, i) => <path key={t.part.id} d={path(t.result.points, xMin, xMax, yMin, yMax)} fill="none" stroke={`var(--chart-${(i % 5) + 1})`} strokeWidth={2} vectorEffect="non-scaling-stroke" />)}
            <text x={22} y={215} className="part-label" fontSize={9}>{traces.some((t) => t.operation === "fft") ? `${xMin.toFixed(1)}…${xMax.toFixed(1)} Hz` : `${xMin.toFixed(2)}…${xMax.toFixed(2)} s`}</text>
            <text x={575} y={215} textAnchor="end" className="part-label" fontSize={9}>{yMin.toPrecision(2)} … {yMax.toPrecision(2)}</text>
          </svg>
        </div>
        <div className="mt-3 space-y-2">{traces.map((t, i) => <div key={t.part.id} className="rounded-lg border border-border p-2">
          <div className="flex flex-wrap items-center gap-2"><span className="font-mono text-sm font-bold" style={{ color: `var(--chart-${(i % 5) + 1})` }}>CH{i + 1}</span><select aria-label={`CH${i + 1} transform`} value={t.operation} onChange={(e) => setOperations((old) => ({ ...old, [t.part.id]: e.target.value as ScopeOperation }))} className="rounded-md border border-input bg-background px-2 py-1 text-xs">{OPERATIONS.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</select><output className="ml-auto font-mono text-xs">{t.result.readout}</output></div>
          {t.operation === "formula" && <label className="mt-2 block"><span className="text-[10px] uppercase tracking-wide text-muted-foreground">Channel formula</span><input value={formulas[t.part.id] ?? "CH1-CH2"} onChange={(e) => setFormulas((old) => ({ ...old, [t.part.id]: e.target.value }))} className="mt-1 w-full rounded-md border border-input bg-background px-2 py-1.5 font-mono text-sm" placeholder="CH1-CH2 or CH1*CH2" /></label>}
        </div>)}</div>
      </>}
    </section>
  </div>;
}
