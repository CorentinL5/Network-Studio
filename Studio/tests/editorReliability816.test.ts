import { test } from "node:test";
import assert from "node:assert/strict";
import { PDFDocument } from "pdf-lib";
import { vendors } from "../src/vendors/index.ts";
import { generateConfigurations, prepareDeployment } from "../src/network/configurations.ts";
import { planCableRoutes, type CableRouteRequest } from "../src/network/cableRoutePlanner.ts";
import { groupPhysicalCables } from "../src/network/cableGroups.ts";
import { buildCanvasPrint, canvasPrintSvg, canvasPrintSitePlans } from "../src/network/canvasPrint.ts";
import { canvasPrintPdf } from "../src/network/diagramPdf.ts";
import type { CableLabelEntry } from "../src/network/cableLabelLayout.ts";
import type { NetworkNode, Project, Topology } from "../src/network/projects.ts";

const node = (id: string, siteId = "a", index = 0): NetworkNode => ({id, type:"device", position:{x:index*320,y:0}, data:{...vendors.cisco.createDevice("switch",id),siteId}});
const edge = (id:string,a:NetworkNode,b:NetworkNode,port=0) => ({id,source:a.id,target:b.id,sourceHandle:a.data.ports[port].name,targetHandle:b.data.ports[port].name});

test("preparation blocks self gateways, reused physical ports and non-portable filenames",()=>{
  const pc={id:"pc",type:"device" as const,position:{x:0,y:0},data:vendors.cisco.createDevice("pc","PC1")};
  Object.assign(pc.data.ports[0],{address:"10.0.0.2",prefix:24,gateway:"10.0.0.2",dhcp:false});
  const a=node("SW-A"),b=node("SW-B");
  const topology:Topology={nodes:[pc,a,b],edges:[edge("e1",pc,a),edge("e2",pc,b)]};
  const findings=prepareDeployment(topology).findings;
  assert.ok(findings.some(item=>item.severity==="error"&&item.message.includes("propre adresse")));
  assert.ok(findings.some(item=>item.severity==="error"&&item.message.includes("plusieurs câbles")));
  assert.throws(()=>generateConfigurations(topology),/plusieurs câbles/);
  pc.data.hostname="COM1";
  pc.data.ports[0].gateway="10.0.0.1";
  assert.throws(()=>generateConfigurations({nodes:[pc],edges:[]}),/Nom de fichier invalide/);
});

test("an impossible cable remains anchored and becomes valid when its obstruction moves",()=>{
  const a={id:"a",x:0,y:0,width:150,height:90},b={id:"b",x:500,y:0,width:150,height:90};
  const covering={id:"cover",x:10,y:65,width:130,height:90};
  const request:CableRouteRequest={id:"wire",source:a.id,target:b.id,a,b,start:{x:45,y:80},end:{x:550,y:80},sourceSide:"bottom",targetSide:"bottom",offset:18,branches:[],logical:false,priority:1};
  const blocked=planCableRoutes([request],[a,b,covering]).get(request.id)!;
  assert.equal(blocked.conflict,true);
  assert.deepEqual(blocked.points[0],request.start);
  assert.deepEqual(blocked.points.at(-1),request.end);
  assert.ok(blocked.points.slice(1).every((point,i)=>point.x===blocked.points[i].x||point.y===blocked.points[i].y));
  assert.equal(planCableRoutes([request],[a,b,{...covering,y:400}]).get(request.id)?.conflict,undefined);
});

test("bundle grouping is independent of the order of the stored cables",()=>{
  const a=node("SW1"),b=node("SW2");
  const topology:Topology={nodes:[a,b],edges:[edge("z",a,b,0),edge("a",a,b,1),edge("y",a,b,2)],cableRoutes:[{edgeId:"a",points:[{x:100,y:200}]}]};
  assert.deepEqual(groupPhysicalCables(topology),groupPhysicalCables({...topology,edges:[...topology.edges].reverse()}));
});

test("multisite physical print retains internal routes, highlights conflicts and adds site sheets",async()=>{
  const nodes=Array.from({length:10},(_,i)=>node("SW"+i,i<5?"a":"b",i));
  const edges=[edge("local",nodes[0],nodes[1]),edge("wan",nodes[4],nodes[5])];
  const project:Project={id:"print",name:"Agences",topology:{nodes,edges,sites:[{id:"a",name:"Agence A",network:"10.1.0.0",prefix:16},{id:"b",name:"Agence B",network:"10.2.0.0",prefix:16}]}};
  const devices=nodes.map(item=>({id:item.id,hostname:item.data.hostname,model:"Switch",kind:"switch",...item.position,width:150,height:100,sockets:[]}));
  const entries:CableLabelEntry[]=edges.map((link,index)=>{
    const a=devices.find(device=>device.id===link.source)!,b=devices.find(device=>device.id===link.target)!;
    const route:CableLabelEntry["route"]=[[{x:a.x+50,y:90},{x:a.x+50,y:200}],[{x:a.x+50,y:200},{x:b.x+50,y:200}],[{x:b.x+50,y:200},{x:b.x+50,y:90}]];
    return {id:link.id,members:[link.id],text:"VLAN 1",color:"#6eace9",priority:1,fontSize:12,preferred:{x:(a.x+b.x)/2+50,y:200},route,segments:route,conflict:index===1};
  });
  const plan=buildCanvasPrint(project,devices,entries,"fr")!;
  assert.equal(plan.cables[1].conflict,true);
  assert.match(canvasPrintSvg(plan),/Trajet à corriger/);
  const sheets=canvasPrintSitePlans(plan);
  assert.equal(sheets.length,2);
  assert.equal(sheets[0].devices.length,5);
  assert.equal(sheets[0].cables[0].id,"local");
  assert.equal(sheets[1].cables.length,0);
  assert.equal(sheets[0].cables[0].segments[1][1].y-sheets[0].devices[0].y,200);
  const pdf=await PDFDocument.load(await canvasPrintPdf(plan));
  assert.equal(pdf.getPageCount(),4);
});
