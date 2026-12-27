import { test } from "node:test";
import assert from "node:assert/strict";
import { recognizeScreenshot, buildScreenshotTopology, type OcrLine } from "../src/network/screenshotTopology.ts";

function image() {
  const width = 300, height = 180;
  const data = new Uint8ClampedArray(width * height * 4).fill(255);
  return { width, height, data };
}
function line(text: string, x: number, y: number, confidence = 95): OcrLine {
  return { text, x0: x - 5, y0: y - 5, x1: x + 5, y1: y + 5, confidence };
}
function horizontal(img: ReturnType<typeof image>, y: number, start: number, end: number) {
  for (let x = start; x <= end; x++) {
    const i = (y * img.width + x) * 4;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = 0;
  }
}
test("recognizes labeled devices without treating model names or IP addresses as devices", () => {
  const draft = recognizeScreenshot([
    line("Router0", 40, 30), line("Cisco ISR4331", 40, 45),
    line("Switch0", 140, 30), line("PC0", 240, 30),
    line("FW1", 40, 110), line("AP1", 140, 110), line("DNS1", 240, 110),
    line("192.168.1.1", 130, 150), line("Router0", 50, 60), line("SW9", 70, 90, 12),
  ], image());
  assert.deepEqual(draft.devices.map(d => d.kind), ["router", "switch", "pc", "firewall", "ap", "server"]);
  assert.equal(draft.links.length, 0);
  assert.equal(draft.devices[0].confidence, 0.95);
});
test("links require a continuous visible stroke", () => {
  const img = image();
  horizontal(img, 50, 30, 170);
  const draft = recognizeScreenshot([line("R1", 30, 50), line("SW1", 170, 50)], img);
  assert.equal(draft.links.length, 1);
  assert.ok(draft.links[0].confidence >= 0.9);
  const blank = recognizeScreenshot([line("R1", 30, 50), line("SW1", 170, 50)], image());
  assert.equal(blank.links.length, 0);
  for (let x = 70; x < 110; x++) {
    const i = (50 * img.width + x) * 4;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = 255;
  }
  assert.equal(recognizeScreenshot([line("R1", 30, 50), line("SW1", 170, 50)], img).links.length, 0);
});
test("builds editable nodes with distinct names and valid unused ports", () => {
  const draft = recognizeScreenshot([line("R1", 30, 50), line("SW1", 170, 50)], image());
  draft.devices.push({ ...draft.devices[0], id: "third", x: 220, y: 120 });
  draft.links = [
    { source: "screenshot-0", target: "screenshot-1", confidence: 1 },
    { source: "screenshot-1", target: "screenshot-0", confidence: 1 },
    { source: "third", target: "screenshot-1", confidence: 1 },
    { source: "third", target: "missing", confidence: 1 },
    { source: "third", target: "third", confidence: 1 },
  ];
  const topology = buildScreenshotTopology(draft);
  assert.equal(topology.nodes.length, 3);
  assert.equal(topology.nodes[2].data.hostname, "R1-2");
  assert.equal(topology.edges.length, 2);
  assert.notEqual(topology.edges[0].targetHandle, topology.edges[1].targetHandle);
  assert.ok(topology.nodes.every(n => n.data.ports.every(p => !p.address)));
  assert.deepEqual(topology.nodes[0].position, { x: -60, y: 0 });
});
test("rejects malformed image and invalid boxes", () => {
  const img = image();
  assert.equal(recognizeScreenshot([line("R1", 30, 50)], { ...img, data: new Uint8ClampedArray(0) }).devices.length, 0);
  assert.equal(recognizeScreenshot([{ ...line("R1", 30, 50), x0: -1 }], img).devices.length, 0);
});
test("keeps separate generic diagram labels and ignores prose", () => {
  const draft = recognizeScreenshot([
    line("Router", 40, 30), line("Router", 180, 30),
    line("The router connects to the switch", 140, 110),
  ], image());
  assert.equal(draft.devices.length, 2);
  assert.deepEqual(buildScreenshotTopology(draft).nodes.map(n => n.data.hostname), ["Router", "Router-2"]);
});

test("connectors can begin at symbol boundaries and tolerate label offsets", () => {
  const img = image();
  horizontal(img, 50, 25, 115);
  horizontal(img, 50, 155, 255);
  const draft = recognizeScreenshot([line("R1", 10, 52), line("SW1", 135, 54), line("PC1", 275, 48)], img);
  assert.equal(draft.links.length, 2);
});
