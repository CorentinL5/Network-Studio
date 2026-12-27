import { test } from "node:test";
import assert from "node:assert/strict";
import { PDFDocument } from "pdf-lib";
import { buildTemplate, defaultsFor } from "../src/network/templates.ts";
import { exportProject, importProject, readTopology, snapshotTopology } from "../src/network/projects.ts";
import { buildDiagram, diagramPaths, diagramSvg } from "../src/network/diagrams.ts";
import { diagramPdf } from "../src/network/diagramPdf.ts";
import { groupPhysicalCables } from "../src/network/cableGroups.ts";
import { planCableRoutes, type CableRouteRequest } from "../src/network/cableRoutePlanner.ts";
import { magnetizeCanvasNode, removeCanvasSelection } from "../src/network/canvasOperations.ts";

const design=()=>({id:"test-812",name:"Test <&>",topology:buildTemplate(defaultsFor("office"))});

test("manual waypoints survive import and export, prune with the cable, and reject invalid coordinates",()=>{
  const project=design(),edge=project.topology.edges[0];
  const points=[{x:220,y:340},{x:500,y:340}];
  project.topology.cableRoutes=[{edgeId:edge.id,points}];
  const imported=importProject(exportProject(project));
  assert.deepEqual(imported.topology.cableRoutes,project.topology.cableRoutes);
  assert.equal(groupPhysicalCables(imported.topology).find(group=>group.members.some(member=>member.id===edge.id))?.members.length,1);
  assert.equal(removeCanvasSelection(imported.topology,[edge.source]).cableRoutes?.length,0);
  assert.equal(snapshotTopology({...imported.topology,edges:imported.topology.edges.filter(item=>item.id!==edge.id)}).cableRoutes,undefined);
  assert.throws(()=>readTopology({...project.topology,cableRoutes:[{edgeId:edge.id,points:[{x:1e10,y:2}]}]}));
  assert.throws(()=>readTopology({...project.topology,cableRoutes:[{edgeId:"missing",points}]}));
  assert.throws(()=>readTopology({...project.topology,cableRoutes:[{edgeId:edge.id,points},{edgeId:edge.id,points}]}));
});

test("collective routing keeps the chosen manual corridor anchored to both sockets",()=>{
  const a={id:"a",x:0,y:0,width:150,height:90},b={id:"b",x:400,y:0,width:150,height:90};
  const request:CableRouteRequest={id:"wire",source:"a",target:"b",a,b,start:{x:50,y:80},end:{x:450,y:80},
    sourceSide:"bottom",targetSide:"bottom",offset:18,branches:[],logical:false,priority:1,manual:[{x:180,y:220},{x:320,y:220}]};
  const points=planCableRoutes([request],[a,b]).get("wire")!.points;
  assert.deepEqual(points[0],request.start);
  assert.deepEqual(points.at(-1),request.end);
  assert.ok(points.some(point=>point.y===220));
  assert.ok(points.slice(1).every((point,i)=>point.x===points[i].x||point.y===points[i].y));
});

test("multisite export aggregates cross-site links and keeps VPN transport distinct",async()=>{
  const project=design(),topology=project.topology;
  const a=topology.nodes[0],b=topology.nodes[1];
  topology.sites=[{id:"a",name:"HQ <&>",network:"10.1.0.0",prefix:16},{id:"b",name:"Branch",network:"10.2.0.0",prefix:16}];
  topology.nodes.forEach(node=>node.data.siteId=node.id===b.id?"b":"a");
  topology.siteLinks=[{id:"vpn",source:a.id,target:b.id,transport:"vpn"}];
  const diagram=buildDiagram(project,"multisite");
  assert.equal(diagram.nodes.length,2);
  assert.equal(diagram.nodes.reduce((sum,node)=>sum+(node.deviceCount??0),0),topology.nodes.length);
  assert.ok(diagram.links.some(link=>link.transport==="vpn"));
  const count=topology.edges.filter(edge=>edge.source===b.id||edge.target===b.id).length;
  assert.equal(diagram.links.find(link=>link.transport==="physical")?.members?.length,count);
  assert.ok(diagramPaths(diagram).every(route=>route.points.length>=2));
  assert.match(diagramSvg(diagram),/HQ &lt;&amp;&gt;/);
  assert.ok((await PDFDocument.load(await diagramPdf(diagram))).getPageCount()>=2);
});

test("magnetic alignment snaps nearby equipment without moving overlapping objects",()=>{
  const topology=design().topology;
  const a={...topology.nodes[0],position:{x:0,y:0}};
  const b={...topology.nodes[1],position:{x:400,y:7}};
  assert.equal(magnetizeCanvasNode(b,[a,b]).position.y,0);
  const c={...b,position:{x:10,y:7}};
  assert.deepEqual(magnetizeCanvasNode(c,[a,c]),c);
});
