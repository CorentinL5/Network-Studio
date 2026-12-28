import { test } from "node:test";
import assert from "node:assert/strict";
import { fortigateAdapter } from "../src/vendors/fortigate.ts";
import { fortigateLabArtifacts } from "../src/network/fortigateLabPlans.ts";
import { readTopology } from "../src/network/projects.ts";

function fixture() {
  const d = fortigateAdapter.createDevice("firewall", "FG1");
  d.fortigateLabPlans = {
    ha: { mode: "active-passive", groupId: 1, groupName: "CLUSTER", priority: 128,
      heartbeat: ["port3", "port4"], localModel: "FG-60F", peerModel: "FG-60F",
      localFirmware: "7.4.6", peerFirmware: "7.4.6" },
    advpn: { hub: "203.0.113.1", overlay: "10.200.0.0/24", spokes: ["Branch1", "Branch2"] },
    ztna: { name: "Portal", destination: "10.1.0.10", port: 443, allowedGroups: ["Staff"] },
  };
  return d;
}

test("FortiGate lab plans produce separate review artifacts without activation", () => {
  const device = fixture();
  const result = fortigateAdapter.generate(device);
  assert.equal(result.attachments?.length, 3);
  const ha = result.attachments!.find(a => a.filename.includes("-ha-"))!.text;
  assert.ok(ha.trim().split("\n").every(line => line.startsWith("#")));
  assert.match(ha, /#  set mode a-p/);
  assert.doesNotMatch(result.text, /config system ha|edit port3|edit port4/);
  assert.match(result.attachments![1].text, /Aucune configuration ADVPN exécutable/);
});

test("FortiGate lab plans reject mismatched peers and shared heartbeat ports", () => {
  const device = fixture();
  device.fortigateLabPlans!.ha!.peerFirmware = "7.4.5";
  assert.throws(() => fortigateLabArtifacts(device), /même modèle réel/);
  const shared = fixture();
  shared.ports[2].enabled = true;
  assert.throws(() => fortigateLabArtifacts(shared), /ports physiques réservés/);
  const duplicate = fixture();
  duplicate.fortigateLabPlans!.ha!.heartbeat = ["port3", "port3"];
  assert.throws(() => fortigateLabArtifacts(duplicate), /en double/);
});

test("FortiGate lab plans survive project import", () => {
  const device = fixture();
  const topology = readTopology({ nodes: [{ id: "fg", type: "device", position: { x: 0, y: 0 }, data: device }], edges: [] });
  assert.deepEqual(topology.nodes[0].data.fortigateLabPlans, device.fortigateLabPlans);
});
