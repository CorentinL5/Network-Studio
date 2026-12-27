import { test } from "node:test";
import assert from "node:assert/strict";
import { PDFDocument } from "pdf-lib";
import { buildTemplate, defaultsFor } from "../src/network/templates.ts";
import { exportProject, importProject, readTopology, snapshotTopology, type Project } from "../src/network/projects.ts";
import { buildDiagram } from "../src/network/diagrams.ts";
import { canvasAlignment } from "../src/network/canvasOperations.ts";
import { manualPortCable, manualRouteConflict } from "../src/network/portCableRoute.ts";
import { buildCanvasPrint, canvasPrintSvg } from "../src/network/canvasPrint.ts";
import { canvasPrintPdf } from "../src/network/diagramPdf.ts";
import type { CableLabelEntry } from "../src/network/cableLabelLayout.ts";

const design=():Project=>({id:"test-814",name:"Test <&>",topology:buildTemplate(defaultsFor("office"))});

test("saved architecture coordinates are scoped, validated and independent of physical placement",()=>{
  const project=design(),node=project.topology.nodes[0],site=project.topology.sites![0];
  const physical={...node.position};
  project.topology.diagramPositions=[{view:"routing",id:node.id,x:340,y:450},{view:"multisite",id:site.id,x:400,y:220}];
  const roundtrip=importProject(exportProject(project));
  assert.deepEqual(roundtrip.topology.diagramPositions,project.topology.diagramPositions);
  assert.equal(buildDiagram(roundtrip,"routing").nodes.find(item=>item.id===node.id)?.y,450);
  assert.notEqual(buildDiagram(roundtrip,"routing",site.id).nodes.find(item=>item.id===node.id)?.y,450);
  assert.equal(buildDiagram(roundtrip,"multisite").nodes.find(item=>item.id===site.id)?.x,400);
  assert.deepEqual(roundtrip.topology.nodes[0].position,physical);
  assert.throws(()=>readTopology({...project.topology,diagramPositions:[{view:"routing",id:node.id,x:-1,y:450}]}));
  assert.throws(()=>readTopology({...project.topology,diagramPositions:[project.topology.diagramPositions![0],project.topology.diagramPositions![0]]}));
  assert.equal(snapshotTopology({...roundtrip.topology,nodes:roundtrip.topology.nodes.slice(1)}).diagramPositions?.length,1);
});

test("drag alignment reports the guide used for the final snap",()=>{
  const {nodes}=design().topology;
  const a={...nodes[0],position:{x:0,y:0}},b={...nodes[1],position:{x:400,y:7}};
  const aligned=canvasAlignment(b,[a,b]);
  assert.equal(aligned.node.position.y,0);
  assert.ok(aligned.guides.some(guide=>guide.axis==="y"&&guide.coordinate===0));
  const overlapping={...b,position:{x:10,y:7}};
  assert.deepEqual(canvasAlignment(overlapping,[a,overlapping]),{node:overlapping,guides:[]});
});

test("manual routing keeps a locked waypoint and avoids a nearby chassis",()=>{
  const a={x:0,y:0,width:150,height:90},b={x:600,y:0,width:150,height:90};
  const obstacle={x:220,y:94,width:150,height:70},waypoint={x:500,y:160};
  const start={x:40,y:80},end={x:650,y:80};
  const points=manualPortCable(start,end,a,b,"bottom","bottom",[waypoint],[obstacle]);
  assert.deepEqual(points[0],start);
  assert.deepEqual(points.at(-1),end);
  assert.ok(points.some(point=>point.x===waypoint.x&&point.y===waypoint.y));
  assert.ok(points.slice(1).every((point,i)=>point.x===points[i].x||point.y===points[i].y));
  assert.equal(manualRouteConflict(points,a,b,[obstacle]),false);
});

test("canvas export preserves manual cable geometry and refuses an incomplete physical plan",async()=>{
  const project=design(),edge=project.topology.edges[0];
  const nodes=project.topology.nodes.filter(node=>[edge.source,edge.target].includes(node.id));
  project.topology={...project.topology,nodes,edges:[edge],siteLinks:[]};
  const devices=nodes.map((node,i)=>({id:node.id,hostname:node.data.hostname,model:"Test",kind:node.data.kind,x:i*300,y:0,width:140,height:100,sockets:[]}));
  const route:CableLabelEntry["route"]=[[{x:50,y:90},{x:50,y:250}],[{x:50,y:250},{x:350,y:250}],[{x:350,y:250},{x:350,y:90}]];
  const entry:CableLabelEntry={id:edge.id,members:[edge.id],route,segments:route,preferred:{x:200,y:250},text:"VLAN 1",priority:1,fontSize:12,color:"hsl(137.5 58% 45%)"};
  assert.equal(buildCanvasPrint(project,devices,[]),undefined);
  const plan=buildCanvasPrint(project,devices,[entry],"fr")!;
  assert.equal(plan.devices[1].x-plan.devices[0].x,300);
  assert.equal(plan.cables[0].segments[1][0].y-plan.devices[0].y,250);
  const svg=canvasPrintSvg(plan);
  assert.match(svg,/Test &lt;&amp;&gt;/);
  assert.match(svg,/Plan physique/);
  assert.match(svg,/M 90 326 L 390 326/);
  assert.equal((await PDFDocument.load(await canvasPrintPdf(plan))).getPageCount(),1);
});
