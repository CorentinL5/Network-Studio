import { test } from "node:test";
import assert from "node:assert/strict";
import { vendors } from "../src/vendors/index.ts";
import { validateDhcp } from "../src/network/validation.ts";

test("Cisco rejects a DHCP range entirely consumed by excluded addresses", () => {
  const device = vendors.cisco.createDevice("router", "R1");
  Object.assign(device.ports[0], { enabled: true, address: "10.10.0.10", prefix: 24 });
  Object.assign(device.ports[1], { enabled: true, address: "10.10.0.1", prefix: 24 });
  device.dhcpPools = [{
    name: "Clients", address: "10.10.0.0", prefix: 24, gateway: "10.10.0.1",
    first: "10.10.0.10", last: "10.10.0.11", dns: "10.10.0.11",
  }];
  assert.throws(() => validateDhcp(device), /aucune adresse disponible/);
  device.dhcpPools[0].last = "10.10.0.12";
  assert.doesNotThrow(() => validateDhcp(device));
  assert.match(vendors.cisco.generate(device).text, /ip dhcp excluded-address 10\.10\.0\.11/);
});
