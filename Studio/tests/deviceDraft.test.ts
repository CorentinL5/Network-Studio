import { test } from "node:test";
import assert from "node:assert/strict";
import { vendors } from "../src/vendors/index.ts";
import { resizeTopologyDevice, setDeclaredPortMedia } from "../src/network/portResize.ts";
import { inspectDeviceDraft, mergeDeviceDraft } from "../src/network/deviceDraft.ts";
import { freeConnectionPorts, freeConnectionPortsIndex } from "../src/network/canvasOperations.ts";
import { multisite32 } from "./fixtures/multisite32.ts";
import type { Topology } from "../src/network/projects.ts";

function fixture(): Topology {
  return { nodes: [
    { id: "sw", type: "device", position: { x: 0, y: 0 }, data: vendors.cisco.createDevice("switch", "SW1") },
    { id: "pc", type: "device", position: { x: 260, y: 0 }, data: vendors.cisco.createDevice("pc", "PC1") },
  ], edges: [] };
}

test("device drafts merge a resize into the latest geometry and preserve unrelated edits", () => {
  const base = fixture();
  const draft = resizeTopologyDevice(base, "sw", 48);
  const current = structuredClone(base);
  current.nodes[1].data.hostname = "PC2";
  const merged = mergeDeviceDraft(base, draft, current, "sw")!;
  assert.equal(merged.nodes[0].data.ports.length, 48);
  assert.notDeepEqual(merged.nodes[0].position, base.nodes[0].position);
  assert.deepEqual(merged.nodes[1], current.nodes[1]);
  assert.deepEqual(merged.edges, current.edges);
});

test("conflicting edits to a device or its connections cannot overwrite newer configuration", () => {
  const base = fixture();
  const draft = resizeTopologyDevice(base, "sw", 48);
  const current = structuredClone(base);
  current.nodes[0].data.ports[0].vlan = 20;
  assert.equal(inspectDeviceDraft(base, draft, current, "sw").conflict, true);
  assert.equal(mergeDeviceDraft(base, draft, current, "sw"), null);
  const wired = { ...base, edges: [{ id: "e", source: "sw", target: "pc", sourceHandle: base.nodes[0].data.ports[0].name, targetHandle: base.nodes[1].data.ports[0].name }] };
  assert.equal(mergeDeviceDraft(base, draft, wired, "sw"), null);
});

test("physical port profiles merge independently across devices", () => {
  const base = fixture();
  const draft = setDeclaredPortMedia(base, "sw", base.nodes[0].data.ports[0].name, ["fiber"]);
  const current = setDeclaredPortMedia(base, "pc", base.nodes[1].data.ports[0].name, ["copper"]);
  const merged = mergeDeviceDraft(base, draft, current, "sw")!;
  assert.equal(merged.physical?.ports.length, 2);
  assert.deepEqual(merged.physical?.ports.find(port => port.nodeId === "pc"), current.physical?.ports[0]);
  assert.deepEqual(merged.physical?.ports.find(port => port.nodeId === "sw"), draft.physical?.ports[0]);
});

test("the free port index matches the existing picker across 520 devices", () => {
  const { topology } = multisite32();
  const index = freeConnectionPortsIndex(topology);
  assert.equal(index.size, 520);
  for (const node of topology.nodes) assert.deepEqual(index.get(node.id), freeConnectionPorts(topology, node.id));
});
