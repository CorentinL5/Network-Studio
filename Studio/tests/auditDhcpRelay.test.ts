import test from "node:test";
import assert from "node:assert/strict";
import { auditTopology, dhcpProviderAddresses } from "../src/network/audit.ts";
import { buildDeploymentDependencies } from "../src/network/deploymentDependencies.ts";
import type { Topology } from "../src/network/projects.ts";
import { vendors } from "../src/vendors/index.ts";

test("multisite DHCP relay checks active VLAN interfaces and enabled services", () => {
  const router = vendors.cisco.createDevice("router", "R1");
  const server = vendors.cisco.createDevice("router", "R2");
  router.siteId = "branch";
  server.siteId = "hub";
  Object.assign(router.ports[0], { enabled: true, address: "10.2.0.1", prefix: 24, dhcpRelay: "10.1.0.1" });
  Object.assign(server.ports[0], {
    enabled: true,
    subinterfaces: [{ vlan: 10, address: "10.1.0.1", prefix: 24, enabled: true }],
  });
  server.dhcpPools = [{ name: "Clients", address: "10.2.0.0", prefix: 24,
    gateway: "10.2.0.1", first: "10.2.0.20", last: "10.2.0.100", dns: "" }];
  const topology: Topology = {
    sites: [{ id: "hub", name: "Siège", network: "10.1.0.0", prefix: 16 },
      { id: "branch", name: "Agence", network: "10.2.0.0", prefix: 16 }],
    nodes: [router, server].map((data, index) => ({ id: String(index), type: "device", data, position: { x: 0, y: 0 } })),
    edges: [],
  };
  const relays = () => auditTopology(topology, []).filter(finding => finding.title === "Relais DHCP");
  assert.equal(relays().length, 0);
  assert.equal(buildDeploymentDependencies(topology).dependencies.find(item => item.reason === "Relais DHCP")?.provider, "1");
  server.ports[0].subinterfaces![0].enabled = false;
  assert.equal(relays().length, 1);
  server.ports[0].subinterfaces![0].enabled = true;
  server.ports[0].enabled = false;
  assert.equal(relays().length, 1);
  const windows = vendors.servers.createDevice("server", "SRV1", "windows2022");
  windows.ports[0].enabled = true;
  windows.ports[0].address = "10.1.0.1";
  windows.dhcpPools = server.dhcpPools;
  topology.nodes.push({ id: "windows", type: "device", data: windows, position: { x: 0, y: 0 } });
  assert.equal(relays().length, 1);
  assert.equal(buildDeploymentDependencies(topology).dependencies.find(item => item.reason === "Relais DHCP")?.provider, undefined);
  windows.services!.dhcp = true;
  assert.equal(relays().length, 0);
});


test("FortiGate pool addresses stay in the VDOM that hosts DHCP", () => {
  const firewall = vendors.fortinet.createDevice("firewall", "FW1");
  const [first, second] = firewall.ports;
  Object.assign(first, { enabled: true, address: "10.1.0.1" });
  Object.assign(second, { enabled: true, address: "10.2.0.1" });
  firewall.vdoms = [
    { name: "root", interfaces: [first.name], dhcpPools: [{ name: "LAN", address: "10.1.0.0", prefix: 24, gateway: "10.1.0.1", first: "10.1.0.10", last: "10.1.0.100", dns: "" }] },
    { name: "branch", interfaces: [second.name] },
  ];
  assert.deepEqual([...dhcpProviderAddresses(firewall)], ["10.1.0.1"]);
});
