import { test } from "node:test";
import assert from "node:assert/strict";
import { vendors } from "../src/vendors/index.ts";
import { prepareDeployment } from "../src/network/configurations.ts";

test("client guides reject network-device settings that they cannot generate", () => {
  const pc = vendors.cisco.createDevice("pc", "PC1");
  pc.ports[0].enabled = true;
  pc.ports[0].dhcp = true;
  const topology = { nodes: [{ id: "pc", type: "device" as const, position: { x: 0, y: 0 }, data: pc }], edges: [] };
  assert.ok(prepareDeployment(topology).devices[0].configuration);
  pc.routes = [{ network: "10.1.0.0", prefix: 16, nextHop: "10.0.0.1" }];
  const result = prepareDeployment(topology);
  assert.equal(result.devices[0].configuration, undefined);
  assert.ok(result.findings.some(finding => finding.severity === "error" && finding.message.includes("guide de poste")));
});

test("Cisco rejects settings that its IOS profile would silently discard", () => {
  const router = vendors.cisco.createDevice("router", "R1");
  router.management = { address: "10.0.0.2", prefix: 24, gateway: "10.0.0.1" };
  assert.throws(() => vendors.cisco.generate(router), /Gestion dédiée/);
  delete router.management;
  router.vlans = [{ id: 10, name: "USERS" }];
  assert.throws(() => vendors.cisco.generate(router), /VLAN\/STP/);
  const sw = vendors.cisco.createDevice("switch", "SW1");
  sw.ssids = [{ name: "Guest", vlan: 10 }];
  assert.throws(() => vendors.cisco.generate(sw), /Wi-Fi/);
});
