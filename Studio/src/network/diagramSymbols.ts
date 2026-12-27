import type { Device } from "./model.ts";

export type DiagramSymbolKind = Device["kind"] | "site" | "wan";
export interface SymbolPath { d: string; fill?: string; stroke?: string; strokeWidth?: number }

const ink = "#304b5a", face = "#e5eef1", shade = "#a9c1cb", white = "#ffffff";
const rect = (x: number, y: number, w: number, h: number) => `M${x} ${y}h${w}v${h}h-${w}z`;
const ellipse = (x: number, y: number, rx: number, ry: number) => {
  const k = 0.55228475;
  return `M${x-rx} ${y}c0 ${-ry*k} ${rx*(1-k)} ${-ry} ${rx} ${-ry}c${rx*k} 0 ${rx} ${ry*(1-k)} ${rx} ${ry}c0 ${ry*k} ${-rx*(1-k)} ${ry} ${-rx} ${ry}c${-rx*k} 0 ${-rx} ${-ry*(1-k)} ${-rx} ${-ry}z`;
};
const fill = (d: string, color = face, stroke?: string, strokeWidth?: number): SymbolPath => ({ d, fill: color, stroke, strokeWidth });
const line = (d: string, stroke?: string, strokeWidth?: number): SymbolPath => ({ d, fill: "none", stroke, strokeWidth });
const drawings: Record<DiagramSymbolKind, SymbolPath[]> = {
  router: [
    fill("M4 23v8c0 6 9 11 20 11s20-5 20-11v-8z", shade),
    fill(ellipse(24,23,20,11)),
    line("m11 20 9 3-5 3m22 0-9-3 5-3m-13-5 4 5 4-5m-8 16 4-5 4 5", undefined, 2.2),
  ],
  firewall: [
    fill(rect(5,10,38,29), "#eedbd2", "#925a46"),
    line("M5 17h38M5 24h38M5 31h38M15 10v7m15-7v7M10 17v7m14-7v7m14-7v7m-23 0v7m15-7v7m-20 0v8m14-8v8m14-8v8", "#925a46"),
  ],
  switch: [
    fill("m4 20 9-9h31l-8 9z"), fill(rect(4,20,32,15),shade), fill("m36 20 8-9v15l-8 9z"),
    fill("M8 25h5v5H8zm8 0h5v5h-5zm8 0h5v5h-5z",white,undefined,1),
    line("m15 16 7-3m-3 3h7m2-3 5 2"),
  ],
  pc: [fill(rect(5,6,38,27),shade),fill(rect(9,10,30,19)),line("M20 33v6m8-6v6m-15 2h22",undefined,2)],
  server: [fill(rect(10,4,28,40)),line("M10 17h28m-28 13h28M15 10h13m-13 13h13m-13 13h13"),...([10,23,36].map(y=>fill(ellipse(33,y,1.5,1.5),ink)))],
  nas: [fill(rect(5,8,38,33)),fill("M10 13h12v23H10zm16 0h12v23H26z",shade),line("M13 30h6m10 0h6")],
  ap: [fill(ellipse(24,29,20,10),shade),fill(ellipse(24,25,20,10)),line("M14 18q10-10 20 0m-16 3q6-6 12 0",undefined,2),fill(ellipse(24,25,2,2),ink)],
  site: [fill("M10 42V14l14-8 14 8v28z"),line("M6 42h36"),fill("M16 19h5v5h-5zm11 0h5v5h-5zM16 28h5v5h-5zm11 0h5v5h-5zM21 42v-6h6v6",shade)],
  wan: [fill("M11 36C1 36 1 22 10 20 9 10 22 6 28 14c8-4 15 2 14 9 7 3 6 13-2 13z")],
};

/** Normalized paths in a 48 × 48 coordinate system, shared by screen and print. */
export function diagramSymbolPaths(kind: DiagramSymbolKind): SymbolPath[] {
  return drawings[kind].map(path => ({ ...path, stroke: path.stroke ?? ink, strokeWidth: path.strokeWidth ?? 1.5 }));
}

/** Render only trusted static paths. No project text is interpolated into the SVG. */
export function diagramSymbol(kind: DiagramSymbolKind, x: number, y: number, size = 48): string {
  const paths = diagramSymbolPaths(kind).map(p=>`<path d="${p.d}" fill="${p.fill ?? "none"}" stroke="${p.stroke}" stroke-width="${p.strokeWidth}"/>`).join("");
  return `<g transform="translate(${x} ${y}) scale(${size / 48})" stroke-linecap="round" stroke-linejoin="round">${paths}</g>`;
}
