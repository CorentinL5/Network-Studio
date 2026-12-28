import { test } from "node:test";
import assert from "node:assert/strict";
import { vendors } from "../src/vendors/index.ts";
import { deviceActions, filterDeviceActions } from "../src/components/deviceActionCatalog.ts";

test("the device settings directory finds supported router features in both languages", () => {
  const router = vendors.cisco.createDevice("router","R1");
  const actions = deviceActions(router);
  assert.deepEqual(filterDeviceActions(actions,"ospf").map(item=>item.page),["ospf"]);
  assert.ok(filterDeviceActions(actions,"routes static").some(item=>item.page==="routes"));
  assert.ok(filterDeviceActions(actions,"securite").some(item=>item.page==="security"));
  assert.equal(filterDeviceActions(actions,"ssid").length,0);
});

test("FortiGate VDOM actions use the relevant VDOM configuration pages", () => {
  const firewall=vendors.fortinet.createDevice("firewall","FW1");
  const actions=deviceActions(firewall);
  assert.ok(actions.some(item=>item.section==="firewall"&&item.page==="vpn"));
  assert.ok(filterDeviceActions(actions,"filtrage").length>0);
});
