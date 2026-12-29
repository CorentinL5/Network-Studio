import { test } from "node:test";
import assert from "node:assert/strict";
import { vendors } from "../src/vendors/index.ts";
import { validateDhcp } from "../src/network/validation.ts";

test("active FortiGate and RouterOS pools reject static interface and DNS addresses", () => {
  const devices = [
    vendors.fortinet.createDevice("firewall", "FG1"),
    vendors.mikrotik.createDevice("router", "R1"),
  ];
  for (const device of devices) {
    device.dhcpPools = [{
      name: "Clients", address: "10.10.0.0", prefix: 24,
      gateway: "10.10.0.1", first: "10.10.0.10", last: "10.10.0.100",
      dns: "10.10.0.20",
    }];
    assert.throws(() => validateDhcp(device), /DNS.*plage DHCP/);
    device.dhcpPools[0].dns = "10.10.0.2";
    Object.assign(device.ports[0], { enabled: true, address: "10.10.0.20", prefix: 24 });
    assert.throws(() => validateDhcp(device), /adresse statique 10\.10\.0\.20/);
    device.ports[0].address = "10.10.0.1";
    assert.doesNotThrow(() => validateDhcp(device));
  }
});

test("Cisco excludes reserved addresses from DHCP instead of leasing them", () => {
  const device = vendors.cisco.createDevice("router", "R1");
  Object.assign(device.ports[0], { enabled: true, address: "10.10.0.1", prefix: 24 });
  device.dhcpPools = [{
    name: "Clients", address: "10.10.0.0", prefix: 24,
    gateway: "10.10.0.1", first: "10.10.0.10", last: "10.10.0.100", dns: "10.10.0.20",
  }];
  assert.match(vendors.cisco.generate(device).text, /ip dhcp excluded-address 10\.10\.0\.20/);
});
