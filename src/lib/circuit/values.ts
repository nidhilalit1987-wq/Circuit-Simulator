import type { Quantity } from "./model";

export const PREFIXES = ["z", "a", "f", "p", "n", "μ", "m", "", "k", "M", "G", "T", "P", "E"];
export const E12 = [1, 1.2, 1.5, 1.8, 2.2, 2.7, 3.3, 3.9, 4.7, 5.6, 6.8, 8.2];
const LOG999 = Math.log10(999);

export function split(v: number): { base: number; pi: number } {
  const a = Math.abs(v) || 1;
  let pi = Math.floor(Math.log10(a) / 3) + 7;
  pi = Math.max(0, Math.min(13, pi));
  let base = a / 10 ** ((pi - 7) * 3);
  base = Math.max(1, Math.min(999, base));
  return { base, pi };
}
export const join = (base: number, pi: number) => base * 10 ** ((pi - 7) * 3);
export const baseToT = (b: number) => Math.log10(b) / LOG999;
export function tToBase(t: number, e12: boolean) {
  let b = 10 ** (Math.max(0, Math.min(1, t)) * LOG999);
  if (e12) {
    const dec = 10 ** Math.floor(Math.log10(b));
    const m = b / dec;
    let best = 1;
    for (const e of [...E12, 10]) if (Math.abs(Math.log(e / m)) < Math.abs(Math.log(best / m))) best = e;
    b = Math.min(999, best * dec);
  } else b = +b.toPrecision(3);
  return b;
}

const SUFFIX: Record<string, number> = { z: 1e-21, a: 1e-18, f: 1e-15, p: 1e-12, n: 1e-9, u: 1e-6, "μ": 1e-6, "µ": 1e-6, m: 1e-3, k: 1e3, K: 1e3, M: 1e6, G: 1e9, T: 1e12, P: 1e15, E: 1e18 };

export function parseValue(raw: string): number | null {
  let s = raw.trim().replace(/\s+/g, "").replace(/(ohms?|Ω|Hz|hz)$/, "").replace(/[FHAVCW]$/, "");
  s = s.replace(/([zafpnuμµ])m$/, "$1");
  if (!s) return null;
  const direct = Number(s);
  if (Number.isFinite(direct)) return direct;
  const m = /^([-+]?\d*\.?\d+(?:e[-+]?\d+)?)([a-zA-Zμµ])$/.exec(s);
  if (m) {
    const mul = SUFFIX[m[2] ?? ""];
    if (mul !== undefined) return Number(m[1]) * mul;
  }
  return null;
}

export function validate(q: Quantity, v: number): string | null {
  if (!Number.isFinite(v)) return "Please type a number, e.g. 4.7k or 2.2e-6.";
  if ((q === "resistance" || q === "capacitance" || q === "inductance" || q === "wavelength" || q === "temperature") && v <= 0)
    return "This must be greater than 0 — a real part can't have zero or negative value.";
  if (q === "gain" && v <= 1) return "Gain must be greater than 1.";
  if ((q === "power" || q === "frequency" || q === "charge") && v < 0) return "This can't be negative.";
  return null;
}

export function rarity(q: Quantity, v: number): string | null {
  const a = Math.abs(v);
  switch (q) {
    case "resistance": if (a < 0.1) return "Below 0.1 Ω is rare — that's close to a plain wire."; if (a > 1e8) return "Above 100 MΩ is rare — it behaves almost like an open circuit."; break;
    case "capacitance": if (a < 1e-12) return "Below 1 pF is smaller than stray wiring capacitance."; if (a > 1) return "Above 1 F you are into supercapacitor territory."; break;
    case "inductance": if (a < 1e-9) return "Below 1 nH is about the inductance of a short wire."; if (a > 100) return "Above 100 H is a huge, heavy inductor."; break;
    case "voltage": if (a > 1000) return "Above 1 kV is high-voltage — dangerous in real life."; if (v < 0) return "Negative voltage flips the source's polarity."; break;
    case "current": if (a > 100) return "Above 100 A is welding-level current."; if (v < 0) return "Negative current flips the source's direction."; break;
    case "frequency": if (a > 1e10) return "Above 10 GHz is microwave territory."; break;
    case "gain": if (a > 1e7) return "Real op-amps rarely exceed a gain of 10 million."; break;
    case "wavelength": if (a < 1e-7 || a > 1e-5) return "Most LEDs emit between 100 nm and 10 μm."; break;
    case "power": if (a > 1e4) return "Above 10 kW is industrial-scale power."; break;
    case "charge": if (a > 1e7) return "That's an enormous battery — bigger than an electric car's."; break;
  }
  return null;
}
