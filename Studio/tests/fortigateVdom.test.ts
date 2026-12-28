import { test } from "node:test";
import assert from "node:assert/strict";
import { fortigateAdapter } from "../src/vendors/fortigate.ts";
import { projectVdomDevice } from "../src/network/vdom.ts";
import { readTopology } from "../src/network/projects.ts";

function fixture() {
  const device = fortigateAdapter.createDevice("firewall", "FGVDOM");
  Object.assign(device.ports[0], { address: "10.1.0.1", prefix: 24, enabled: true });
  Object.assign(device.ports[1], { address: "10.2.0.1", prefix: 24, enabled: true });
  device.vdoms = [
    { name: "root", interfaces: ["port1", "port3", "port4"],
      firewall: { objects: [], policies: [{ name: "to_app", from: "port1", to: "vlink0",
        source: "all", destination: "all", services: ["HTTPS"], action: "accept", nat: false }],
        vips: [], vpn: [], relays: [] },
      routes: [{ network: "10.2.0.0", prefix: 24, nextHop: "172.16.0.2" }] },
    { name: "app", interfaces: ["port2"] },
  ];
  device.vdomLinks = [{ name: "vlink", a: { vdom: "root", address: "172.16.0.1", prefix: 30 },
    b: { vdom: "app", address: "172.16.0.2", prefix: 30 } }];
  return device;
}

test("FortiGate VDOMs isolate physical interfaces and generate scoped routes and policies", () => {
  const device = fixture();
  const original = JSON.stringify(device);
  const root = projectVdomDevice(device, "root");
  assert.deepEqual(root.ports.map(port => port.name), ["port1", "port3", "port4", "vlink0"]);
  assert.deepEqual(projectVdomDevice(device, "app").ports.map(port => port.name), ["port2", "vlink1"]);
  const output = fortigateAdapter.generate(device).text;
  assert.match(output, /config system vdom-link\n edit "vlink"/);
  assert.match(output, /edit vlink0\n  set vdom "root"/);
  assert.match(output, /edit vlink1\n  set vdom "app"/);
  assert.match(output, /config vdom\n edit "root"[\s\S]*config router static[\s\S]*set device "vlink0"/);
  assert.match(output, /set srcintf "port1"/);
  assert.equal(JSON.stringify(device), original);
});

test("FortiGate VDOMs reject ambiguous assignments, overlaps and cross-scope policies", () => {
  const duplicate = fixture();
  duplicate.vdoms![1].interfaces.push("port1");
  assert.throws(() => fortigateAdapter.generate(duplicate), /affectée deux fois/);
  const overlap = fixture();
  overlap.vdomLinks![0].a.address = "10.1.0.2";
  overlap.vdomLinks![0].b.address = "10.1.0.1";
  assert.throws(() => fortigateAdapter.generate(overlap), /conflit/);
  const cross = fixture();
  cross.vdoms![0].firewall!.policies[0].to = "port2";
  assert.throws(() => fortigateAdapter.generate(cross), /Interface active requise|Interface inconnue/);
  const global = fixture();
  global.routes = [{ network: "10.3.0.0", prefix: 24, nextHop: "10.1.0.2" }];
  assert.throws(() => fortigateAdapter.generate(global), /dans leur VDOM/);
});

test("FortiGate VDOMs survive topology import", () => {
  const device = fixture();
  const topology = readTopology({ nodes: [{ id: "fg", type: "device", position: { x: 0, y: 0 }, data: device }], edges: [] });
  assert.deepEqual(topology.nodes[0].data.vdoms, device.vdoms);
  assert.deepEqual(topology.nodes[0].data.vdomLinks, device.vdomLinks);
});
