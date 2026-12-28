import { test } from "node:test";
import assert from "node:assert/strict";
import { buildAgencyDesign } from "../src/network/agencyDesign.ts";
import { agencyTasks, agencyCsv, agencyJournalCsv, readAgencyEntries, latestAgencyEntry } from "../src/network/agencyAcceptance.ts";
import { agencyProbeTargets, agencyProbeScript } from "../src/network/agencyProbes.ts";
import { prepareDeployment } from "../src/network/configurations.ts";
import { runFlowTests } from "../src/network/acceptanceTests.ts";
import { exportProject, importProject } from "../src/network/projects.ts";
import { instantiateInfrastructure } from "../src/network/infrastructureLibrary.ts";
import { fortigateAdapter } from "../src/vendors/fortigate.ts";
import { unifiAdapter } from "../src/vendors/otherVendors.ts";
import { ciscoAdapter } from "../src/vendors/cisco.ts";
import { createDeploymentDossier } from "../src/network/deploymentDossier.ts";
import { unzipSync, strFromU8 } from "fflate";

test("two-agency starter generates all configurations and validates inter-VLAN isolation, DMZ and inter-site routing", () => {
  const topology = buildAgencyDesign("10.50.0.0");
  const result = prepareDeployment(topology);
  assert.equal(topology.nodes.length, 18);
  assert.equal(result.devices.filter(device => device.configuration).length, 18);
  assert.deepEqual(result.findings.filter(finding => finding.severity === "error"), []);
  assert.equal(runFlowTests(topology).filter(test => test.outcome === "pass").length, 5);
  const firewall = topology.nodes.find(node => node.id === "FW1")!.data;
  const script = fortigateAdapter.generate(firewall).text;
  assert.match(script, /edit "port2v15"[\s\S]*set vlanid 15/);
  assert.match(script, /set srcintf "port2v15"[\s\S]*set dstintf "port2v80"/);
  assert.match(script, /set interface "port2v15"/);
  firewall.ports[1].subinterfaces!.push({ vlan: 15, address: "10.50.99.1", prefix: 24, enabled: true });
  assert.throws(() => fortigateAdapter.generate(firewall), /en double/);
});

test("agency journal is per-site, round-trips and does not qualify a new template", () => {
  const topology = buildAgencyDesign("10.50.0.0");
  assert.deepEqual(agencyTasks.map(task => task.id).sort((a,b) => a-b), Array.from({ length: 37 }, (_,index) => index+1));
  topology.agencyEntries = [{ site: "agency-1", task: 1, date: "2026-01-01T10:00:00.000Z", state: "passed", note: "=reference test" }];
  const restored = importProject(exportProject({ id: "agency", name: "Agency", topology })).topology;
  assert.deepEqual(restored.agencyEntries, topology.agencyEntries);
  assert.equal(latestAgencyEntry(restored.agencyEntries!, "agency-2", 1), undefined);
  assert.equal(agencyCsv(restored).trim().split("\r\n").length, 75);
  assert.match(agencyJournalCsv(restored), /'=reference test/);
  assert.throws(() => readAgencyEntries([{...restored.agencyEntries![0], note: ""}], ["agency-1"]));
  assert.throws(() => readAgencyEntries(restored.agencyEntries, ["agency-2"]));
  assert.deepEqual(instantiateInfrastructure({ id: "template", name: "Template", topology: restored }, "Copy", "copy").topology.agencyEntries, []);
});

test("Wi-Fi assignment validates the tagged VLANs and persists controller intent", () => {
  const topology = buildAgencyDesign("10.50.0.0");
  const restored = importProject(exportProject({ id: "agency", name: "Agency", topology })).topology;
  const ap = restored.nodes.find(node => node.id === "AP1")!.data;
  assert.deepEqual(ap.ssids![0].dynamicVlans, [15]);
  assert.match(unifiAdapter.generate(ap).text, /Tunnel-Private-Group-ID = "15"/);
  ap.ssids![0].dynamicVlans = [70];
  assert.throws(() => unifiAdapter.generate(ap), /non autorisé/);
});

test("probe export includes only explicitly selected and declared site targets", () => {
  const topology = buildAgencyDesign("10.50.0.0");
  const targets = agencyProbeTargets(topology, "agency-1");
  const selected = targets.find(target => target.name === "WEB1")!;
  const script = agencyProbeScript(topology, "agency-1", { [selected.id]: "https", 'unknown': "icmp" });
  assert.match(script, /10\.50\.250\.10/);
  assert.doesNotMatch(script, /10\.51\./);
  assert.doesNotMatch(script, /10\.50\.80\.10/);
  assert.match(script, /HTTPSConnection/);
  assert.throws(() => agencyProbeScript(topology, "agency-1", { unknown: "icmp" }));
});

test("AAA guide, DoS observation and radio plan generate bounded platform-specific outputs", () => {
  const topology = buildAgencyDesign("10.50.0.0");
  const router = topology.nodes.find(node => node.id === "R1")!.data;
  router.ciscoTelemetry = { aaa: { server: "10.50.80.11" } };
  const firewall = topology.nodes.find(node => node.id === "FW1")!.data;
  firewall.firewall!.dos = { interface: "port1", threshold: 2000, action: "pass" };
  const ap = topology.nodes.find(node => node.id === "AP1")!.data;
  ap.radioPlan = [{ band: "5", channel: 36, powerDbm: 14 }];
  ap.rogueDetection = true;
  const restored = importProject(exportProject({ id: "agency", name: "Agency", topology })).topology;
  const aaa = ciscoAdapter.generate(restored.nodes.find(node => node.id === "R1")!.data);
  assert.match(aaa.instructions!, /address ipv4 10\.50\.80\.11 auth-port 1812 acct-port 1813/);
  assert.doesNotMatch(aaa.text, /aaa new-model/);
  const dos = fortigateAdapter.generate(restored.nodes.find(node => node.id === "FW1")!.data).text;
  assert.match(dos, /config firewall DoS-policy[\s\S]*set action pass[\s\S]*set threshold 2000/);
  const radio = unifiAdapter.generate(restored.nodes.find(node => node.id === "AP1")!.data).text;
  assert.match(radio, /canal 36, puissance cible 14 dBm/);
  assert.match(radio, /rogue AP\/WIDS/);
});

test("agency dossier includes uncompleted recipes and guide from an untouched starter", async () => {
  const topology = buildAgencyDesign("10.50.0.0");
  const preparation = prepareDeployment(topology);
  const project = { id: "agency", name: "Agency", topology };
  const archive = unzipSync(await createDeploymentDossier(preparation.devices.flatMap(device => device.configuration ? [device.configuration] : []), project));
  assert.ok(archive["agences/RECETTE.csv"]);
  assert.ok(archive["agences/JOURNAL.csv"]);
  assert.match(strFromU8(archive["agences/GUIDE.md"]), /37\. SAV/);
});
