import { BULB_RATED_V, PIN_NAMES, pins, type Part } from "@/lib/circuit/model";

export const S = 24;

export function wavelengthColor(wl: number): string {
  const nm = wl * 1e9;
  if (nm > 750) return "oklch(0.55 0.2 25)";
  if (nm < 380) return "oklch(0.6 0.25 300)";
  const h = 300 - ((nm - 380) / (750 - 380)) * 275; // violet -> red
  return `oklch(0.75 0.2 ${h.toFixed(0)})`;
}

interface Props {
  part: Part;
  ieee: boolean;
  current: number;
  volt: number;
  angle: number;
  phase: number;
  showDots: boolean;
}

/** Body drawn in local coords: x from 0..len along the part, centred at len/2. */
function TwoTerminal({ part, ieee, current, volt, angle, phase, showDots }: Props) {
  const ax = part.a.x * S, ay = part.a.y * S;
  const dx = (part.b.x - part.a.x) * S, dy = (part.b.y - part.a.y) * S;
  const len = Math.hypot(dx, dy);
  const rot = (Math.atan2(dy, dx) * 180) / Math.PI;
  const c = len / 2;
  const hw = 22;
  const k = part.kind;
  const open = part.blown || part.tripped;
  let body: React.ReactNode = null;
  let leadGap = hw;
  switch (k) {
    case "resistor":
      body = ieee ? (
        <polyline points={`${c - hw},0 ${c - 18},-8 ${c - 11},8 ${c - 4},-8 ${c + 3},8 ${c + 10},-8 ${c + 17},8 ${c + hw},0`} className="part-stroke" />
      ) : <rect x={c - hw} y={-8} width={hw * 2} height={16} className="part-stroke" />;
      break;
    case "capacitor": case "pcap":
      leadGap = 4;
      body = (<>
        <line x1={c - 4} y1={-14} x2={c - 4} y2={14} className="part-stroke" />
        {k === "pcap" ? <path d={`M ${c + 8} -14 Q ${c + 2} 0 ${c + 8} 14`} className="part-stroke" /> : <line x1={c + 4} y1={-14} x2={c + 4} y2={14} className="part-stroke" />}
        {k === "pcap" && <text x={c - 14} y={-10} className="part-label" fontSize={12}>+</text>}
      </>);
      break;
    case "inductor":
      body = ieee ? (
        <path d={`M ${c - hw} 0 ${[0, 1, 2, 3].map(() => `a 5.5 6 0 0 1 11 0`).join(" ")}`} className="part-stroke" />
      ) : <rect x={c - hw} y={-7} width={hw * 2} height={14} className="part-fill" />;
      break;
    case "diode": case "led": {
      leadGap = 9;
      const glow = k === "led" && current > 1e-4 ? Math.min(1, current / 0.02) : 0;
      body = (<>
        {glow > 0 && <circle cx={c} cy={0} r={18} fill={wavelengthColor(part.props["wl"] ?? 9e-7)} opacity={glow * 0.6} style={{ filter: "blur(4px)" }} />}
        <polygon points={`${c - 9},-9 ${c - 9},9 ${c + 9},0`} className={k === "led" ? "part-stroke" : "part-fill"} />
        <line x1={c + 9} y1={-10} x2={c + 9} y2={10} className="part-stroke" />
        {k === "led" && <path d={`M ${c} -12 l 6 -8 m -4 0 h 4 v 4 M ${c + 6} -10 l 6 -8 m -4 0 h 4 v 4`} className="part-stroke" strokeWidth={1.5} />}
      </>);
      break;
    }
    case "switch":
      leadGap = 14;
      body = (<>
        <circle cx={c - 14} cy={0} r={2.5} className="part-fill" />
        <circle cx={c + 14} cy={0} r={2.5} className="part-fill" />
        <line x1={c - 14} y1={0} x2={c + 14} y2={part.closed ? 0 : -14} className="part-stroke" style={{ transition: "all .15s" }} />
      </>);
      break;
    case "battery":
      leadGap = 6;
      body = (<>
        <line x1={c - 6} y1={-16} x2={c - 6} y2={16} className="part-stroke" />
        <line x1={c - 1} y1={-8} x2={c - 1} y2={8} className="part-stroke" strokeWidth={4} />
        <line x1={c + 4} y1={-16} x2={c + 4} y2={16} className="part-stroke" />
        <line x1={c + 9} y1={-8} x2={c + 9} y2={8} className="part-stroke" strokeWidth={4} />
        <text x={c - 16} y={-14} className="part-label" fontSize={12}>+</text>
      </>);
      break;
    case "vdc": case "vac": case "idc": case "motor": case "bulb": case "buzzer": {
      leadGap = 16;
      const glow = k === "bulb" ? Math.min(1, Math.abs(volt * current) / (part.props["p"] ?? 60)) : 0;
      const inner =
        k === "vdc" ? (<><text x={c - 11} y={4} className="part-label" fontSize={13}>+</text><text x={c + 4} y={4} className="part-label" fontSize={13}>−</text></>)
        : k === "vac" ? <path d={`M ${c - 9} 0 q 4.5 -10 9 0 t 9 0`} className="part-stroke" />
        : k === "idc" ? <path d={`M ${c + 9} 0 h -18 m 6 -5 l -6 5 l 6 5`} className="part-stroke" />
        : k === "motor" ? (<g transform={`translate(${c} 0) rotate(${angle})`}><line x1={0} y1={0} x2={0} y2={-13} className="part-stroke" strokeWidth={3} /><circle r={2.5} className="part-fill" /></g>)
        : k === "bulb" ? (ieee ? <path d={`M ${c - 10} 6 q 3 -14 6 0 q 3 -14 6 0 q 3 -14 6 0`} className="part-stroke" /> : <path d={`M ${c - 11} -11 L ${c + 11} 11 M ${c + 11} -11 L ${c - 11} 11`} className="part-stroke" />)
        : <path d={`M ${c - 8} 6 a 8 8 0 0 1 16 0 z`} className="part-stroke" />;
      body = (<>
        {glow > 0.01 && <circle cx={c} cy={0} r={24} className="bulb-glow" opacity={glow} />}
        {k === "buzzer" ? null : <circle cx={c} cy={0} r={16} className="part-stroke" />}
        {inner}
        {k === "motor" && <text x={c - 4} y={28} className="part-label" fontSize={10}>M</text>}
      </>);
      break;
    }
    case "fuse":
      body = ieee ? <path d={`M ${c - hw} 0 q 11 -14 22 0 t 22 0`} className="part-stroke" /> : (<>
        <rect x={c - hw} y={-7} width={hw * 2} height={14} className="part-stroke" />
        {!open && <line x1={c - hw} y1={0} x2={c + hw} y2={0} className="part-stroke" />}
      </>);
      break;
    case "breaker":
      body = (<>
        <circle cx={c - 14} cy={4} r={2.5} className="part-fill" />
        <circle cx={c + 14} cy={4} r={2.5} className="part-fill" />
        <path d={part.tripped ? `M ${c - 14} 4 L ${c + 10} -14` : `M ${c - 14} 4 Q ${c} -12 ${c + 14} 4`} className="part-stroke" />
      </>);
      leadGap = 14;
      break;
  }
  const dash = showDots && Math.abs(current) > 1e-6;
  return (
    <g transform={`translate(${ax} ${ay}) rotate(${rot})`}>
      <line x1={0} y1={0} x2={Math.max(0, c - leadGap)} y2={0} className="part-stroke" />
      <line x1={c + leadGap} y1={0} x2={len} y2={0} className="part-stroke" />
      {body}
      {dash && <line x1={0} y1={0} x2={len} y2={0} className="current-dots" strokeDashoffset={-phase} />}
    </g>
  );
}

function Chip({ part }: { part: Part }) {
  const x = part.a.x * S, y = part.a.y * S;
  const ps = pins(part);
  const names = PIN_NAMES[part.kind] ?? [];
  if (part.kind === "opamp") {
    return (
      <g>
        <polygon points={`${x - 1.4 * S},${y - 1.8 * S} ${x - 1.4 * S},${y + 1.8 * S} ${x + 1.6 * S},${y}`} className="chip-body" />
        {ps.map((p, i) => (
          <line key={i} x1={p.x * S} y1={p.y * S} x2={i === 2 ? x + 1.6 * S : x - 1.4 * S} y2={p.y * S} className="part-stroke" />
        ))}
        <text x={x - 1.2 * S} y={y - S + 5} className="part-label" fontSize={14}>−</text>
        <text x={x - 1.2 * S} y={y + S + 5} className="part-label" fontSize={14}>+</text>
        <text x={x - 6} y={y + 4} className="part-label" fontSize={9}>G</text>
      </g>
    );
  }
  return (
    <g>
      <rect x={x - 1.4 * S} y={y - 1.4 * S} width={2.8 * S} height={2.8 * S} rx={3} className="chip-body" />
      {ps.map((p, i) => (
        <g key={i}>
          <line x1={p.x * S} y1={p.y * S} x2={i < 2 ? p.x * S : i === 2 ? x - 1.4 * S : x + 1.4 * S} y2={i === 0 ? y - 1.4 * S : i === 1 ? y + 1.4 * S : p.y * S} className="part-stroke" />
          <text x={i === 2 ? x - 1.2 * S : i === 3 ? x + 0.6 * S : p.x * S - 2} y={i === 0 ? y - 0.8 * S : i === 1 ? y + 1.1 * S : y + 4} className="part-label" fontSize={8}>{names[i]}</text>
        </g>
      ))}
      <path d={`M ${x - 10} ${y - 8} v 16 l 14 -8 z M ${x + 4} ${y} m 0 0 a 2.5 2.5 0 1 0 5 0 a 2.5 2.5 0 1 0 -5 0`} className="part-stroke" strokeWidth={1.5} />
    </g>
  );
}

function Ground({ part, ieee }: { part: Part; ieee: boolean }) {
  const x = part.a.x * S, y = part.a.y * S;
  return (
    <g>
      <line x1={x} y1={y} x2={x} y2={y + 12} className="part-stroke" />
      {ieee ? (<>
        <line x1={x - 12} y1={y + 12} x2={x + 12} y2={y + 12} className="part-stroke" />
        <line x1={x - 8} y1={y + 17} x2={x + 8} y2={y + 17} className="part-stroke" />
        <line x1={x - 4} y1={y + 22} x2={x + 4} y2={y + 22} className="part-stroke" />
      </>) : <line x1={x - 12} y1={y + 12} x2={x + 12} y2={y + 12} className="part-stroke" strokeWidth={4} />}
    </g>
  );
}

export function PartSymbol(props: Props) {
  const { part } = props;
  if (part.kind === "ground") return <Ground part={part} ieee={props.ieee} />;
  if (part.kind === "opamp" || part.kind === "notgate") return <Chip part={part} />;
  return <TwoTerminal {...props} />;
}

export function partCenter(p: Part) {
  if (p.kind === "ground" || p.kind === "opamp" || p.kind === "notgate") return { x: p.a.x * S, y: p.a.y * S };
  return { x: ((p.a.x + p.b.x) / 2) * S, y: ((p.a.y + p.b.y) / 2) * S };
}

export { BULB_RATED_V };
