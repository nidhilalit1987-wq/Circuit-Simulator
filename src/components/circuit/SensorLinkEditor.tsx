import { useState } from "react";
import { KINDS, uid, type Part, type ResponseMode, type SensorLink } from "@/lib/circuit/model";

export function linkableProps(part: Part): { key: string; label: string }[] {
  const declared = KINDS[part.kind].props.map((p) => ({ key: p.key, label: p.label }));
  if (declared.length) return [...declared, ...(KINDS[part.kind].category === "Switches" ? [{ key: "closed", label: "Switch state" }] : [])];
  if (KINDS[part.kind].category === "Switches") return [{ key: "closed", label: "Switch state" }];
  if (part.kind === "motor" || part.kind === "motor3") return [{ key: "r", label: "Winding resistance" }];
  if (["diode", "schottky", "zener", "tunnel", "pindiode"].includes(part.kind)) return [{ key: "vf", label: "Forward voltage" }];
  if (["ground", "chassis", "probe", "logicout"].includes(part.kind)) return [{ key: "value", label: "Reference value" }];
  return [{ key: "g", label: "Gain / response" }];
}

export function SensorLinkEditor({ sensor, sensorReading, parts, links, poleLinks, onAdd, onUpdate, onRemove }: {
  sensor: Part;
  sensorReading: number;
  parts: Part[];
  links: SensorLink[];
  poleLinks: Record<string, boolean>;
  onAdd: (link: SensorLink) => void;
  onUpdate: (link: SensorLink) => void;
  onRemove: (id: string) => void;
}) {
  const targets = parts.filter((p) => p.id !== sensor.id && !KINDS[p.kind].sensor && p.kind !== "oscillator");
  const [adding, setAdding] = useState(false);
  const [target, setTarget] = useState("");
  const [prop, setProp] = useState("");
  const [message, setMessage] = useState("");
  const selected = targets.find((p) => p.id === target);

  const chooseTarget = (id: string) => {
    setTarget(id); setMessage("");
    const part = targets.find((p) => p.id === id);
    setProp(part ? linkableProps(part)[0]?.key ?? "value" : "");
    if (part?.kind === "thermistor" && sensor.kind === "temperature") setMessage("NTC Thermistor already has its own temperature control");
  };
  const create = () => {
    if (!selected || !prop) return;
    if (selected.kind === "thermistor" && sensor.kind === "temperature") { setMessage("NTC Thermistor already has its own temperature control"); return; }
    const def = KINDS[selected.kind].props.find((p) => p.key === prop)?.def ?? selected.props[prop] ?? (prop === "closed" ? 0 : 1);
    onAdd({ id: uid(), sensor: sensor.id, target: selected.id, prop, mode: "linear", expr: "s", min: def, max: def === 0 ? 1 : def * 2, threshold: Math.abs(sensorReading) || 1 });
    setAdding(false); setTarget(""); setMessage("");
  };

  return <div className="rounded-lg border border-border p-2">
    <div className="flex items-center gap-2"><span className="flex-1 text-xs font-semibold">Dashed stimulus links</span><button onClick={() => setAdding((v) => !v)} className="rounded-md bg-primary px-2.5 py-1.5 text-xs font-semibold text-primary-foreground">Link to Part</button></div>
    {adding && <div className="mt-2 space-y-2 rounded-md bg-muted p-2">
      <label className="block text-xs">Target part<select value={target} onChange={(e) => chooseTarget(e.target.value)} className="mt-1 w-full rounded border border-input bg-background px-2 py-2"><option value="">Choose a component…</option>{targets.map((p) => <option key={p.id} value={p.id}>{KINDS[p.kind].name} · {p.id.slice(-4)}</option>)}</select></label>
      {selected && <label className="block text-xs">Controlled value<select value={prop} onChange={(e) => setProp(e.target.value)} className="mt-1 w-full rounded border border-input bg-background px-2 py-2">{linkableProps(selected).map((p) => <option key={p.key} value={p.key}>{p.label}</option>)}</select></label>}
      {message && <p className="text-xs text-warn" role="alert">{message}</p>}
      <button disabled={!selected || !prop || !!(selected.kind === "thermistor" && sensor.kind === "temperature")} onClick={create} className="w-full rounded bg-primary py-2 text-xs font-semibold text-primary-foreground disabled:opacity-40">Create dashed link</button>
    </div>}
    {links.map((link) => {
      const targetPart = parts.find((p) => p.id === link.target);
      return <div key={link.id} className="mt-2 border-t border-border pt-2">
        <p className="truncate text-xs">→ {targetPart ? KINDS[targetPart.kind].name : "Missing part"} · {link.prop}</p>
        <label className="mt-1 block text-[11px] text-muted-foreground">Response f(s)<select value={link.mode} onChange={(e) => onUpdate({ ...link, mode: e.target.value as ResponseMode })} className="mt-1 w-full rounded border border-input bg-background px-2 py-1.5 text-xs text-foreground"><option value="linear">Linear</option><option value="exponential">Exponential</option><option value="logarithmic">Logarithmic</option><option value="threshold">Threshold Trigger</option><option value="custom">Custom equation</option></select></label>
        {link.mode === "custom" ? <label className="mt-1 block text-[11px] text-muted-foreground">Equation in s<input value={link.expr} onChange={(e) => onUpdate({ ...link, expr: e.target.value })} className="mt-1 w-full rounded border border-input bg-background px-2 py-1.5 font-mono text-xs text-foreground" placeholder="1000 + 10*s" /></label> : <div className="mt-1 grid grid-cols-3 gap-1">
          {(["min", "max", "threshold"] as const).map((key) => <label key={key} className="text-[10px] text-muted-foreground">{key === "threshold" ? (link.mode === "threshold" ? "Trigger" : "Reference") : key === "min" ? "Min out" : "Max out"}<input type="number" value={link[key]} onChange={(e) => onUpdate({ ...link, [key]: Number(e.target.value) })} className="mt-1 w-full min-w-0 rounded border border-input bg-background px-1 py-1 font-mono text-xs text-foreground" /></label>)}
        </div>}
        {poleLinks[link.id] && <p className="mt-1 text-[11px] text-muted-foreground">Note: pole has been skipped</p>}
        <button onClick={() => onRemove(link.id)} className="mt-1 text-[11px] text-destructive">Remove link</button>
      </div>;
    })}
  </div>;
}
