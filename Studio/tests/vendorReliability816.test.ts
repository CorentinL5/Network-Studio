import { test } from "node:test";
import assert from "node:assert/strict";
import { vendors } from "../src/vendors/index.ts";

test("VRP and Comware emit the declared trunk PVID and reject invalid native VLANs", () => {
  for (const vendor of ["huawei", "h3c"]) {
    const adapter = vendors[vendor];
    const device = adapter.createDevice("switch", "SW1");
    device.vlans = [{ id: 10, name: "USERS" }];
    Object.assign(device.ports[0], { mode: "trunk", allowedVlans: "1,10", nativeVlan: 10, enabled: true });
    assert.match(adapter.generate(device).text, /port trunk pvid vlan 10/);
    device.ports[0].allowedVlans = "1";
    assert.throws(() => adapter.generate(device), /VLAN natif/);
  }
});

test("Cisco and Junos reject unsupported native VLAN settings", () => {
  for (const vendor of ["cisco", "juniper"]) {
    const adapter = vendors[vendor];
    const device = adapter.createDevice("switch", "SW1");
    device.ports[0].nativeVlan = 1;
    assert.throws(() => adapter.generate(device), /VLAN natif/);
  }
});

test("Cisco requires an active parent and an exact DHCP gateway prefix", () => {
  const adapter = vendors.cisco;
  const device = adapter.createDevice("router", "R1");
  device.ports[0].subinterfaces = [{ vlan: 10, address: "10.0.10.1", prefix: 24, enabled: true }];
  assert.throws(() => adapter.generate(device), /interface parente/);
  device.ports[0].enabled = true;
  device.dhcpPools = [{
    name: "USERS", address: "10.0.10.0", prefix: 25, gateway: "10.0.10.1",
    first: "10.0.10.10", last: "10.0.10.100", dns: "10.0.10.2",
  }];
  assert.throws(() => adapter.generate(device), /passerelle/);
  device.dhcpPools[0].prefix = 24;
  assert.match(adapter.generate(device).text, /ip dhcp pool USERS/);
});

test("Cisco excludes configured DNS and VRRP addresses from DHCP leases", () => {
  const adapter = vendors.cisco;
  const device = adapter.createDevice("router", "R1");
  Object.assign(device.ports[0], { enabled: true, address: "10.0.10.1", prefix: 24 });
  device.vrrp = [{ interface: device.ports[0].name, group: 10, virtualIp: "10.0.10.20", priority: 100 }];
  device.dhcpPools = [{
    name: "USERS", address: "10.0.10.0", prefix: 24, gateway: "10.0.10.1",
    first: "10.0.10.10", last: "10.0.10.100", dns: "10.0.10.53",
  }];
  const script = adapter.generate(device).text;
  assert.match(script, /ip dhcp excluded-address 10\.0\.10\.20\n/);
  assert.match(script, /ip dhcp excluded-address 10\.0\.10\.53\n/);
});
