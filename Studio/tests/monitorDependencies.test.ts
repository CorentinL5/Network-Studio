import { test } from "node:test";
import assert from "node:assert/strict";
import type { NetworkNode, Topology } from "../src/network/projects.ts";
import type { MonitorReport } from "../src/network/monitoring.ts";
import { correlateDependencies, dependencyCycles } from "../src/network/monitorDependencies.ts";
import { duplicateCanvasSelection, removeCanvasSelection } from "../src/network/canvasOperations.ts";
import { ciscoAdapter } from "../src/vendors/cisco.ts";
import { exportProject, importProject } from "../src/network/projects.ts";

function node(id: string, upstream: string[] = []): NetworkNode {
  const data = ciscoAdapter.createDevice("switch", id, "c9200l-24t-4g");
  data.monitorUpstreamIds = upstream;
  return { id, type: "device", position: { x: 0, y: 0 }, data };
}
const now = Date.parse("2026-12-24T12:00:00Z");
function report(): MonitorReport {
  return { version: 5, kind: "monitor", collectedAt: new Date(now).toISOString(),
    intervalSeconds: 60, targets: ["A", "B"].map(name => ({
      name, status: "down", consecutiveFailures: 3, alert: true, ports: [],
    })) };
}
test("dependency correlation requires fresh unambiguous simultaneous failures", () => {
  const nodes = [node("A"), node("B", ["A"])];
  assert.deepEqual(correlateDependencies(nodes, report(), now), [{ deviceId: "B", upstreamIds: ["A"] }]);
  assert.deepEqual(correlateDependencies(nodes, report(), now + 181000), []);
  const future = report();
  assert.deepEqual(correlateDependencies(nodes, future, now - 61000), []);
  future.targets[0].status = "partial";
  assert.deepEqual(correlateDependencies(nodes, future, now), []);
  assert.deepEqual(correlateDependencies([...nodes, node("A2")].map(n => n.id === "A2"
    ? { ...n, data: { ...n.data, hostname: "A" } } : n), report(), now), []);
});
test("cycles never produce a root cause hypothesis", () => {
  const nodes = [node("A", ["B"]), node("B", ["A"])];
  assert.deepEqual([...dependencyCycles(nodes)].sort(), ["A", "B"]);
  assert.deepEqual(correlateDependencies(nodes, report(), now), []);
});
test("dependencies persist and remap only within copied selections", () => {
  const topology: Topology = { nodes: [node("A"), node("B", ["A"]), node("C", ["A"])], edges: [] };
  const restored = importProject(exportProject({ id: "p", name: "P", topology })).topology;
  assert.deepEqual(restored.nodes[1].data.monitorUpstreamIds, ["A"]);
  let i = 0;
  const copy = duplicateCanvasSelection(restored, ["A", "B"], () => "copy" + i++);
  assert.deepEqual(copy.topology.nodes.at(-1)?.data.monitorUpstreamIds, ["copy0"]);
  const removed = removeCanvasSelection(copy.topology, ["A"]);
  assert.deepEqual(removed.nodes.find(n => n.id === "B")?.data.monitorUpstreamIds, []);
  assert.deepEqual(removed.nodes.find(n => n.id === "C")?.data.monitorUpstreamIds, []);
});
