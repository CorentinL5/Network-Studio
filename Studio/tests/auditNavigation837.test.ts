import { test } from "node:test";
import assert from "node:assert/strict";
import { auditTopology, createTopologyAuditCache, filterAuditBySite, type AuditFinding } from "../src/network/audit.ts";
import { prepareDeployment } from "../src/network/configurations.ts";
import { diagnose } from "../src/network/simulation.ts";
import type { Topology } from "../src/network/projects.ts";
import { vendors } from "../src/vendors/index.ts";

test("diagnostic actions retain stable device, interface, link and site IDs", () => {
  const a = vendors.cisco.createDevice("switch", "SAME");
  const b = vendors.cisco.createDevice("switch", "SAME");
  a.siteId = "one";
  b.siteId = "two";
  Object.assign(a.ports[0], { mode:"access", vlan:10, enabled:true });
  Object.assign(b.ports[0], { mode:"access", vlan:20, enabled:true });
  const topology:Topology = {
    nodes: [a,b].map((data,index)=>({id:`device-${index}`,type:"device",data,position:{x:index*200,y:0}})),
    edges: [{id:"cable-1",source:"device-0",target:"device-1",sourceHandle:a.ports[0].name,targetHandle:b.ports[0].name}],
    sites: [{id:"one",name:"One",network:"10.1.0.0",prefix:16},{id:"two",name:"Two",network:"10.1.5.0",prefix:24}],
  };
  const findings = auditTopology(topology);
  assert.deepEqual(findings.find(f=>f.title==="Version inconnue")?.target,{kind:"device",id:"device-0",page:"firmware"});
  assert.deepEqual(findings.find(f=>f.explanation.includes("nom vide ou dupliqué"))?.target,{kind:"device",id:"device-1"});
  assert.deepEqual(findings.find(f=>f.title==="VLAN access différents")?.target,{kind:"link",id:"cable-1"});
  assert.deepEqual(findings.find(f=>f.title==="Chevauchement des sites")?.target,{kind:"sites",siteId:"two"});
  assert.deepEqual(prepareDeployment(topology).findings.find(f=>f.message.includes("Version inconnue"))?.target,{kind:"device",id:"device-0",page:"firmware"});
  b.ports[0].enabled = false;
  assert.deepEqual(diagnose(topology).find(f=>f.message.includes("interface désactivée"))?.target,{kind:"device",id:"device-1",port:b.ports[0].name});
});

test("the WLAN security finding opens the Wi-Fi settings of the affected device", () => {
  const ap = vendors.unifi.createDevice("ap", "AP1");
  ap.ssids = [{name:"Enterprise",vlan:20,security:"wpa2-enterprise",guest:false}];
  const topology:Topology = {nodes:[{id:"ap-one",type:"device",data:ap,position:{x:0,y:0}}],edges:[]};
  assert.deepEqual(auditTopology(topology).find(f=>f.title==="RADIUS manquant")?.target,{kind:"device",id:"ap-one",page:"wifi"});
});

test("layout-only edits reuse audit results; changes in configuration invalidate them", () => {
  const device = vendors.cisco.createDevice("switch", "SW1");
  const original: Topology = { nodes: [{ id: "s", type: "device", data: device, position: { x: 0, y: 0 } }], edges: [] };
  const read = createTopologyAuditCache();
  const first = read(original);
  const moved = structuredClone(original);
  moved.nodes[0].position.x = 100;
  moved.diagramPositions = [{ view: "routing", id: "s", x: 100, y: 200 }];
  assert.equal(read(moved), first);
  moved.nodes[0].data.firmware = "17.12.1";
  const updated = read(moved);
  assert.notEqual(updated, first);
  assert.deepEqual(updated.findings, auditTopology(moved));
  assert.equal(updated.findings.some(f => f.title === "Version inconnue"), false);
});

test("site-specific audit results resolve ID targets, cross-site links and duplicate names", () => {
  const a = vendors.cisco.createDevice("router", "R");
  const b = vendors.cisco.createDevice("router", "R");
  const c = vendors.cisco.createDevice("router", "C");
  a.siteId = "a"; b.siteId = "b"; c.siteId = "c";
  const topology: Topology = {
    nodes: [a,b,c].map((data,index)=>({id:String(index),type:"device",data,position:{x:0,y:0}})),
    edges: [{id:"wire",source:"0",target:"1"}],
    siteLinks: [{id:"vpn",source:"0",target:"2",transport:"vpn"}],
    sites: ["a","b","c"].map(id=>({id,name:id,network:"",prefix:24})),
  };
  const finding = (title: string, target?: AuditFinding["target"], device?: string): AuditFinding => ({severity:"warning",title,explanation:title,target,device});
  const findings = [finding("site a",{kind:"sites",siteId:"a"}),finding("device b",{kind:"device",id:"1"}),finding("physical",{kind:"link",id:"wire"}),finding("vpn",{kind:"sites",linkId:"vpn"}),finding("global"),finding("duplicate-name",undefined,"R")];
  assert.deepEqual(filterAuditBySite(topology,findings,"a").map(f=>f.title),["site a","physical","vpn","global","duplicate-name"]);
  assert.deepEqual(filterAuditBySite(topology,findings,"b").map(f=>f.title),["device b","physical","global","duplicate-name"]);
  assert.deepEqual(filterAuditBySite(topology,findings,"c").map(f=>f.title),["vpn","global"]);
});
