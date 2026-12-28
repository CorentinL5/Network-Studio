import { test } from "node:test";
import assert from "node:assert/strict";
import { ciscoAdapter } from "../src/vendors/cisco.ts";
import { exportProject, importProject, type Topology } from "../src/network/projects.ts";
import type { Device } from "../src/network/model.ts";
import { verificationCommands } from "../src/network/verification.ts";

function roundTrip(data: Device): Device {
  const topology: Topology = {
    nodes: [{ id: "device", type: "device", position: { x: 0, y: 0 }, data }], edges: [],
  };
  return importProject(exportProject({ id: "project", name: "Project", topology })).topology.nodes[0].data;
}

test("Catalyst SPAN and ingress policing survive export and generate checks", () => {
  const device = ciscoAdapter.createDevice("switch", "SW1", "c9200l-24t-4g");
  device.ports.slice(0, 3).forEach(port => { port.enabled = true; });
  device.ciscoTelemetry = {
    span: { source: device.ports[0].name, destination: device.ports[1].name, direction: "both" },
    policing: { interface: device.ports[2].name, rateBps: 10000000, burstBytes: 100000 },
  };
  const restored = roundTrip(device);
  assert.deepEqual(restored.ciscoTelemetry, device.ciscoTelemetry);
  const script = ciscoAdapter.generate(restored).text;
  assert.ok(script.includes(`monitor session 1 source interface ${device.ports[0].name} both`));
  assert.ok(script.includes(`monitor session 1 destination interface ${device.ports[1].name}`));
  assert.match(script, /police 10000000 burst 100000 conform-action transmit exceed-action drop/);
  assert.ok(verificationCommands(restored).includes("show monitor session 1"));
  restored.ciscoTelemetry!.policing!.interface = device.ports[1].name;
  assert.throws(() => ciscoAdapter.generate(restored), /destination SPAN/);
});

test("ISR Flexible NetFlow requires a routed active interface and a valid collector", () => {
  const device = ciscoAdapter.createDevice("router", "R1", "isr4331");
  Object.assign(device.ports[0], { enabled: true, address: "10.1.0.1", prefix: 24 });
  device.ciscoTelemetry = { netflow: {
    interface: device.ports[0].name, exporter: "NS_FLOW", collector: "10.2.0.10", udpPort: 2055,
  } };
  const restored = roundTrip(device);
  assert.deepEqual(restored.ciscoTelemetry, device.ciscoTelemetry);
  const script = ciscoAdapter.generate(restored).text;
  assert.match(script, /flow exporter NS_FLOW\n destination 10\.2\.0\.10\n transport udp 2055/);
  assert.match(script, /ip flow monitor NS_FLOW_MONITOR input/);
  restored.ciscoTelemetry!.netflow!.collector = "invalid";
  assert.throws(() => ciscoAdapter.generate(restored));
});
