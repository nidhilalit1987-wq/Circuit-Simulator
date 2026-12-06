export type Pt = { x: number; y: number };
export type Kind =
  | "resistor" | "capacitor" | "pcap" | "inductor" | "diode" | "led" | "switch"
  | "vdc" | "battery" | "idc" | "vac" | "motor" | "bulb" | "fuse" | "breaker"
  | "buzzer" | "opamp" | "notgate" | "ground";

export type Quantity =
  | "resistance" | "capacitance" | "inductance" | "current" | "voltage" | "charge"
  | "frequency" | "power" | "gain" | "wavelength";

export interface Part {
  id: string;
  kind: Kind;
  a: Pt;
  b: Pt;
  props: Record<string, number>;
  blown?: boolean;
  tripped?: boolean;
  closed?: boolean;
  charge?: number;
}
export interface PinRef { part: string; pin: number }
export interface Wire { id: string; from: PinRef; to: PinRef }

export interface PropDef { key: string; label: string; unit: string; q: Quantity; def: number }

export const UNITS: Record<Quantity, string> = {
  resistance: "Ω", capacitance: "F", inductance: "H", current: "A", voltage: "V", charge: "C",
  frequency: "Hz", power: "W", gain: "", wavelength: "m",
};

const P = (key: string, label: string, q: Quantity, def: number): PropDef => ({ key, label, unit: UNITS[q], q, def });

export const KINDS: Record<Kind, { name: string; props: PropDef[]; chip?: boolean; advanced?: boolean; resistive?: boolean }> = {
  resistor: { name: "Resistor", props: [P("r", "Resistance", "resistance", 1e3)], resistive: true },
  capacitor: { name: "Capacitor", props: [P("c", "Capacitance", "capacitance", 350e-6)] },
  pcap: { name: "Polarized Capacitor", props: [P("c", "Capacitance", "capacitance", 350e-6), P("vmax", "Rated voltage", "voltage", 25)], advanced: true },
  inductor: { name: "Inductor", props: [P("l", "Inductance", "inductance", 1)], advanced: true },
  diode: { name: "Diode", props: [], advanced: true },
  led: { name: "LED", props: [P("wl", "Wavelength λ", "wavelength", 900e-9)] },
  switch: { name: "Switch", props: [], resistive: true },
  vdc: { name: "DC Voltage Source", props: [P("v", "Voltage", "voltage", 7)] },
  battery: { name: "Battery", props: [P("v", "Voltage", "voltage", 7), P("cap", "Capacity", "charge", 36e3)] },
  idc: { name: "Current Source", props: [P("i", "Current", "current", 35e-3)], advanced: true },
  vac: { name: "AC Source", props: [P("v", "Amplitude", "voltage", 7), P("f", "Frequency", "frequency", 40)], advanced: true },
  motor: { name: "DC Motor", props: [] },
  bulb: { name: "Bulb", props: [P("p", "Power", "power", 60)] },
  fuse: { name: "Fuse", props: [P("imax", "Rating", "current", 1)], resistive: true },
  breaker: { name: "Circuit Breaker", props: [P("imax", "Trip current", "current", 2)], resistive: true, advanced: true },
  buzzer: { name: "Buzzer", props: [P("f", "Sound frequency", "frequency", 110)] },
  opamp: { name: "Op-Amp", props: [P("g", "Gain (G)", "gain", 100000)], chip: true, advanced: true },
  notgate: { name: "TTL NOT Gate (5 V)", props: [], chip: true, advanced: true },
  ground: { name: "Ground", props: [] },
};

export const BASIC_KINDS: Kind[] = ["resistor", "capacitor", "led", "switch", "battery", "vdc", "bulb", "motor", "fuse", "buzzer", "ground"];
export const ALL_KINDS = Object.keys(KINDS) as Kind[];

export const BULB_RATED_V = 12;
export const MOTOR_R = 10;

export function pins(p: Part): Pt[] {
  const { x, y } = p.a;
  if (p.kind === "opamp") return [{ x: x - 2, y: y - 1 }, { x: x - 2, y: y + 1 }, { x: x + 2, y }];
  if (p.kind === "notgate") return [{ x: x - 1, y: y - 2 }, { x: x - 1, y: y + 2 }, { x: x - 2, y }, { x: x + 2, y }];
  if (p.kind === "ground") return [{ x, y }];
  return [p.a, p.b];
}
export const PIN_NAMES: Partial<Record<Kind, string[]>> = {
  opamp: ["−", "+", "out"],
  notgate: ["VCC", "GND", "A", "Y"],
};

let seq = 0;
export const uid = () => `${Date.now().toString(36)}${(seq++).toString(36)}`;

export function makePart(kind: Kind, at: Pt, wavelength: number): Part {
  const props: Record<string, number> = {};
  for (const d of KINDS[kind].props) props[d.key] = d.key === "wl" ? wavelength : d.def;
  const vertical = kind === "vdc" || kind === "battery" || kind === "vac" || kind === "idc";
  const part: Part = {
    id: uid(), kind, a: { ...at },
    b: vertical ? { x: at.x, y: at.y + 4 } : { x: at.x + 4, y: at.y }, props,
  };
  if (kind === "switch") part.closed = false;
  if (kind === "battery") part.charge = props["cap"] ?? 36e3;
  if (KINDS[kind].chip || kind === "ground") part.b = { ...at };
  return part;
}

const PREFIX: [number, string][] = [
  [1e18, "E"], [1e15, "P"], [1e12, "T"], [1e9, "G"], [1e6, "M"], [1e3, "k"], [1, ""],
  [1e-3, "m"], [1e-6, "μ"], [1e-9, "n"], [1e-12, "p"], [1e-15, "f"], [1e-18, "a"], [1e-21, "z"],
];
export function fmt(v: number, unit: string, digits = 3): string {
  if (!isFinite(v)) return `∞ ${unit}`;
  if (v === 0) return `0 ${unit}`;
  const a = Math.abs(v);
  for (const [m, s] of PREFIX) {
    if (a >= m * 0.9995) return `${+(v / m).toPrecision(digits)} ${s}${unit}`;
  }
  return `${v.toExponential(2)} ${unit}`;
}
