import type { SensorLink } from "./model";

const MATH_NAMES = ["sin", "cos", "tan", "asin", "acos", "atan", "atan2", "sinh", "cosh", "tanh", "sqrt", "abs", "exp", "log", "log10", "log2", "floor", "ceil", "round", "min", "max", "pow", "sign"] as const;

/** Small, client-only expression evaluator. It accepts maths, not statements or property access. */
export function evaluateMath(expression: string, scope: Record<string, number>): number | null {
  const expr = expression.trim();
  if (!expr || expr.length > 300 || !/^[0-9A-Za-z_+\-*/%^().,\s]+$/.test(expr) || /__|constructor|prototype/.test(expr)) return null;
  const js = expr.replace(/\^/g, "**");
  const names = Object.keys(scope);
  try {
    const args = [...names, ...MATH_NAMES, "pi", "e"];
    const values = [...names.map((n) => scope[n] ?? 0), ...MATH_NAMES.map((n) => Math[n]), Math.PI, Math.E];
    const fn = new Function(...args, `"use strict"; return (${js});`) as (...v: unknown[]) => unknown;
    const value = Number(fn(...values));
    return Number.isFinite(value) ? value : null;
  } catch {
    return null;
  }
}

export interface EvaluatedLink { value: number | boolean | null; pole: boolean }

export function evaluateResponse(link: SensorLink, sensor: number): EvaluatedLink {
  const reference = Math.abs(link.threshold) > 1e-15 ? Math.abs(link.threshold) : 1;
  const n = sensor / reference;
  const span = link.max - link.min;
  let value: number | boolean | null;
  switch (link.mode) {
    case "linear": value = link.min + span * n; break;
    case "exponential": value = link.min + span * Math.expm1(Math.max(-50, Math.min(50, n))) / (Math.E - 1); break;
    case "logarithmic": value = link.min + span * Math.sign(n) * Math.log10(1 + 9 * Math.abs(n)); break;
    case "threshold": value = sensor >= link.threshold ? link.max : link.min; break;
    case "custom": value = evaluateMath(link.expr, { s: sensor }); break;
  }
  if (typeof value === "boolean") return { value, pole: false };
  if (value === null || !Number.isFinite(value)) return { value: null, pole: true };
  return { value, pole: false };
}
