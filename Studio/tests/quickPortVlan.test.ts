import { test } from "node:test";
import assert from "node:assert/strict";
import { vendors } from "../src/vendors/index.ts";
import { quickPortSettingsPatch, quickPortVlanPatch } from "../src/network/quickPortVlan.ts";

test("quick VLAN edits preserve port settings and support the default VLAN", () => {
  const device = vendors.cisco.createDevice("switch", "SW1");
  device.vlans = [{ id: 10, name: "USERS" }];
  const port = device.ports[0];
  const result = quickPortVlanPatch(device, port.name, { kind: "existing", id: 10 });
  assert.ok("patch" in result);
  assert.deepEqual(result.patch.ports?.[0], { ...port, vlan: 10 });
  assert.equal(result.patch.vlans, undefined);
  const defaultResult = quickPortVlanPatch({ ...device, ...result.patch }, port.name, { kind: "existing", id: 1 });
  assert.ok("patch" in defaultResult);
  assert.equal(defaultResult.patch.ports?.[0].vlan, 1);
});

test("quick trunk settings apply mode, allowed VLANs, native VLAN and state together", () => {
  const device = vendors.cisco.createDevice("switch", "SW1");
  device.vlans = [{ id: 10, name: "USERS" }, { id: 20, name: "GUEST" }];
  const port = device.ports[0];
  const settings = { mode: "trunk" as const, access: { kind: "existing" as const, id: 10 },
    trunkVlans: [20, 1, 10], nativeVlan: 1, enabled: true };
  const result = quickPortSettingsPatch(device, port.name, settings);
  assert.ok("patch" in result);
  assert.deepEqual(result.patch.ports?.[0], { ...port, mode: "trunk", allowedVlans: "1,10,20", nativeVlan: 1, enabled: true });
  assert.equal(result.patch.vlans, undefined);
  assert.deepEqual(quickPortSettingsPatch(device, port.name, { ...settings, trunkVlans: [10], nativeVlan: 1 }), { error: "native" });
  assert.deepEqual(quickPortSettingsPatch(device, port.name, { ...settings, trunkVlans: [999] }), { error: "trunk" });
  const protectedDevice = { ...device, ports: [{ ...port, ospfArea: 0 }] };
  assert.deepEqual(quickPortSettingsPatch(protectedDevice, port.name, settings), { error: "protected" });
  const portfastDevice = { ...device, ports: [{ ...port, portfast: true }] };
  assert.deepEqual(quickPortSettingsPatch(portfastDevice, port.name, settings), { error: "portfast" });
});

test("quick access conversion removes the native VLAN and preserves other port settings", () => {
  const device = vendors.cisco.createDevice("switch", "SW1");
  device.vlans = [{ id: 10, name: "USERS" }];
  const port = { ...device.ports[0], mode: "trunk" as const, allowedVlans: "1,10", nativeVlan: 1 };
  const result = quickPortSettingsPatch({ ...device, ports: [port] }, port.name, {
    mode: "access", access: { kind: "existing", id: 10 }, trunkVlans: [1, 10], nativeVlan: 1, enabled: false,
  });
  assert.ok("patch" in result);
  assert.equal(result.patch.ports?.[0].mode, "access");
  assert.equal(result.patch.ports?.[0].vlan, 10);
  assert.equal(result.patch.ports?.[0].nativeVlan, undefined);
  assert.equal(result.patch.ports?.[0].enabled, false);
});

test("quick VLAN creation requires a valid unique name and ID on an access port", () => {
  const device = vendors.cisco.createDevice("switch", "SW1");
  const port = device.ports[0];
  const result = quickPortVlanPatch(device, port.name, { kind: "new", id: "25", name: "GUEST" });
  assert.ok("patch" in result);
  assert.ok(result.patch.vlans?.some(vlan => vlan.id === 25 && vlan.name === "GUEST"));
  assert.deepEqual(quickPortVlanPatch(device, port.name, { kind: "new", id: "1", name: "DEFAULT" }), { error: "id" });
  assert.deepEqual(quickPortVlanPatch(device, port.name, { kind: "new", id: "25", name: "bad\nname" }), { error: "name" });
  assert.deepEqual(quickPortVlanPatch(device, port.name, { kind: "existing", id: 999 }), { error: "missing" });
  const trunk = { ...device, ports: [{ ...port, mode: "trunk" as const }] };
  assert.deepEqual(quickPortVlanPatch(trunk, port.name, { kind: "existing", id: 1 }), { error: "mode" });
});
