import { test } from "node:test";
import assert from "node:assert/strict";
import { auditTopology } from "../src/network/audit.ts";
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
