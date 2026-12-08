import { useEffect, useMemo, useRef, useState } from "react";
import { KINDS, makePart, pins, uid, type Part } from "@/lib/circuit/model";
import { commit, step, type SimResult, type SimState } from "@/lib/circuit/solver";
import { PART_INFO } from "@/lib/circuit/info";
import { PartSymbol, S, partCenter } from "./PartSymbol";

const COMPLEX = new Set(["timer555", "dip7400", "dip4000", "bridge", "gyrator", "customswitch", "motor3", "srlatch", "tflipflop", "dflipflop", "jkflipflop", "opamp", "opamprails", "comparator", "andgate", "orgate", "nandgate", "norgate", "xorgate", "xnorgate", "transformer", "tappedtransformer", "customtransformer", "optocoupler", "customsubcircuit", "jssubcircuit", "triode", "pentode"]);

function template(part: Part): Part[] {
  if (part.circuit) return part.circuit.parts.map((p) => ({ ...p, id: uid(), a: { ...p.a }, b: { ...p.b }, props: { ...p.props } }));
  const make = (kind: Parameters<typeof makePart>[0], x: number, y: number) => makePart(kind, { x, y }, 900e-9);
  switch (part.kind) {
    case "timer555": return [make("comparator", 2, 0), make("comparator", 2, 5), make("srlatch", 7, 2), make("notgate", 12, 2), make("resistor", 0, 8)];
    case "srlatch": case "tflipflop": case "dflipflop": case "jkflipflop": return [make("norgate", 2, 0), make("norgate", 2, 5), make("buffer", 8, 2)];
    case "bridge": return [make("diode", 0, 0), make("diode", 5, 0), make("diode", 0, 5), make("diode", 5, 5)];
    case "gyrator": return [make("opamp", 2, 0), make("resistor", 7, 0), make("capacitor", 7, 5), make("vdc", 0, 8)];
    case "customswitch": return [make("vdc", 0, 0), make("relay", 5, 1), make("resistor", 10, 0), make("ground", 0, 6)];
    case "motor3": return [make("motor", 0, 0), make("motor", 5, 0), make("motor", 10, 0), make("vdc", 5, 6)];
    case "transformer": case "tappedtransformer": case "customtransformer": return [make("coupledinductors", 2, 1), make("inductor", 8, 0), make("inductor", 8, 5)];
    case "optocoupler": return [make("led", 0, 0), make("npn", 6, 1), make("vdc", 0, 6)];
    case "triode": case "pentode": return [make("resistor", 0, 0), make("capacitor", 5, 0), make("vdc", 0, 6)];
    case "dip7400": case "dip4000": return [make("nandgate", 1, 0), make("nandgate", 6, 0), make("nandgate", 1, 5), make("nandgate", 6, 5), make("vdc", 12, 0)];
    default:
      if (["andgate", "orgate", "nandgate", "norgate", "xorgate", "xnorgate"].includes(part.kind)) return [make("nmos", 1, 0), make("pmos", 6, 0), make("notgate", 11, 1), make("vdc", 0, 6)];
      return [make("opamp", 2, 0), make("resistor", 8, 0), make("vdc", 0, 6), make("ground", 0, 11)];
  }
}

export function genericInfo(part: Part) {
  return PART_INFO[part.kind] ?? {
    what: `${KINDS[part.kind].name} is an interactive CircuitLand ${KINDS[part.kind].category.toLowerCase()} part. Its live pins and values come from the on-device solver.`,
    tip: KINDS[part.kind].sensor ? "Use its slider manually, enable available hardware, or link it to another part with a dashed stimulus line." : "Wire its pins, select it to adjust values, or double-tap a complex part to look inside.",
  };
}

export function InternalView({ root, onClose }: { root: Part; onClose: () => void }) {
  const [path, setPath] = useState<Part[]>([root]);
  const current = path.at(-1) ?? root;
  const [parts, setParts] = useState<Part[]>(() => template(root));
  const [res, setRes] = useState<SimResult | null>(null);
  const [leaf, setLeaf] = useState<Part | null>(null);
  const sim = useRef<SimState>({ t: 0, vPrev: {}, iPrev: {} });
  const lastTap = useRef<{ id: string; time: number }>({ id: "", time: 0 });
  const partsRef = useRef(parts); partsRef.current = parts;

  useEffect(() => {
    const next = template(current); setParts(next); partsRef.current = next;
    sim.current = { t: 0, vPrev: {}, iPrev: {} }; setRes(null); setLeaf(null);
  }, [current]);
  useEffect(() => {
    let raf = 0, last = performance.now();
    const tick = (now: number) => {
      const frame = Math.min(0.04, (now - last) / 1000); last = now;
      let r: SimResult | null = null;
      for (let i = 0; i < Math.max(1, Math.ceil(frame / 0.001)); i++) {
        r = step(partsRef.current, [], { realistic: false, dt: 0.001 }, sim.current);
        if (!r.singular) sim.current = commit(partsRef.current, r, { realistic: false, dt: 0.001 }, sim.current);
      }
      if (r) setRes(r);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick); return () => cancelAnimationFrame(raf);
  }, []);

  const openPart = (p: Part) => {
    const now = Date.now(); const dbl = lastTap.current.id === p.id && now - lastTap.current.time < 350;
    lastTap.current = { id: p.id, time: now };
    if (!dbl) return;
    if (COMPLEX.has(p.kind) || p.circuit) setPath((old) => [...old, p]); else setLeaf(p);
  };
  const pathNames = ["Main", ...path.map((p) => p.text || KINDS[p.kind].name.replaceAll(" ", "_"))];

  return <div className="fixed inset-0 z-40 flex flex-col bg-background text-foreground">
    <header className="z-10 border-b border-border bg-card p-2" style={{ paddingTop: "max(0.5rem, env(safe-area-inset-top))" }}>
      <div className="flex items-center gap-1"><button onClick={() => path.length > 1 ? setPath((old) => old.slice(0, -1)) : onClose()} className="rounded bg-secondary px-3 py-2 text-sm" aria-label="Back up one level">← Up</button><div className="min-w-0 flex-1 overflow-x-auto whitespace-nowrap rounded bg-background px-2 py-2 font-mono text-xs">{pathNames.map((name, i) => <span key={`${name}-${i}`}><button onClick={() => i === 0 ? onClose() : setPath((old) => old.slice(0, i))} className="text-primary hover:underline">{name}</button>{i < pathNames.length - 1 && <span className="text-muted-foreground">/</span>}</span>)}</div><button onClick={onClose} className="rounded bg-secondary px-3 py-2 text-sm">Main</button></div>
      <p className="mt-1 truncate font-mono text-[10px] text-muted-foreground">circuit://{pathNames.join("/")}</p>
    </header>
    <div className="relative min-h-0 flex-1 overflow-auto">
      <svg width="100%" height="100%" viewBox="-50 -80 620 520" className="min-h-[420px]">
        <g>{parts.map((p) => {
          const c = partCenter(p);
          return <g key={p.id} onPointerUp={() => openPart(p)} className="cursor-pointer" role="button" aria-label={`Inspect ${KINDS[p.kind].name}`}>
            <rect x={c.x - 45} y={c.y - 45} width={90} height={90} fill="transparent" />
            <PartSymbol part={p} ieee={false} current={res?.current[p.id] ?? 0} volt={res?.volt[p.id] ?? 0} angle={sim.current.t * 60} phase={sim.current.t * 40} showDots />
            {pins(p).map((pt, i) => <circle key={i} cx={pt.x * S} cy={pt.y * S} r={3} fill="var(--part)" />)}
            <text x={c.x} y={c.y + 38} textAnchor="middle" className="part-label" fontSize={9}>{p.text || KINDS[p.kind].name}</text>
          </g>;
        })}</g>
      </svg>
      <p className="pointer-events-none absolute inset-x-0 bottom-3 text-center text-xs text-muted-foreground">Double-tap a part to look inside · live signals keep running</p>
    </div>
    {leaf && <div className="absolute inset-x-3 bottom-3 rounded-xl border border-border bg-card p-4 shadow-2xl"><p className="text-xs font-semibold uppercase text-primary">Learn</p><h3 className="mt-1 text-lg font-bold">{KINDS[leaf.kind].name}</h3><p className="mt-2 text-sm">{genericInfo(leaf).what}</p><p className="mt-2 text-sm text-muted-foreground">{genericInfo(leaf).tip}</p><button onClick={() => setLeaf(null)} className="mt-3 w-full rounded bg-secondary py-2 text-sm">Got it</button></div>}
  </div>;
}
