import { test } from "node:test";
import assert from "node:assert/strict";
import { fortigateAdapter } from "../src/vendors/fortigate.ts";
import { ciscoAdapter } from "../src/vendors/cisco.ts";
import { simulateFlow, simulatePing } from "../src/network/simulation.ts";
import { prepareDeployment } from "../src/network/configurations.ts";
import { buildAgencyDesign, buildAgencyVdomDesign } from "../src/network/agencyDesign.ts";
import { runFlowTests } from "../src/network/acceptanceTests.ts";
import { buildDiagram } from "../src/network/diagrams.ts";
import { inventoryFiles } from "../src/network/inventoryExport.ts";
import type { Topology } from "../src/network/projects.ts";

function vdomTopology() {
  const firewall = fortigateAdapter.createDevice("firewall", "FG1");
  Object.assign(firewall.ports[0],{address:"10.1.0.1",prefix:24,enabled:true});
  Object.assign(firewall.ports[1],{address:"10.2.0.1",prefix:24,enabled:true});
  const policy=(from:string,to:string)=>({name:"AllowHTTPS",from,to,source:"all",destination:"all",services:["HTTPS"],action:"accept" as const,nat:false});
  firewall.vdoms=[
    {name:"root",interfaces:["port1","port3","port4"],routes:[{network:"10.2.0.0",prefix:24,nextHop:"172.16.0.2"}],firewall:{objects:[],policies:[policy("port1","vlink0")],vips:[],vpn:[],relays:[]}},
    {name:"app",interfaces:["port2"],routes:[{network:"10.1.0.0",prefix:24,nextHop:"172.16.0.1"}],firewall:{objects:[],policies:[policy("vlink1","port2")],vips:[],vpn:[],relays:[]}},
  ];
  firewall.vdomLinks=[{name:"vlink",a:{vdom:"root",address:"172.16.0.1",prefix:30},b:{vdom:"app",address:"172.16.0.2",prefix:30}}];
  const a=ciscoAdapter.createDevice("pc","PC1"), b=ciscoAdapter.createDevice("pc","PC2");
  Object.assign(a.ports[0],{enabled:true,address:"10.1.0.2",prefix:24,gateway:"10.1.0.1"});
  Object.assign(b.ports[0],{enabled:true,address:"10.2.0.2",prefix:24,gateway:"10.2.0.1"});
  const topology:Topology={nodes:[{id:"a",type:"device",position:{x:0,y:0},data:a},{id:"fw",type:"device",position:{x:300,y:0},data:firewall},{id:"b",type:"device",position:{x:600,y:0},data:b}],edges:[{id:"a-fw",source:"a",target:"fw",sourceHandle:a.ports[0].name,targetHandle:"port1"},{id:"fw-b",source:"fw",target:"b",sourceHandle:"port2",targetHandle:b.ports[0].name}]};
  return topology;
}

test("VDOM logical path needs an inter-domain link, routes and both domain policies",()=>{
  const topology=vdomTopology();
  const diagram=buildDiagram({id:"test",name:"VDOM",topology},"routing");
  assert.deepEqual(diagram.nodes.find(node=>node.id==="fw")?.vdomNames,["root","app"]);
  assert.ok(diagram.networks?.some(item=>item.kind==="vdom-link"&&item.label.includes("vlink0")&&item.label.includes("vlink1")));
  assert.match(inventoryFiles(topology)["vdom-links.csv"],/172\.16\.0\.1\/30/);
  const probe={protocol:"tcp" as const,sourcePort:49152,destinationPort:443};
  const result=simulateFlow(topology,"a","b",probe);
  assert.equal(result.status,"reachable",result.message);
  assert.deepEqual(result.path,["a","fw","b"]);
  assert.equal(simulatePing(topology,"a","b").status,"blocked");
  topology.nodes[1].data.vdoms![1].firewall!.policies=[];
  assert.equal(simulateFlow(topology,"a","b",probe).status,"blocked");
  topology.nodes[1].data.vdoms![1].interfaces.push("port1");
  assert.equal(simulateFlow(topology,"a","b",probe).status,"unknown");
});

test("FortiGate does not simulate static fallback while the preferred interface carrier is still active",()=>{
  const topology=buildAgencyDesign("10.50.0.0");
  const firewall=topology.nodes.find(node=>node.id==="FW1")!.data;
  const router=topology.nodes.find(node=>node.id==="R1")!.data;
  firewall.ports[0].prefix=29;
  router.ports[1].prefix=29;
  firewall.routes=[{network:"10.51.0.0",prefix:16,nextHop:"10.50.254.3",distance:1},{network:"10.51.0.0",prefix:16,nextHop:"10.50.254.1",distance:200}];
  assert.equal(simulatePing(topology,"PC1","PC2").status,"unknown");
  firewall.routes[0].nextHop=firewall.ports[0].address;
  assert.throws(()=>fortigateAdapter.generate(firewall),/adresse locale/);
  firewall.routes.shift();
  firewall.firewall!.objects.push({name:"all",address:"0.0.0.0",prefix:0});
  assert.throws(()=>fortigateAdapter.generate(firewall),/réservé/);
});

test("four agencies use common WAN and pass connectivity, isolation and WAN outage tests",()=>{
  const topology=buildAgencyDesign("10.50.0.0",4,true);
  assert.equal(topology.nodes.length,37);
  assert.equal(topology.edges.length,36);
  assert.equal(prepareDeployment(topology).findings.filter(finding=>finding.severity==="error").length,0);
  const outcomes=runFlowTests(topology);
  assert.equal(outcomes.length,12);
  assert.ok(outcomes.every(item=>item.outcome==="pass"));
});

test("VDOM agency template produces scoped configs, eight domains and all twelve acceptance results",()=>{
  const topology=buildAgencyVdomDesign("10.50.0.0",4);
  const preparation=prepareDeployment(topology);
  assert.equal(preparation.findings.filter(finding=>finding.severity==="error").length,0);
  assert.equal(preparation.devices.filter(device=>device.configuration).length,37);
  assert.equal(topology.nodes.flatMap(node=>node.data.vdoms??[]).length,8);
  assert.equal(topology.nodes.flatMap(node=>node.data.vdomLinks??[]).length,4);
  const results=runFlowTests(topology);
  assert.equal(results.length,12);
  assert.ok(results.every(item=>item.outcome==="pass"));
});
