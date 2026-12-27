import { test } from "node:test";
import assert from "node:assert/strict";
import { deviceFaceLayout } from "../src/network/portFaceLayout.ts";
import { resizeDevicePorts } from "../src/network/portLayouts.ts";
import { ciscoAdapter } from "../src/vendors/cisco.ts";

test("48-port panels have two rows and preserve every actual port name", () => {
  const device = resizeDevicePorts(ciscoAdapter.createDevice("switch", "SW1"), 48);
  const face = deviceFaceLayout(device);
  assert.equal(face.columns, 24);
  assert.deepEqual(face.rows.map(row => row.length), [24, 24]);
  assert.deepEqual(face.rows.flat().map(item => item.port.name), device.ports.map(port => port.name));
  assert.deepEqual(face.rows[0].filter(item => item.bankStart).map(item => item.number), [7, 13, 19]);
  assert.ok(face.width > 500);
});
test("48 access ports and optical uplinks share two distinct banks without losing interfaces", () => {
  const device = resizeDevicePorts(ciscoAdapter.createDevice("switch", "SW1"), 48, 4, "Te");
  const face = deviceFaceLayout(device);
  assert.equal(face.columns, 26);
  assert.deepEqual(face.rows.map(row => row.length), [26, 26]);
  assert.deepEqual(face.rows.map(row => row.filter(item => item.uplink).map(item => item.number)), [[49, 50], [51, 52]]);
  assert.deepEqual(face.rows.flat().map(item => item.port.name).sort(), device.ports.map(port => port.name).sort());
});
test("other equipment and fixed Cisco model retain their original interfaces", () => {
  const model = ciscoAdapter.createDevice("switch", "SW1", "c9200l-24t-4g");
  assert.deepEqual(deviceFaceLayout(model).rows.map(row => row.length), [14, 14]);
  const device = resizeDevicePorts(ciscoAdapter.createDevice("switch", "SW2"), 64);
  const face = deviceFaceLayout(device);
  assert.deepEqual(face.rows.map(row => row.length), [24, 24, 16]);
  assert.equal(new Set(face.rows.flat().map(item => item.port.name)).size, 64);
});
