import type { Kind } from "./model";
import type { Fault } from "./solver";

export const PART_INFO: Partial<Record<Kind, { what: string; tip: string; inside?: string }>> = {
  resistor: { what: "A resistor limits current. Ohm's law: V = I × R. It turns electrical energy into heat (P = I²R).", tip: "Realistic parts here are rated 0.5 W. Use a bigger resistance to reduce heat." },
  capacitor: { what: "A capacitor stores charge between two plates. Current flows only while its voltage changes: I = C·dV/dt.", tip: "In DC it charges up, then blocks current. Rated up to 50 V in Realistic mode." },
  pcap: { what: "A polarized (electrolytic) capacitor packs lots of capacitance in a small can, but it has a + and a − lead.", tip: "Never reverse it and never exceed its rated voltage, or it bursts." },
  inductor: { what: "An inductor stores energy in a magnetic field and resists changes in current: V = L·dI/dt.", tip: "Current through it ramps up slowly after you close a switch." },
  diode: { what: "A diode lets current flow one way only (anode → cathode) once ~0.7 V is across it.", tip: "Rated 1 A forward in Realistic mode." },
  led: { what: "A light-emitting diode glows when current flows forward. Its forward voltage depends on colour: V ≈ 1240 / λ(nm).", tip: "Always put a resistor in series. Realistic LEDs blow above 30 mA." },
  switch: { what: "A switch connects or disconnects a path. Tap it to flip.", tip: "A closed switch is a 0 Ω wire — closing it across a source makes a short." },
  vdc: { what: "An ideal DC voltage source keeps a fixed voltage across its terminals, whatever the current.", tip: "Long bar / + is the positive terminal." },
  battery: { what: "A battery is a chemical voltage source. Its capacity is charge, in coulombs: 1 Ah = 3600 C.", tip: "In Realistic mode it has 0.1 Ω internal resistance and slowly discharges." },
  idc: { what: "A current source pushes a fixed current, whatever voltage that needs.", tip: "Never leave it open-circuit — it would need infinite voltage." },
  vac: { what: "An AC source produces a sine wave: v(t) = V·sin(2πft).", tip: "Watch capacitors and inductors respond differently to frequency." },
  motor: { what: "A DC motor turns current into rotation. Speed follows voltage; reversing polarity reverses the spin.", tip: "Modelled as a 10 Ω winding, rated 24 V max in Realistic mode." },
  bulb: { what: "An incandescent bulb glows as its filament heats. Rated power is at 12 V.", tip: "Above 150 % of rated power the filament breaks." },
  fuse: { what: "A fuse is a thin wire that melts when current is too high, protecting the circuit.", tip: "Once melted, tap Replace after fixing the fault." },
  breaker: { what: "A circuit breaker trips open on overcurrent and can be reset — no replacement needed.", tip: "Fix the cause, then tap Reset." },
  buzzer: { what: "A buzzer converts current into sound at its set frequency.", tip: "Sounds once more than 5 mA flows. Rated 15 V." },
  opamp: { what: "An operational amplifier multiplies the difference between its + and − inputs by a huge gain G.", tip: "Use negative feedback (output → − input) to get a stable, precise gain.", inside: "Inside: a differential input pair → a high-gain voltage stage (×G) → a push-pull output buffer. In Realistic mode the output saturates at ±13 V." },
  notgate: { what: "A TTL NOT gate (inverter) outputs HIGH when its input is LOW and vice-versa. Pins: VCC, GND, A in, Y out.", tip: "TTL needs 5 V. Above 7 V or reversed supply it is destroyed.", inside: "Inside: an input transistor → phase splitter → totem-pole output (two transistors and a diode)." },
  ground: { what: "Ground is the 0 V reference point every voltage is measured from.", tip: "Add one to set where 0 V is." },
};

export const FAULT_INFO: Record<Fault, { title: string; what: string; fix: string }> = {
  red: { title: "Short circuit (0 Ω)", what: "A plain wire connects both terminals of a power source. In maths that means infinite current: the simulator's equations break, so this source is switched off.", fix: "Remove the wire (or open the switch) across the source and add a load such as a resistor, bulb or motor." },
  yellow: { title: "Resistive short", what: "Only resistors (or fuses, switches) sit across this source and they draw a lot of current. Real batteries would get hot and drain quickly, and the resistors may burn.", fix: "Use a larger resistance, or add a real load like a bulb, LED (with resistor) or motor." },
  blown: { title: "Part destroyed", what: "This part went past its voltage, current, power or polarity limit and failed. Its path is now open.", fix: "Find the cause (too much voltage, missing resistor, reversed polarity), fix it, then tap Replace." },
  melted: { title: "Fuse melted", what: "More current than the fuse rating flowed, so the fuse wire melted to protect the circuit.", fix: "Fix the overload or short, then tap Replace to fit a new fuse." },
  tripped: { title: "Breaker tripped", what: "The breaker detected overcurrent and opened the circuit.", fix: "Remove the overload, then tap Reset." },
};
