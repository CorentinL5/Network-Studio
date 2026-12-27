import { test } from "node:test";
import assert from "node:assert/strict";
import { vendors } from "../src/vendors/index.ts";
import { buildDiagram, diagramPaths, diagramSvg } from "../src/network/diagrams.ts";
import type { NetworkNode, Project } from "../src/network/projects.ts";
import type { DeviceKind } from "../src/network/model.ts";
import { buildTemplate, defaultsFor } from "../src/network/templates.ts";
import { generateConfigurations } from "../src/network/configurations.ts";
import { createDeploymentDossier } from "../src/network/deploymentDossier.ts";
import { strFromU8, unzipSync } from "fflate";
import { PDFDocument } from "pdf-lib";
import { diagramPdf } from "../src/network/diagramPdf.ts";

function node(id:string,kind:DeviceKind,siteId:string):NetworkNode {
  return {id,type:"device",position:{x:0,y:0},data:{...(kind==="firewall"?vendors.fortinet:vendors.cisco).createDevice(kind,id),siteId}};
}
function connect(id:string,a:NetworkNode,b:NetworkNode) {
  return {id,source:a.id,target:b.id,sourceHandle:a.data.ports[0].name,targetHandle:b.data.ports[0].name};
}

test("routing follows the edge-to-client chain and exposes actual interface details",async()=>{
  const router=node("R1","router","a"),fw=node("FW1","firewall","a"),
    sw=node("SW1","switch","a"),pc=node("PC1","pc","a");
  Object.assign(router.data.ports[0],{mode:"routed",address:"172.27.90.1",prefix:30});
  Object.assign(fw.data.ports[0],{mode:"routed",address:"172.27.90.2",prefix:30});
  Object.assign(pc.data.ports[0],{mode:"access",vlan:70,address:"172.27.70.10",prefix:24,gateway:"172.27.70.20"});
  const project:Project={id:"p",name:"Agence",topology:{
    nodes:[pc,sw,fw,router],edges:[connect("a",router,fw),{...connect("b",fw,sw),sourceHandle:fw.data.ports[1].name},{...connect("c",sw,pc),sourceHandle:sw.data.ports[1].name}],
    sites:[{id:"a",name:"Agence 8",network:"172.27.0.0",prefix:16}]
  }};
  const diagram=buildDiagram(project,"routing");
  assert.equal(diagram.view,"routing");
  const y=(id:string)=>diagram.nodes.find(n=>n.id===id)!.y;
  assert.ok(y("R1")<y("FW1")&&y("FW1")<y("SW1")&&y("SW1")<y("PC1"));
  const link=diagram.links.find(link=>link.target.id==="PC1")!;
  assert.ok(link.targetLabel?.includes("GW 172.27.70.20"));
  assert.match(link.detail,/172\.27\.70\.10\/24/);
  const paths=diagramPaths(diagram);
  assert.equal(paths.length,3);
  assert.ok(paths.some(path=>path.annotations?.some(note=>note.lines.includes("172.27.90.1/30"))));
  assert.ok(paths.every(path=>path.points.length>=2));
  assert.match(diagramSvg(diagram,"fr"),/GW 172\.27\.70\.20/);
  const narrow=buildDiagram(project,"routing","a",1);
  assert.ok(narrow.width<500);
  assert.ok(diagramPaths(narrow).some(path=>path.annotations?.length));
  const portrait=await PDFDocument.load(await diagramPdf(narrow,"A4","fr","auto"));
  assert.ok(portrait.getPage(0).getHeight()>portrait.getPage(0).getWidth());
});

test("three agency deployment dossier includes L3 and WAN documents bound to generated configurations",async()=>{
  const project:Project={id:"agencies",name:"Réseau des agences",topology:buildTemplate({...defaultsFor("multisite"),siteCount:3,siteNames:["Siège","Agence Nord","Agence Sud"],guest:true,windows:true,dmz:true})};
  const configurations=generateConfigurations(project.topology);
  assert.equal(configurations.length,project.topology.nodes.length);
  assert.ok(configurations.some(config=>config.filename.endsWith(".conf")));
  assert.ok(configurations.some(config=>config.filename.endsWith(".ps1")));
  const files=unzipSync(await createDeploymentDossier(configurations,project));
  assert.match(strFromU8(files["SCHEMA-L3.svg"]),/GigabitEthernet|port1/);
  assert.match(strFromU8(files["SCHEMA-L3.svg"]),/Registre des réseaux/);
  assert.match(strFromU8(files["SCHEMA-L3.svg"]),/DMZ/);
  const wan=strFromU8(files["SCHEMA-MULTISITE.svg"]);
  assert.match(wan,/Agence Nord/);
  assert.match(wan,/Agence Sud/);
  assert.match(wan,/VPN/);
  for(const name of ["SCHEMA-L3.pdf","SCHEMA-MULTISITE.pdf"]){
    assert.ok((await PDFDocument.load(files[name])).getPageCount()>=(name==="SCHEMA-L3.pdf"?8:2));
    const manifest=JSON.parse(strFromU8(files["MANIFESTE.json"]));
    assert.ok(manifest.files.some((entry:{name:string})=>entry.name===name));
  }
});

test("multisite places a real hub above branches and keeps transport IDs",()=>{
  const hub=node("H","firewall","h"),a=node("A","firewall","a"),b=node("B","firewall","b");
  const project:Project={id:"p",name:"Agences",topology:{
    nodes:[a,b,hub],edges:[],
    sites:[{id:"a",name:"A",network:"10.1.0.0",prefix:16},{id:"b",name:"B",network:"10.2.0.0",prefix:16},{id:"h",name:"HQ",network:"10.3.0.0",prefix:16}],
    siteLinks:[{id:"vpn-a",source:"H",target:"A",transport:"vpn"},{id:"vpn-b",source:"H",target:"B",transport:"vpn"}]
  }};
  const diagram=buildDiagram(project,"multisite");
  const y=(id:string)=>diagram.nodes.find(n=>n.id===id)!.y;
  assert.ok(y("h")<y("a")&&y("h")<y("b"));
  assert.deepEqual(diagram.links.flatMap(link=>link.members??[]).sort(),["vpn-a","vpn-b"]);
  assert.equal(diagramPaths(diagram).length,2);
  const branch=buildDiagram(project,"routing","a",1);
  assert.equal(branch.nodes.filter(node=>!node.boundary).length,1);
  assert.equal(branch.nodes.find(node=>node.boundary)?.remoteSiteId,"h");
  assert.equal(branch.links[0].members?.[0],"vpn-a");
  assert.match(diagramSvg(branch),/HQ/);
  const withWire=buildDiagram({...project,topology:{...project.topology,edges:[connect("carrier",hub,a)]}},"routing","a",1);
  assert.equal(withWire.nodes.filter(node=>node.boundary).length,1);
  const carrier=withWire.links.find(link=>link.members?.includes("carrier"))!;
  assert.equal(carrier.logical,false);
  assert.ok(carrier.sourceLabel?.includes(hub.data.ports[0].name));
  assert.equal(withWire.links.length,2);
  const unrelated=buildDiagram({...project,topology:{...project.topology,siteLinks:[]}},"routing","a");
  assert.ok(unrelated.nodes.every(node=>!node.boundary));
});
