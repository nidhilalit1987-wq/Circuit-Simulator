import { useMemo, useState } from "react";
import { ALL_KINDS, KINDS, SHELF_KINDS, makePart, pins, type Category, type Kind } from "@/lib/circuit/model";
import { PartSymbol } from "./PartSymbol";

const ORDER: Category[] = ["Sources", "Sensors", "Linear", "Nonlinear", "Regulation", "Diodes & Displays", "Transistors", "Switches", "Oscillators", "ICs", "Digital", "Meters", "Outputs", "Other", "Subcircuits"];
const COMMON_DIP: Record<string, string[]> = {
  dip7400: ["7400", "7402", "7404", "7408", "7410", "7414", "7420", "7432", "7447", "7474", "7483", "7485", "7486", "7490", "7493", "74107", "74121", "74138", "74147", "74148", "74151", "74153", "74157", "74161", "74163", "74164", "74165", "74174", "74175", "74191", "74193", "74194", "74221", "74244", "74245", "74273", "74283", "74373", "74374", "74595"],
  dip4000: ["4001", "4002", "4006", "4007", "4008", "4011", "4012", "4013", "4014", "4015", "4016", "4017", "4018", "4019", "4020", "4021", "4022", "4023", "4024", "4025", "4026", "4027", "4028", "4029", "4030", "4035", "4040", "4042", "4043", "4044", "4046", "4047", "4049", "4050", "4051", "4052", "4053", "4060", "4066", "4068", "4069", "4070", "4071", "4072", "4073", "4075", "4077", "4078", "4081", "4082", "4093", "4094", "4510", "4511", "4514", "4518", "4520", "4532", "4543"],
};

function Icon({ kind }: { kind: Kind }) {
  const demo = makePart(kind, { x: 2, y: 0 }, 900e-9);
  if (pins(demo).length === 2) demo.b = { x: 4, y: 0 };
  return <svg width="64" height="42" viewBox="-28 -44 112 88" aria-hidden="true"><PartSymbol part={demo} ieee={false} current={0} volt={0} angle={25} phase={0} showDots={false} /></svg>;
}

export function ComponentDrawer({ open, advanced, onClose, onAdd }: { open: boolean; advanced: boolean; onClose: () => void; onAdd: (kind: Kind, chip?: string) => void }) {
  const [query, setQuery] = useState("");
  const [tip, setTip] = useState(false);
  const q = query.trim().toLowerCase();
  const groups = useMemo(() => {
    const available = ALL_KINDS.filter((k) => (advanced || !KINDS[k].advanced) && !KINDS[k].shelf);
    const filtered = q ? available.filter((k) => `${KINDS[k].name} ${KINDS[k].category} ${k}`.toLowerCase().includes(q)) : available;
    return ORDER.map((category) => ({ category, kinds: filtered.filter((k) => KINDS[k].category === category) })).filter((g) => g.kinds.length);
  }, [advanced, q]);
  const dipMatches = q ? (Object.entries(COMMON_DIP) as [Kind, string[]][]).flatMap(([kind, numbers]) => numbers.filter((n) => n.includes(q)).map((number) => ({ kind, number }))).filter((x) => advanced) : [];
  const numeric = /^\d{4,5}$/.test(q) ? Number(q) : 0;
  const genericDip = advanced && numeric >= 4001 && numeric <= 4543 ? { kind: "dip4000" as Kind, number: q } : advanced && numeric >= 7400 && numeric <= 74595 ? { kind: "dip7400" as Kind, number: q } : null;

  const add = (kind: Kind, chip?: string) => {
    if (KINDS[kind].shelf) setTip(true);
    onAdd(kind, chip);
    onClose();
  };

  return <>
    <div className={`fixed inset-0 z-40 bg-background/60 transition-opacity ${open ? "opacity-100" : "pointer-events-none opacity-0"}`} onClick={onClose} />
    <section aria-label="Component library" className={`fixed inset-x-0 bottom-0 z-50 flex max-h-[82dvh] flex-col rounded-t-2xl border-t border-border bg-card shadow-2xl transition-transform ${open ? "translate-y-0" : "translate-y-full"}`}>
      <div className="flex items-center gap-2 border-b border-border p-3">
        <div className="min-w-0 flex-1"><h2 className="font-mono text-lg font-bold">Parts <span className="text-primary">Library</span></h2><p className="text-[11px] text-muted-foreground">{advanced ? "Advanced" : "Basic"} · everything free · tap to place</p></div>
        <button onClick={onClose} aria-label="Close parts library" className="rounded-md bg-secondary px-3 py-2 text-sm">Done</button>
      </div>
      <div className="p-3 pb-1"><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search parts, 7404, 4017…" aria-label="Search components" className="w-full rounded-lg border border-input bg-background px-3 py-2.5 text-sm outline-none focus:border-primary" /></div>
      <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-6" style={{ paddingBottom: "max(1.5rem, env(safe-area-inset-bottom))" }}>
        {groups.map(({ category, kinds }) => <section key={category} className="mt-3">
          <h3 className="mb-1 px-1 text-[11px] font-semibold uppercase tracking-widest text-primary">{category}</h3>
          <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-4 md:grid-cols-6">
            {kinds.map((kind) => <button key={kind} onClick={() => add(kind)} className="flex min-h-24 flex-col items-center justify-center rounded-lg border border-border/70 bg-background/35 p-1.5 text-center hover:border-primary" aria-label={`Add ${KINDS[kind].name}`}><Icon kind={kind} /><span className="mt-1 text-[10px] leading-tight text-muted-foreground">{KINDS[kind].name}</span></button>)}
          </div>
        </section>)}
        {[...dipMatches, ...(genericDip && !dipMatches.some((d) => d.number === genericDip.number) ? [genericDip] : [])].map(({ kind, number }) => <button key={`${kind}-${number}`} onClick={() => add(kind, number)} className="mt-3 flex w-full items-center gap-3 rounded-lg border border-border p-3 text-left"><Icon kind={kind} /><span><strong className="block font-mono">{number}</strong><span className="text-xs text-muted-foreground">{kind === "dip7400" ? "TTL" : "CMOS"} DIP · educational equivalent</span></span></button>)}
        {!q && <section className="mt-5 border-t border-border pt-3"><h3 className="px-1 text-[11px] font-semibold uppercase tracking-widest text-primary">Build-it-yourself shelf</h3><div className="mt-1 grid grid-cols-4 gap-1.5">{SHELF_KINDS.map((kind) => <button key={kind} onClick={() => add(kind)} className="flex min-h-20 flex-col items-center justify-center rounded-lg border border-border bg-background/35 p-1 text-center"><Icon kind={kind} /><span className="text-[10px]">{KINDS[kind].name}</span></button>)}</div>{tip && <p className="mt-2 rounded-md bg-muted px-3 py-2 text-xs">Try building an SR Latch yourself first!</p>}</section>}
        {!groups.length && !dipMatches.length && !genericDip && <p className="py-10 text-center text-sm text-muted-foreground">No parts match “{query}”.</p>}
      </div>
    </section>
  </>;
}
