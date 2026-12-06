import { BULB_RATED_V, KINDS, MOTOR_R, pins, type Part, type Wire } from "./model";

export interface Settings { realistic: boolean; dt: number }
export interface SimState { t: number; vPrev: Record<string, number>; iPrev: Record<string, number> }
export type Fault = "red" | "yellow" | "blown" | "melted" | "tripped";
export interface SimResult {
  pinV: Record<string, number>; // `${id}:${pin}` -> volts
  current: Record<string, number>; // a->b through part
  volt: Record<string, number>; // v(a)-v(b)
  faults: Record<string, Fault>;
  blow: Record<string, Fault>; // newly blown this step (realistic)
  singular: boolean;
  nodeOf: Record<string, number>;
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

export const isSource = (p: Part) => p.kind === "vdc" || p.kind === "battery" || p.kind === "vac";
const isWireLike = (p: Part) => p.kind === "switch" && !!p.closed;

export function batteryEmf(p: Part, realistic: boolean) {
  const v = p.props["v"] ?? 0;
  if (!realistic) return v;
  const cap = p.props["cap"] ?? 1;
  const frac = Math.max(0, Math.min(1, (p.charge ?? cap) / cap));
  return frac <= 0 ? 0 : v * (0.85 + 0.15 * frac);
}

export function buildNodes(parts: Part[], wires: Wire[]) {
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
  for (const p of parts) if (isWireLike(p)) union(`${p.id}:0`, `${p.id}:1`);
  const roots: Record<string, number> = {};
  const nodeOf: Record<string, number> = {};
  // ground first
  let ground: string | null = null;
  const g = parts.find((p) => p.kind === "ground");
  if (g) ground = find(`${g.id}:0`);
  else {
    const s = parts.find((p) => isSource(p) || p.kind === "idc");
    if (s) ground = find(`${s.id}:1`);
  }
  if (ground) roots[ground] = 0;
  let n = 1;
  for (const k of Object.keys(parent)) {
    const r = find(k);
    if (roots[r] === undefined) roots[r] = n++;
    nodeOf[k] = roots[r]!;
  }
  for (const p of parts) if (p.kind === "ground") nodeOf[`${p.id}:0`] = 0;
  return { nodeOf, count: n };
}

export function step(parts: Part[], wires: Wire[], st: Settings, sim: SimState): SimResult {
  const { nodeOf, count } = buildNodes(parts, wires);
  const N = (p: Part, i: number) => nodeOf[`${p.id}:${i}`] ?? 0;
  const faults: Record<string, Fault> = {};
  const blow: Record<string, Fault> = {};
  for (const p of parts) {
    if (p.blown) faults[p.id] = p.kind === "fuse" ? "melted" : "blown";
    if (p.tripped) faults[p.id] = "tripped";
  }
  const dead = (p: Part) => !!(p.blown || p.tripped);
  // Red S: source with both terminals on the same node via wires
  const active: Part[] = [];
  for (const p of parts) {
    if (isSource(p) && !dead(p) && N(p, 0) === N(p, 1)) faults[p.id] = "red";
    else active.push(p);
  }
  const t = sim.t + st.dt;
  const vsrc: Part[] = active.filter((p) => isSource(p) && !dead(p));
  const amps = active.filter((p) => p.kind === "opamp" && !dead(p));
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
      switch (p.kind) {
        case "resistor": addG(a, b, 1 / Math.max(p.props["r"] ?? 1, 1e-9)); break;
        case "switch": if (!p.closed) addG(a, b, OPEN); break;
        case "fuse": case "breaker": addG(a, b, 1 / 0.05); break;
        case "motor": addG(a, b, 1 / MOTOR_R); break;
        case "buzzer": addG(a, b, 1 / 100); break;
        case "bulb": addG(a, b, (p.props["p"] ?? 60) / (BULB_RATED_V * BULB_RATED_V)); break;
        case "capacitor": case "pcap": {
          const g = (p.props["c"] ?? 1e-6) / st.dt;
          addG(a, b, g); const vp = sim.vPrev[p.id] ?? 0; inj(a, g * vp); inj(b, -g * vp); break;
        }
        case "inductor": {
          const g = st.dt / Math.max(p.props["l"] ?? 1, 1e-12);
          addG(a, b, g); const ip = sim.iPrev[p.id] ?? 0; inj(a, -ip); inj(b, ip); break;
        }
        case "diode": case "led": {
          const vf = p.kind === "led" ? 1240 / ((p.props["wl"] ?? 9e-7) * 1e9) : 0.7;
          const ron = p.kind === "led" ? 10 : 0.5;
          if (diodeOn[p.id]) { addG(a, b, 1 / ron); inj(a, vf / ron); inj(b, -vf / ron); }
          else addG(a, b, OPEN);
          break;
        }
        case "idc": { const i = p.props["i"] ?? 0; inj(b, -i); inj(a, i); break; }
        case "notgate": {
          const [vcc, gnd, ia, y] = [N(p, 0), N(p, 1), N(p, 2), N(p, 3)];
          addG(vcc, gnd, 1 / 5000); addG(ia, gnd, 1e-6);
          const g = 1 / 50; addG(y, gnd, g);
          const tgt = gate[p.id] ?? 0; inj(y, g * tgt); inj(gnd, -g * tgt);
          break;
        }
      }
    }
    vsrc.forEach((p, i) => {
      const r = nV + i + 1; const a = N(p, 0), b = N(p, 1);
      add(r, a, 1); add(a, r, 1); add(r, b, -1); add(b, r, -1);
      let v = p.props["v"] ?? 0;
      if (p.kind === "battery") {
        v = batteryEmf(p, st.realistic);
        if (st.realistic) add(r, r, -0.1); // internal resistance
      }
      if (p.kind === "vac") v = v * Math.sin(2 * Math.PI * (p.props["f"] ?? 50) * t);
      z[r - 1] = v;
    });
    amps.forEach((p, i) => {
      const r = nV + vsrc.length + i + 1;
      const m = N(p, 0), pl = N(p, 1), o = N(p, 2);
      add(o, r, 1); add(r, o, 1);
      const c = clamp[p.id];
      if (c == null) { const g = p.props["g"] ?? 1e5; add(r, pl, -g); add(r, m, g); }
      else z[r - 1] = c;
    });
    x = solveLinear(A, z);
    if (!x) break;
    const V = (n: number) => (n > 0 ? x![n - 1]! : 0);
    let changed = false;
    for (const p of active) {
      if (dead(p)) continue;
      if (p.kind === "diode" || p.kind === "led") {
        const vf = p.kind === "led" ? 1240 / ((p.props["wl"] ?? 9e-7) * 1e9) : 0.7;
        const vd = V(N(p, 0)) - V(N(p, 1));
        const on = diodeOn[p.id] ? vd > vf - 1e-9 : vd > vf;
        if (on !== !!diodeOn[p.id]) { diodeOn[p.id] = on; changed = true; }
      }
      if (p.kind === "opamp" && st.realistic) {
        const vo = V(N(p, 2));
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
    }
    if (!changed) break;
  }

  const pinV: Record<string, number> = {};
  const current: Record<string, number> = {};
  const volt: Record<string, number> = {};
  if (!x) return { pinV, current, volt, faults, blow, singular: true, nodeOf };
  const V = (n: number) => (n > 0 ? x![n - 1]! : 0);
  for (const p of parts) pins(p).forEach((_, i) => { pinV[`${p.id}:${i}`] = V(N(p, i)); });
  for (const p of parts) {
    const vab = V(N(p, 0)) - V(N(p, 1));
    volt[p.id] = vab;
    let i = 0;
    if (!dead(p) && faults[p.id] !== "red") switch (p.kind) {
      case "resistor": i = vab / (p.props["r"] ?? 1); break;
      case "switch": i = p.closed ? NaN : 0; break;
      case "fuse": case "breaker": i = vab / 0.05; break;
      case "motor": i = vab / MOTOR_R; break;
      case "buzzer": i = vab / 100; break;
      case "bulb": i = vab * (p.props["p"] ?? 60) / (BULB_RATED_V * BULB_RATED_V); break;
      case "capacitor": case "pcap": i = ((p.props["c"] ?? 0) / st.dt) * (vab - (sim.vPrev[p.id] ?? 0)); break;
      case "inductor": i = (sim.iPrev[p.id] ?? 0) + (st.dt / (p.props["l"] ?? 1)) * vab; break;
      case "diode": case "led": {
        const vf = p.kind === "led" ? 1240 / ((p.props["wl"] ?? 9e-7) * 1e9) : 0.7;
        i = diodeOn[p.id] ? (vab - vf) / (p.kind === "led" ? 10 : 0.5) : 0; break;
      }
      case "idc": i = -(p.props["i"] ?? 0); break;
      case "vdc": case "battery": case "vac": {
        const k = vsrc.indexOf(p);
        i = k >= 0 ? x[nV + k]! : 0; // current entering + terminal from circuit, a->b inside
        break;
      }
    }
    current[p.id] = i;
  }
  // closed switch current: infer from a series neighbour is complex; show NaN as unknown
  for (const p of parts) if (Number.isNaN(current[p.id])) current[p.id] = 0;

  if (st.realistic) {
    for (const p of parts) {
      if (dead(p) || faults[p.id] === "red") continue;
      const i = Math.abs(current[p.id] ?? 0), v = volt[p.id] ?? 0;
      const pw = Math.abs(v * (current[p.id] ?? 0));
      let f: Fault | null = null;
      switch (p.kind) {
        case "resistor": if (pw > 0.5) f = "blown"; break;
        case "pcap": if (v < -1 || v > (p.props["vmax"] ?? 25)) f = "blown"; break;
        case "capacitor": if (Math.abs(v) > 50) f = "blown"; break;
        case "led": if (i > 0.03 || v < -5) f = "blown"; break;
        case "diode": if (i > 1 || v < -100) f = "blown"; break;
        case "bulb": if (pw > 1.5 * (p.props["p"] ?? 60)) f = "blown"; break;
        case "motor": if (Math.abs(v) > 24) f = "blown"; break;
        case "buzzer": if (Math.abs(v) > 15) f = "blown"; break;
        case "fuse": if (i > (p.props["imax"] ?? 1)) f = "melted"; break;
        case "breaker": if (i > (p.props["imax"] ?? 2)) f = "tripped"; break;
        case "notgate": {
          const vs = (pinV[`${p.id}:0`] ?? 0) - (pinV[`${p.id}:1`] ?? 0);
          if (vs > 7 || vs < -0.5) f = "blown"; break;
        }
      }
      if (f) { blow[p.id] = f; faults[p.id] = f; }
    }
    // Yellow S: source drives only resistive parts with heavy drain
    for (const s of vsrc) {
      if (faults[s.id]) continue;
      const is = Math.abs(current[s.id] ?? 0);
      if (is < 0.1) continue;
      const loads = parts.filter((p) => p !== s && !isSource(p) && Math.abs(current[p.id] ?? 0) > 1e-4);
      if (loads.every((p) => KINDS[p.kind].resistive)) faults[s.id] = "yellow";
    }
  }
  return { pinV, current, volt, faults, blow, singular: false, nodeOf };
}

export function commit(parts: Part[], r: SimResult, st: Settings, sim: SimState): SimState {
  const vPrev = { ...sim.vPrev }, iPrev = { ...sim.iPrev };
  for (const p of parts) {
    if (p.kind === "capacitor" || p.kind === "pcap") vPrev[p.id] = p.blown ? 0 : r.volt[p.id] ?? 0;
    if (p.kind === "inductor") iPrev[p.id] = p.blown ? 0 : r.current[p.id] ?? 0;
  }
  return { t: sim.t + st.dt, vPrev, iPrev };
}
