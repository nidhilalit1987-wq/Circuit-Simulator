import { evaluateMath } from "./math";

export type TracePoint = { t: number; v: number };
export type ScopeOperation = "raw" | "rms" | "fft" | "integral" | "derivative" | "mean" | "peak" | "formula";
export interface TransformResult { points: TracePoint[]; readout: string; unit: string }

const fixed = (v: number) => Math.abs(v) >= 1000 || (Math.abs(v) < 0.01 && v !== 0) ? v.toExponential(2) : v.toFixed(3);

export function latestValue(points: TracePoint[]): number {
  return points.at(-1)?.v ?? 0;
}

export function rms(points: TracePoint[]): number {
  return points.length ? Math.sqrt(points.reduce((sum, p) => sum + p.v * p.v, 0) / points.length) : 0;
}

export function mean(points: TracePoint[]): number {
  return points.length ? points.reduce((sum, p) => sum + p.v, 0) / points.length : 0;
}

export function peakToPeak(points: TracePoint[]): number {
  if (!points.length) return 0;
  let lo = Infinity, hi = -Infinity;
  for (const p of points) { lo = Math.min(lo, p.v); hi = Math.max(hi, p.v); }
  return hi - lo;
}

export function integrate(points: TracePoint[]): TracePoint[] {
  let sum = 0;
  return points.map((p, i) => {
    const before = points[i - 1];
    if (before) sum += (p.v + before.v) * 0.5 * (p.t - before.t);
    return { t: p.t, v: sum };
  });
}

export function differentiate(points: TracePoint[]): TracePoint[] {
  return points.map((p, i) => {
    const a = points[i - 1];
    const b = points[i + 1];
    if (!a && !b) return { t: p.t, v: 0 };
    const left = a ?? p, right = b ?? p;
    const dt = right.t - left.t;
    return { t: p.t, v: Math.abs(dt) > 1e-12 ? (right.v - left.v) / dt : 0 };
  });
}

/** Naive DFT is fast enough for the deliberately small, rolling oscilloscope window. */
export function fft(points: TracePoint[]): { points: TracePoint[]; dominant: number } {
  const source = points.slice(-128);
  const n = source.length;
  if (n < 4) return { points: [], dominant: 0 };
  const dt = Math.max(1e-9, (source[n - 1]!.t - source[0]!.t) / (n - 1));
  const avg = mean(source);
  const bins: TracePoint[] = [];
  let dominant = 0, largest = 0;
  for (let k = 1; k <= Math.floor(n / 2); k++) {
    let re = 0, im = 0;
    for (let j = 0; j < n; j++) {
      const angle = -2 * Math.PI * k * j / n;
      const v = source[j]!.v - avg;
      re += v * Math.cos(angle); im += v * Math.sin(angle);
    }
    const magnitude = 2 * Math.hypot(re, im) / n;
    const frequency = k / (n * dt);
    bins.push({ t: frequency, v: magnitude });
    if (magnitude > largest) { largest = magnitude; dominant = frequency; }
  }
  return { points: bins, dominant };
}

export function transformTrace(operation: ScopeOperation, own: TracePoint[], channels: TracePoint[][], formula: string): TransformResult {
  if (operation === "raw") return { points: own, readout: `${fixed(latestValue(own))} V`, unit: "V" };
  if (operation === "rms") { const value = rms(own); return { points: own.map((p) => ({ t: p.t, v: value })), readout: `${fixed(value)} V RMS`, unit: "V" }; }
  if (operation === "mean") { const value = mean(own); return { points: own.map((p) => ({ t: p.t, v: value })), readout: `${fixed(value)} V DC`, unit: "V" }; }
  if (operation === "peak") { const value = peakToPeak(own); return { points: own.map((p) => ({ t: p.t, v: value })), readout: `${fixed(value)} V p-p`, unit: "V" }; }
  if (operation === "integral") { const points = integrate(own); return { points, readout: `${fixed(latestValue(points))} V·s`, unit: "V·s" }; }
  if (operation === "derivative") { const points = differentiate(own); return { points, readout: `${fixed(latestValue(points))} V/s`, unit: "V/s" }; }
  if (operation === "fft") { const result = fft(own); return { points: result.points, readout: `${fixed(result.dominant)} Hz peak`, unit: "Hz" }; }
  const length = Math.max(own.length, ...channels.map((c) => c.length), 0);
  const points: TracePoint[] = [];
  let skipped = 0;
  for (let i = 0; i < length; i++) {
    const scope: Record<string, number> = {};
    channels.forEach((channel, ch) => { scope[`CH${ch + 1}`] = channel[Math.min(i, channel.length - 1)]?.v ?? 0; });
    const t = own[Math.min(i, own.length - 1)]?.t ?? channels[0]?.at(-1)?.t ?? i * 1e-3;
    scope["t"] = t;
    const v = evaluateMath(formula, scope);
    if (v === null) skipped++; else points.push({ t, v });
  }
  return { points, readout: skipped ? `${skipped} pole${skipped === 1 ? "" : "s"} skipped` : `${fixed(latestValue(points))} V`, unit: "V" };
}
