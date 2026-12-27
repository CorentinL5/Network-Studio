import { test } from "node:test";
import assert from "node:assert/strict";
import { buildDiagram, diagramZoneLine } from "../src/network/diagrams.ts";
import type { NetworkNode, Project } from "../src/network/projects.ts";
import { vendors } from "../src/vendors/index.ts";

function router(id:string,siteId:string):NetworkNode {
  return {id,type:"device",position:{x:0,y:0},data:{...vendors.cisco.createDevice("router",id),siteId}};
}

test("logical inventory scopes VLANs by site and uses only declared addresses",()=>{
  const a=router("R1","a"),b=router("R2","b");
  a.data.vlans=[{id:10,name:"Users"},{id:250,name:"DMZ"},{id:70,name:"Management"},{id:99,name:"Unused"}];
  b.data.vlans=[{id:10,name:"Users"}];
  Object.assign(a.data.ports[0],{enabled:true,mode:"routed",address:"",subinterfaces:[
    {vlan:10,address:"10.1.10.1",prefix:24,enabled:true},
    {vlan:250,address:"10.1.250.1",prefix:24,enabled:true},
    {vlan:88,address:"10.1.88.1",prefix:24,enabled:false},
  ]});
  Object.assign(b.data.ports[0],{enabled:true,mode:"routed",address:"",subinterfaces:[
    {vlan:10,address:"10.2.10.1",prefix:24,enabled:true},
  ]});
  a.data.management={address:"10.1.70.2",prefix:24,gateway:"10.1.70.1"};
  const project:Project={id:"p",name:"Network",topology:{nodes:[a,b],edges:[],sites:[
    {id:"a",name:"A",network:"10.1.0.0",prefix:16},
    {id:"b",name:"B",network:"10.2.0.0",prefix:16},
  ]}};
  const all=buildDiagram(project,"multisite").networks!;
  assert.deepEqual(all.find(n=>n.siteId==="a"&&n.label==="VLAN 10 · Users")?.cidrs,["10.1.10.0/24"]);
  assert.deepEqual(all.find(n=>n.siteId==="b"&&n.label==="VLAN 10 · Users")?.cidrs,["10.2.10.0/24"]);
  assert.equal(all.find(n=>n.label==="VLAN 250 · DMZ")?.kind,"dmz");
  assert.equal(all.find(n=>n.label==="VLAN 70 · Management")?.kind,"management");
  assert.equal(all.find(n=>n.label==="VLAN 99 · Unused")?.cidrs,undefined);
  assert.ok(!all.some(n=>n.label==="VLAN 88"));
  const local=buildDiagram(project,"routing","a").networks!;
  assert.ok(local.every(n=>n.siteId==="a"));
  assert.equal(diagramZoneLine(buildDiagram(project,"routing","a").nodes[0]).kind,"dmz");
});

test("direct switch access connections associate the peer subnet without traversing trunks",()=>{
  const sw:NetworkNode={id:"SW",type:"device",position:{x:0,y:0},data:{...vendors.cisco.createDevice("switch","SW"),siteId:"a"}};
  const fw=router("FW","a");
  Object.assign(sw.data.ports[0],{enabled:true,mode:"access",vlan:70,address:""});
  Object.assign(fw.data.ports[0],{enabled:true,mode:"routed",address:"172.27.70.20",prefix:24});
  const project:Project={id:"p",name:"Agency",topology:{
    nodes:[sw,fw],sites:[{id:"a",name:"A",network:"172.27.0.0",prefix:16}],
    edges:[{id:"c",source:"SW",target:"FW",sourceHandle:sw.data.ports[0].name,targetHandle:fw.data.ports[0].name}],
  }};
  assert.deepEqual(buildDiagram(project,"routing").networks?.find(n=>n.label==="VLAN 70")?.cidrs,["172.27.70.0/24"]);
  sw.data.ports[0].mode="trunk";
  assert.ok(!buildDiagram(project,"routing").networks?.some(n=>n.cidrs?.includes("172.27.70.0/24")));
});
