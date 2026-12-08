import type { AppSettings } from "@/components/circuit/SidePanel";
import type { Part, SensorLink, Wire } from "./model";

export interface CircuitFile { format: "cirl"; version: 1; parts: Part[]; wires: Wire[]; links: SensorLink[]; settings: AppSettings }

function base64Url(bytes: Uint8Array): string {
  let binary = ""; for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}
function fromBase64Url(code: string): Uint8Array {
  const base = code.replaceAll("-", "+").replaceAll("_", "/");
  const binary = atob(base + "=".repeat((4 - base.length % 4) % 4));
  return Uint8Array.from(binary, (c) => c.charCodeAt(0));
}

export async function encodeCircuit(data: CircuitFile): Promise<string> {
  const bytes = new TextEncoder().encode(JSON.stringify(data));
  if (typeof CompressionStream !== "undefined") {
    const stream = new Blob([Uint8Array.from(bytes).buffer]).stream().pipeThrough(new CompressionStream("gzip"));
    const compressed = new Uint8Array(await new Response(stream).arrayBuffer());
    return "gz." + base64Url(compressed);
  }
  return "raw." + base64Url(bytes);
}

export async function decodeCircuit(code: string): Promise<CircuitFile> {
  const dot = code.indexOf(".");
  const mode = code.slice(0, dot), bytes = fromBase64Url(code.slice(dot + 1));
  let content: Uint8Array = bytes;
  if (mode === "gz") {
    if (typeof DecompressionStream === "undefined") throw new Error("This browser cannot decompress that circuit link.");
    const stream = new Blob([Uint8Array.from(bytes).buffer]).stream().pipeThrough(new DecompressionStream("gzip"));
    content = new Uint8Array(await new Response(stream).arrayBuffer());
  }
  const data = JSON.parse(new TextDecoder().decode(content)) as CircuitFile;
  if (data.format !== "cirl" || !Array.isArray(data.parts) || !Array.isArray(data.wires)) throw new Error("Not a valid CircuitLand .cirl file.");
  return { ...data, links: Array.isArray(data.links) ? data.links : [] };
}

export function circuitFile(parts: Part[], wires: Wire[], links: SensorLink[], settings: AppSettings): CircuitFile {
  return { format: "cirl", version: 1, parts, wires, links, settings };
}

async function schematicPreview(svg: SVGSVGElement): Promise<Blob> {
  const clone = svg.cloneNode(true) as SVGSVGElement;
  clone.setAttribute("width", "1200"); clone.setAttribute("height", "800"); clone.setAttribute("viewBox", "0 0 1200 800");
  const css = getComputedStyle(svg);
  const style = document.createElementNS("http://www.w3.org/2000/svg", "style");
  const names = ["--background", "--foreground", "--part", "--wire", "--grid", "--chip", "--primary", "--current", "--warn"];
  const vars = names.map((n) => `${n}:${css.getPropertyValue(n)}`).join(";");
  style.textContent = `svg{${vars};background:var(--background)}.part-stroke{fill:none;stroke:var(--part);stroke-width:2.5}.part-fill{fill:var(--part)}.part-label{fill:var(--part);font-family:monospace}.chip-body{fill:var(--chip);stroke:var(--part);stroke-width:2}.wire-line{fill:none;stroke:var(--wire);stroke-width:2.5}`;
  clone.prepend(style);
  const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(clone)], { type: "image/svg+xml" }));
  try {
    const image = new Image(); image.src = url; await image.decode();
    const canvas = document.createElement("canvas"); canvas.width = 1200; canvas.height = 800;
    const ctx = canvas.getContext("2d"); if (!ctx) throw new Error("Preview unavailable");
    ctx.fillStyle = css.getPropertyValue("--background"); ctx.fillRect(0, 0, 1200, 800); ctx.drawImage(image, 0, 0, 1200, 800);
    return await new Promise<Blob>((resolve, reject) => canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error("Preview unavailable")), "image/png"));
  } finally { URL.revokeObjectURL(url); }
}

export async function shareCircuit(data: CircuitFile, svg: SVGSVGElement): Promise<string> {
  const code = await encodeCircuit(data);
  const link = `circuitland://open?c=${code}`;
  const json = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const file = new File([json], "CircuitLand.cirl", { type: "application/json" });
  let preview: File | null = null;
  try { preview = new File([await schematicPreview(svg)], "CircuitLand-schematic.png", { type: "image/png" }); } catch { /* Sharing the circuit still works without the preview. */ }
  const files = preview ? [file, preview] : [file];
  if (navigator.share && (!navigator.canShare || navigator.canShare({ files }))) {
    await navigator.share({ title: "CircuitLand circuit", text: `Open in CircuitLand: ${link}`, files });
    return "Shared with your chosen app";
  }
  const url = URL.createObjectURL(json); const a = document.createElement("a"); a.href = url; a.download = "CircuitLand.cirl"; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  await navigator.clipboard?.writeText(link).catch(() => undefined);
  return "Downloaded .cirl file; share link copied where permitted";
}
