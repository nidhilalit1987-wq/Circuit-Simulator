export type Pt = { x: number; y: number };

export type Kind =
  | "resistor" | "capacitor" | "pcap" | "inductor" | "diode" | "led" | "switch"
  | "vdc" | "battery" | "idc" | "vac" | "motor" | "bulb" | "fuse" | "breaker"
  | "buzzer" | "opamp" | "notgate" | "ground"
  | "rail" | "square" | "triangle" | "sawtooth" | "pulse" | "solar"
  | "pressure" | "temperature" | "humidity" | "soundSensor" | "lightSensor" | "magneticSensor" | "gyroSensor" | "rfSensor"
  | "potentiometer" | "thermistor" | "varistor"
  | "zener" | "schottky" | "ledmatrix" | "sevenseg" | "fourteenseg" | "bargraph" | "rgbled" | "bridge"
  | "npn" | "pnp" | "nmos" | "pmos" | "njfet" | "pjfet"
  | "spdt" | "dpst" | "dpdt" | "mbb" | "analogspst" | "analogspdt" | "relay" | "oscspst" | "oscspdt"
  | "crystal" | "oscillator" | "opamprails" | "timer555"
  | "andgate" | "orgate" | "nandgate" | "norgate" | "xorgate" | "xnorgate" | "schmitt" | "logicin" | "logicout" | "clock" | "srlatch" | "tflipflop" | "dflipflop" | "buffer"
  | "ammeter" | "voltmeter" | "wattmeter" | "ohmmeter" | "frequencymeter" | "probe"
  | "speaker" | "chassis" | "label" | "chargepump"
  | "vfunc" | "ifunc" | "acsweep" | "noise" | "am" | "fm" | "wobbulator"
  | "vcvs" | "vccs" | "ccvs" | "cccs"
  | "gyrator" | "memristor" | "sparkgap" | "limiter" | "transmissionline" | "coupledinductors"
  | "varactor" | "tunnel" | "pindiode" | "tvs" | "avalanche" | "steprecovery" | "shockley" | "constantcurrent" | "laserdiode"
  | "igbt" | "darlington" | "ujt" | "scr" | "triac" | "diac" | "customswitch"
  | "comparator" | "regulator" | "adc" | "dac" | "pll" | "dip7400" | "dip4000"
  | "bus" | "halfadder" | "fulladder" | "mux" | "demux" | "decoder" | "jkflipflop" | "counter" | "shiftregister" | "motor3"
  | "transformer" | "tappedtransformer" | "customtransformer" | "optocoupler" | "ldr" | "triode" | "pentode" | "ringmod" | "samplehold" | "monostable" | "sequencer" | "recorder" | "audioout" | "frame"
  | "customsubcircuit" | "jssubcircuit";

export type Quantity =
  | "resistance" | "capacitance" | "inductance" | "current" | "voltage" | "charge"
  | "frequency" | "power" | "gain" | "wavelength" | "temperature" | "pressure"
  | "percent" | "decibel" | "irradiance" | "magnetic" | "angular" | "field" | "duty";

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
  group?: string;
  expr?: string;
  text?: string;
  circuit?: { parts: Part[]; wires: Wire[] };
}

export interface PinRef { part: string; pin: number }
export interface Wire { id: string; from: PinRef; to: PinRef }
export type ResponseMode = "linear" | "exponential" | "logarithmic" | "threshold" | "custom";
export interface SensorLink {
  id: string;
  sensor: string;
  target: string;
  prop: string;
  mode: ResponseMode;
  expr: string;
  min: number;
  max: number;
  threshold: number;
}

export interface PropDef { key: string; label: string; unit: string; q: Quantity; def: number }
export type Category = "Sources" | "Sensors" | "Linear" | "Nonlinear" | "Regulation" | "Diodes & Displays" | "Transistors" | "Switches" | "Oscillators" | "ICs" | "Digital" | "Meters" | "Outputs" | "Other" | "Subcircuits";
export interface KindDef {
  name: string;
  props: PropDef[];
  category: Category;
  chip?: boolean;
  advanced?: boolean;
  resistive?: boolean;
  sensor?: boolean;
  shelf?: boolean;
  short?: string;
}

export const UNITS: Record<Quantity, string> = {
  resistance: "Ω", capacitance: "F", inductance: "H", current: "A", voltage: "V", charge: "C",
  frequency: "Hz", power: "W", gain: "", wavelength: "m", temperature: "K", pressure: "N",
  percent: "%RH", decibel: "dB", irradiance: "W/m²", magnetic: "T", angular: "rad/s", field: "V/m", duty: "%",
};

const P = (key: string, label: string, q: Quantity, def: number): PropDef => ({ key, label, unit: UNITS[q], q, def });
const D = (name: string, category: Category, props: PropDef[] = [], extra: Partial<KindDef> = {}): KindDef => ({ name, category, props, ...extra });
const V = P("v", "Voltage", "voltage", 7);
const F = P("f", "Frequency", "frequency", 40);
const G = P("g", "Gain (G)", "gain", 100000);
const WL = P("wl", "Wavelength λ", "wavelength", 900e-9);

export const KINDS: Record<Kind, KindDef> = {
  resistor: D("Resistor", "Linear", [P("r", "Resistance", "resistance", 1e3)], { resistive: true }),
  capacitor: D("Capacitor", "Linear", [P("c", "Capacitance", "capacitance", 350e-6)]),
  pcap: D("Polarized Capacitor", "Linear", [P("c", "Capacitance", "capacitance", 350e-6), P("vmax", "Rated voltage", "voltage", 25)]),
  inductor: D("Inductor", "Linear", [P("l", "Inductance", "inductance", 1)]),
  diode: D("Standard Diode (D)", "Diodes & Displays"),
  led: D("LED", "Diodes & Displays", [WL]),
  switch: D("SPST Switch", "Switches", [], { resistive: true, short: "SPST" }),
  vdc: D("DC Voltage Source", "Sources", [V]),
  battery: D("Battery", "Sources", [V, P("cap", "Capacity", "charge", 36e3)]),
  idc: D("Current Source", "Sources", [P("i", "Current", "current", 35e-3)]),
  vac: D("AC Sine", "Sources", [P("v", "Amplitude", "voltage", 7), F]),
  motor: D("DC Motor", "Outputs"),
  bulb: D("Bulb", "Outputs", [P("p", "Power", "power", 60)]),
  fuse: D("Fuse", "Regulation", [P("imax", "Rating", "current", 1)], { resistive: true }),
  breaker: D("Circuit Breaker", "Regulation", [P("imax", "Trip current", "current", 2)], { resistive: true }),
  buzzer: D("Buzzer", "Outputs", [P("f", "Sound frequency", "frequency", 110)]),
  opamp: D("Op-Amp", "ICs", [G], { chip: true }),
  notgate: D("NOT Gate", "Digital", [], { chip: true }),
  ground: D("Ground (GND)", "Sources"),

  rail: D("Power Rail (+Vcc/−Vee)", "Sources", [V]),
  square: D("Square Wave", "Sources", [P("v", "Amplitude", "voltage", 7), F, P("duty", "Duty cycle", "duty", 50)]),
  triangle: D("Triangle Wave", "Sources", [P("v", "Amplitude", "voltage", 7), F]),
  sawtooth: D("Sawtooth Wave", "Sources", [P("v", "Amplitude", "voltage", 7), F]),
  pulse: D("Pulse Source", "Sources", [P("v", "Amplitude", "voltage", 7), F, P("duty", "Duty cycle", "duty", 50)]),
  solar: D("Solar Cell", "Sources", [V, P("light", "Solar intensity", "irradiance", 100)]),

  pressure: D("Pressure / Force", "Sensors", [P("value", "Force / pressure", "pressure", 1)], { sensor: true }),
  temperature: D("Heat / Temperature", "Sensors", [P("value", "Temperature", "temperature", 300)], { sensor: true }),
  humidity: D("Humidity", "Sensors", [P("value", "Relative humidity", "percent", 50)], { sensor: true }),
  soundSensor: D("Decibel / Sound", "Sensors", [P("value", "Sound level", "decibel", 40), P("f", "Reference frequency", "frequency", 110)], { sensor: true }),
  lightSensor: D("Light / Solar Intensity", "Sensors", [P("value", "Light intensity", "irradiance", 100)], { sensor: true }),
  magneticSensor: D("Magnetic Field", "Sensors", [P("value", "Magnetic field", "magnetic", 50e-6)], { sensor: true }),
  gyroSensor: D("Gyroscope", "Sensors", [P("value", "Angular velocity", "angular", 0)], { sensor: true }),
  rfSensor: D("Antenna / RF Field", "Sensors", [P("value", "RF field", "field", 1), F], { sensor: true }),

  potentiometer: D("Potentiometer", "Linear", [P("r", "Resistance", "resistance", 1e3)], { resistive: true }),
  thermistor: D("NTC Thermistor", "Nonlinear", [P("r", "Resistance at 300 K", "resistance", 1e3), P("temp", "Built-in temperature", "temperature", 300)], { resistive: true }),
  varistor: D("Varistor (MOV)", "Nonlinear", [P("vmax", "Clamp voltage", "voltage", 25)]),

  zener: D("Zener Diode", "Diodes & Displays", [P("vz", "Zener voltage", "voltage", 5.1)]),
  schottky: D("Schottky Diode", "Diodes & Displays"),
  ledmatrix: D("LED Matrix", "Diodes & Displays", [WL], { chip: true }),
  sevenseg: D("7-Segment Display", "Diodes & Displays", [WL], { chip: true }),
  fourteenseg: D("14-Segment Display", "Diodes & Displays", [WL], { chip: true }),
  bargraph: D("LED Bar Graph", "Diodes & Displays", [WL], { chip: true }),
  rgbled: D("RGB LED", "Diodes & Displays", [WL], { chip: true }),
  bridge: D("Bridge Rectifier", "Diodes & Displays", [], { chip: true }),

  npn: D("NPN Transistor", "Transistors", [P("g", "Current gain β", "gain", 100)], { chip: true }),
  pnp: D("PNP Transistor", "Transistors", [P("g", "Current gain β", "gain", 100)], { chip: true }),
  nmos: D("N-Channel MOSFET", "Transistors", [], { chip: true }),
  pmos: D("P-Channel MOSFET", "Transistors", [], { chip: true }),
  njfet: D("N-Channel JFET", "Transistors", [], { chip: true }),
  pjfet: D("P-Channel JFET", "Transistors", [], { chip: true }),

  spdt: D("SPDT Switch", "Switches", [], { chip: true }),
  dpst: D("DPST Switch", "Switches", [], { chip: true }),
  dpdt: D("DPDT Switch", "Switches", [], { chip: true }),
  mbb: D("Make-Before-Break", "Switches", [], { chip: true }),
  analogspst: D("SPST Analog Switch", "Switches", [], { chip: true }),
  analogspdt: D("SPDT Analog Switch", "Switches", [], { chip: true }),
  relay: D("Relay", "Switches", [], { chip: true }),
  oscspst: D("Oscillating SPST", "Switches", [F, P("phase", "Phase offset", "duty", 0)]),
  oscspdt: D("Oscillating SPDT", "Switches", [F, P("phase", "Phase offset", "duty", 0)], { chip: true }),
  crystal: D("Quartz Crystal", "Oscillators", [P("f", "Resonant frequency", "frequency", 40)]),
  oscillator: D("Oscillator (0-terminal)", "Oscillators", [F, P("phase", "Phase offset", "duty", 0)]),

  opamprails: D("Op-Amp with Power Rails", "ICs", [G], { chip: true }),
  timer555: D("555 Timer", "ICs", [F, P("duty", "Duty cycle", "duty", 50)], { chip: true, shelf: true }),

  andgate: D("AND Gate", "Digital", [], { chip: true }),
  orgate: D("OR Gate", "Digital", [], { chip: true }),
  nandgate: D("NAND Gate", "Digital", [], { chip: true }),
  norgate: D("NOR Gate", "Digital", [], { chip: true }),
  xorgate: D("XOR Gate", "Digital", [], { chip: true }),
  xnorgate: D("XNOR Gate", "Digital", [], { chip: true }),
  schmitt: D("Schmitt Trigger", "Digital", [], { chip: true }),
  logicin: D("Logic Input", "Digital"),
  logicout: D("Logic Output", "Digital"),
  clock: D("Clock", "Digital", [F, P("duty", "Duty cycle", "duty", 50)]),
  srlatch: D("SR Latch", "Digital", [], { chip: true, shelf: true }),
  tflipflop: D("T Flip-Flop", "Digital", [], { chip: true, shelf: true }),
  dflipflop: D("D Flip-Flop", "Digital", [], { chip: true }),
  buffer: D("Buffer (B)", "Digital", [], { chip: true, shelf: true }),

  ammeter: D("Ammeter", "Meters"),
  voltmeter: D("Voltmeter", "Meters"),
  wattmeter: D("Wattmeter", "Meters"),
  ohmmeter: D("Ohmmeter", "Meters"),
  frequencymeter: D("Frequency Meter", "Meters"),
  probe: D("Oscilloscope Probe", "Meters"),

  speaker: D("Speaker", "Outputs", [P("f", "Sound frequency", "frequency", 110)]),
  chassis: D("Chassis GND", "Other"),
  label: D("Text Label", "Other"),
  chargepump: D("Charge / Discharge", "Other", [P("i", "Charge current", "current", 35e-3)]),

  vfunc: D("Function Voltage Source V(t)", "Sources", [V], { advanced: true }),
  ifunc: D("Function Current Source I(t)", "Sources", [P("i", "Current", "current", 35e-3)], { advanced: true }),
  acsweep: D("AC Sweep", "Sources", [P("v", "Amplitude", "voltage", 7), F], { advanced: true }),
  noise: D("Noise Source", "Sources", [P("v", "Amplitude", "voltage", 7)], { advanced: true }),
  am: D("AM Source", "Sources", [P("v", "Amplitude", "voltage", 7), F], { advanced: true }),
  fm: D("FM Source", "Sources", [P("v", "Amplitude", "voltage", 7), F], { advanced: true }),
  wobbulator: D("Wobbulator", "Sources", [P("v", "Amplitude", "voltage", 7), F], { advanced: true }),
  vcvs: D("VCVS", "Sources", [G], { advanced: true, chip: true }),
  vccs: D("VCCS", "Sources", [G], { advanced: true, chip: true }),
  ccvs: D("CCVS", "Sources", [G], { advanced: true, chip: true }),
  cccs: D("CCCS", "Sources", [G], { advanced: true, chip: true }),

  gyrator: D("Gyrator", "Linear", [G], { advanced: true, chip: true }),
  memristor: D("Memristor", "Nonlinear", [P("r", "Resistance", "resistance", 1e3)], { advanced: true, resistive: true }),
  sparkgap: D("Spark Gap", "Nonlinear", [P("vmax", "Breakdown voltage", "voltage", 100)], { advanced: true }),
  limiter: D("Limiter", "Nonlinear", [P("vmax", "Limit voltage", "voltage", 7)], { advanced: true }),
  transmissionline: D("Transmission Line", "Linear", [P("r", "Characteristic impedance", "resistance", 50)], { advanced: true, chip: true }),
  coupledinductors: D("Coupled Inductors", "Linear", [P("l", "Inductance", "inductance", 1)], { advanced: true, chip: true }),

  varactor: D("Varactor Diode", "Diodes & Displays", [P("c", "Capacitance", "capacitance", 350e-6)], { advanced: true }),
  tunnel: D("Tunnel Diode", "Diodes & Displays", [], { advanced: true }),
  pindiode: D("PIN Diode", "Diodes & Displays", [], { advanced: true }),
  tvs: D("TVS Diode", "Diodes & Displays", [P("vz", "Standoff voltage", "voltage", 12)], { advanced: true }),
  avalanche: D("Avalanche Diode", "Diodes & Displays", [P("vz", "Avalanche voltage", "voltage", 12)], { advanced: true }),
  steprecovery: D("Step Recovery Diode", "Diodes & Displays", [], { advanced: true }),
  shockley: D("Shockley Diode", "Diodes & Displays", [], { advanced: true }),
  constantcurrent: D("Constant-Current Diode", "Diodes & Displays", [P("i", "Current", "current", 35e-3)], { advanced: true }),
  laserdiode: D("Laser Diode", "Diodes & Displays", [WL], { advanced: true }),
  igbt: D("IGBT", "Transistors", [], { advanced: true, chip: true }),
  darlington: D("Darlington Pair", "Transistors", [P("g", "Current gain β", "gain", 1000)], { advanced: true, chip: true }),
  ujt: D("UJT", "Transistors", [], { advanced: true, chip: true }),
  scr: D("SCR", "Transistors", [], { advanced: true, chip: true }),
  triac: D("Triac", "Transistors", [], { advanced: true }),
  diac: D("Diac", "Transistors", [], { advanced: true }),
  customswitch: D("Custom Switch Maker", "Switches", [F], { advanced: true, chip: true }),

  comparator: D("Comparator", "ICs", [G], { advanced: true, chip: true }),
  regulator: D("Voltage Regulator", "ICs", [P("v", "Output voltage", "voltage", 7)], { advanced: true, chip: true }),
  adc: D("ADC", "ICs", [], { advanced: true, chip: true }),
  dac: D("DAC", "ICs", [], { advanced: true, chip: true }),
  pll: D("PLL", "ICs", [F], { advanced: true, chip: true }),
  dip7400: D("7400 TTL DIP Library", "ICs", [], { advanced: true, chip: true }),
  dip4000: D("4000 CMOS DIP Library", "ICs", [], { advanced: true, chip: true }),

  bus: D("Bus with Breakout Taps", "Digital", [], { advanced: true, chip: true }),
  halfadder: D("Half Adder", "Digital", [], { advanced: true, chip: true }),
  fulladder: D("Full Adder", "Digital", [], { advanced: true, chip: true }),
  mux: D("Multiplexer (MUX)", "Digital", [], { advanced: true, chip: true }),
  demux: D("Demultiplexer (DEMUX)", "Digital", [], { advanced: true, chip: true }),
  decoder: D("Decoder", "Digital", [], { advanced: true, chip: true }),
  jkflipflop: D("JK Flip-Flop", "Digital", [], { advanced: true, chip: true }),
  counter: D("Counter", "Digital", [], { advanced: true, chip: true }),
  shiftregister: D("Shift Register", "Digital", [], { advanced: true, chip: true }),
  motor3: D("3-Stage Motor", "Outputs", [], { advanced: true, chip: true }),

  transformer: D("Transformer", "Other", [P("ratio", "Turns ratio", "gain", 2)], { advanced: true, chip: true }),
  tappedtransformer: D("Tapped Transformer", "Other", [P("ratio", "Turns ratio", "gain", 2)], { advanced: true, chip: true }),
  customtransformer: D("Custom Transformer", "Other", [P("ratio", "Turns ratio", "gain", 2)], { advanced: true, chip: true }),
  optocoupler: D("Optocoupler", "Other", [WL], { advanced: true, chip: true }),
  ldr: D("Photoresistor (LDR)", "Other", [P("r", "Dark resistance", "resistance", 1e3), P("light", "Light intensity", "irradiance", 100)], { advanced: true, resistive: true }),
  triode: D("Triode", "Other", [], { advanced: true, chip: true }),
  pentode: D("Pentode", "Other", [], { advanced: true, chip: true }),
  ringmod: D("Ring Modulator", "Other", [], { advanced: true, chip: true }),
  samplehold: D("Sample-and-Hold", "Other", [], { advanced: true, chip: true }),
  monostable: D("Monostable", "Other", [F], { advanced: true, chip: true }),
  sequencer: D("Sequence Generator", "Other", [F], { advanced: true, chip: true }),
  recorder: D("Data Recorder", "Other", [], { advanced: true }),
  audioout: D("Audio Output", "Outputs", [P("f", "Sound frequency", "frequency", 110)], { advanced: true }),
  frame: D("Box / Frame Annotation", "Other", [], { advanced: true }),
  customsubcircuit: D("Custom Subcircuit", "Subcircuits", [], { advanced: true, chip: true }),
  jssubcircuit: D("JavaScript Subcircuit", "Subcircuits", [], { advanced: true, chip: true }),
};

export const ALL_KINDS = Object.keys(KINDS) as Kind[];
export const BASIC_KINDS = ALL_KINDS.filter((k) => !KINDS[k].advanced);
export const SHELF_KINDS = ALL_KINDS.filter((k) => KINDS[k].shelf);
export const SENSOR_KINDS = ALL_KINDS.filter((k) => KINDS[k].sensor);
export const SWITCH_KINDS = ALL_KINDS.filter((k) => KINDS[k].category === "Switches");
export const VOLTAGE_SOURCE_KINDS: Kind[] = ["vdc", "battery", "vac", "rail", "square", "triangle", "sawtooth", "pulse", "solar", "vfunc", "acsweep", "noise", "am", "fm", "wobbulator"];
export const CURRENT_SOURCE_KINDS: Kind[] = ["idc", "ifunc", "constantcurrent", "chargepump"];
export const DIODE_KINDS: Kind[] = ["diode", "led", "laserdiode", "zener", "schottky", "tunnel", "pindiode", "tvs", "avalanche", "steprecovery", "shockley", "varactor", "triac", "diac"];
export const RESISTIVE_KINDS: Kind[] = ["resistor", "potentiometer", "memristor", "ldr", "thermistor"];
export const CAPACITIVE_KINDS: Kind[] = ["capacitor", "pcap", "varactor"];
export const INDUCTIVE_KINDS: Kind[] = ["inductor"];
export const AUDIO_KINDS: Kind[] = ["buzzer", "speaker", "audioout"];

export const BULB_RATED_V = 12;
export const MOTOR_R = 10;

const CHIP_PIN_COUNTS: Partial<Record<Kind, number>> = {
  opamp: 3, notgate: 4, opamprails: 5, timer555: 8,
  andgate: 3, orgate: 3, nandgate: 3, norgate: 3, xorgate: 3, xnorgate: 3,
  schmitt: 2, srlatch: 4, tflipflop: 3, dflipflop: 4, buffer: 2,
  npn: 3, pnp: 3, nmos: 3, pmos: 3, njfet: 3, pjfet: 3,
  spdt: 3, dpst: 4, dpdt: 6, mbb: 3, analogspst: 3, analogspdt: 4, relay: 4, oscspdt: 3,
  ledmatrix: 4, sevenseg: 8, fourteenseg: 15, bargraph: 11, rgbled: 4, bridge: 4,
  vcvs: 4, vccs: 4, ccvs: 4, cccs: 4, gyrator: 4, transmissionline: 4, coupledinductors: 4,
  igbt: 3, darlington: 3, ujt: 3, scr: 3, customswitch: 4,
  comparator: 5, regulator: 3, adc: 4, dac: 4, pll: 4, dip7400: 14, dip4000: 14,
  bus: 9, halfadder: 4, fulladder: 5, mux: 5, demux: 5, decoder: 6, jkflipflop: 5, counter: 4, shiftregister: 5, motor3: 4,
  transformer: 4, tappedtransformer: 5, customtransformer: 6, optocoupler: 4, customsubcircuit: 4, jssubcircuit: 4,
  triode: 3, pentode: 5, ringmod: 4, samplehold: 4, monostable: 3, sequencer: 5,
};

export function pins(p: Part): Pt[] {
  const { x, y } = p.a;
  if (KINDS[p.kind].sensor || ["oscillator", "label", "frame", "recorder"].includes(p.kind)) return [];
  if (p.kind === "ground" || p.kind === "chassis" || p.kind === "probe" || p.kind === "logicin" || p.kind === "logicout" || p.kind === "clock") return [{ x, y }];
  const count = CHIP_PIN_COUNTS[p.kind];
  if (count) {
    return Array.from({ length: count }, (_, i) => {
      const left = i < Math.ceil(count / 2);
      const row = left ? i : i - Math.ceil(count / 2);
      const rows = left ? Math.ceil(count / 2) : Math.floor(count / 2);
      return { x: x + (left ? -2 : 2), y: y + (row - (rows - 1) / 2) };
    });
  }
  return [p.a, p.b];
}

export const PIN_NAMES: Partial<Record<Kind, string[]>> = {
  opamp: ["−", "+", "out"], opamprails: ["−", "+", "V+", "V−", "out"], notgate: ["VCC", "GND", "A", "Y"],
  npn: ["B", "C", "E"], pnp: ["B", "C", "E"], nmos: ["G", "D", "S"], pmos: ["G", "D", "S"], njfet: ["G", "D", "S"], pjfet: ["G", "D", "S"],
  andgate: ["A", "B", "Y"], orgate: ["A", "B", "Y"], nandgate: ["A", "B", "Y"], norgate: ["A", "B", "Y"], xorgate: ["A", "B", "Y"], xnorgate: ["A", "B", "Y"],
  buffer: ["A", "Y"], schmitt: ["A", "Y"], spdt: ["COM", "A", "B"], oscspdt: ["COM", "A", "B"], relay: ["COIL+", "COIL−", "COM", "NO"],
  timer555: ["GND", "TRG", "OUT", "RST", "CTL", "THR", "DIS", "VCC"], probe: ["CH"],
};

let seq = 0;
export const uid = () => `${Date.now().toString(36)}${(seq++).toString(36)}`;

export function makePart(kind: Kind, at: Pt, wavelength: number): Part {
  const props: Record<string, number> = {};
  for (const d of KINDS[kind].props) props[d.key] = d.key === "wl" ? wavelength : d.def;
  const vertical = VOLTAGE_SOURCE_KINDS.includes(kind) || CURRENT_SOURCE_KINDS.includes(kind);
  const part: Part = {
    id: uid(), kind, a: { ...at },
    b: vertical ? { x: at.x, y: at.y + 4 } : { x: at.x + 4, y: at.y }, props,
  };
  if (SWITCH_KINDS.includes(kind)) part.closed = false;
  if (kind === "battery") part.charge = props["cap"] ?? 36e3;
  if (kind === "vfunc") part.expr = "7*sin(2*pi*40*t)";
  if (kind === "ifunc") part.expr = "0.035";
  if (kind === "label") part.text = "Label";
  if (kind === "frame") part.text = "Annotation";
  if (kind === "jssubcircuit") part.expr = "(A, B) => ({ Y1: A && B, Y2: A || B })";
  if (KINDS[kind].chip || pins(part).length < 2) part.b = { ...at };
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

export function partResistance(p: Part): number {
  if (p.kind === "thermistor") return Math.max(1e-6, (p.props["r"] ?? 1000) * Math.exp(3000 * (1 / Math.max(1, p.props["temp"] ?? 300) - 1 / 300)));
  if (p.kind === "ldr") return Math.max(1, (p.props["r"] ?? 1000) * 100 / Math.max(1, p.props["light"] ?? 100));
  return Math.max(p.props["r"] ?? 1000, 1e-9);
}
