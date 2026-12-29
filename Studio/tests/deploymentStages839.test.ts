import { test } from "node:test";
import assert from "node:assert/strict";
import { vendors } from "../src/vendors/index.ts";
import { buildDeploymentDependencies } from "../src/network/deploymentDependencies.ts";

test("deployment stages preserve dependency waves regardless of device order", () => {
  const devices = [
    vendors.cisco.createDevice("switch", "SW1"),
    vendors.cisco.createDevice("router", "R1"),
    vendors.servers.createDevice("server", "DNS1", "windows2022"),
    vendors.cisco.createDevice("pc", "PC1"),
  ];
  for (const device of devices) for (const port of device.ports) port.enabled = true;
  const nodes = devices.map(data => ({ id: data.hostname, type: "device", position: { x: 0, y: 0 }, data }));
  const edges = [
    { id: "a", source: "SW1", target: "R1", sourceHandle: devices[0].ports[0].name, targetHandle: devices[1].ports[0].name },
    { id: "b", source: "R1", target: "DNS1", sourceHandle: devices[1].ports[1].name, targetHandle: devices[2].ports[0].name },
    { id: "c", source: "SW1", target: "PC1", sourceHandle: devices[0].ports[1].name, targetHandle: devices[3].ports[0].name },
  ];
  const graph = buildDeploymentDependencies({ nodes, edges });
  const reversed = buildDeploymentDependencies({ nodes: [...nodes].reverse(), edges: [...edges].reverse() });
  assert.deepEqual(graph.ordered, reversed.ordered);
  assert.deepEqual([...graph.stages], [...reversed.stages]);
  assert.equal(graph.stages.get("SW1"), 1);
  assert.equal(graph.stages.get("R1"), 2);
  assert.equal(graph.stages.get("DNS1"), 3);
  assert.equal(graph.stages.get("PC1"), 2);
  assert.deepEqual(graph.unresolved, []);
});

