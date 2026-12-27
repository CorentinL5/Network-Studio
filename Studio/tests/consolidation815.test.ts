import { test } from "node:test";
import assert from "node:assert/strict";
import { vendors } from "../src/vendors/index.ts";
import { buildCanvasPrint, canvasPrintSvg } from "../src/network/canvasPrint.ts";
import { exportProject, importProject, loadProjectStore, serializeProjectStore, createProjectStore, readTopology, type Project } from "../src/network/projects.ts";
import type { CableLabelEntry } from "../src/network/cableLabelLayout.ts";

function largeProject():Project {
  const sites=Array.from({length:5},(_,i)=>({id:"site"+i,name:"Agence "+(i+1),network:"10."+i+".0.0",prefix:16}));
  const nodes=Array.from({length:500},(_,i)=>({
    id:"sw"+i,type:"device" as const,position:{x:Math.floor(i/100)*8500+(i%10)*800,y:Math.floor((i%100)/10)*360},
    data:{...vendors.cisco.createDevice("switch","SW"+i,"c9200l-24t-4g"),siteId:sites[Math.floor(i/100)].id},
  }));
  const edges=nodes.flatMap((source,index)=>[1,10,50].map((distance,port)=>{
    const target=nodes[Math.floor(index/100)*100+(index%100+distance)%100];
    return {id:source.id+"-"+port,source:source.id,target:target.id,sourceHandle:source.data.ports[port].name,targetHandle:target.data.ports[port+3].name};
  }));
  return {id:"stress-815",name:"500 switches / 1500 links",topology:{nodes,edges,sites}};
}

test("500 switches with 28 ports and 1500 connections survive project and local store round trips",()=>{
  const project=largeProject();
  const imported=importProject(exportProject(project));
  assert.equal(imported.topology.nodes.length,500);
  assert.equal(imported.topology.edges.length,1500);
  assert.equal(imported.topology.nodes[0].data.ports.length,28);
  assert.equal(imported.topology.sites?.length,5);
  const store=createProjectStore(imported.topology);
  const text=serializeProjectStore(store);
  const restored=loadProjectStore(text,null,{nodes:[],edges:[]});
  assert.equal(restored.projects[0].topology.nodes.length,500);
  assert.equal(restored.projects[0].topology.edges.length,1500);
});

test("project imports reject extreme geometry and prototype pollution",()=>{
  const project=largeProject();
  project.topology.nodes=project.topology.nodes.slice(0,1);
  project.topology.edges=[];
  project.topology.nodes[0].position.x=1e100;
  assert.throws(()=>readTopology(project.topology));
  assert.throws(()=>importProject('{"__proto__":{"polluted":true},"nodes":[],"edges":[]}'));
  assert.equal(({} as Record<string,unknown>).polluted,undefined);
});

test("print labels and colors retain the cable identity at overview or while selected",()=>{
  const project=largeProject(),edge=project.topology.edges[0];
  const nodes=project.topology.nodes.filter(node=>[edge.source,edge.target].includes(node.id));
  project.topology={...project.topology,nodes,edges:[edge],siteLinks:[{id:"vpn",source:edge.source,target:edge.target,transport:"vpn"}]};
  const devices=nodes.map((node,index)=>({id:node.id,hostname:node.data.hostname,model:"Switch",kind:"switch",x:index*300,y:0,width:130,height:100,sockets:[]}));
  const route:CableLabelEntry["route"]=[[{x:70,y:100},{x:70,y:240}],[{x:70,y:240},{x:370,y:240}],[{x:370,y:240},{x:370,y:100}]];
  const entry:CableLabelEntry={id:edge.id,members:[edge.id],route,segments:route,preferred:{x:220,y:240},text:"",printText:"VLAN 10",priority:1,fontSize:12,color:"#e8b56e",printColor:"#6eace9"};
  assert.equal(buildCanvasPrint(project,devices,[entry]),undefined);
  const vpn={...entry,id:"logical-vpn",logical:true,members:[],printText:"VPN",printColor:"#977bbd"};
  const plan=buildCanvasPrint(project,devices,[entry,vpn])!;
  assert.equal(plan.cables[0].color,"#6eace9");
  assert.match(canvasPrintSvg(plan),/VLAN 10|VPN/);
  assert.equal(plan.cables.length,2);
});
