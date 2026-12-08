import {
  AUDIO_KINDS, BULB_RATED_V, DIODE_KINDS, KINDS, PIN_NAMES, RESISTIVE_KINDS, VOLTAGE_SOURCE_KINDS,
  pins, type Part,
} from "@/lib/circuit/model";

export const S = 24;

export function wavelengthColor(wl: number): string {
  const nm = wl * 1e9;
  if (nm > 750) return "oklch(0.55 0.2 25)";
  if (nm < 380) return "oklch(0.6 0.25 300)";
  const h = 300 - ((nm - 380) / (750 - 380)) * 275;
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
  live?: boolean;
}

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
  if (RESISTIVE_KINDS.includes(k)) {
    body = ieee || k === "potentiometer" || k === "thermistor" || k === "ldr" ? (
      <polyline points={`${c - hw},0 ${c - 18},-8 ${c - 11},8 ${c - 4},-8 ${c + 3},8 ${c + 10},-8 ${c + 17},8 ${c + hw},0`} className="part-stroke" />
    ) : <rect x={c - hw} y={-8} width={hw * 2} height={16} className="part-stroke" />;
    if (k === "potentiometer") body = <>{body}<path d={`M ${c} -20 v 12 m -4 -4 l 4 4 l 4 -4`} className="part-stroke" /></>;
    if (k === "thermistor") body = <>{body}<text x={c - 5} y={-13} className="part-label" fontSize={9}>ϑ</text></>;
    if (k === "ldr") body = <>{body}<path d={`M ${c - 15} -18 l 8 8 m -6 -1 h 6 v -6 M ${c + 1} -18 l 8 8 m -6 -1 h 6 v -6`} className="part-stroke" strokeWidth={1.5} /></>;
  } else switch (k) {
    case "capacitor": case "pcap": case "varactor":
      leadGap = 4;
      body = (<>
        <line x1={c - 4} y1={-14} x2={c - 4} y2={14} className="part-stroke" />
        {k === "pcap" ? <path d={`M ${c + 8} -14 Q ${c + 2} 0 ${c + 8} 14`} className="part-stroke" /> : <line x1={c + 4} y1={-14} x2={c + 4} y2={14} className="part-stroke" />}
        {k === "pcap" && <text x={c - 14} y={-10} className="part-label" fontSize={12}>+</text>}
        {k === "varactor" && <polygon points={`${c + 5},-12 ${c + 5},-5 ${c + 12},-9`} className="part-fill" />}
      </>);
      break;
    case "inductor":
      body = ieee ? <path d={`M ${c - hw} 0 ${[0, 1, 2, 3].map(() => `a 5.5 6 0 0 1 11 0`).join(" ")}`} className="part-stroke" />
        : <rect x={c - hw} y={-7} width={hw * 2} height={14} className="part-fill" />;
      break;
    case "switch": case "oscspst":
      leadGap = 14;
      body = (<>
        {k === "oscspst" && <path d={`M ${c - 31} -12 q 4 -8 8 0 t 8 0`} className="part-stroke" strokeWidth={1.5} />}
        <circle cx={c - 14} cy={0} r={2.5} className="part-fill" /><circle cx={c + 14} cy={0} r={2.5} className="part-fill" />
        <line x1={c - 14} y1={0} x2={c + 14} y2={part.closed ? 0 : -14} className="part-stroke" style={{ transition: "all .15s" }} />
      </>);
      break;
    case "battery":
      leadGap = 6;
      body = (<>
        <line x1={c - 6} y1={-16} x2={c - 6} y2={16} className="part-stroke" /><line x1={c - 1} y1={-8} x2={c - 1} y2={8} className="part-stroke" strokeWidth={4} />
        <line x1={c + 4} y1={-16} x2={c + 4} y2={16} className="part-stroke" /><line x1={c + 9} y1={-8} x2={c + 9} y2={8} className="part-stroke" strokeWidth={4} />
        <text x={c - 16} y={-14} className="part-label" fontSize={12}>+</text>
      </>);
      break;
    default:
      if (DIODE_KINDS.includes(k)) {
        leadGap = 9;
        const emits = k === "led" || k === "laserdiode";
        const glow = emits && current > 1e-4 ? Math.min(1, current / 0.02) : 0;
        body = (<>
          {glow > 0 && <circle cx={c} cy={0} r={18} fill={wavelengthColor(part.props["wl"] ?? 9e-7)} opacity={glow * 0.6} style={{ filter: "blur(4px)" }} />}
          <polygon points={`${c - 9},-9 ${c - 9},9 ${c + 9},0`} className={emits ? "part-stroke" : "part-fill"} />
          {k === "zener" || k === "tvs" ? <path d={`M ${c + 5} -10 h 4 v 20 h 4 M ${c + 9} 0 v 0`} className="part-stroke" /> : <line x1={c + 9} y1={-10} x2={c + 9} y2={10} className="part-stroke" />}
          {emits && <path d={`M ${c} -12 l 6 -8 m -4 0 h 4 v 4 M ${c + 6} -10 l 6 -8 m -4 0 h 4 v 4`} className="part-stroke" strokeWidth={1.5} />}
        </>);
      } else if (VOLTAGE_SOURCE_KINDS.includes(k) || k === "idc" || k === "ifunc" || k === "constantcurrent" || k === "chargepump" || k === "motor" || k === "bulb" || AUDIO_KINDS.includes(k)) {
        leadGap = 16;
        const glow = k === "bulb" ? Math.min(1, Math.abs(volt * current) / (part.props["p"] ?? 60)) : 0;
        const wave = k === "square" || k === "pulse" ? `M ${c - 10} 6 v -12 h 10 v 12 h 10 v -12`
          : k === "triangle" ? `M ${c - 11} 6 l 7 -12 l 8 12 l 7 -12`
            : k === "sawtooth" ? `M ${c - 11} 6 l 17 -12 v 12 l 10 -12`
              : `M ${c - 10} 0 q 5 -10 10 0 t 10 0`;
        const inner = k === "vdc" || k === "battery" || k === "rail" ? <><text x={c - 11} y={4} className="part-label" fontSize={13}>+</text><text x={c + 4} y={4} className="part-label" fontSize={13}>−</text></>
          : k === "solar" ? <><circle cx={c} r={6} className="part-stroke" /><path d={`M ${c} -13 v -4 M ${c} 13 v 4 M ${c - 13} 0 h -4 M ${c + 13} 0 h 4`} className="part-stroke" /></>
            : k === "idc" || k === "ifunc" || k === "constantcurrent" || k === "chargepump" ? <path d={`M ${c + 9} 0 h -18 m 6 -5 l -6 5 l 6 5`} className="part-stroke" />
              : k === "motor" ? <g transform={`translate(${c} 0) rotate(${angle})`}><line x1={0} y1={0} x2={0} y2={-13} className="part-stroke" strokeWidth={3} /><circle r={2.5} className="part-fill" /></g>
                : k === "bulb" ? (ieee ? <path d={`M ${c - 10} 6 q 3 -14 6 0 q 3 -14 6 0 q 3 -14 6 0`} className="part-stroke" /> : <path d={`M ${c - 11} -11 L ${c + 11} 11 M ${c + 11} -11 L ${c - 11} 11`} className="part-stroke" />)
                  : AUDIO_KINDS.includes(k) ? <path d={`M ${c - 8} 6 a 8 8 0 0 1 16 0 z M ${c + 10} -7 q 8 7 0 14`} className="part-stroke" />
                    : k === "vfunc" ? <text x={c - 12} y={5} className="part-label" fontSize={11}>V(t)</text> : <path d={wave} className="part-stroke" />;
        body = <>{glow > 0.01 && <circle cx={c} cy={0} r={24} className="bulb-glow" opacity={glow} />}<circle cx={c} cy={0} r={16} className="part-stroke" />{inner}{k === "motor" && <text x={c - 4} y={28} className="part-label" fontSize={10}>M</text>}</>;
      } else if (["ammeter", "voltmeter", "wattmeter", "ohmmeter", "frequencymeter"].includes(k)) {
        leadGap = 16;
        const letter = k === "ammeter" ? "A" : k === "voltmeter" ? "V" : k === "wattmeter" ? "W" : k === "ohmmeter" ? "Ω" : "Hz";
        body = <><circle cx={c} r={16} className="part-stroke" /><text x={c} y={5} textAnchor="middle" className="part-label" fontSize={13}>{letter}</text></>;
      } else if (k === "fuse" || k === "breaker") {
        body = k === "breaker" ? <><circle cx={c - 14} cy={4} r={2.5} className="part-fill" /><circle cx={c + 14} cy={4} r={2.5} className="part-fill" /><path d={part.tripped ? `M ${c - 14} 4 L ${c + 10} -14` : `M ${c - 14} 4 Q ${c} -12 ${c + 14} 4`} className="part-stroke" /></>
          : <><rect x={c - hw} y={-7} width={hw * 2} height={14} className="part-stroke" />{!open && <line x1={c - hw} y1={0} x2={c + hw} y2={0} className="part-stroke" />}</>;
        leadGap = k === "breaker" ? 14 : hw;
      } else {
        body = <><rect x={c - hw} y={-10} width={hw * 2} height={20} rx={3} className="chip-body" /><text x={c} y={4} textAnchor="middle" className="part-label" fontSize={8}>{KINDS[k].short ?? KINDS[k].name.split(" ")[0]}</text></>;
      }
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
  if (part.kind === "opamp" || part.kind === "opamprails" || part.kind === "comparator") {
    return <g><polygon points={`${x - 1.4 * S},${y - 1.8 * S} ${x - 1.4 * S},${y + 1.8 * S} ${x + 1.6 * S},${y}`} className="chip-body" />{ps.map((p, i) => <line key={i} x1={p.x * S} y1={p.y * S} x2={i === ps.length - 1 ? x + 1.6 * S : x - 1.4 * S} y2={p.y * S} className="part-stroke" />)}<text x={x - 1.2 * S} y={y - S + 5} className="part-label" fontSize={14}>−</text><text x={x - 1.2 * S} y={y + S + 5} className="part-label" fontSize={14}>+</text></g>;
  }
  const minY = Math.min(...ps.map((p) => p.y), part.a.y) * S;
  const maxY = Math.max(...ps.map((p) => p.y), part.a.y) * S;
  const top = minY - 10, height = Math.max(48, maxY - minY + 20);
  const label = part.text && (part.kind === "dip7400" || part.kind === "dip4000") ? part.text : part.kind === "ledmatrix" ? "8×8" : part.kind === "sevenseg" ? "8." : part.kind === "fourteenseg" ? "14S" : part.kind === "bargraph" ? "▂▄▆█" : part.kind === "rgbled" ? "RGB" : KINDS[part.kind].short ?? KINDS[part.kind].name.replace(" Gate", "").replace(" Display", "");
  return (
    <g>
      <rect x={x - 1.4 * S} y={top} width={2.8 * S} height={height} rx={3} className="chip-body" />
      {ps.map((p, i) => <g key={i}><line x1={p.x * S} y1={p.y * S} x2={p.x < part.a.x ? x - 1.4 * S : x + 1.4 * S} y2={p.y * S} className="part-stroke" />{names[i] && <text x={p.x < part.a.x ? x - 1.25 * S : x + 0.55 * S} y={p.y * S + 3} className="part-label" fontSize={7}>{names[i]}</text>}</g>)}
      <text x={x} y={y + 4} textAnchor="middle" className="part-label" fontSize={label.length > 8 ? 7 : 10}>{label.slice(0, 14)}</text>
      {KINDS[part.kind].category === "Switches" && <path d={`M ${x - 13} ${y + 14} L ${x + 13} ${y + (part.closed ? 14 : 2)}`} className="part-stroke" />}
    </g>
  );
}

function Special({ part, live }: Props) {
  const x = part.a.x * S, y = part.a.y * S;
  const k = part.kind;
  if (k === "ground" || k === "chassis") return <g><line x1={x} y1={y} x2={x} y2={y + 12} className="part-stroke" />{k === "ground" ? <><line x1={x - 12} y1={y + 12} x2={x + 12} y2={y + 12} className="part-stroke" /><line x1={x - 8} y1={y + 17} x2={x + 8} y2={y + 17} className="part-stroke" /><line x1={x - 4} y1={y + 22} x2={x + 4} y2={y + 22} className="part-stroke" /></> : <path d={`M ${x - 12} ${y + 12} h 24 l -6 8 h -12 z`} className="part-stroke" />}</g>;
  if (k === "probe" || k === "logicin" || k === "logicout" || k === "clock") return <g><circle cx={x} cy={y} r={12} className="chip-body" /><text x={x} y={y + 4} textAnchor="middle" className="part-label" fontSize={8}>{k === "probe" ? "CH" : k === "clock" ? "CLK" : k === "logicin" ? (part.closed ? "1" : "0") : "OUT"}</text>{k === "clock" && <path d={`M ${x - 18} ${y - 16} h 8 v -6 h 8 v 6 h 8`} className="part-stroke" strokeWidth={1.5} />}</g>;
  if (k === "label") return <text x={x} y={y} className="part-label" fontSize={16}>{part.text || "Label"}</text>;
  if (k === "frame") return <g><rect x={x - 48} y={y - 32} width={96} height={64} rx={4} className="part-stroke" strokeDasharray="5 4" /><text x={x} y={y + 4} textAnchor="middle" className="part-label" fontSize={10}>{part.text || "Annotation"}</text></g>;
  if (k === "recorder") return <g><rect x={x - 22} y={y - 18} width={44} height={36} rx={4} className="chip-body" /><path d={`M ${x - 14} ${y + 8} l 8 -10 l 7 5 l 12 -14`} className="part-stroke" /></g>;
  const names: Partial<Record<string, string>> = { pressure: "FORCE", temperature: "K", humidity: "%RH", soundSensor: "dB", lightSensor: "LUX", magneticSensor: "B", gyroSensor: "GYRO", rfSensor: "RF", oscillator: "~ OSC" };
  return <g><rect x={x - 25} y={y - 19} width={50} height={38} rx={8} className="chip-body" /><text x={x} y={y + 4} textAnchor="middle" className="part-label" fontSize={9}>{names[k] ?? KINDS[k].name}</text>{live && <circle cx={x + 19} cy={y - 13} r={4} fill="var(--primary)" />}{k === "pressure" && part.closed && <rect x={x - 25} y={y - 19} width={50} height={38} rx={8} fill="var(--primary)" opacity={0.25} />}</g>;
}

export function PartSymbol(props: Props) {
  const { part } = props;
  if (pins(part).length === 0 || ["ground", "chassis", "probe", "logicin", "logicout", "clock"].includes(part.kind)) return <Special {...props} />;
  if (KINDS[part.kind].chip) return <Chip part={part} />;
  return <TwoTerminal {...props} />;
}

export function partCenter(p: Part) {
  if (pins(p).length !== 2 || p.a.x === p.b.x && p.a.y === p.b.y) return { x: p.a.x * S, y: p.a.y * S };
  return { x: ((p.a.x + p.b.x) / 2) * S, y: ((p.a.y + p.b.y) / 2) * S };
}

export { BULB_RATED_V };
