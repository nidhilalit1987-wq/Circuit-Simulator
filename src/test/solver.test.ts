import { describe, expect, it } from "vitest";
import { makePart } from "@/lib/circuit/model";
import { step } from "@/lib/circuit/solver";

const sim = { t: 0, vPrev: {}, iPrev: {} };
describe("short-circuit warnings", () => {
  it("0 Ω wire across a source is a red S in Ideal and Realistic", () => {
    const b = makePart("battery", { x: 0, y: 0 }, 9e-7);
    const w = { id: "w", from: { part: b.id, pin: 0 }, to: { part: b.id, pin: 1 } };
    for (const realistic of [false, true]) expect(step([b], [w], { realistic, dt: 1e-3 }, sim).faults[b.id]).toBe("red");
  });
  it("resistive short is yellow only in Realistic", () => {
    const b = makePart("vdc", { x: 0, y: 0 }, 9e-7);
    const r = makePart("resistor", { x: 0, y: 0 }, 9e-7); r.b = { x: 0, y: 4 }; r.props["r"] = 10;
    expect(step([b, r], [], { realistic: true, dt: 1e-3 }, sim).faults[b.id]).toBe("yellow");
    expect(step([b, r], [], { realistic: false, dt: 1e-3 }, sim).faults[b.id]).toBeUndefined();
  });
  it("defaults match spec", () => {
    expect(makePart("resistor", { x: 0, y: 0 }, 9e-7).props["r"]).toBe(1000);
    expect(makePart("battery", { x: 0, y: 0 }, 9e-7).props["cap"]).toBe(36000);
  });
});
