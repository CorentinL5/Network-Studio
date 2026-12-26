import { test } from "node:test";
import assert from "node:assert/strict";
import { buildTemplate, defaultsFor, MAX_WIZARD_SITES } from "../src/network/templates.ts";
import { resizeDevicePorts } from "../src/network/portLayouts.ts";
import { checkSdwanUnderlay, checkVpnDesign } from "../src/network/fortigateWan.ts";
import { vendors } from "../src/vendors/index.ts";
import type { NetworkNode, Topology } from "../src/network/projects.ts";
import type { Device } from "../src/network/model.ts";
import { exportProject, importProject } from "../src/network/projects.ts";

test("three branches retain independent dual-WAN checks and hub VPN selectors", () => {
  const topology: Topology = buildTemplate({
    ...defaultsFor("multisite"), siteCount: 3, guest: false, dmz: true, windows: true,
    siteNames: ["Siège", "Agence Nord", "Agence Sud"],
  });
  const gateways = topology.nodes.filter(node => node.data.kind === "firewall");
  function add(data: Device, siteId: string): NetworkNode {
    const node: NetworkNode = {
      id: data.hostname, type: "device", position: { x: 0, y: 0 },
      data: { ...data, siteId },
    };
    topology.nodes.push(node);
    return node;
  }
  function connect(id: string, a: NetworkNode, ai: number, b: NetworkNode, bi: number) {
    a.data.ports[ai].enabled = b.data.ports[bi].enabled = true;
    topology.edges.push({
      id, source: a.id, target: b.id,
      sourceHandle: a.data.ports[ai].name, targetHandle: b.data.ports[bi].name,
    });
  }
  const carriers = [0, 1].map(wan =>
    add(vendors.cisco.createDevice("switch", `CARRIER_${wan}`), topology.sites![0].id));
  gateways.forEach((gateway, index) => {
    gateway.data = resizeDevicePorts(gateway.data, 5);
    const siteId = gateway.data.siteId!;
    const members = [];
    for (let wan = 0; wan < 2; wan++) {
      const subnet = `192.168.${10 + index * 2 + wan}`;
      const portIndex = wan === 0 ? 0 : 4;
      const port = gateway.data.ports[portIndex];
      Object.assign(port, { enabled: true, zone: "wan", address: `${subnet}.2`, prefix: 30 });
      const sw = add(vendors.cisco.createDevice("switch", `WAN_S${index}_${wan}`), siteId);
      const router = add(vendors.cisco.createDevice("router", `WAN_R${index}_${wan}`), siteId);
      Object.assign(router.data.ports[0], { address: `${subnet}.1`, prefix: 30 });
      Object.assign(router.data.ports[1], { address: `192.168.${250 + wan}.${index + 10}`, prefix: 24 });
      router.data.routes = gateways.flatMap((_, other) => other === index ? [] : [{
        network: `192.168.${10 + other * 2 + wan}.0`, prefix: 30,
        nextHop: `192.168.${250 + wan}.${other + 10}`,
      }]);
      connect(`wan-fw-${index}-${wan}`, gateway, portIndex, sw, 0);
      connect(`wan-r-${index}-${wan}`, sw, 1, router, 0);
      connect(`carrier-${index}-${wan}`, router, 1, carriers[wan], index);
      members.push({ interface: port.name, gateway: `${subnet}.1`, priority: wan + 1 });
    }
    gateway.data.routes = [{ network: "0.0.0.0", prefix: 0, nextHop: members[0].gateway }];
    gateway.data.firewall!.sdwan = {
      members, probeTarget: "192.168.254.1", latencyMs: 150, lossPercent: 5,
    };
  });
  for (const link of topology.siteLinks ?? []) {
    const a = topology.nodes.find(node => node.id === link.source)!;
    const b = topology.nodes.find(node => node.id === link.target)!;
    const left = a.data.firewall!.vpn.find(tunnel => tunnel.remoteNetwork ===
      topology.sites!.find(site => site.id === b.data.siteId)!.network)!;
    const right = b.data.firewall!.vpn[0];
    left.remoteGateway = b.data.ports[0].address;
    right.remoteGateway = a.data.ports[0].address;
  }
  const checks = checkSdwanUnderlay(topology);
  assert.equal(checks.filter(check => check.subject === "Redondance" && check.status === "pass").length, 3);
  const failure = checkSdwanUnderlay(topology, "wan-fw-1-0");
  assert.equal(failure.find(check => check.device === gateways[1].data.hostname && check.subject === "Redondance")?.status, "fail");
  assert.equal(failure.filter(check => check.subject === "Redondance" && check.status === "pass").length, 2);
  // Routed inter-site transport needs external validation of the underlay and IKE.
  assert.equal(checkVpnDesign(topology).filter(check => check.subject.endsWith("IPsec") && check.status === "unverified").length, 2);
  const restored = importProject(exportProject({ id: "multisite", name: "Agences", topology })).topology;
  assert.equal(restored.sites?.length, 3);
  assert.equal(restored.nodes.filter(node => node.data.kind === "server" && node.data.services?.ad).length, 3);
  assert.equal(restored.nodes.filter(node => node.data.ports.some(port => port.zone === "dmz")).length, 3);
  assert.deepEqual(checkSdwanUnderlay(restored), checks);
  assert.deepEqual(checkVpnDesign(restored), checkVpnDesign(topology));
});


test("multisite wizard uses the width of the drawing and keeps sites distinct", () => {
  const topology = buildTemplate({ ...defaultsFor("multisite"), siteCount: 5 });
  const gateways = topology.nodes.filter(node => node.data.kind === "firewall");
  assert.equal(gateways.length, 5);
  assert.equal(gateways[0].position.y, gateways[2].position.y);
  assert.ok(gateways[2].position.x > gateways[1].position.x);
  assert.equal(gateways[3].position.x, gateways[0].position.x);
  assert.ok(gateways[3].position.y > gateways[0].position.y);
});


test("the wizard supports an installation with eight agencies and a central site", () => {
  const topology = buildTemplate({ ...defaultsFor("multisite"), siteCount: 9 });
  assert.equal(topology.sites?.length, 9);
  assert.equal(topology.siteLinks?.length, 8);
  const restored = importProject(exportProject({ id: "nine-sites", name: "Nine sites", topology })).topology;
  assert.equal(restored.nodes.length, 72);
  assert.equal(new Set(restored.nodes.filter(node => node.data.kind === "firewall").map(node => node.data.ports[0].address)).size, 9);
  const largest = buildTemplate({ ...defaultsFor("multisite"), siteCount: MAX_WIZARD_SITES });
  assert.equal(largest.nodes.filter(node => node.data.kind === "firewall").at(-1)?.data.ports[0].address, "192.0.2.254");
  assert.throws(() => buildTemplate({ ...defaultsFor("multisite"), siteCount: MAX_WIZARD_SITES + 1 }), /sites/);
});
