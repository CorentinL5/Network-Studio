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
  assert.throws(() => vendors.cisco.generate(router), /Gestion dÃ©diÃ©e/);
  delete router.management;
  router.vlans = [{ id: 10, name: "USERS" }];
  assert.throws(() => vendors.cisco.generate(router), /VLAN\/STP/);
  const sw = vendors.cisco.createDevice("switch", "SW1");
  sw.ssids = [{ name: "Guest", vlan: 10 }];
  assert.throws(() => vendors.cisco.generate(sw), /Wi-Fi/);
});

test("Cisco rejects native VLAN on access ports and interface gateways", () => {
  const sw = vendors.cisco.createDevice("switch", "SW1");
  sw.ports[0].nativeVlan = 10;
  assert.throws(() => vendors.cisco.generate(sw), /VLAN natif/);
  const router = vendors.cisco.createDevice("router", "R1");
  router.ports[0].gateway = "10.0.0.1";
  assert.throws(() => vendors.cisco.generate(router), /route statique/);
});

test("FortiGate rejects DMZ policies referencing disabled interfaces", () => {
  const fw = vendors.fortinet.createDevice("firewall", "FG1");
  fw.ports[0].enabled = true;
  fw.ports[0].zone = "wan";
  fw.ports[1].zone = "dmz";
  fw.firewall = { objects: [], vips: [], vpn: [], relays: [], policies: [{
    name: "Web", from: "port1", to: "port2", source: "all", destination: "all",
    services: ["HTTPS"], action: "accept", nat: false,
  }] };
  assert.throws(() => vendors.fortinet.generate(fw), /Interface active requise/);
  fw.ports[1].enabled = true;
  assert.match(vendors.fortinet.generate(fw).text, /set dstintf "port2"/);
});

test("L2 vendor profiles reject silently omitted IP and Wi-Fi settings", () => {
  for (const id of ["huawei", "h3c", "juniper", "aruba", "alcatel", "unifi", "omada"]) {
    const sw = vendors[id].createDevice("switch", "SW1");
    sw.ports[0].address = "10.0.0.1";
    assert.throws(() => vendors[id].generate(sw), /profil L2/, id);
    sw.ports[0].address = "";
    sw.ssids = [{ name: "Guest", vlan: 1 }];
    assert.throws(() => vendors[id].generate(sw), /profil L2/, id);
  }
});

test("AP guides reject conflicting uplink addressing and off-subnet gateways", () => {
  const ap = vendors.unifi.createDevice("ap", "AP1");
  ap.ports[0].address = "10.0.0.2";
  assert.throws(() => vendors.unifi.generate(ap), /uplink AP/);
  ap.ports[0].address = "";
  ap.management = { address: "10.0.0.2", prefix: 24, gateway: "10.1.0.1" };
  assert.throws(() => vendors.unifi.generate(ap), /Passerelle de gestion AP/);
  ap.management.gateway = "10.0.0.1";
  assert.match(vendors.unifi.generate(ap).text, /10.0.0.2\/24/);
});
