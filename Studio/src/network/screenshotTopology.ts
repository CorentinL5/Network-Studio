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
  const names = new Map<string, { x: number; y: number }[]>();
  for (const line of candidates) {
    // Match whole tokens only. Model numbers and IP addresses are not hostnames.
    const tokens = line.text.trim().split(/[\s|,;]+/);
    const token = identify(line.text.trim()) ? line.text.trim() :
      tokens.find(t => /[0-9]/.test(t) && identify(t));
    if (!token) continue;
    const rule = identify(token)!;
    const name = token.slice(0, 40);
    const x = (line.x0 + line.x1) / 2;
    const y = (line.y0 + line.y1) / 2;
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
    const base = item.name.replace(/[^a-zA-Z0-9_-]/g, "-").slice(0, 32) || "Device";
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
