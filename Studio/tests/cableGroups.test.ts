import { test } from "node:test";
import assert from "node:assert/strict";
import { groupPhysicalCables, cableGroupVlans } from "../src/network/cableGroups.ts";
import { resizeDevicePorts } from "../src/network/portLayouts.ts";
import { vendors } from "../src/vendors/index.ts";
import { emptyPhysical } from "../src/network/physical.ts";
import { layoutTopology, type NetworkNode, type Topology } from "../src/network/projects.ts";
import { deviceFaceLayout } from "../src/network/portFaceLayout.ts";

function switchNode(id: string, count: number, siteId: string): NetworkNode {
  const data = resizeDevicePorts(vendors.cisco.createDevice("switch", id), count);
  data.siteId = siteId;
  return { id, type: "device", position: { x: 0, y: 0 }, data };
}
function link(a: NetworkNode, b: NetworkNode, i: number, id: string) {
  return { id, source: a.id, target: b.id, sourceHandle: a.data.ports[i].name, targetHandle: b.data.ports[i].name };
}
test("eight parallel cables group without losing exact interface identities or mixing media", () => {
  const a = switchNode("a", 48, "site1"), b = switchNode("b", 8, "site1");
  a.data.ports[2].vlan = 20;
  const edges = Array.from({ length: 8 }, (_, i) => i % 2 ? link(b, a, i, `e${i}`) : link(a, b, i, `e${i}`));
  const topology: Topology = { nodes: [a, b], edges, physical: { ...emptyPhysical(), cables: [{ edgeId: "e0", medium: "fiber" }] } };
  const before = structuredClone(topology);
  const groups = groupPhysicalCables(topology);
  assert.deepEqual(groups.map(group => group.members.length).sort(), [1, 7]);
  const bundle = groups.find(group => group.members.length === 7)!;
  assert.deepEqual(cableGroupVlans(bundle.members), [1, 20]);
  assert.equal(bundle.members.find(member => member.id === "e1")?.sourceHandle, a.data.ports[1].name);
  const individual = groupPhysicalCables(topology, false);
  assert.equal(individual.length, edges.length);
  assert.ok(individual.every(group => group.members.length === 1));
  assert.deepEqual(individual, groupPhysicalCables({...topology, edges: [...edges].reverse()}, false));
  assert.deepEqual(topology, before);
});
test("four hundred actual links on multiple sites collapse into fifty independent bundles", () => {
  const topology: Topology = { nodes: [], edges: [] };
  for (let i = 0; i < 50; i++) {
    const a = switchNode(`a${i}`, 48, `site${i % 5}`), b = switchNode(`b${i}`, 8, `site${i % 5}`);
    topology.nodes.push(a, b);
    for (let j = 0; j < 8; j++) topology.edges.push(link(a, b, j, `edge${i}-${j}`));
  }
  const groups = groupPhysicalCables(topology);
  assert.equal(groups.length, 50);
  assert.equal(new Set(groups.flatMap(group => group.members.map(member => member.id))).size, 400);
  assert.ok(groups.every(group => group.members.length === 8));
});
test("automatic multisite layout separates site blocks and preserves cross-site connections", () => {
  const sites = Array.from({ length: 4 }, (_, i) => ({ id: `s${i}`, name: `Site ${i}`, network: `10.${i}.0.0`, prefix: 24 }));
  const nodes = sites.flatMap(site => [switchNode(`${site.id}-a`, 48, site.id), switchNode(`${site.id}-b`, 8, site.id)]);
  const topology: Topology = { nodes, sites, edges: sites.map((_, i) => link(nodes[i*2], nodes[i*2+1], 0, `local${i}`)), siteLinks: [{ id: "wan", source: "s0-a", target: "s1-a", transport: "vpn" }] };
  for (const direction of ["horizontal", "vertical"] as const) {
    const result = layoutTopology(topology, direction);
    assert.deepEqual(result.edges, topology.edges);
    assert.deepEqual(result.siteLinks, topology.siteLinks);
    const boxes = sites.map(site => {
      const members = result.nodes.filter(node => node.data.siteId === site.id);
      return { x: Math.min(...members.map(node => node.position.x)), y: Math.min(...members.map(node => node.position.y)), r: Math.max(...members.map(node => node.position.x + deviceFaceLayout(node.data).width)), b: Math.max(...members.map(node => node.position.y + deviceFaceLayout(node.data).height)) };
    });
    for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i], b = boxes[j];
      assert.ok(a.r + 100 <= b.x || b.r + 100 <= a.x || a.b + 100 <= b.y || b.b + 100 <= a.y);
    }
  }
});

test("many separate access-switch components pack into compact rows instead of one tall stack", () => {
  const topology: Topology = { nodes: [], edges: [] };
  for (let i = 0; i < 10; i++) {
    const a = switchNode(`core${i}`, 48, "site1"), b = switchNode(`access${i}`, 8, "site1");
    topology.nodes.push(a,b); topology.edges.push(link(a,b,0,`e${i}`));
  }
  const result = layoutTopology(topology);
  const height = Math.max(...result.nodes.map(node => node.position.y + deviceFaceLayout(node.data).height));
  const width = Math.max(...result.nodes.map(node => node.position.x + deviceFaceLayout(node.data).width));
  assert.ok(height < 1800, `height ${height}`);
  assert.ok(width < 3600, `width ${width}`);
  for (const [i,node] of result.nodes.entries()) for (const other of result.nodes.slice(i+1)) {
    const a = deviceFaceLayout(node.data), b = deviceFaceLayout(other.data);
    assert.ok(node.position.x+a.width <= other.position.x || other.position.x+b.width <= node.position.x || node.position.y+a.height <= other.position.y || other.position.y+b.height <= node.position.y);
  }
});
