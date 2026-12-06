import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ALL_KINDS, BASIC_KINDS, KINDS, fmt, makePart, pins, uid,
  type Kind, type Part, type PinRef, type Pt, type Wire,
} from "@/lib/circuit/model";
import { commit, step, type Fault, type SimResult, type SimState } from "@/lib/circuit/solver";
import { FAULT_INFO, PART_INFO } from "@/lib/circuit/info";
import { PartSymbol, S, partCenter } from "./PartSymbol";
import { DEFAULT_SETTINGS, SidePanel, type AppSettings } from "./SidePanel";
import { ValueControl } from "./ValueControl";

type View = { x: number; y: number; k: number };
type Hit = { t: "pin"; id: string; pin: number } | { t: "part"; id: string } | { t: "badge"; id: string } | { t: "wire"; id: string } | { t: "bg" };
type Card = { t: "part"; id: string } | { t: "fault"; id: string; f: Fault };

const STORE = "circuitland.v1";

function starter(): { parts: Part[]; wires: Wire[] } {
  const wl = 900e-9;
  const bat = makePart("battery", { x: 0, y: 0 }, wl);
  const sw = makePart("switch", { x: 0, y: 0 }, wl); sw.closed = true; sw.b = { x: 5, y: 0 };
  bat.b = { x: 0, y: 5 };
  const mot = makePart("motor", { x: 5, y: 0 }, wl); mot.b = { x: 5, y: 5 };
  const res = makePart("resistor", { x: 5, y: 0 }, wl); res.b = { x: 11, y: 0 };
  const led = makePart("led", { x: 11, y: 0 }, wl); led.b = { x: 11, y: 5 };
  return {
    parts: [bat, sw, mot, res, led],
    wires: [
      { id: uid(), from: { part: mot.id, pin: 1 }, to: { part: bat.id, pin: 1 } },
      { id: uid(), from: { part: led.id, pin: 1 }, to: { part: mot.id, pin: 1 } },
    ],
  };
}

function pinPos(parts: Part[], r: PinRef): Pt | null {
  const p = parts.find((q) => q.id === r.part);
  return p ? pins(p)[r.pin] ?? null : null;
}
function route(a: Pt, b: Pt): string {
  return `${a.x * S},${a.y * S} ${b.x * S},${a.y * S} ${b.x * S},${b.y * S}`;
}
function readHit(el: EventTarget | null): Hit {
  const n = (el as Element | null)?.closest?.("[data-hit]");
  const h = n?.getAttribute("data-hit");
  if (!h) return { t: "bg" };
  const [t, id, pin] = h.split(":");
  if (t === "pin" && id) return { t: "pin", id, pin: Number(pin) };
  if ((t === "part" || t === "badge" || t === "wire") && id) return { t, id };
  return { t: "bg" };
}
const hitKey = (h: Hit) => (h.t === "bg" ? "bg" : h.t === "pin" ? `pin:${h.id}:${h.pin}` : `${h.t}:${h.id}`);

export function Workspace() {
  const [parts, setPartsState] = useState<Part[]>([]);
  const [wires, setWires] = useState<Wire[]>([]);
  const [st, setSt] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [loaded, setLoaded] = useState(false);
  const [view, setView] = useState<View>({ x: 40, y: 160, k: 1.15 });
  const [sel, setSel] = useState<{ t: "part" | "wire"; id: string } | null>(null);
  const [pending, setPending] = useState<PinRef | null>(null);
  const [card, setCard] = useState<Card | null>(null);
  const [panel, setPanel] = useState(false);
  const [res, setRes] = useState<SimResult | null>(null);
  const partsRef = useRef(parts); partsRef.current = parts;
  const wiresRef = useRef(wires); wiresRef.current = wires;
  const stRef = useRef(st); stRef.current = st;
  const viewRef = useRef(view); viewRef.current = view;
  const simRef = useRef<SimState>({ t: 0, vPrev: {}, iPrev: {} });
  const angles = useRef<Record<string, number>>({});
  const phases = useRef<Record<string, number>>({});
  const boxRef = useRef<HTMLDivElement>(null);
  const audio = useRef<{ ctx: AudioContext | null; osc: Record<string, OscillatorNode> }>({ ctx: null, osc: {} });

  const setParts = useCallback((f: Part[] | ((p: Part[]) => Part[])) => {
    setPartsState((prev) => { const n = typeof f === "function" ? f(prev) : f; partsRef.current = n; return n; });
  }, []);

  // Load / save locally (no server, no account).
  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORE);
      if (raw) {
        const d = JSON.parse(raw) as { parts: Part[]; wires: Wire[]; st: AppSettings; view?: View };
        setParts(d.parts); setWires(d.wires); setSt({ ...DEFAULT_SETTINGS, ...d.st }); if (d.view) setView(d.view);
      } else { const s = starter(); setParts(s.parts); setWires(s.wires); }
    } catch { const s = starter(); setParts(s.parts); setWires(s.wires); }
    setLoaded(true);
  }, [setParts]);
  useEffect(() => {
    if (!loaded) return;
    const t = setTimeout(() => localStorage.setItem(STORE, JSON.stringify({ parts, wires, st, view })), 600);
    return () => clearTimeout(t);
  }, [parts, wires, st, view, loaded]);

  // Simulation loop.
  useEffect(() => {
    let raf = 0; let last = performance.now();
    const tick = (now: number) => {
      const frame = Math.min(0.05, (now - last) / 1000); last = now;
      const s = stRef.current; let ps = partsRef.current; const ws = wiresRef.current;
      const n = Math.max(1, Math.min(300, Math.ceil((s.speed * frame) / s.dt)));
      let r: SimResult | null = null; let changed = false;
      const drain: Record<string, number> = {};
      for (let i = 0; i < n; i++) {
        r = step(ps, ws, { realistic: s.realistic, dt: s.dt }, simRef.current);
        if (r.singular) break;
        simRef.current = commit(ps, r, { realistic: s.realistic, dt: s.dt }, simRef.current);
        if (s.realistic) for (const p of ps) if (p.kind === "battery") drain[p.id] = (drain[p.id] ?? 0) + Math.abs(r.current[p.id] ?? 0) * s.dt;
        const blown = Object.entries(r.blow);
        if (blown.length) {
          ps = ps.map((p) => { const f = r!.blow[p.id]; return f ? (f === "tripped" ? { ...p, tripped: true } : { ...p, blown: true }) : p; });
          changed = true; break;
        }
      }
      if (Object.keys(drain).length) {
        ps = ps.map((p) => (drain[p.id] && p.kind === "battery" ? { ...p, charge: Math.max(0, (p.charge ?? 0) - (drain[p.id] ?? 0)) } : p));
        changed = true;
      }
      if (changed) setParts(ps);
      if (r) {
        for (const p of ps) {
          const i = r.current[p.id] ?? 0;
          if (p.kind === "motor") {
            const v = r.volt[p.id] ?? 0; // rpm ∝ voltage; sign = direction
            angles.current[p.id] = ((angles.current[p.id] ?? 0) + Math.max(-1440, Math.min(1440, v * 90)) * frame * Math.min(4, s.speed)) % 360;
          }
          const sp = Math.max(-260, Math.min(260, i * 3000)) * s.curSpeed;
          phases.current[p.id] = ((phases.current[p.id] ?? 0) + sp * frame) % 14000;
        }
        // Buzzers
        const a = audio.current;
        for (const p of ps) {
          const on = p.kind === "buzzer" && Math.abs(r.current[p.id] ?? 0) > 5e-3 && !p.blown;
          const o = a.osc[p.id];
          if (on && a.ctx && !o) {
            const osc = a.ctx.createOscillator(); const g = a.ctx.createGain(); g.gain.value = 0.05;
            osc.type = "square"; osc.frequency.value = p.props["f"] ?? 110; osc.connect(g).connect(a.ctx.destination); osc.start();
            a.osc[p.id] = osc;
          } else if (on && o) o.frequency.value = p.props["f"] ?? 110;
          else if (!on && o) { o.stop(); delete a.osc[p.id]; }
        }
        for (const id of Object.keys(a.osc)) if (!ps.some((p) => p.id === id)) { a.osc[id]?.stop(); delete a.osc[id]; }
        setRes(r);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [setParts]);

  // ---------- Gestures ----------
  const ptrs = useRef(new Map<number, Pt>());
  const g = useRef<{
    mode: "none" | "pan" | "pinch" | "move" | "stretch"; sx: number; sy: number; v0: View; moved: boolean; hit: Hit;
    d0: number; m0: Pt; origA: Pt; origB: Pt;
  } | null>(null);
  const lastTap = useRef<{ key: string; t: number }>({ key: "", t: 0 });

  const toWorld = (sx: number, sy: number) => {
    const v = viewRef.current; const r = boxRef.current!.getBoundingClientRect();
    return { x: (sx - r.left - v.x) / v.k / S, y: (sy - r.top - v.y) / v.k / S };
  };

  const onDown = (e: React.PointerEvent) => {
    if (!audio.current.ctx && typeof AudioContext !== "undefined") audio.current.ctx = new AudioContext();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    ptrs.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const v = viewRef.current;
    if (ptrs.current.size === 2) {
      const [p1, p2] = [...ptrs.current.values()];
      if (!p1 || !p2) return;
      g.current = { mode: "pinch", sx: 0, sy: 0, v0: v, moved: true, hit: { t: "bg" }, d0: Math.hypot(p1.x - p2.x, p1.y - p2.y), m0: { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 }, origA: { x: 0, y: 0 }, origB: { x: 0, y: 0 } };
      return;
    }
    if (ptrs.current.size > 2) return;
    const hit = readHit(e.target);
    let mode: "pan" | "move" | "stretch" | "none" = "pan";
    let origA = { x: 0, y: 0 }, origB = { x: 0, y: 0 };
    if (hit.t === "part" || hit.t === "pin") {
      const p = partsRef.current.find((q) => q.id === hit.id);
      if (p) {
        origA = { ...p.a }; origB = { ...p.b };
        mode = hit.t === "part" ? "move" : KINDS[p.kind].chip || p.kind === "ground" ? "move" : "stretch";
      }
    } else if (hit.t === "badge") mode = "none";
    g.current = { mode, sx: e.clientX, sy: e.clientY, v0: v, moved: false, hit, d0: 0, m0: { x: 0, y: 0 }, origA, origB };
  };

  const onMove = (e: React.PointerEvent) => {
    if (!ptrs.current.has(e.pointerId)) return;
    ptrs.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const s = g.current; if (!s) return;
    if (s.mode === "pinch") {
      const [p1, p2] = [...ptrs.current.values()];
      if (!p1 || !p2) return;
      const d = Math.hypot(p1.x - p2.x, p1.y - p2.y);
      const m = { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 };
      const k = Math.max(0.25, Math.min(5, s.v0.k * (d / Math.max(1, s.d0))));
      const r = boxRef.current!.getBoundingClientRect();
      const wx = (s.m0.x - r.left - s.v0.x) / s.v0.k, wy = (s.m0.y - r.top - s.v0.y) / s.v0.k;
      setView({ k, x: m.x - r.left - wx * k, y: m.y - r.top - wy * k });
      return;
    }
    const dx = e.clientX - s.sx, dy = e.clientY - s.sy;
    if (!s.moved && Math.hypot(dx, dy) < 7) return;
    s.moved = true;
    if (s.mode === "pan") setView({ ...s.v0, x: s.v0.x + dx, y: s.v0.y + dy });
    else if (s.mode === "move" || s.mode === "stretch") {
      const gx = Math.round(dx / s.v0.k / S), gy = Math.round(dy / s.v0.k / S);
      const id = s.hit.t === "part" || s.hit.t === "pin" ? s.hit.id : "";
      const pinIdx = s.hit.t === "pin" ? s.hit.pin : 0;
      setParts((ps) => ps.map((p) => {
        if (p.id !== id) return p;
        if (s.mode === "move") return { ...p, a: { x: s.origA.x + gx, y: s.origA.y + gy }, b: { x: s.origB.x + gx, y: s.origB.y + gy } };
        if (pinIdx === 0) { const a = { x: s.origA.x + gx, y: s.origA.y + gy }; return a.x === p.b.x && a.y === p.b.y ? p : { ...p, a }; }
        const b = { x: s.origB.x + gx, y: s.origB.y + gy }; return b.x === p.a.x && b.y === p.a.y ? p : { ...p, b };
      }));
    }
  };

  const onUp = (e: React.PointerEvent) => {
    ptrs.current.delete(e.pointerId);
    const s = g.current;
    if (!s) return;
    if (s.mode === "pinch") { if (ptrs.current.size === 0) g.current = null; return; }
    g.current = null;
    if (s.moved) return;
    const key = hitKey(s.hit); const now = Date.now();
    const dbl = lastTap.current.key === key && now - lastTap.current.t < 320;
    lastTap.current = dbl ? { key: "", t: 0 } : { key, t: now };
    tap(s.hit, dbl);
  };

  const tap = (h: Hit, dbl: boolean) => {
    if (h.t === "pin") {
      setSel(null);
      if (pending) {
        if (pending.part !== h.id || pending.pin !== h.pin) {
          const to = { part: h.id, pin: h.pin };
          setWires((ws) => (ws.some((w) => (w.from.part === pending.part && w.from.pin === pending.pin && w.to.part === to.part && w.to.pin === to.pin) || (w.to.part === pending.part && w.to.pin === pending.pin && w.from.part === to.part && w.from.pin === to.pin)) ? ws : [...ws, { id: uid(), from: pending, to }]));
        }
        setPending(null);
      } else setPending({ part: h.id, pin: h.pin });
      return;
    }
    setPending(null);
    if (h.t === "part") {
      if (dbl) { setCard({ t: "part", id: h.id }); return; }
      setSel({ t: "part", id: h.id });
      const p = partsRef.current.find((q) => q.id === h.id);
      if (p?.kind === "switch") setParts((ps) => ps.map((q) => (q.id === h.id ? { ...q, closed: !q.closed } : q)));
    } else if (h.t === "badge") {
      const f = res?.faults[h.id];
      setSel({ t: "part", id: h.id });
      if (dbl && f) setCard({ t: "fault", id: h.id, f });
    } else if (h.t === "wire") setSel({ t: "wire", id: h.id });
    else setSel(null);
  };

  // Desktop wheel zoom (anchored at the cursor).
  useEffect(() => {
    const el = boxRef.current; if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const dy = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 100 : 1);
      const v = viewRef.current; const r = el.getBoundingClientRect();
      const k = Math.max(0.25, Math.min(5, v.k * Math.exp(-dy * 0.0015)));
      const px = e.clientX - r.left, py = e.clientY - r.top; const f = k / v.k;
      setView({ k, x: px - (px - v.x) * f, y: py - (py - v.y) * f });
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);

  const addPart = (kind: Kind) => {
    const r = boxRef.current!.getBoundingClientRect();
    const c = toWorld(r.left + r.width / 2, r.top + r.height * 0.35);
    let at = { x: Math.round(c.x) - 2, y: Math.round(c.y) - 2 };
    while (partsRef.current.some((p) => p.a.x === at.x && p.a.y === at.y)) at = { x: at.x + 1, y: at.y + 3 };
    if (KINDS[kind].chip) at = { x: at.x + 2, y: at.y + 2 };
    const p = makePart(kind, at, st.visible ? 400e-9 : 900e-9);
    setParts((ps) => [...ps, p]); setSel({ t: "part", id: p.id });
  };

  const selPart = sel?.t === "part" ? parts.find((p) => p.id === sel.id) : undefined;
  const update = (id: string, f: (p: Part) => Part) => setParts((ps) => ps.map((p) => (p.id === id ? f(p) : p)));
  const remove = (id: string) => { setParts((ps) => ps.filter((p) => p.id !== id)); setWires((ws) => ws.filter((w) => w.from.part !== id && w.to.part !== id)); setSel(null); };

  // Junction dots: wherever 3+ connections meet at a point.
  const junctions = useMemo(() => {
    const c: Record<string, number> = {};
    for (const p of parts) for (const pt of pins(p)) c[`${pt.x},${pt.y}`] = (c[`${pt.x},${pt.y}`] ?? 0) + 1;
    for (const w of wires) for (const r of [w.from, w.to]) { const pt = pinPos(parts, r); if (pt) c[`${pt.x},${pt.y}`] = (c[`${pt.x},${pt.y}`] ?? 0) + 1; }
    return Object.entries(c).filter(([, n]) => n >= 3).map(([k]) => k.split(",").map(Number) as [number, number]);
  }, [parts, wires]);

  const palette = st.advanced ? ALL_KINDS : BASIC_KINDS;
  const cardPart = card ? parts.find((p) => p.id === card.id) : undefined;

  return (
    <div className={`theme-${st.theme} fixed inset-0 flex flex-col bg-background text-foreground`}>
      {/* Top bar */}
      <header className="z-20 flex items-center gap-2 border-b border-border bg-card/90 px-2 py-1.5 backdrop-blur" style={{ paddingTop: "max(0.375rem, env(safe-area-inset-top))" }}>
        <button onClick={() => setPanel(true)} aria-label="Open settings" className="grid h-9 w-9 place-items-center rounded-md hover:bg-muted">
          <svg width="20" height="20" viewBox="0 0 20 20"><path d="M3 5h14M3 10h14M3 15h14" className="part-stroke" strokeWidth={2} /></svg>
        </button>
        <h1 className="font-mono text-base font-bold tracking-tight">Circuit<span className="text-primary">Land</span></h1>
        <span className="ml-auto rounded-full border border-border px-2 py-0.5 text-[11px] text-muted-foreground">{st.realistic ? "Realistic" : "Ideal"} · {st.ieee ? "IEEE" : "IEC"}</span>
        <button onClick={() => setView({ x: 40, y: 160, k: 1.15 })} className="rounded-md px-2 py-1 text-xs text-muted-foreground hover:bg-muted">Re-center</button>
      </header>

      {/* Canvas */}
      <div ref={boxRef} className="relative min-h-0 flex-1 overflow-hidden" style={{ touchAction: "none" }}
        onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}>
        <svg className="absolute inset-0 h-full w-full select-none">
          <defs>
            <pattern id="grid" width={S * view.k} height={S * view.k} patternUnits="userSpaceOnUse" x={view.x} y={view.y}>
              <circle cx={0.5} cy={0.5} r={Math.max(0.8, view.k)} fill="var(--grid)" />
            </pattern>
          </defs>
          <rect width="100%" height="100%" fill="url(#grid)" />
          <g transform={`translate(${view.x} ${view.y}) scale(${view.k})`}>
            {wires.map((w) => {
              const a = pinPos(parts, w.from), b = pinPos(parts, w.to);
              if (!a || !b) return null;
              const pts = route(a, b);
              return (
                <g key={w.id} data-hit={`wire:${w.id}`}>
                  <polyline points={pts} stroke="transparent" strokeWidth={18} fill="none" />
                  <polyline points={pts} className="wire-line" style={sel?.id === w.id ? { stroke: "var(--primary)", strokeWidth: 4 } : undefined} />
                </g>
              );
            })}
            {parts.map((p) => {
              const c = partCenter(p);
              const f = res?.faults[p.id];
              const i = res?.current[p.id] ?? 0, v = res?.volt[p.id] ?? 0;
              const vert = p.a.x === p.b.x && p.a.y !== p.b.y;
              const chip = KINDS[p.kind].chip || p.kind === "ground";
              const selected = sel?.id === p.id;
              const showFault = f && (f !== "yellow" || st.realistic);
              return (
                <g key={p.id}>
                  <g data-hit={`part:${p.id}`}>
                    {chip ? <rect x={c.x - 2 * S} y={c.y - 2 * S} width={4 * S} height={4 * S} fill="transparent" />
                      : <line x1={p.a.x * S} y1={p.a.y * S} x2={p.b.x * S} y2={p.b.y * S} stroke="transparent" strokeWidth={34} />}
                    {selected && (chip ? <rect x={c.x - 2 * S} y={c.y - 2 * S} width={4 * S} height={4 * S} rx={6} fill="var(--primary)" opacity={0.12} />
                      : <line x1={p.a.x * S} y1={p.a.y * S} x2={p.b.x * S} y2={p.b.y * S} stroke="var(--primary)" opacity={0.15} strokeWidth={34} strokeLinecap="round" />)}
                    <PartSymbol part={p} ieee={st.ieee} current={i} volt={v} angle={angles.current[p.id] ?? 0} phase={phases.current[p.id] ?? 0} showDots={st.showI} />
                  </g>
                  {pins(p).map((pt, k) => {
                    const pend = pending?.part === p.id && pending.pin === k;
                    return (
                      <g key={k} data-hit={`pin:${p.id}:${k}`}>
                        <circle cx={pt.x * S} cy={pt.y * S} r={13} fill="transparent" />
                        <circle cx={pt.x * S} cy={pt.y * S} r={pend ? 7 : selected && !chip ? 6 : 3.5}
                          fill={pend ? "var(--primary)" : selected && !chip ? "var(--card)" : "var(--part)"}
                          stroke={selected || pend ? "var(--primary)" : "none"} strokeWidth={2}>
                          {pend && <animate attributeName="r" values="5;9;5" dur="1s" repeatCount="indefinite" />}
                        </circle>
                      </g>
                    );
                  })}
                  {(st.showV || st.showI) && !chip && !(p.blown || p.tripped) && (
                    <text x={vert ? c.x + 24 : c.x} y={vert ? c.y + 4 : c.y + 34} textAnchor={vert ? "start" : "middle"} className="part-label" fontSize={10} opacity={0.8} pointerEvents="none">
                      {st.showV ? fmt(Math.abs(v), "V") : ""}{st.showV && st.showI ? " · " : ""}{st.showI ? fmt(Math.abs(i), "A") : ""}
                    </text>
                  )}
                  {(p.blown || p.tripped) && (f === "blown" || f === "melted") && (
                    <path d={`M ${c.x - 16} ${c.y - 16} L ${c.x + 16} ${c.y + 16} M ${c.x + 16} ${c.y - 16} L ${c.x - 16} ${c.y + 16}`} stroke="var(--destructive)" strokeWidth={5} strokeLinecap="round" pointerEvents="none" />
                  )}
                  {showFault && (
                    <g data-hit={`badge:${p.id}`} transform={`translate(${c.x + (vert ? 22 : 0)} ${c.y - (vert ? 0 : 30)})`}>
                      <circle r={16} fill="transparent" />
                      {f === "red" || f === "yellow" || f === "tripped" ? (<>
                        <path d="M 0 -12 L 12 9 L -12 9 Z" fill={f === "red" ? "var(--destructive)" : "var(--warn)"} stroke="var(--background)" strokeWidth={1.5} strokeLinejoin="round" />
                        <text y={6.5} textAnchor="middle" fontSize={11} fontWeight={800} fill={f === "red" ? "var(--destructive-foreground)" : "oklch(0.2 0 0)"}>{f === "tripped" ? "T" : "S"}</text>
                      </>) : (<>
                        <circle r={10} fill="var(--destructive)" stroke="var(--background)" strokeWidth={1.5} />
                        <text y={4.5} textAnchor="middle" fontSize={13} fontWeight={800} fill="var(--destructive-foreground)">✕</text>
                      </>)}
                    </g>
                  )}
                </g>
              );
            })}
            {junctions.map(([x, y]) => <circle key={`${x},${y}`} cx={x * S} cy={y * S} r={5} fill="var(--wire)" pointerEvents="none" />)}
          </g>
        </svg>
        {res?.singular && (
          <div className="pointer-events-none absolute inset-x-3 top-3 rounded-md border border-destructive bg-card px-3 py-2 text-xs">Can't solve this circuit — two ideal voltage sources may be fighting each other in parallel.</div>
        )}
        {pending && <div className="pointer-events-none absolute inset-x-0 top-3 text-center"><span className="rounded-full bg-primary px-3 py-1 text-xs text-primary-foreground">Tap another pin to connect · tap empty space to cancel</span></div>}
        {parts.length === 0 && <p className="pointer-events-none absolute inset-x-0 top-1/3 text-center text-sm text-muted-foreground">Tap a part below to add it.<br />Tap a pin, then another pin, to wire.</p>}
      </div>

      {/* Editor sheet */}
      {selPart && (
        <section className="z-20 max-h-[45vh] overflow-y-auto border-t border-border bg-card px-3 pb-2 pt-2">
          <div className="mb-2 flex items-center gap-2">
            <h2 className="min-w-0 flex-1 truncate text-sm font-semibold">{KINDS[selPart.kind].name}</h2>
            {selPart.kind === "switch" && <button onClick={() => update(selPart.id, (p) => ({ ...p, closed: !p.closed }))} className="rounded-md bg-secondary px-2.5 py-1 text-xs">{selPart.closed ? "Open" : "Close"}</button>}
            {selPart.blown && <button onClick={() => update(selPart.id, (p) => { const { blown: _, ...rest } = p; return rest; })} className="rounded-md bg-destructive px-2.5 py-1 text-xs font-semibold text-destructive-foreground">Replace</button>}
            {selPart.tripped && <button onClick={() => update(selPart.id, (p) => { const { tripped: _, ...rest } = p; return rest; })} className="rounded-md bg-warn px-2.5 py-1 text-xs font-semibold text-background">Reset</button>}
            {!KINDS[selPart.kind].chip && selPart.kind !== "ground" && (
              <button onClick={() => update(selPart.id, (p) => ({ ...p, b: { x: p.a.x - (p.b.y - p.a.y), y: p.a.y + (p.b.x - p.a.x) } }))} className="rounded-md bg-secondary px-2.5 py-1 text-xs">Rotate</button>
            )}
            <button onClick={() => setCard({ t: "part", id: selPart.id })} className="rounded-md bg-secondary px-2.5 py-1 text-xs">Learn</button>
            <button onClick={() => remove(selPart.id)} className="rounded-md px-2 py-1 text-xs text-destructive">Delete</button>
          </div>
          <div className="space-y-3">
            {KINDS[selPart.kind].props.map((d) => (
              <ValueControl key={d.key} def={d} value={selPart.props[d.key] ?? d.def}
                onChange={(v) => update(selPart.id, (p) => ({ ...p, props: { ...p.props, [d.key]: v }, ...(d.key === "cap" ? { charge: v } : {}) }))} />
            ))}
            {selPart.kind === "battery" && (
              <p className="font-mono text-xs text-muted-foreground">Remaining: {fmt(selPart.charge ?? 0, "C")} ({((selPart.charge ?? 0) / 3600).toFixed(2)} Ah){!st.realistic && " — discharge runs in Realistic mode"}</p>
            )}
            {KINDS[selPart.kind].props.length > 0 && <p className="text-[11px] text-muted-foreground">Tap a slider to make it longer · double-tap to type any value · drag up/down while sliding for fine control</p>}
          </div>
        </section>
      )}
      {sel?.t === "wire" && (
        <section className="z-20 flex items-center gap-2 border-t border-border bg-card px-3 py-2">
          <span className="flex-1 text-sm">Wire</span>
          <button onClick={() => { setWires((ws) => ws.filter((w) => w.id !== sel.id)); setSel(null); }} className="rounded-md px-2 py-1 text-xs text-destructive">Delete</button>
        </section>
      )}

      {/* Palette */}
      <nav className="z-20 flex gap-1 overflow-x-auto border-t border-border bg-card px-2 py-1.5" style={{ paddingBottom: "max(0.375rem, env(safe-area-inset-bottom))" }}>
        {palette.map((k) => {
          const demo: Part = { ...makePart(k, { x: 0.5, y: 0 }, 900e-9), id: `demo-${k}` };
          if (!KINDS[k].chip && k !== "ground") demo.b = { x: 3.5, y: 0 };
          if (KINDS[k].chip) demo.a = { x: 2, y: 0 };
          return (
            <button key={k} onClick={() => addPart(k)} className="flex shrink-0 flex-col items-center rounded-md px-1.5 py-1 hover:bg-muted" aria-label={`Add ${KINDS[k].name}`}>
              <svg width="56" height="32" viewBox={KINDS[k].chip ? "-4 -56 104 112" : k === "ground" ? "-20 -12 40 40" : "0 -28 96 56"}>
                <PartSymbol part={demo} ieee={st.ieee} current={0} volt={0} angle={30} phase={0} showDots={false} />
              </svg>
              <span className="max-w-16 truncate text-[10px] text-muted-foreground">{KINDS[k].name.replace(" Voltage Source", "").replace(" (5 V)", "")}</span>
            </button>
          );
        })}
      </nav>

      <SidePanel s={st} open={panel} onClose={() => setPanel(false)}
        set={(p) => {
          setSt((s) => ({ ...s, ...p }));
          if (p.realistic === false) setParts((ps) => ps.map((q) => (q.kind === "battery" ? { ...q, charge: q.props["cap"] ?? q.charge ?? 0 } : q)));
        }}
        onClear={() => { setParts([]); setWires([]); setSel(null); setPanel(false); simRef.current = { t: 0, vPrev: {}, iPrev: {} }; }} />

      {/* Learn cards */}
      {card && (
        <div className="fixed inset-0 z-50 grid place-items-end bg-background/60 p-3 sm:place-items-center" onClick={() => setCard(null)}>
          <div className="w-full max-w-md rounded-xl border border-border bg-card p-4 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            {card.t === "fault" ? (<>
              <p className={`text-xs font-semibold uppercase tracking-wide ${card.f === "yellow" || card.f === "tripped" ? "text-warn" : "text-destructive"}`}>Warning</p>
              <h3 className="mt-1 text-lg font-bold">{FAULT_INFO[card.f].title}</h3>
              <p className="mt-2 text-sm">{FAULT_INFO[card.f].what}</p>
              <p className="mt-3 text-sm"><span className="font-semibold text-primary">How to fix: </span>{FAULT_INFO[card.f].fix}</p>
              {cardPart?.blown && <button onClick={() => { update(card.id, (p) => { const { blown: _, ...r } = p; return r; }); setCard(null); }} className="mt-4 rounded-md bg-destructive px-3 py-1.5 text-sm font-semibold text-destructive-foreground">Replace</button>}
              {cardPart?.tripped && <button onClick={() => { update(card.id, (p) => { const { tripped: _, ...r } = p; return r; }); setCard(null); }} className="mt-4 rounded-md bg-warn px-3 py-1.5 text-sm font-semibold text-background">Reset</button>}
            </>) : cardPart ? (<>
              <p className="text-xs font-semibold uppercase tracking-wide text-primary">Learn</p>
              <h3 className="mt-1 text-lg font-bold">{KINDS[cardPart.kind].name}</h3>
              <p className="mt-2 text-sm">{PART_INFO[cardPart.kind].what}</p>
              <p className="mt-3 text-sm text-muted-foreground">💡 {PART_INFO[cardPart.kind].tip}</p>
              {PART_INFO[cardPart.kind].inside && <div className="mt-3 rounded-md bg-muted p-3 text-sm"><p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Inside the chip</p>{PART_INFO[cardPart.kind].inside}</div>}
              {res && !KINDS[cardPart.kind].chip && cardPart.kind !== "ground" && (
                <p className="mt-3 font-mono text-xs text-muted-foreground">Now: {fmt(Math.abs(res.volt[cardPart.id] ?? 0), "V")} · {fmt(Math.abs(res.current[cardPart.id] ?? 0), "A")} · {fmt(Math.abs((res.volt[cardPart.id] ?? 0) * (res.current[cardPart.id] ?? 0)), "W")}</p>
              )}
            </>) : null}
            <button onClick={() => setCard(null)} className="mt-4 w-full rounded-md bg-secondary py-2 text-sm">Got it</button>
          </div>
        </div>
      )}
    </div>
  );
}
