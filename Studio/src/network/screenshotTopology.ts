import type { DeviceKind } from "./model.ts";
import type { Topology } from "./projects.ts";
import { vendors } from "../vendors/index.ts";

export interface OcrLine {
  text: string;
  x0: number; y0: number; x1: number; y1: number;
  confidence: number;
}
export interface ScreenshotDevice {
  id: string;
  name: string;
  kind: DeviceKind;
  vendor: string;
  x: number;
  y: number;
  confidence: number;
}
export interface ScreenshotLink { source: string; target: string; confidence: number }
export interface ScreenshotDraft {
  devices: ScreenshotDevice[];
  links: ScreenshotLink[];
  width: number;
  height: number;
  source?: "drawio";
}
export interface ScreenshotPixels {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}

const rules: { kind: DeviceKind; vendor: string; pattern: RegExp }[] = [
  { kind: "firewall", vendor: "fortinet", pattern: /^(?:fw|fortigate|forti[- ]?gate|firewall)(?:[-_ ]?\d+[a-z0-9_-]*|[-_][a-z0-9_-]+)?$/i },
  { kind: "switch", vendor: "cisco", pattern: /^(?:sw|switch|csw|lsw)(?:[-_]?\d+[a-z0-9_-]*)$/i },
  { kind: "router", vendor: "cisco", pattern: /^(?:r|rt|router|rtr)(?:[-_]?\d+[a-z0-9_-]*)$/i },
  { kind: "pc", vendor: "cisco", pattern: /^(?:pc|client|desktop|laptop|workstation)(?:[-_]?\d+[a-z0-9_-]*)$/i },
  { kind: "ap", vendor: "unifi", pattern: /^(?:ap|wap|unifi)(?:[-_]?\d+[a-z0-9_-]*)$/i },
  { kind: "server", vendor: "servers", pattern: /^(?:srv|server|dns|dhcp|ntp|radius|ad)(?:[-_]?\d+[a-z0-9_-]*)$/i },
  { kind: "nas", vendor: "servers", pattern: /^nas(?:[-_]?\d+[a-z0-9_-]*)$/i },
];

function scoreConfidence(value: number): number {
  return Math.max(0, Math.min(1, Number.isFinite(value) ? (value > 1 ? value / 100 : value) : 0));
}

function identify(text: string): typeof rules[number] | undefined {
  const match = rules.find(rule => rule.pattern.test(text));
  if (match) return match;
  const generic: Record<string, DeviceKind> = {
    router: "router", switch: "switch", firewall: "firewall", fortigate: "firewall",
    pc: "pc", server: "server", ap: "ap", nas: "nas",
  };
  const kind = generic[text.toLowerCase()];
  return kind ? rules.find(rule => rule.kind === kind) : undefined;
}

const deviceLabel = /^(routeur|router|commutateur(?:\s+(?:l[23]|de\s+couche\s+[23]))?|switch(?:\s+l[23])?|pare[\s-]*feu|firewall|fortigate|poste client|ordinateur|borne wi[\s-]*fi|serveur|server|nas)\s*(?::\s*(.*))?$/i;
const qualifiedName = /^(?:[a-z0-9]+[-_])+(rtr|swt|frw|fw|sw|rt|ap|srv|pc)(?:[-_][a-z0-9_-]*)?$/i;
const labelKind:Record<string,DeviceKind>={routeur:"router",router:"router",commutateur:"switch",switch:"switch",parefeu:"firewall",firewall:"firewall",fortigate:"firewall",posteclient:"pc",ordinateur:"pc",bornewifi:"ap",serveur:"server",server:"server",nas:"nas"};
const qualifiedKind:Record<string,DeviceKind>={rtr:"router",rt:"router",swt:"switch",sw:"switch",frw:"firewall",fw:"firewall",ap:"ap",srv:"server",pc:"pc"};
const genericNames:Record<DeviceKind,string>={router:"Router",switch:"Switch",firewall:"Firewall",pc:"PC",ap:"AP",server:"Server",nas:"NAS"};
function hostnameToken(text:string) {
  return /^[a-z0-9][a-z0-9_-]{1,39}$/i.test(text)&&/[a-z]/i.test(text)&&/\d/.test(text);
}
function deviceCandidate(line:OcrLine,lines:OcrLine[]) {
  const text=line.text.trim();
  const label=deviceLabel.exec(text);
  const qualified=qualifiedName.exec(text);
  if(label){
    const role=label[1].toLowerCase().replace(/\s+l[23]$|\s+de\s+couche\s+[23]$/i,"").replace(/[\s-]/g,"");
    const kind=labelKind[role];
    const rule=rules.find(item=>item.kind===kind);
    if(!rule)return undefined;
    let name=label[2]?.trim().replace(/-\s+/g,"-").replace(/\s+-/g,"-")??"";
    const height=line.y1-line.y0;
    if(text.includes(":")&&!name){
      const neighbor=lines.find(other=>other!==line&&other.x0>=line.x1-3&&other.x0<=line.x1+height*4&&Math.abs(other.y0-line.y0)<=height&&hostnameToken(other.text.trim()));
      name=neighbor?.text.trim()??"";
    }
    if(name.endsWith("-")){
      const continuation=lines.find(other=>other!==line&&other.y0>=line.y1-2&&other.y0<=line.y1+height*2.5&&other.x0>=line.x0-height*2&&other.x0<=line.x1+height*3&&hostnameToken(other.text.trim())&&!qualifiedName.test(other.text.trim()));
      if(continuation)name+=continuation.text.trim();
    }
    return {rule,name:hostnameToken(name)?name:genericNames[kind],priority:text.includes(":")?3:1};
  }
  if(qualified){
    const rule=rules.find(item=>item.kind===qualifiedKind[qualified[1].toLowerCase()]);
    if(rule)return {rule,name:text,priority:2};
  }
  const token=identify(text)?text:text.split(/[\s|,;]+/).find(t=>/[0-9]/.test(t)&&identify(t));
  const rule=token?identify(token):undefined;
  return rule&&token?{rule,name:token,priority:2}:undefined;
}

export function identifyDiagramDevice(text:string) {
  if(!deviceLabel.test(text)&&!qualifiedName.test(text)&&!identify(text))return;
  const candidate=deviceCandidate({text,x0:0,y0:0,x1:1,y1:1,confidence:100},[]);
  return candidate?{name:candidate.name,kind:candidate.rule.kind,vendor:candidate.rule.vendor}:undefined;
}

function validLine(line: OcrLine, width: number, height: number): boolean {
  return typeof line.text === "string" && [line.x0, line.y0, line.x1, line.y1].every(Number.isFinite)
    && line.x0 >= 0 && line.y0 >= 0 && line.x1 > line.x0 && line.y1 > line.y0
    && line.x1 <= width && line.y1 <= height && scoreConfidence(line.confidence) >= 0.35;
}

// A thin, contrasting stroke must be visible along the complete candidate route.
// Sampling opposite sides rejects filled boxes and most text strokes.
function strokeAt(image: ScreenshotPixels, x: number, y: number, horizontal: boolean): boolean {
  const { width, height, data } = image;
  x = Math.round(x); y = Math.round(y);
  if (x < 3 || y < 3 || x >= width - 3 || y >= height - 3) return false;
  const lum = (px: number, py: number) => {
    const i = (py * width + px) * 4;
    return (data[i] * 0.3 + data[i + 1] * 0.59 + data[i + 2] * 0.11) * (data[i + 3] / 255)
      + 255 * (1 - data[i + 3] / 255);
  };
  const center = lum(x, y);
  const a = horizontal ? lum(x, y - 3) : lum(x - 3, y);
  const b = horizontal ? lum(x, y + 3) : lum(x + 3, y);
  return Math.abs(center - a) > 42 && Math.abs(center - b) > 42
    && Math.abs(a - b) < 55;
}

function routeScore(image: ScreenshotPixels, points: [number, number][]): number {
  let hits = 0, count = 0, gap = 0, maxGap = 0;
  for (let s = 1; s < points.length; s++) {
    const [ax, ay] = points[s - 1], [bx, by] = points[s];
    const length = Math.hypot(bx - ax, by - ay);
    if (length < 8) continue;
    const steps = Math.ceil(length / 2);
    for (let i = 0; i <= steps; i++) {
      // Ignore the immediate vicinity of each device and the bend.
      const distance = length * i / steps;
      if (distance < 7 || length - distance < 7) continue;
      const t = i / steps;
      const hit = strokeAt(image, ax + (bx - ax) * t, ay + (by - ay) * t, ay === by);
      count++;
      if (hit) { hits++; gap = 0; } else { gap++; maxGap = Math.max(maxGap, gap); }
    }
  }
  return count >= 8 && maxGap <= 3 ? hits / count : 0;
}

// A connector can start at the edge of a symbol, away from its OCR label.
function alignedScore(image: ScreenshotPixels, a: ScreenshotDevice, b: ScreenshotDevice, horizontal: boolean): number {
  const start = horizontal ? Math.min(a.x, b.x) : Math.min(a.y, b.y);
  const end = horizontal ? Math.max(a.x, b.x) : Math.max(a.y, b.y);
  const center = horizontal ? (a.y + b.y) / 2 : (a.x + b.x) / 2;
  const inset = Math.min(45, (end - start) * 0.18);
  let best = 0;
  for (let offset = -12; offset <= 12; offset++) {
    const axis = center + offset;
    const points: [number, number][] = horizontal
      ? [[start + inset, axis], [end - inset, axis]]
      : [[axis, start + inset], [axis, end - inset]];
    best = Math.max(best, routeScore(image, points));
  }
  return best;
}
export function recognizeScreenshot(lines: OcrLine[], image: ScreenshotPixels): ScreenshotDraft {
  const width = Number.isFinite(image.width) ? Math.max(0, Math.floor(image.width)) : 0;
  const height = Number.isFinite(image.height) ? Math.max(0, Math.floor(image.height)) : 0;
  const draft: ScreenshotDraft = { devices: [], links: [], width, height };
  if (!width || !height || image.data.length < width * height * 4) return draft;
  const candidates = lines.filter(line => validLine(line, width, height))
    .sort((a, b) => a.y0 - b.y0 || a.x0 - b.x0);
  // A separately headed legend on the right contains examples of symbols,
  // not equipment in the topology. Limit suppression to the legend column.
  const legend=candidates.find(line=>/^(?:légende|legende|legend)$/i.test(line.text.trim())&&line.x0>width*.65&&line.y0<height*.35);
  const diagramLines=legend?candidates.filter(line=>line.x0<legend.x0-width*.07||line.y0<legend.y0):candidates;
  const names = new Map<string, { x: number; y: number }[]>();
  const matched=diagramLines.flatMap(line=>{const candidate=deviceCandidate(line,diagramLines);return candidate?[{line,...candidate}]:[];});
  // Prefer complete typed labels to their repeated OCR word fragments.
  for (const {line,rule,name:rawName,priority} of matched.sort((a,b)=>b.priority-a.priority||a.line.y0-b.line.y0||a.line.x0-b.line.x0)) {
    const name = rawName.slice(0, 40);
    const x = (line.x0 + line.x1) / 2;
    const y = (line.y0 + line.y1) / 2;
    if(priority<3&&matched.some(other=>other.priority===3&&other.rule.kind===rule.kind&&Math.abs(y-(other.line.y0+other.line.y1)/2)<Math.max(28,line.y1-line.y0)*1.5&&x>=other.line.x0-25&&x<=other.line.x1+Math.max(50,(other.line.y1-other.line.y0)*5)))continue;
    const key = name.toLowerCase();
    const previous = names.get(key) ?? [];
    if (previous.some(p => Math.hypot(p.x - x, p.y - y) < 40)) continue;
    previous.push({ x, y });
    names.set(key, previous);
    let vendor = rule.vendor;
    if (rule.kind === "firewall" && !/^(?:fw|firewall|forti)/i.test(name)) vendor = "fortinet";
    if (rule.kind === "ap" && !vendors[vendor]) vendor = "cisco";
    draft.devices.push({ id: "screenshot-" + draft.devices.length, name, kind: rule.kind,
      vendor, x, y, confidence: scoreConfidence(line.confidence) });
    if (draft.devices.length >= 100) break;
  }
  draft.devices.sort((a,b)=>a.y-b.y||a.x-b.x);
  // Only test aligned, visibly connected labels. Orthogonal paths are accepted
  // only when both segments contain a continuous stroke.
  for (let i = 0; i < draft.devices.length; i++) {
    for (let j = i + 1; j < draft.devices.length; j++) {
      const a = draft.devices[i], b = draft.devices[j];
      const dx = Math.abs(a.x - b.x), dy = Math.abs(a.y - b.y);
      if (dx + dy < 30 || dx + dy > 1600) continue;
      const paths: [number, number][][] = [];
      if (dy <= 2 && dx < 70) paths.push([[a.x, a.y], [b.x, a.y]]);
      if (dx <= 2 && dy < 70) paths.push([[a.x, a.y], [a.x, b.y]]);
      if (dx > 20 && dy > 20) {
        paths.push([[a.x, a.y], [b.x, a.y], [b.x, b.y]]);
        paths.push([[a.x, a.y], [a.x, b.y], [b.x, b.y]]);
      }
      const scores = paths.map(path => routeScore(image, path));
      if (dy <= 18 && dx >= 70 && !draft.devices.some(c => c !== a && c !== b && c.x > Math.min(a.x, b.x) && c.x < Math.max(a.x, b.x) && Math.abs(c.y - (a.y + b.y) / 2) < 35)) scores.push(alignedScore(image, a, b, true));
      if (dx <= 18 && dy >= 70 && !draft.devices.some(c => c !== a && c !== b && c.y > Math.min(a.y, b.y) && c.y < Math.max(a.y, b.y) && Math.abs(c.x - (a.x + b.x) / 2) < 35)) scores.push(alignedScore(image, a, b, false));
      scores.sort((m, n) => n - m);
      if (scores[0] >= 0.90 && (scores.length < 2 || scores[0] - scores[1] > 0.1))
        draft.links.push({ source: a.id, target: b.id, confidence: scores[0] });
    }
  }
  return draft;
}

export function buildScreenshotTopology(draft: ScreenshotDraft): Topology {
  const nodes: Topology["nodes"] = [];
  const byId = new Map<string, Topology["nodes"][number]>();
  const names = new Set<string>();
  for (const item of draft.devices.slice(0, 100)) {
    if (!item.id || byId.has(item.id) || !Number.isFinite(item.x) || !Number.isFinite(item.y)) continue;
    const preferred = vendors[item.vendor];
    const adapter = preferred?.deviceKinds.includes(item.kind) ? preferred :
      Object.values(vendors).find(v => v.deviceKinds.includes(item.kind));
    if (!adapter) continue;
    const normalized = item.name.trim().replace(/[^a-zA-Z0-9-]+/g, "-").replace(/^-+|-+$/g, "");
    const base = (normalized && /^[a-zA-Z]/.test(normalized) ? normalized : normalized ? `Device-${normalized}` : "Device").slice(0, 32);
    let name = base, n = 2;
    while (names.has(name.toLowerCase())) name = base + "-" + n++;
    names.add(name.toLowerCase());
    const node: Topology["nodes"][number] = {
      id: item.id, type: "device", position: { x: item.x - 90, y: item.y - 50 },
      data: adapter.createDevice(item.kind, name),
    };
    nodes.push(node); byId.set(item.id, node);
  }
  const edges: Topology["edges"] = [];
  const used = new Map<string, Set<string>>();
  const pairs = new Set<string>();
  for (const link of draft.links) {
    const a = byId.get(link.source), b = byId.get(link.target);
    if (!a || !b || a === b || !Number.isFinite(link.confidence) || link.confidence < 0.9) continue;
    const pair = [a.id, b.id].sort().join("|");
    if (pairs.has(pair)) continue;
    const freePort = (node: typeof a) => node.data.ports.find(p => !used.get(node.id)?.has(p.name));
    const pa = freePort(a), pb = freePort(b);
    if (!pa || !pb) continue;
    for (const [node, port] of [[a, pa], [b, pb]] as const) {
      if (!used.has(node.id)) used.set(node.id, new Set());
      used.get(node.id)!.add(port.name);
      port.enabled = true;
    }
    pairs.add(pair);
    edges.push({ id: "screenshot-link-" + edges.length, source: a.id, target: b.id,
      sourceHandle: pa.name, targetHandle: pb.name });
  }
  return { nodes, edges };
}
