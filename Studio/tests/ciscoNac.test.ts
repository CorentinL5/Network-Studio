import { test } from "node:test";
import assert from "node:assert/strict";
import { ciscoAdapter } from "../src/vendors/cisco.ts";
import { ciscoNacGuide } from "../src/network/ciscoNac.ts";
import { exportProject, importProject, type Topology } from "../src/network/projects.ts";

test("wired NAC stays a separate manual candidate and survives export", () => {
  const device = ciscoAdapter.createDevice("switch", "SW1", "c9200l-24t-4g");
  device.vlans = [{ id: 10, name: "Users" }, { id: 99, name: "Quarantine" }];
  const port = device.ports[0];
  Object.assign(port, { enabled: true, mode: "access" });
  device.ciscoTelemetry = { nac: { server: "192.0.2.10", ports: [port.name], authorizedVlan: 10, quarantineVlan: 99 } };
  const topology: Topology = { nodes: [{ id: "sw", type: "device", position: { x: 0, y: 0 }, data: device }], edges: [] };
  const restored = importProject(exportProject({ id: "p", name: "P", topology })).topology.nodes[0].data;
  assert.deepEqual(restored.ciscoTelemetry, device.ciscoTelemetry);
  const guide = ciscoNacGuide(restored)!;
  assert.match(guide, /Tunnel-Private-Group-ID = 99/);
  assert.ok(guide.includes("interface " + port.name));
  assert.ok(guide.includes("<SECRET_LOCAL>"));
  const output = ciscoAdapter.generate(restored);
  assert.ok(output.instructions.includes("authentication port-control auto"));
  assert.ok(!output.text.includes("dot1x system-auth-control"));
  restored.ciscoTelemetry!.nac!.ports = ["GigabitEthernet1/0/1;bad"];
  assert.throws(() => ciscoNacGuide(restored), /ports d’accès/);
});
test("NAC rejects trunks, missing VLANs and duplicate roles", () => {
  const device = ciscoAdapter.createDevice("switch", "SW1", "c9200l-24t-4g");
  device.vlans = [{ id: 10, name: "Users" }, { id: 99, name: "Quarantine" }];
  const port = device.ports[0];
  Object.assign(port, { enabled: true, mode: "trunk" });
  device.ciscoTelemetry = { nac: { server: "192.0.2.10", ports: [port.name], authorizedVlan: 10, quarantineVlan: 99 } };
  assert.throws(() => ciscoNacGuide(device), /ports d’accès/);
  port.mode = "access";
  device.ciscoTelemetry.nac!.quarantineVlan = 10;
  assert.throws(() => ciscoNacGuide(device), /VLAN existants et distincts/);
  device.ciscoTelemetry.nac!.quarantineVlan = 100;
  assert.throws(() => ciscoNacGuide(device), /VLAN existants et distincts/);
});
