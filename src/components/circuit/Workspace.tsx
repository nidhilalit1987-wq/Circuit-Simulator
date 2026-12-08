import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ALL_KINDS, AUDIO_KINDS, BASIC_KINDS, KINDS, SENSOR_KINDS, SWITCH_KINDS, VOLTAGE_SOURCE_KINDS,
  fmt, makePart, pins, uid, type Kind, type Part, type PinRef, type Pt, type SensorLink, type Wire,
} from "@/lib/circuit/model";
import { commit, step, type Fault, type SimResult, type SimState } from "@/lib/circuit/solver";
import { evaluateResponse } from "@/lib/circuit/math";
import { FAULT_INFO } from "@/lib/circuit/info";
import { PartSymbol, S, partCenter } from "./PartSymbol";
import { DEFAULT_SETTINGS, SidePanel, type AppSettings } from "./SidePanel";
import { ValueControl } from "./ValueControl";
import { ComponentDrawer } from "./ComponentDrawer";
import { Oscilloscope } from "./Oscilloscope";
import { SensorLinkEditor, linkableProps } from "./SensorLinkEditor";
import { InternalView, genericInfo } from "./InternalView";
import { sensorValue, useHardwareSensors, type HardwareReading } from "@/lib/circuit/sensors";
import type { TracePoint } from "@/lib/circuit/scope";
import { circuitFile, decodeCircuit, shareCircuit } from "@/lib/circuit/share";

type View = { x: number; y: number; k: number };
type Hit = { t: "pin"; id: string; pin: number } | { t: "part"; id: string } | { t: "badge"; id: string } | { t: "wire"; id: string } | { t: "bg" };
type Card = { t: "part"; id: string } | { t: "fault"; id: string; f: Fault };

const STORE = "circuitland.v2";
const OLD_STORE = "circuitland.v1";
const COMPLEX = new Set<Kind>(["timer555", "dip7400", "dip4000", "bridge", "gyrator", "customswitch", "motor3", "srlatch", "tflipflop", "dflipflop", "jkflipflop", "opamp", "opamprails", "comparator", "andgate", "orgate", "nandgate", "norgate", "xorgate", "xnorgate", "transformer", "tappedtransformer", "customtransformer", "optocoupler", "customsubcircuit", "jssubcircuit", "triode", "pentode"]);

function starter(): { parts: Part[]; wires: Wire[] } {
  const wl = 900e-9;
  const bat = makePart("battery", { x: 0, y: 0 }, wl);
  const sw = makePart("switch", { x: 0, y: 0 }, wl); sw.closed = true; sw.b = { x: 5, y: 0 };
  bat.b = { x: 0, y: 5 };
  const mot = makePart("motor", { x: 5, y: 0 }, wl); mot.b = { x: 5, y: 5 };
  const res = makePart("resistor", { x: 5, y: 0 }, wl); res.b = { x: 11, y: 0 };
  const led = makePart("led", { x: 11, y: 0 }, wl); led.b = { x: 11, y: 5 };
  return { parts: [bat, sw, mot, res, led], wires: [
    { id: uid(), from: { part: mot.id, pin: 1 }, to: { part: bat.id, pin: 1 } },
    { id: uid(), from: { part: led.id, pin: 1 }, to: { part: mot.id, pin: 1 } },
  ] };
}

function pinPos(parts: Part[], r: PinRef): Pt | null {
  const p = parts.find((q) => q.id === r.part);
  return p ? pins(p)[r.pin] ?? null : null;
}
function route(a: Pt, b: Pt): string { return `${a.x * S},${a.y * S} ${b.x * S},${a.y * S} ${b.x * S},${b.y * S}`; }
function readHit(el: EventTarget | null): Hit {
  const n = (el as Element | null)?.closest?.("[data-hit]"); const h = n?.getAttribute("data-hit");
  if (!h) return { t: "bg" };
  const [t, id, pin] = h.split(":");
  if (t === "pin" && id) return { t: "pin", id, pin: Number(pin) };
  if ((t === "part" || t === "badge" || t === "wire") && id) return { t, id };
  return { t: "bg" };
}
const hitKey = (h: Hit) => h.t === "bg" ? "bg" : h.t === "pin" ? `pin:${h.id}:${h.pin}` : `${h.t}:${h.id}`;
const partName = (p: Part) => (p.kind === "dip7400" || p.kind === "dip4000") && p.text ? `${p.text} ${KINDS[p.kind].name.split(" ")[1]}` : KINDS[p.kind].name;

function applyStimulus(parts: Part[], links: SensorLink[], readings: Record<string, HardwareReading>, manual: Record<string, boolean>, t: number) {
  let out = parts;
  const poleLinks: Record<string, boolean> = {};
  for (const link of links) {
    const source = parts.find((p) => p.id === link.sensor);
    const target = parts.find((p) => p.id === link.target);
    if (!source || !target) continue;
    let value: number | boolean | null;
    if (source.kind === "oscillator") {
      const f = source.props["f"] ?? 40, phase = (source.props["phase"] ?? 0) * Math.PI / 180;
      const wave = Math.sin(2 * Math.PI * f * t + phase);
      if (link.prop === "closed") value = wave >= 0;
      else value = (target.props[link.prop] ?? 1) * (0.5 + 0.5 * wave);
    } else {
      const evaluated = evaluateResponse(link, sensorValue(source, readings[source.id], manual[source.id] ?? true));
      value = evaluated.value;
      if (evaluated.pole) poleLinks[link.id] = true;
    }
    if (value === null) continue;
    out = out.map((p) => {
      if (p.id !== target.id) return p;
      if (link.prop === "closed") return { ...p, closed: typeof value === "boolean" ? value : value > 0.5 };
      if (typeof value !== "number" || !Number.isFinite(value)) return p;
      let safe = value;
      const q = KINDS[p.kind].props.find((d) => d.key === link.prop)?.q;
      if (q && ["resistance", "capacitance", "inductance", "temperature", "wavelength"].includes(q)) safe = Math.max(1e-21, safe);
      if (q === "wavelength") safe = Math.max(1e-9, Math.min(1e-6, safe));
      return { ...p, props: { ...p.props, [link.prop]: safe } };
    });
  }
  return { parts: out, poleLinks };
}

export function Workspace() {
  const [parts, setPartsState] = useState<Part[]>([]);
  const [wires, setWires] = useState<Wire[]>([]);
  const [links, setLinks] = useState<SensorLink[]>([]);
  const [st, setSt] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [loaded, setLoaded] = useState(false);
  const [view, setView] = useState<View>({ x: 40, y: 120, k: 1.15 });
  const [sel, setSel] = useState<{ t: "part" | "wire"; id: string } | null>(null);
  const [pending, setPending] = useState<PinRef | null>(null);
  const [card, setCard] = useState<Card | null>(null);
  const [panel, setPanel] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const [scopeOpen, setScopeOpen] = useState(false);
  const [internal, setInternal] = useState<Part | null>(null);
  const [res, setRes] = useState<SimResult | null>(null);
  const [toast, setToast] = useState("");
  const [oscTarget, setOscTarget] = useState("");
  const partsRef = useRef(parts); partsRef.current = parts;
  const wiresRef = useRef(wires); wiresRef.current = wires;
  const linksRef = useRef(links); linksRef.current = links;
  const stRef = useRef(st); stRef.current = st;
  const viewRef = useRef(view); viewRef.current = view;
  const simRef = useRef<SimState>({ t: 0, vPrev: {}, iPrev: {} });
  const angles = useRef<Record<string, number>>({});
  const phases = useRef<Record<string, number>>({});
  const histories = useRef<Record<string, TracePoint[]>>({});
  const lastSample = useRef(0);
  const poleLinks = useRef<Record<string, boolean>>({});
  const boxRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const audio = useRef<{ ctx: AudioContext | null; osc: Record<string, OscillatorNode> }>({ ctx: null, osc: {} });
  const { readings, manual, start, setManualOverride } = useHardwareSensors(parts);
  const readingsRef = useRef(readings); readingsRef.current = readings;
  const manualRef = useRef(manual); manualRef.current = manual;

  const setParts = useCallback((f: Part[] | ((p: Part[]) => Part[])) => {
    setPartsState((prev) => { const n = typeof f === "function" ? f(prev) : f; partsRef.current = n; return n; });
  }, []);

  const loadData = useCallback((d: { parts: Part[]; wires: Wire[]; links?: SensorLink[]; st?: AppSettings; settings?: AppSettings; view?: View }) => {
    setParts(d.parts); setWires(d.wires); setLinks(d.links ?? []);
    setSt({ ...DEFAULT_SETTINGS, ...(d.st ?? d.settings) }); if (d.view) setView(d.view);
    setSel(null); setPending(null); simRef.current = { t: 0, vPrev: {}, iPrev: {} }; histories.current = {};
  }, [setParts]);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORE) ?? localStorage.getItem(OLD_STORE);
      if (raw) loadData(JSON.parse(raw)); else { const s = starter(); setParts(s.parts); setWires(s.wires); }
      const code = new URLSearchParams(window.location.search).get("c");
      if (code) void decodeCircuit(code).then((d) => loadData({ ...d, st: d.settings })).catch(() => setToast("That circuit link could not be opened."));
    } catch { const s = starter(); setParts(s.parts); setWires(s.wires); }
    setLoaded(true);
  }, [loadData, setParts]);

  // Immediate local persistence after every edit: no account, server or recovery interval.
  useEffect(() => {
    if (!loaded) return;
    try { localStorage.setItem(STORE, JSON.stringify({ parts, wires, links, st, view })); } catch { setToast("Device storage is full; export a .cirl file to keep this circuit."); }
  }, [parts, wires, links, st, view, loaded]);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(""), 4500); return () => clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    let raf = 0; let last = performance.now();
    const tick = (now: number) => {
      const frame = Math.min(0.05, (now - last) / 1000); last = now;
      const s = stRef.current; let ps = partsRef.current; const ws = wiresRef.current;
      const n = Math.max(1, Math.min(300, Math.ceil((s.speed * frame) / s.dt)));
      let r: SimResult | null = null; let changed = false;
      const drain: Record<string, number> = {};
      for (let i = 0; i < n; i++) {
        const stimulated = applyStimulus(ps, linksRef.current, readingsRef.current, manualRef.current, simRef.current.t + s.dt);
        poleLinks.current = stimulated.poleLinks;
        r = step(stimulated.parts, ws, { realistic: s.realistic, dt: s.dt }, simRef.current);
        if (r.singular) break;
        simRef.current = commit(stimulated.parts, r, { realistic: s.realistic, dt: s.dt }, simRef.current);
        if (s.realistic) for (const p of stimulated.parts) if (p.kind === "battery") drain[p.id] = (drain[p.id] ?? 0) + Math.abs(r.current[p.id] ?? 0) * s.dt;
        const blown = Object.entries(r.blow);
        if (blown.length) {
          ps = ps.map((p) => { const f = r!.blow[p.id]; return f ? (f === "tripped" ? { ...p, tripped: true } : { ...p, blown: true }) : p; });
          changed = true; break;
        }
      }
      if (Object.keys(drain).length) {
        ps = ps.map((p) => drain[p.id] && p.kind === "battery" ? { ...p, charge: Math.max(0, (p.charge ?? 0) - (drain[p.id] ?? 0)) } : p); changed = true;
      }
      if (changed) setParts(ps);
      if (r) {
        for (const p of ps) {
          const i = r.current[p.id] ?? 0;
          if (p.kind === "motor" || p.kind === "motor3") {
            const v = r.volt[p.id] ?? 0;
            angles.current[p.id] = ((angles.current[p.id] ?? 0) + Math.max(-1440, Math.min(1440, v * 90)) * frame * Math.min(4, s.speed)) % 360;
          }
          phases.current[p.id] = ((phases.current[p.id] ?? 0) + Math.max(-260, Math.min(260, i * 3000)) * s.curSpeed * frame) % 14000;
        }
        const a = audio.current;
        for (const p of ps) {
          const on = AUDIO_KINDS.includes(p.kind) && Math.abs(r.current[p.id] ?? 0) > 5e-3 && !p.blown;
          const o = a.osc[p.id];
          if (on && a.ctx && !o) {
            const osc = a.ctx.createOscillator(); const gain = a.ctx.createGain(); gain.gain.value = 0.05;
            osc.type = p.kind === "buzzer" ? "square" : "sine"; osc.frequency.value = p.props["f"] ?? 110; osc.connect(gain).connect(a.ctx.destination); osc.start(); a.osc[p.id] = osc;
          } else if (on && o) o.frequency.value = p.props["f"] ?? 110;
          else if (!on && o) { o.stop(); delete a.osc[p.id]; }
        }
        for (const id of Object.keys(a.osc)) if (!ps.some((p) => p.id === id)) { a.osc[id]?.stop(); delete a.osc[id]; }
        if (now - lastSample.current > 35) {
          lastSample.current = now;
          for (const p of ps) if (p.kind === "probe") {
            const list = histories.current[p.id] ?? [];
            list.push({ t: simRef.current.t, v: r.pinV[`${p.id}:0`] ?? 0 }); if (list.length > 512) list.splice(0, list.length - 512);
            histories.current[p.id] = list;
          }
        }
        setRes(r);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick); return () => cancelAnimationFrame(raf);
  }, [setParts]);

  const ptrs = useRef(new Map<number, Pt>());
  const g = useRef<{ mode: "none" | "pan" | "pinch" | "move" | "stretch"; sx: number; sy: number; v0: View; moved: boolean; hit: Hit; d0: number; m0: Pt; origA: Pt; origB: Pt } | null>(null);
  const lastTap = useRef<{ key: string; t: number }>({ key: "", t: 0 });
  const toWorld = (sx: number, sy: number) => {
    const v = viewRef.current; const r = boxRef.current!.getBoundingClientRect();
    return { x: (sx - r.left - v.x) / v.k / S, y: (sy - r.top - v.y) / v.k / S };
  };
  const onDown = (e: React.PointerEvent) => {
    if (!audio.current.ctx && typeof AudioContext !== "undefined") audio.current.ctx = new AudioContext();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); ptrs.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const v = viewRef.current;
    if (ptrs.current.size === 2) {
      const [p1, p2] = [...ptrs.current.values()]; if (!p1 || !p2) return;
      g.current = { mode: "pinch", sx: 0, sy: 0, v0: v, moved: true, hit: { t: "bg" }, d0: Math.hypot(p1.x - p2.x, p1.y - p2.y), m0: { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 }, origA: { x: 0, y: 0 }, origB: { x: 0, y: 0 } }; return;
    }
    if (ptrs.current.size > 2) return;
    const hit = readHit(e.target); let mode: "pan" | "move" | "stretch" | "none" = "pan";
    let origA = { x: 0, y: 0 }, origB = { x: 0, y: 0 };
    if (hit.t === "part" || hit.t === "pin") {
      const p = partsRef.current.find((q) => q.id === hit.id);
      if (p) { origA = { ...p.a }; origB = { ...p.b }; mode = hit.t === "part" || pins(p).length !== 2 ? "move" : "stretch"; }
    } else if (hit.t === "badge") mode = "none";
    g.current = { mode, sx: e.clientX, sy: e.clientY, v0: v, moved: false, hit, d0: 0, m0: { x: 0, y: 0 }, origA, origB };
  };
  const onMove = (e: React.PointerEvent) => {
    if (!ptrs.current.has(e.pointerId)) return;
    ptrs.current.set(e.pointerId, { x: e.clientX, y: e.clientY }); const s = g.current; if (!s) return;
    if (s.mode === "pinch") {
      const [p1, p2] = [...ptrs.current.values()]; if (!p1 || !p2) return;
      const d = Math.hypot(p1.x - p2.x, p1.y - p2.y), m = { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 };
      const k = Math.max(0.25, Math.min(5, s.v0.k * (d / Math.max(1, s.d0))));
      const r = boxRef.current!.getBoundingClientRect(); const wx = (s.m0.x - r.left - s.v0.x) / s.v0.k, wy = (s.m0.y - r.top - s.v0.y) / s.v0.k;
      setView({ k, x: m.x - r.left - wx * k, y: m.y - r.top - wy * k }); return;
    }
    const dx = e.clientX - s.sx, dy = e.clientY - s.sy;
    if (!s.moved && Math.hypot(dx, dy) < 7) return; s.moved = true;
    if (s.mode === "pan") setView({ ...s.v0, x: s.v0.x + dx, y: s.v0.y + dy });
    else if (s.mode === "move" || s.mode === "stretch") {
      const gx = Math.round(dx / s.v0.k / S), gy = Math.round(dy / s.v0.k / S);
      const id = s.hit.t === "part" || s.hit.t === "pin" ? s.hit.id : ""; const pinIdx = s.hit.t === "pin" ? s.hit.pin : 0;
      setParts((ps) => ps.map((p) => {
        if (p.id !== id) return p;
        if (s.mode === "move") return { ...p, a: { x: s.origA.x + gx, y: s.origA.y + gy }, b: { x: s.origB.x + gx, y: s.origB.y + gy } };
        if (pinIdx === 0) { const a = { x: s.origA.x + gx, y: s.origA.y + gy }; return a.x === p.b.x && a.y === p.b.y ? p : { ...p, a }; }
        const b = { x: s.origB.x + gx, y: s.origB.y + gy }; return b.x === p.a.x && b.y === p.a.y ? p : { ...p, b };
      }));
    }
  };
  const onUp = (e: React.PointerEvent) => {
    ptrs.current.delete(e.pointerId); const s = g.current; if (!s) return;
    if (s.mode === "pinch") { if (ptrs.current.size === 0) g.current = null; return; }
    g.current = null; if (s.moved) return;
    const key = hitKey(s.hit), now = Date.now(); const dbl = lastTap.current.key === key && now - lastTap.current.t < 320;
    lastTap.current = dbl ? { key: "", t: 0 } : { key, t: now }; tap(s.hit, dbl);
  };

  const toggle = (p: Part) => {
    const next = !p.closed;
    setParts((ps) => ps.map((q) => q.id === p.id || (p.group && q.group === p.group) ? { ...q, closed: next } : q));
  };
  const tap = (h: Hit, dbl: boolean) => {
    if (h.t === "pin") {
      setSel(null);
      if (pending) {
        if (pending.part !== h.id || pending.pin !== h.pin) {
          const to = { part: h.id, pin: h.pin };
          setWires((ws) => ws.some((w) => (w.from.part === pending.part && w.from.pin === pending.pin && w.to.part === to.part && w.to.pin === to.pin) || (w.to.part === pending.part && w.to.pin === pending.pin && w.from.part === to.part && w.from.pin === to.pin)) ? ws : [...ws, { id: uid(), from: pending, to }]);
        }
        setPending(null);
      } else setPending({ part: h.id, pin: h.pin }); return;
    }
    setPending(null);
    if (h.t === "part") {
      const p = partsRef.current.find((q) => q.id === h.id);
      if (dbl && p) { if (COMPLEX.has(p.kind) || p.circuit) setInternal(p); else setCard({ t: "part", id: h.id }); return; }
      setSel({ t: "part", id: h.id });
      if (p && (KINDS[p.kind].category === "Switches" || p.kind === "logicin") && !p.kind.startsWith("osc")) toggle(p);
    } else if (h.t === "badge") {
      const f = res?.faults[h.id]; setSel({ t: "part", id: h.id }); if (dbl && f) setCard({ t: "fault", id: h.id, f });
    } else if (h.t === "wire") setSel({ t: "wire", id: h.id }); else setSel(null);
  };

  useEffect(() => {
    const el = boxRef.current; if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault(); const dy = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 100 : 1);
      const v = viewRef.current, r = el.getBoundingClientRect(); const k = Math.max(0.25, Math.min(5, v.k * Math.exp(-dy * 0.0015)));
      const px = e.clientX - r.left, py = e.clientY - r.top, f = k / v.k;
      setView({ k, x: px - (px - v.x) * f, y: py - (py - v.y) * f });
    };
    el.addEventListener("wheel", onWheel, { passive: false }); return () => el.removeEventListener("wheel", onWheel);
  }, []);

  const addPart = (kind: Kind, chip?: string) => {
    const r = boxRef.current!.getBoundingClientRect(); const c = toWorld(r.left + r.width / 2, r.top + r.height * 0.35);
    let at = { x: Math.round(c.x) - 2, y: Math.round(c.y) - 2 };
    while (partsRef.current.some((p) => p.a.x === at.x && p.a.y === at.y)) at = { x: at.x + 1, y: at.y + 3 };
    if (KINDS[kind].chip) at = { x: at.x + 2, y: at.y + 2 };
    const p = makePart(kind, at, st.visible ? 400e-9 : 900e-9);
    if (chip) p.text = chip;
    if (kind === "customsubcircuit") p.circuit = { parts: JSON.parse(JSON.stringify(partsRef.current)) as Part[], wires: JSON.parse(JSON.stringify(wiresRef.current)) as Wire[] };
    setParts((ps) => [...ps, p]); setSel({ t: "part", id: p.id });
  };
  const selPart = sel?.t === "part" ? parts.find((p) => p.id === sel.id) : undefined;
  const update = (id: string, f: (p: Part) => Part) => setParts((ps) => ps.map((p) => p.id === id ? f(p) : p));
  const remove = (id: string) => {
    setParts((ps) => ps.filter((p) => p.id !== id)); setWires((ws) => ws.filter((w) => w.from.part !== id && w.to.part !== id));
    setLinks((ls) => ls.filter((l) => l.sensor !== id && l.target !== id)); delete histories.current[id]; setSel(null);
  };

  const junctions = useMemo(() => {
    const c: Record<string, number> = {};
    for (const p of parts) for (const pt of pins(p)) c[`${pt.x},${pt.y}`] = (c[`${pt.x},${pt.y}`] ?? 0) + 1;
    for (const w of wires) for (const r of [w.from, w.to]) { const pt = pinPos(parts, r); if (pt) c[`${pt.x},${pt.y}`] = (c[`${pt.x},${pt.y}`] ?? 0) + 1; }
    return Object.entries(c).filter(([, n]) => n >= 3).map(([k]) => k.split(",").map(Number) as [number, number]);
  }, [parts, wires]);
  const gangLines = useMemo(() => {
    const groups = new Map<string, Part[]>();
    for (const p of parts) if (p.group) groups.set(p.group, [...(groups.get(p.group) ?? []), p]);
    return [...groups.values()].flatMap((group) => group.slice(1).map((p, i) => [group[i]!, p] as const));
  }, [parts]);
  const cardPart = card ? parts.find((p) => p.id === card.id) : undefined;
  const probes = parts.filter((p) => p.kind === "probe");
  const oscillating = (p: Part) => ["vac", "square", "triangle", "sawtooth", "pulse", "oscspst", "oscspdt", "clock", "vfunc", "ifunc", "acsweep", "am", "fm", "wobbulator"].includes(p.kind) || links.some((l) => l.target === p.id && parts.find((s) => s.id === l.sensor)?.kind === "oscillator");
  const linkOscillator = () => {
    const source = parts.find((p) => p.id === selPart?.id); const target = parts.find((p) => p.id === oscTarget);
    if (!source || !target) return;
    if (oscillating(target)) { setToast("That part is already oscillating — choose a non-oscillating target."); return; }
    const prop = linkableProps(target)[0]?.key ?? "value";
    setLinks((ls) => [...ls, { id: uid(), sensor: source.id, target: target.id, prop, mode: "linear", expr: "s", min: 0, max: 1, threshold: 1 }]); setOscTarget("");
  };
  const doShare = async () => {
    if (!svgRef.current) return;
    try { setToast(await shareCircuit(circuitFile(parts, wires, links, st), svgRef.current)); }
    catch (error) { if ((error as Error).name !== "AbortError") setToast("Sharing was unavailable; your circuit is still safely saved on this device."); }
  };
  const importFile = async (file: File) => {
    try {
      const text = await file.text(); const data = JSON.parse(text) as { format?: string };
      if (data.format !== "cirl") throw new Error("invalid");
      loadData({ ...(data as { parts: Part[]; wires: Wire[]; links: SensorLink[]; settings: AppSettings }) }); setToast("Circuit imported from .cirl file");
    } catch { setToast("That file is not a valid CircuitLand .cirl circuit."); }
  };

  return <div className={`theme-${st.theme} fixed inset-0 flex flex-col bg-background text-foreground`}>
    <div ref={boxRef} className="relative min-h-0 flex-1 overflow-hidden" style={{ touchAction: "none" }} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}>
      <svg ref={svgRef} className="absolute inset-0 h-full w-full select-none">
        <defs><pattern id="grid" width={S * view.k} height={S * view.k} patternUnits="userSpaceOnUse" x={view.x} y={view.y}><circle cx={0.5} cy={0.5} r={Math.max(0.8, view.k)} fill="var(--grid)" /></pattern></defs>
        <rect width="100%" height="100%" fill="url(#grid)" />
        <g transform={`translate(${view.x} ${view.y}) scale(${view.k})`}>
          {links.map((l) => {
            const a = parts.find((p) => p.id === l.sensor), b = parts.find((p) => p.id === l.target); if (!a || !b) return null;
            const ca = partCenter(a), cb = partCenter(b);
            return <line key={l.id} x1={ca.x} y1={ca.y} x2={cb.x} y2={cb.y} className="stimulus-line" pointerEvents="none" />;
          })}
          {gangLines.map(([a, b]) => { const ca = partCenter(a), cb = partCenter(b); return <line key={`${a.id}-${b.id}`} x1={ca.x} y1={ca.y} x2={cb.x} y2={cb.y} className="gang-line" pointerEvents="none" />; })}
          {wires.map((w) => {
            const a = pinPos(parts, w.from), b = pinPos(parts, w.to); if (!a || !b) return null; const pts = route(a, b);
            return <g key={w.id} data-hit={`wire:${w.id}`}><polyline points={pts} stroke="transparent" strokeWidth={18} fill="none" /><polyline points={pts} className="wire-line" style={sel?.id === w.id ? { stroke: "var(--primary)", strokeWidth: 4 } : undefined} /></g>;
          })}
          {parts.map((p) => {
            const c = partCenter(p), f = res?.faults[p.id], i = res?.current[p.id] ?? 0, v = res?.volt[p.id] ?? 0;
            const vert = p.a.x === p.b.x && p.a.y !== p.b.y, block = pins(p).length !== 2, selected = sel?.id === p.id;
            const showFault = f && (f !== "yellow" || st.realistic), live = !!readings[p.id]?.live && !manual[p.id];
            return <g key={p.id}>
              <g data-hit={`part:${p.id}`}>
                {block ? <rect x={c.x - 2 * S} y={c.y - 2 * S} width={4 * S} height={4 * S} fill="transparent" /> : <line x1={p.a.x * S} y1={p.a.y * S} x2={p.b.x * S} y2={p.b.y * S} stroke="transparent" strokeWidth={34} />}
                {selected && (block ? <rect x={c.x - 2 * S} y={c.y - 2 * S} width={4 * S} height={4 * S} rx={6} fill="var(--primary)" opacity={0.12} /> : <line x1={p.a.x * S} y1={p.a.y * S} x2={p.b.x * S} y2={p.b.y * S} stroke="var(--primary)" opacity={0.15} strokeWidth={34} strokeLinecap="round" />)}
                <PartSymbol part={p} ieee={st.ieee} current={i} volt={v} angle={angles.current[p.id] ?? 0} phase={phases.current[p.id] ?? 0} showDots={st.showI} live={live} />
              </g>
              {pins(p).map((pt, k) => {
                const pend = pending?.part === p.id && pending.pin === k;
                return <g key={k} data-hit={`pin:${p.id}:${k}`}><circle cx={pt.x * S} cy={pt.y * S} r={13} fill="transparent" /><circle cx={pt.x * S} cy={pt.y * S} r={pend ? 7 : selected && !block ? 6 : 3.5} fill={pend ? "var(--primary)" : selected && !block ? "var(--card)" : "var(--part)"} stroke={selected || pend ? "var(--primary)" : "none"} strokeWidth={2}>{pend && <animate attributeName="r" values="5;9;5" dur="1s" repeatCount="indefinite" />}</circle></g>;
              })}
              {(st.showV || st.showI) && !block && !(p.blown || p.tripped) && <text x={vert ? c.x + 24 : c.x} y={vert ? c.y + 4 : c.y + 34} textAnchor={vert ? "start" : "middle"} className="part-label" fontSize={10} opacity={0.8} pointerEvents="none">{st.showV ? fmt(Math.abs(v), "V") : ""}{st.showV && st.showI ? " · " : ""}{st.showI ? fmt(Math.abs(i), "A") : ""}</text>}
              {KINDS[p.kind].sensor && <text x={c.x} y={c.y + 34} textAnchor="middle" className="part-label" fontSize={9} pointerEvents="none">{live ? "LIVE · " : ""}{fmt(sensorValue(p, readings[p.id], manual[p.id] ?? true), KINDS[p.kind].props[0]?.unit ?? "")}</text>}
              {(p.blown || p.tripped) && (f === "blown" || f === "melted") && <path d={`M ${c.x - 16} ${c.y - 16} L ${c.x + 16} ${c.y + 16} M ${c.x + 16} ${c.y - 16} L ${c.x - 16} ${c.y + 16}`} stroke="var(--destructive)" strokeWidth={5} strokeLinecap="round" pointerEvents="none" />}
              {showFault && <g data-hit={`badge:${p.id}`} transform={`translate(${c.x + (vert ? 22 : 0)} ${c.y - (vert ? 0 : 30)})`}><circle r={16} fill="transparent" />{f === "red" || f === "yellow" || f === "tripped" ? <><path d="M 0 -12 L 12 9 L -12 9 Z" fill={f === "red" ? "var(--destructive)" : "var(--warn)"} stroke="var(--background)" strokeWidth={1.5} /><text y={6.5} textAnchor="middle" fontSize={11} fontWeight={800} fill={f === "red" ? "var(--destructive-foreground)" : "var(--background)"}>{f === "tripped" ? "T" : "S"}</text></> : <><circle r={10} fill="var(--destructive)" /><text y={4.5} textAnchor="middle" fontSize={13} fontWeight={800} fill="var(--destructive-foreground)">✕</text></>}</g>}
            </g>;
          })}
          {junctions.map(([x, y]) => <circle key={`${x},${y}`} cx={x * S} cy={y * S} r={5} fill="var(--wire)" pointerEvents="none" />)}
        </g>
      </svg>
      <div className="absolute inset-x-2 top-2 flex items-center gap-2" style={{ top: "max(0.5rem, env(safe-area-inset-top))" }}>
        <button onClick={() => setPanel(true)} aria-label="Open settings" className="grid h-10 w-10 place-items-center rounded-lg border border-border bg-card/95 shadow"><svg width="20" height="20" viewBox="0 0 20 20"><path d="M3 5h14M3 10h14M3 15h14" className="part-stroke" strokeWidth={2} /></svg></button>
        <span className="rounded-lg bg-card/90 px-2 py-1 font-mono text-sm font-bold shadow">Circuit<span className="text-primary">Land</span></span>
        <span className="hidden rounded-full border border-border bg-card/90 px-2 py-1 text-[10px] text-muted-foreground sm:block">{st.advanced ? "Advanced" : "Basic"} · {st.realistic ? "Realistic" : "Ideal"}</span>
        <button onClick={() => setScopeOpen(true)} className="ml-auto rounded-lg border border-border bg-card/95 px-3 py-2 text-xs shadow">Scope {probes.length ? `CH${probes.length}` : ""}</button>
      </div>
      {res?.singular && <div className="pointer-events-none absolute inset-x-3 top-16 rounded-md border border-destructive bg-card px-3 py-2 text-xs">Can't solve this circuit — two ideal voltage sources may be fighting each other in parallel.</div>}
      {pending && <div className="pointer-events-none absolute inset-x-0 top-16 text-center"><span className="rounded-full bg-primary px-3 py-1 text-xs text-primary-foreground">Tap another pin to connect · tap empty space to cancel</span></div>}
      {parts.length === 0 && <p className="pointer-events-none absolute inset-x-0 top-1/3 text-center text-sm text-muted-foreground">Tap Parts below to add a component.<br />Tap a pin, then another pin, to wire.</p>}
    </div>

    {selPart && <section className="z-20 max-h-[48dvh] overflow-y-auto border-t border-border bg-card px-3 pb-2 pt-2">
      <div className="mb-2 flex flex-wrap items-center gap-2"><h2 className="min-w-0 flex-1 truncate text-sm font-semibold">{partName(selPart)}</h2>
        {(KINDS[selPart.kind].category === "Switches" || selPart.kind === "logicin") && <button onClick={() => toggle(selPart)} className="rounded-md bg-secondary px-2.5 py-1 text-xs">{selPart.closed ? "Open / LOW" : "Close / HIGH"}</button>}
        {selPart.blown && <button onClick={() => update(selPart.id, (p) => { const { blown: _, ...rest } = p; return rest; })} className="rounded-md bg-destructive px-2.5 py-1 text-xs font-semibold text-destructive-foreground">Replace</button>}
        {selPart.tripped && <button onClick={() => update(selPart.id, (p) => { const { tripped: _, ...rest } = p; return rest; })} className="rounded-md bg-warn px-2.5 py-1 text-xs font-semibold text-background">Reset</button>}
        {pins(selPart).length === 2 && <button onClick={() => update(selPart.id, (p) => ({ ...p, b: { x: p.a.x - (p.b.y - p.a.y), y: p.a.y + (p.b.x - p.a.x) } }))} className="rounded-md bg-secondary px-2.5 py-1 text-xs">Rotate</button>}
        <button onClick={() => COMPLEX.has(selPart.kind) || selPart.circuit ? setInternal(selPart) : setCard({ t: "part", id: selPart.id })} className="rounded-md bg-secondary px-2.5 py-1 text-xs">{COMPLEX.has(selPart.kind) ? "Look inside" : "Learn"}</button>
        <button onClick={() => remove(selPart.id)} className="rounded-md px-2 py-1 text-xs text-destructive">Delete</button>
      </div>
      <div className="space-y-3">
        {KINDS[selPart.kind].props.map((d) => <ValueControl key={d.key} def={d} value={selPart.props[d.key] ?? d.def} onChange={(v) => update(selPart.id, (p) => ({ ...p, props: { ...p.props, [d.key]: v }, ...(d.key === "cap" ? { charge: v } : {}) }))} />)}
        {KINDS[selPart.kind].props.length > 0 && <p className="text-[11px] text-muted-foreground">Tap a slider to expand it · double-tap to type · drag away vertically for fine control</p>}
        {KINDS[selPart.kind].sensor && <div className="rounded-lg border border-border p-2">
          <div className="flex flex-wrap items-center gap-2"><span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${readings[selPart.id]?.live && !manual[selPart.id] ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"}`}>{readings[selPart.id]?.live && !manual[selPart.id] ? "LIVE" : "MANUAL"}</span><span className="min-w-0 flex-1 truncate text-[11px] text-muted-foreground">{readings[selPart.id]?.status ?? "Connecting to hardware…"}</span></div>
          <div className="mt-2 flex flex-wrap gap-3"><label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={manual[selPart.id] ?? true} onChange={(e) => setManualOverride(selPart.id, e.target.checked)} className="accent-primary" />Manual Override</label><button onClick={() => start(selPart)} className="text-xs text-primary">Retry hardware</button></div>
          {selPart.kind === "pressure" && <button onPointerDown={() => update(selPart.id, (p) => ({ ...p, closed: true }))} onPointerUp={() => update(selPart.id, (p) => ({ ...p, closed: false, props: { ...p.props, value: 0 } }))} onPointerCancel={() => update(selPart.id, (p) => ({ ...p, closed: false, props: { ...p.props, value: 0 } }))} className="mt-2 w-full rounded-md bg-secondary py-3 text-sm font-semibold active:bg-primary active:text-primary-foreground">Push and hold pressure button</button>}
          {selPart.kind === "lightSensor" && <p className="mt-1 text-[10px] text-muted-foreground">Ambient Light Sensor reports lux; the linked value uses the W/m² estimate shown above.</p>}
        </div>}
        {KINDS[selPart.kind].sensor && <SensorLinkEditor sensor={selPart} sensorReading={sensorValue(selPart, readings[selPart.id], manual[selPart.id] ?? true)} parts={parts} links={links.filter((l) => l.sensor === selPart.id)} poleLinks={poleLinks.current} onAdd={(l) => setLinks((ls) => [...ls, l])} onUpdate={(l) => setLinks((ls) => ls.map((x) => x.id === l.id ? l : x))} onRemove={(id) => setLinks((ls) => ls.filter((l) => l.id !== id))} />}
        {selPart.kind === "oscillator" && <div className="rounded-lg border border-border p-2"><p className="text-xs font-semibold">Dashed oscillator link</p><div className="mt-1 flex gap-1"><select value={oscTarget} onChange={(e) => setOscTarget(e.target.value)} className="min-w-0 flex-1 rounded border border-input bg-background px-2 py-2 text-xs"><option value="">Choose non-oscillating part…</option>{parts.filter((p) => p.id !== selPart.id && !KINDS[p.kind].sensor && p.kind !== "oscillator").map((p) => <option key={p.id} value={p.id}>{partName(p)} · {p.id.slice(-4)}</option>)}</select><button onClick={linkOscillator} className="rounded bg-primary px-2 text-xs font-semibold text-primary-foreground">Link</button></div>{links.filter((l) => l.sensor === selPart.id).map((l) => <p key={l.id} className="mt-2 text-xs">→ {partName(parts.find((p) => p.id === l.target)!)} <button onClick={() => setLinks((ls) => ls.filter((x) => x.id !== l.id))} className="ml-2 text-destructive">Remove</button></p>)}</div>}
        {KINDS[selPart.kind].category === "Switches" && <div className="rounded-lg border border-border p-2"><p className="text-xs font-semibold">Switch grouping</p><p className="text-[11px] text-muted-foreground">A dashed mechanical line joins the group; flipping one flips all.</p><div className="mt-1 flex gap-1"><select defaultValue="" onChange={(e) => { const other = parts.find((p) => p.id === e.target.value); if (!other) return; const group = selPart.group ?? other.group ?? uid(); update(selPart.id, (p) => ({ ...p, group })); update(other.id, (p) => ({ ...p, group })); }} className="min-w-0 flex-1 rounded border border-input bg-background px-2 py-2 text-xs"><option value="">Group with another switch…</option>{parts.filter((p) => p.id !== selPart.id && KINDS[p.kind].category === "Switches").map((p) => <option key={p.id} value={p.id}>{partName(p)} · {p.id.slice(-4)}</option>)}</select>{selPart.group && <button onClick={() => update(selPart.id, (p) => { const { group: _, ...rest } = p; return rest; })} className="text-xs text-destructive">Ungroup</button>}</div></div>}
        {(selPart.kind === "vfunc" || selPart.kind === "ifunc") && <label className="block text-xs">Equation in t<textarea value={selPart.expr ?? ""} onChange={(e) => update(selPart.id, (p) => ({ ...p, expr: e.target.value }))} className="mt-1 w-full rounded border border-input bg-background p-2 font-mono text-sm" rows={2} />{res?.poleSkipped[selPart.id] && <span className="mt-1 block text-[11px] text-muted-foreground">Note: pole has been skipped</span>}</label>}
        {selPart.kind === "jssubcircuit" && <label className="block text-xs">Local JavaScript pin logic (A, B) → {"{ Y1, Y2 }"}<textarea value={selPart.expr ?? ""} onChange={(e) => update(selPart.id, (p) => ({ ...p, expr: e.target.value }))} className="mt-1 w-full rounded border border-input bg-background p-2 font-mono text-xs" rows={4} /></label>}
        {(selPart.kind === "label" || selPart.kind === "frame" || selPart.kind === "dip7400" || selPart.kind === "dip4000") && <label className="block text-xs">{selPart.kind === "label" || selPart.kind === "frame" ? "Text" : "DIP part number"}<input value={selPart.text ?? ""} onChange={(e) => update(selPart.id, (p) => ({ ...p, text: e.target.value }))} className="mt-1 w-full rounded border border-input bg-background px-2 py-2 text-sm" /></label>}
        {selPart.kind === "customswitch" && <div className="rounded-lg border border-border p-2"><p className="text-xs font-semibold">Custom Switch Maker</p><div className="mt-1 flex gap-2"><button onClick={() => update(selPart.id, (p) => ({ ...p, text: "manual" }))} className={`flex-1 rounded py-2 text-xs ${selPart.text !== "auto" ? "bg-primary text-primary-foreground" : "bg-secondary"}`}>Manual Mode</button><button onClick={() => { update(selPart.id, (p) => ({ ...p, text: "auto" })); setInternal(selPart); }} className={`flex-1 rounded py-2 text-xs ${selPart.text === "auto" ? "bg-primary text-primary-foreground" : "bg-secondary"}`}>Auto Relay Logic</button></div><p className="mt-2 text-[11px] text-muted-foreground">Manual uses Frequency for its switching cycle. Auto opens an internal board with relay logic.</p></div>}
        {selPart.kind === "customsubcircuit" && <p className="text-xs text-muted-foreground">This chip packages the workspace that was present when it was created. Double-tap to enter its recursive internal board.</p>}
        {selPart.kind === "battery" && <p className="font-mono text-xs text-muted-foreground">Remaining: {fmt(selPart.charge ?? 0, "C")} ({((selPart.charge ?? 0) / 3600).toFixed(2)} Ah){!st.realistic && " — discharge runs in Realistic mode"}</p>}
      </div>
    </section>}
    {sel?.t === "wire" && <section className="z-20 flex items-center gap-2 border-t border-border bg-card px-3 py-2"><span className="flex-1 text-sm">Wire</span><button onClick={() => { setWires((ws) => ws.filter((w) => w.id !== sel.id)); setSel(null); }} className="rounded-md px-2 py-1 text-xs text-destructive">Delete</button></section>}

    <nav className="z-20 grid grid-cols-5 gap-1 border-t border-border bg-card px-2 py-1.5" style={{ paddingBottom: "max(0.375rem, env(safe-area-inset-bottom))" }}>
      <button onClick={() => setDrawer(true)} className="rounded-md bg-primary px-2 py-2 text-xs font-bold text-primary-foreground">＋ Parts</button>
      <button onClick={() => setScopeOpen(true)} className="rounded-md bg-secondary px-2 py-2 text-xs">Scope</button>
      <button onClick={() => setView({ x: 40, y: 120, k: 1.15 })} className="rounded-md bg-secondary px-2 py-2 text-xs">Re-center</button>
      <button onClick={() => void doShare()} className="rounded-md bg-secondary px-2 py-2 text-xs">Share .cirl</button>
      <button onClick={() => fileRef.current?.click()} className="rounded-md bg-secondary px-2 py-2 text-xs">Import</button>
      <input ref={fileRef} type="file" accept=".cirl,application/json" className="hidden" onChange={(e) => { const file = e.target.files?.[0]; if (file) void importFile(file); e.target.value = ""; }} />
    </nav>

    <ComponentDrawer open={drawer} advanced={st.advanced} onClose={() => setDrawer(false)} onAdd={addPart} />
    <Oscilloscope open={scopeOpen} probes={probes} histories={histories.current} tick={simRef.current.t} onClose={() => setScopeOpen(false)} />
    <SidePanel s={st} open={panel} onClose={() => setPanel(false)} set={(p) => { setSt((s) => ({ ...s, ...p })); if (p.realistic === false) setParts((ps) => ps.map((q) => q.kind === "battery" ? { ...q, charge: q.props["cap"] ?? q.charge ?? 0 } : q)); }} onClear={() => { setParts([]); setWires([]); setLinks([]); setSel(null); setPanel(false); histories.current = {}; simRef.current = { t: 0, vPrev: {}, iPrev: {} }; }} />
    {internal && <InternalView root={internal} onClose={() => setInternal(null)} />}
    {toast && <div role="status" className="fixed inset-x-4 bottom-20 z-[70] rounded-lg border border-border bg-card px-3 py-2 text-center text-xs shadow-xl">{toast}</div>}

    {card && <div className="fixed inset-0 z-50 grid place-items-end bg-background/60 p-3 sm:place-items-center" onClick={() => setCard(null)}><div className="max-h-[85dvh] w-full max-w-md overflow-y-auto rounded-xl border border-border bg-card p-4 shadow-2xl" onClick={(e) => e.stopPropagation()}>
      {card.t === "fault" ? <><p className={`text-xs font-semibold uppercase tracking-wide ${card.f === "yellow" || card.f === "tripped" ? "text-warn" : "text-destructive"}`}>Warning</p><h3 className="mt-1 text-lg font-bold">{FAULT_INFO[card.f].title}</h3><p className="mt-2 text-sm">{FAULT_INFO[card.f].what}</p><p className="mt-3 text-sm"><span className="font-semibold text-primary">How to fix: </span>{FAULT_INFO[card.f].fix}</p></> : cardPart ? <><p className="text-xs font-semibold uppercase tracking-wide text-primary">Learn</p><h3 className="mt-1 text-lg font-bold">{partName(cardPart)}</h3><p className="mt-2 text-sm">{genericInfo(cardPart).what}</p><p className="mt-3 text-sm text-muted-foreground">Tip: {genericInfo(cardPart).tip}</p>{["andgate", "orgate", "xorgate", "notgate", "nandgate", "norgate", "xnorgate"].includes(cardPart.kind) && <pre className="mt-3 overflow-x-auto rounded bg-muted p-3 font-mono text-xs">{cardPart.kind === "notgate" ? "A | Y\n0 | 1\n1 | 0" : `A B | Y\n0 0 | ${["orgate", "xorgate"].includes(cardPart.kind) ? 0 : ["nandgate", "norgate", "xnorgate"].includes(cardPart.kind) ? 1 : 0}\n0 1 | ${["andgate", "nandgate", "norgate"].includes(cardPart.kind) ? (cardPart.kind === "andgate" ? 0 : cardPart.kind === "nandgate" ? 1 : 0) : 1}\n1 0 | ${["andgate", "nandgate", "norgate"].includes(cardPart.kind) ? (cardPart.kind === "andgate" ? 0 : cardPart.kind === "nandgate" ? 1 : 0) : 1}\n1 1 | ${["andgate", "nandgate", "xnorgate"].includes(cardPart.kind) ? (cardPart.kind === "nandgate" ? 0 : 1) : 0}`}</pre>}{res && pins(cardPart).length === 2 && <p className="mt-3 font-mono text-xs text-muted-foreground">Now: {fmt(Math.abs(res.volt[cardPart.id] ?? 0), "V")} · {fmt(Math.abs(res.current[cardPart.id] ?? 0), "A")} · {fmt(Math.abs((res.volt[cardPart.id] ?? 0) * (res.current[cardPart.id] ?? 0)), "W")}</p>}</> : null}
      <button onClick={() => setCard(null)} className="mt-4 w-full rounded-md bg-secondary py-2 text-sm">Got it</button>
    </div></div>}
  </div>;
}
