import {
  AUDIO_KINDS, BULB_RATED_V, CAPACITIVE_KINDS, CURRENT_SOURCE_KINDS, DIODE_KINDS, INDUCTIVE_KINDS,
  KINDS, MOTOR_R, RESISTIVE_KINDS, VOLTAGE_SOURCE_KINDS, partResistance, pins, type Part, type Wire,
} from "./model";
import { evaluateMath } from "./math";

export interface Settings { realistic: boolean; dt: number }
export interface SimState { t: number; vPrev: Record<string, number>; iPrev: Record<string, number> }
export type Fault = "red" | "yellow" | "blown" | "melted" | "tripped";
export interface SimResult {
  pinV: Record<string, number>;
  current: Record<string, number>;
  volt: Record<string, number>;
  faults: Record<string, Fault>;
  blow: Record<string, Fault>;
  singular: boolean;
  nodeOf: Record<string, number>;
  poleSkipped: Record<string, boolean>;
}

const OPEN = 1e-12;
const GMIN = 1e-9;

function solveLinear(A: number[][], z: number[]): number[] | null {
  const n = z.length;
  for (let c = 0; c < n; c++) {
    let piv = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(A[r]![c]!) > Math.abs(A[piv]![c]!)) piv = r;
    if (Math.abs(A[piv]![c]!) < 1e-15) return null;
    [A[c], A[piv]] = [A[piv]!, A[c]!];
    [z[c], z[piv]] = [z[piv]!, z[c]!];
    const rc = A[c]!;
    for (let r = c + 1; r < n; r++) {
      const rr = A[r]!;
      const f = rr[c]! / rc[c]!;
      if (f === 0) continue;
      for (let k = c; k < n; k++) rr[k] = rr[k]! - f * rc[k]!;
      z[r] = z[r]! - f * z[c]!;
    }
  }
  const x = new Array<number>(n).fill(0);
  for (let r = n - 1; r >= 0; r--) {
    let s = z[r]!;
    const row = A[r]!;
    for (let k = r + 1; k < n; k++) s -= row[k]! * x[k]!;
    x[r] = s / row[r]!;
  }
  return x;
}

export const isSource = (p: Part) => VOLTAGE_SOURCE_KINDS.includes(p.kind);
const isCurrentSource = (p: Part) => CURRENT_SOURCE_KINDS.includes(p.kind);
const SWITCH_CONTACTS: Partial<Record<string, [number[], number[], number[]?]>> = {
  spdt: [[0], [1], [2]], oscspdt: [[0], [1], [2]], mbb: [[0], [1], [2]],
  dpst: [[0, 2], [1, 3]], dpdt: [[0, 3], [1, 4], [2, 5]],
  analogspst: [[0], [1]], analogspdt: [[0], [1], [2]], relay: [[2], [3]], customswitch: [[2], [3]],
};
const isSwitch = (p: Part) => KINDS[p.kind].category === "Switches";
function switchClosed(p: Part, t: number) {
  if (p.kind === "oscspst" || p.kind === "oscspdt") {
    const phase = ((t * (p.props["f"] ?? 40) + (p.props["phase"] ?? 0) / 360) % 1 + 1) % 1;
    return phase < 0.5;
  }
  return !!p.closed;
}
function unionSwitch(p: Part, union: (a: string, b: string) => void, t: number) {
  if (!isSwitch(p)) return;
  const closed = switchClosed(p, t);
  if (p.kind === "switch" || p.kind === "oscspst") { if (closed) union(`${p.id}:0`, `${p.id}:1`); return; }
  const contacts = SWITCH_CONTACTS[p.kind];
  if (!contacts || !closed) return;
  const [common, first, second] = contacts;
  for (const a of common) for (const b of first) union(`${p.id}:${a}`, `${p.id}:${b}`);
  if (p.kind === "mbb") for (const a of common) for (const b of second ?? []) union(`${p.id}:${a}`, `${p.id}:${b}`);
}

export function batteryEmf(p: Part, realistic: boolean) {
  const v = p.props["v"] ?? 0;
  if (!realistic) return v;
  const cap = p.props["cap"] ?? 1;
  const frac = Math.max(0, Math.min(1, (p.charge ?? cap) / cap));
  return frac <= 0 ? 0 : v * (0.85 + 0.15 * frac);
}

export function buildNodes(parts: Part[], wires: Wire[], t = 0) {
  const parent: Record<string, string> = {};
  const find = (k: string): string => {
    let r = k;
    while (parent[r] !== undefined && parent[r] !== r) r = parent[r]!;
    parent[k] = r;
    return r;
  };
  const union = (a: string, b: string) => { const ra = find(a), rb = find(b); if (ra !== rb) parent[ra] = rb; };
  const byPos: Record<string, string> = {};
  for (const p of parts) pins(p).forEach((pt, i) => {
    const k = `${p.id}:${i}`;
    parent[k] = k;
    const pk = `${pt.x},${pt.y}`;
    const ex = byPos[pk];
    if (ex) union(k, ex); else byPos[pk] = k;
  });
  for (const w of wires) {
    const a = `${w.from.part}:${w.from.pin}`, b = `${w.to.part}:${w.to.pin}`;
    if (parent[a] !== undefined && parent[b] !== undefined) union(a, b);
  }
  for (const p of parts) unionSwitch(p, union, t);
  const roots: Record<string, number> = {};
  const nodeOf: Record<string, number> = {};
  let ground: string | null = null;
  const g = parts.find((p) => p.kind === "ground" || p.kind === "chassis");
  if (g) ground = find(`${g.id}:0`);
  else {
    const s = parts.find((p) => isSource(p) || isCurrentSource(p));
    if (s) ground = find(`${s.id}:1`);
  }
  if (ground) roots[ground] = 0;
  let n = 1;
  for (const k of Object.keys(parent)) {
    const r = find(k);
    if (roots[r] === undefined) roots[r] = n++;
    nodeOf[k] = roots[r]!;
  }
  for (const p of parts) if (p.kind === "ground" || p.kind === "chassis") nodeOf[`${p.id}:0`] = 0;
  return { nodeOf, count: n };
}

function waveform(p: Part, t: number, poleSkipped: Record<string, boolean>): number {
  const v = p.props["v"] ?? 7, f = p.props["f"] ?? 40;
  const phase = ((t * f + (p.props["phase"] ?? 0) / 360) % 1 + 1) % 1;
  const sine = Math.sin(2 * Math.PI * f * t);
  switch (p.kind) {
    case "battery": return batteryEmf(p, true);
    case "vac": return v * sine;
    case "square": case "pulse": return phase < (p.props["duty"] ?? 50) / 100 ? v : 0;
    case "triangle": return v * (2 / Math.PI) * Math.asin(sine);
    case "sawtooth": return v * (2 * phase - 1);
    case "solar": return v * Math.max(0, (p.props["light"] ?? 100) / 100);
    case "vfunc": {
      const value = evaluateMath(p.expr ?? String(v), { t });
      if (value === null) { poleSkipped[p.id] = true; return simSafeNumber(v); }
      return value;
    }
    case "acsweep": return v * Math.sin(2 * Math.PI * f * (1 + Math.min(10, t / 10)) * t);
    case "noise": return v * 0.2 * Math.sin(2 * Math.PI * 173 * t + Math.sin(t * 91.7));
    case "am": return v * (0.5 + 0.5 * Math.sin(2 * Math.PI * Math.max(1, f / 10) * t)) * sine;
    case "fm": return v * Math.sin(2 * Math.PI * f * t + Math.sin(2 * Math.PI * Math.max(1, f / 10) * t));
    case "wobbulator": return v * Math.sin(2 * Math.PI * f * (1 + 2 * Math.sin(2 * Math.PI * 0.1 * t)) * t);
    default: return v;
  }
}
const simSafeNumber = (fallback: number) => Number.isFinite(fallback) ? fallback : 0;

function digitalTarget(p: Part, V: (n: number) => number, N: (p: Part, i: number) => number, t: number, previous: number): number {
  const input = (i: number) => V(N(p, i)) > 1.4;
  switch (p.kind) {
    case "andgate": return input(0) && input(1) ? 5 : 0;
    case "orgate": return input(0) || input(1) ? 5 : 0;
    case "nandgate": return !(input(0) && input(1)) ? 5 : 0;
    case "norgate": return !(input(0) || input(1)) ? 5 : 0;
    case "xorgate": return input(0) !== input(1) ? 5 : 0;
    case "xnorgate": return input(0) === input(1) ? 5 : 0;
    case "buffer": return input(0) ? 5 : 0;
    case "schmitt": return V(N(p, 0)) > (previous > 2.5 ? 0.8 : 1.6) ? 5 : 0;
    case "srlatch": return input(1) ? 0 : input(0) ? 5 : previous;
    case "tflipflop": return input(0) ? (previous > 2.5 ? 0 : 5) : previous;
    case "dflipflop": return input(1) ? (input(0) ? 5 : 0) : previous;
    case "clock": {
      const phase = ((t * (p.props["f"] ?? 40)) % 1 + 1) % 1;
      return phase < (p.props["duty"] ?? 50) / 100 ? 5 : 0;
    }
    default: return previous;
  }
}

export function step(inputParts: Part[], wires: Wire[], st: Settings, sim: SimState): SimResult {
  const t = sim.t + st.dt;
  const parts = inputParts.map((p) => (p.kind === "oscspst" || p.kind === "oscspdt") ? { ...p, closed: switchClosed(p, t) } : p);
  const { nodeOf, count } = buildNodes(parts, wires, t);
  const N = (p: Part, i: number) => nodeOf[`${p.id}:${i}`] ?? 0;
  const faults: Record<string, Fault> = {};
  const blow: Record<string, Fault> = {};
  const poleSkipped: Record<string, boolean> = {};
  for (const p of parts) {
    if (p.blown) faults[p.id] = p.kind === "fuse" ? "melted" : "blown";
    if (p.tripped) faults[p.id] = "tripped";
  }
  const dead = (p: Part) => !!(p.blown || p.tripped);
  const active: Part[] = [];
  for (const p of parts) {
    if (isSource(p) && !dead(p) && N(p, 0) === N(p, 1)) faults[p.id] = "red";
    else active.push(p);
  }
  const vsrc: Part[] = active.filter((p) => isSource(p) && !dead(p));
  const amps = active.filter((p) => (p.kind === "opamp" || p.kind === "opamprails" || p.kind === "vcvs" || p.kind === "comparator") && !dead(p));
  const nV = count - 1;
  const size = nV + vsrc.length + amps.length;
  const diodeOn: Record<string, boolean> = {};
  const clamp: Record<string, number | null> = {};
  const gate: Record<string, number> = {};
  let x: number[] | null = null;

  for (let iter = 0; iter < 40; iter++) {
    const A = Array.from({ length: size }, () => new Array<number>(size).fill(0));
    const z = new Array<number>(size).fill(0);
    const add = (r: number, c: number, v: number) => { if (r > 0 && c > 0) A[r - 1]![c - 1]! += v; };
    const addG = (a: number, b: number, g: number) => { add(a, a, g); add(b, b, g); add(a, b, -g); add(b, a, -g); };
    const inj = (n: number, i: number) => { if (n > 0) z[n - 1]! += i; };
    for (let k = 1; k <= nV; k++) add(k, k, GMIN);
    for (const p of active) {
      const a = N(p, 0), b = N(p, 1);
      if (dead(p)) { if (!KINDS[p.kind].chip) addG(a, b, OPEN); continue; }
      if (RESISTIVE_KINDS.includes(p.kind)) { addG(a, b, 1 / partResistance(p)); continue; }
      if (CAPACITIVE_KINDS.includes(p.kind)) {
        const g = (p.props["c"] ?? 350e-6) / st.dt;
        addG(a, b, g); const vp = sim.vPrev[p.id] ?? 0; inj(a, g * vp); inj(b, -g * vp); continue;
      }
      if (INDUCTIVE_KINDS.includes(p.kind)) {
        const g = st.dt / Math.max(p.props["l"] ?? 1, 1e-12);
        addG(a, b, g); const ip = sim.iPrev[p.id] ?? 0; inj(a, -ip); inj(b, ip); continue;
      }
      if (DIODE_KINDS.includes(p.kind)) {
        const vf = p.kind === "led" || p.kind === "laserdiode" ? 1240 / ((p.props["wl"] ?? 9e-7) * 1e9) : p.kind === "schottky" ? 0.3 : 0.7;
        const ron = p.kind === "led" || p.kind === "laserdiode" ? 10 : 0.5;
        if (diodeOn[p.id]) { addG(a, b, 1 / ron); inj(a, vf / ron); inj(b, -vf / ron); }
        else addG(a, b, OPEN);
        continue;
      }
      if (isCurrentSource(p)) {
        let i = p.props["i"] ?? 35e-3;
        if (p.kind === "ifunc") {
          const value = evaluateMath(p.expr ?? String(i), { t });
          if (value === null) poleSkipped[p.id] = true; else i = value;
        }
        inj(b, -i); inj(a, i); continue;
      }
      switch (p.kind) {
        case "fuse": case "breaker": addG(a, b, 20); break;
        case "motor": addG(a, b, 1 / MOTOR_R); break;
        case "buzzer": case "speaker": case "audioout": addG(a, b, 1 / 100); break;
        case "bulb": addG(a, b, (p.props["p"] ?? 60) / (BULB_RATED_V * BULB_RATED_V)); break;
        case "varistor": addG(a, b, Math.abs(sim.vPrev[p.id] ?? 0) > (p.props["vmax"] ?? 25) ? 1 : 1e-5); break;
        case "sparkgap": addG(a, b, Math.abs(sim.vPrev[p.id] ?? 0) > (p.props["vmax"] ?? 100) ? 1 : OPEN); break;
        case "limiter": addG(a, b, 1 / 100); break;
        case "crystal": addG(a, b, 1 / 10); break;
        case "ammeter": case "wattmeter": addG(a, b, 100); break;
        case "voltmeter": case "ohmmeter": case "frequencymeter": addG(a, b, 1e-7); break;
        case "notgate": {
          const [vcc, gnd, ia, y] = [N(p, 0), N(p, 1), N(p, 2), N(p, 3)];
          addG(vcc, gnd, 1 / 5000); addG(ia, gnd, 1e-6);
          const g = 1 / 50; addG(y, gnd, g);
          const tgt = gate[p.id] ?? 0; inj(y, g * tgt); inj(gnd, -g * tgt);
          break;
        }
        case "logicin": {
          const n = N(p, 0), target = p.closed ? 5 : 0, g = 1 / 50;
          addG(n, 0, g); inj(n, g * target); break;
        }
        case "logicout": addG(a, 0, 1e-6); break;
        case "clock": case "andgate": case "orgate": case "nandgate": case "norgate": case "xorgate": case "xnorgate": case "schmitt": case "buffer": case "srlatch": case "tflipflop": case "dflipflop": {
          const out = p.kind === "clock" ? 0 : pins(p).length - 1;
          const o = N(p, out), g = 1 / 50;
          for (let i = 0; i < out; i++) addG(N(p, i), 0, 1e-6);
          addG(o, 0, g); inj(o, g * (gate[p.id] ?? 0)); break;
        }
        case "npn": case "pnp": case "nmos": case "pmos": case "njfet": case "pjfet": case "igbt": case "darlington": case "scr": {
          const control = N(p, 0), high = N(p, 1), low = N(p, 2);
          addG(control, low, 1e-7); addG(high, low, gate[p.id] ? 0.1 : OPEN); break;
        }
        case "ledmatrix": case "sevenseg": case "fourteenseg": case "bargraph": case "rgbled": addG(a, b, 1 / 100); break;
        case "bridge": addG(a, b, 1); break;
        default:
          if (isSwitch(p) && !switchClosed(p, t) && pins(p).length === 2) addG(a, b, OPEN);
          break;
      }
    }
    vsrc.forEach((p, i) => {
      const r = nV + i + 1; const a = N(p, 0), b = N(p, 1);
      add(r, a, 1); add(a, r, 1); add(r, b, -1); add(b, r, -1);
      let v = waveform(p, t, poleSkipped);
      if (p.kind === "battery") {
        v = batteryEmf(p, st.realistic);
        if (st.realistic) add(r, r, -0.1);
      }
      z[r - 1] = v;
    });
    amps.forEach((p, i) => {
      const r = nV + vsrc.length + i + 1;
      const railMode = p.kind === "opamprails";
      const outIndex = railMode ? 4 : p.kind === "comparator" ? 2 : p.kind === "vcvs" ? 2 : 2;
      const m = N(p, 0), pl = N(p, 1), o = N(p, outIndex);
      add(o, r, 1); add(r, o, 1);
      const c = clamp[p.id];
      if (p.kind === "comparator") {
        const high = Vprev(sim, p.id) > 2.5 ? 5 : 0;
        z[r - 1] = high;
      } else if (c == null) { const g = p.props["g"] ?? 1e5; add(r, pl, -g); add(r, m, g); }
      else z[r - 1] = c;
    });
    x = solveLinear(A, z);
    if (!x) break;
    const V = (n: number) => (n > 0 ? x![n - 1]! : 0);
    let changed = false;
    for (const p of active) {
      if (dead(p)) continue;
      if (DIODE_KINDS.includes(p.kind)) {
        const vf = p.kind === "led" || p.kind === "laserdiode" ? 1240 / ((p.props["wl"] ?? 9e-7) * 1e9) : p.kind === "schottky" ? 0.3 : 0.7;
        const vd = V(N(p, 0)) - V(N(p, 1));
        const on = diodeOn[p.id] ? vd > vf - 1e-9 : vd > vf;
        if (on !== !!diodeOn[p.id]) { diodeOn[p.id] = on; changed = true; }
      }
      if (amps.includes(p) && st.realistic && p.kind !== "comparator") {
        const outIndex = p.kind === "opamprails" ? 4 : 2;
        const vo = V(N(p, outIndex));
        const cur = clamp[p.id];
        const want = cur == null ? (Math.abs(vo) > 13 ? Math.sign(vo) * 13 : null)
          : ((p.props["g"] ?? 1e5) * (V(N(p, 1)) - V(N(p, 0))) * Math.sign(cur) < 13 ? null : cur);
        if (want !== cur) { clamp[p.id] = want; changed = true; }
      }
      if (p.kind === "notgate") {
        const vin = V(N(p, 2)) - V(N(p, 1));
        const tgt = vin < 1.4 ? V(N(p, 0)) - V(N(p, 1)) : 0;
        if (Math.abs(tgt - (gate[p.id] ?? 0)) > 1e-6) { gate[p.id] = tgt; changed = true; }
      }
      if (["clock", "andgate", "orgate", "nandgate", "norgate", "xorgate", "xnorgate", "schmitt", "buffer", "srlatch", "tflipflop", "dflipflop"].includes(p.kind)) {
        const tgt = digitalTarget(p, V, N, t, gate[p.id] ?? 0);
        if (Math.abs(tgt - (gate[p.id] ?? 0)) > 1e-6) { gate[p.id] = tgt; changed = true; }
      }
      if (["npn", "pnp", "nmos", "pmos", "njfet", "pjfet", "igbt", "darlington", "scr"].includes(p.kind)) {
        const control = V(N(p, 0)) - V(N(p, 2));
        const negative = p.kind === "pnp" || p.kind === "pmos" || p.kind === "pjfet";
        const threshold = p.kind.includes("mos") || p.kind.includes("jfet") ? 2 : 0.7;
        const on = negative ? control < -threshold : control > threshold;
        if (on !== !!gate[p.id]) { gate[p.id] = on ? 1 : 0; changed = true; }
      }
      if (p.kind === "comparator") {
        const target = V(N(p, 1)) > V(N(p, 0)) ? 5 : 0;
        const old = Vprev(sim, p.id);
        if (Math.abs(target - old) > 1e-6) { sim.vPrev[p.id] = target; changed = true; }
      }
    }
    if (!changed) break;
  }

  const pinV: Record<string, number> = {};
  const current: Record<string, number> = {};
  const volt: Record<string, number> = {};
  if (!x) return { pinV, current, volt, faults, blow, singular: true, nodeOf, poleSkipped };
  const V = (n: number) => (n > 0 ? x![n - 1]! : 0);
  for (const p of parts) pins(p).forEach((_, i) => { pinV[`${p.id}:${i}`] = V(N(p, i)); });
  for (const p of parts) {
    const vab = V(N(p, 0)) - V(N(p, 1));
    volt[p.id] = vab;
    let i = 0;
    if (!dead(p) && faults[p.id] !== "red") {
      if (RESISTIVE_KINDS.includes(p.kind)) i = vab / partResistance(p);
      else if (CAPACITIVE_KINDS.includes(p.kind)) i = ((p.props["c"] ?? 350e-6) / st.dt) * (vab - (sim.vPrev[p.id] ?? 0));
      else if (INDUCTIVE_KINDS.includes(p.kind)) i = (sim.iPrev[p.id] ?? 0) + (st.dt / (p.props["l"] ?? 1)) * vab;
      else if (DIODE_KINDS.includes(p.kind)) {
        const vf = p.kind === "led" || p.kind === "laserdiode" ? 1240 / ((p.props["wl"] ?? 9e-7) * 1e9) : p.kind === "schottky" ? 0.3 : 0.7;
        i = diodeOn[p.id] ? (vab - vf) / (p.kind === "led" || p.kind === "laserdiode" ? 10 : 0.5) : 0;
      } else if (isCurrentSource(p)) {
        i = -(p.props["i"] ?? 35e-3);
        if (p.kind === "ifunc") i = -(evaluateMath(p.expr ?? String(p.props["i"] ?? 35e-3), { t }) ?? 0);
      } else if (isSource(p)) {
        const k = vsrc.indexOf(p);
        i = k >= 0 ? x[nV + k]! : 0;
      } else switch (p.kind) {
        case "fuse": case "breaker": i = vab / 0.05; break;
        case "motor": i = vab / MOTOR_R; break;
        case "buzzer": case "speaker": case "audioout": i = vab / 100; break;
        case "bulb": i = vab * (p.props["p"] ?? 60) / (BULB_RATED_V * BULB_RATED_V); break;
        case "ammeter": case "wattmeter": i = vab / 0.01; break;
        case "voltmeter": case "ohmmeter": case "frequencymeter": i = vab / 1e7; break;
        case "varistor": i = vab * (Math.abs(vab) > (p.props["vmax"] ?? 25) ? 1 : 1e-5); break;
        case "crystal": i = vab / 10; break;
        case "ledmatrix": case "sevenseg": case "fourteenseg": case "bargraph": case "rgbled": i = vab / 100; break;
        case "bridge": i = vab; break;
      }
    }
    current[p.id] = Number.isFinite(i) ? i : 0;
  }

  if (st.realistic) {
    for (const p of parts) {
      if (dead(p) || faults[p.id] === "red") continue;
      const i = Math.abs(current[p.id] ?? 0), v = volt[p.id] ?? 0;
      const pw = Math.abs(v * (current[p.id] ?? 0));
      let f: Fault | null = null;
      if (RESISTIVE_KINDS.includes(p.kind) && pw > 0.5) f = "blown";
      else switch (p.kind) {
        case "pcap": if (v < -1 || v > (p.props["vmax"] ?? 25)) f = "blown"; break;
        case "capacitor": case "varactor": if (Math.abs(v) > 50) f = "blown"; break;
        case "led": case "laserdiode": if (i > 0.03 || v < -5) f = "blown"; break;
        case "diode": case "schottky": case "zener": if (i > 1 || v < -100) f = "blown"; break;
        case "bulb": if (pw > 1.5 * (p.props["p"] ?? 60)) f = "blown"; break;
        case "motor": case "motor3": if (Math.abs(v) > 24) f = "blown"; break;
        case "buzzer": case "speaker": case "audioout": if (Math.abs(v) > 15) f = "blown"; break;
        case "fuse": if (i > (p.props["imax"] ?? 1)) f = "melted"; break;
        case "breaker": if (i > (p.props["imax"] ?? 2)) f = "tripped"; break;
        case "notgate": {
          const vs = (pinV[`${p.id}:0`] ?? 0) - (pinV[`${p.id}:1`] ?? 0);
          if (vs > 7 || vs < -0.5) f = "blown"; break;
        }
      }
      if (f) { blow[p.id] = f; faults[p.id] = f; }
    }
    for (const s of vsrc) {
      if (faults[s.id]) continue;
      const is = Math.abs(current[s.id] ?? 0);
      if (is < 0.1) continue;
      const loads = parts.filter((p) => p !== s && !isSource(p) && Math.abs(current[p.id] ?? 0) > 1e-4);
      if (loads.length && loads.every((p) => KINDS[p.kind].resistive)) faults[s.id] = "yellow";
    }
  }
  return { pinV, current, volt, faults, blow, singular: false, nodeOf, poleSkipped };
}

function Vprev(sim: SimState, id: string) { return sim.vPrev[id] ?? 0; }

export function commit(parts: Part[], r: SimResult, st: Settings, sim: SimState): SimState {
  const vPrev = { ...sim.vPrev }, iPrev = { ...sim.iPrev };
  for (const p of parts) {
    if (CAPACITIVE_KINDS.includes(p.kind)) vPrev[p.id] = p.blown ? 0 : r.volt[p.id] ?? 0;
    if (INDUCTIVE_KINDS.includes(p.kind)) iPrev[p.id] = p.blown ? 0 : r.current[p.id] ?? 0;
    if (p.kind === "varistor" || p.kind === "sparkgap") vPrev[p.id] = r.volt[p.id] ?? 0;
  }
  return { t: sim.t + st.dt, vPrev, iPrev };
}
