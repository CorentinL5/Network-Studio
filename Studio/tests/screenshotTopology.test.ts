import { test } from "node:test";
import assert from "node:assert/strict";
import { deflateSync, strToU8 } from "fflate";
import { recognizeScreenshot, buildScreenshotTopology, type OcrLine } from "../src/network/screenshotTopology.ts";
import { drawioCellsToDraft, embeddedDrawioXml, decodeDrawioPage, type DrawioCell } from "../src/network/drawioScreenshot.ts";

function image() {
  const width = 300, height = 180;
  const data = new Uint8ClampedArray(width * height * 4).fill(255);
  return { width, height, data };
}
function line(text: string, x: number, y: number, confidence = 95): OcrLine {
  return { text, x0: x - 5, y0: y - 5, x1: x + 5, y1: y + 5, confidence };
}
function horizontal(img: ReturnType<typeof image>, y: number, start: number, end: number) {
  for (let x = start; x <= end; x++) {
    const i = (y * img.width + x) * 4;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = 0;
  }
}
test("recognizes labeled devices without treating model names or IP addresses as devices", () => {
  const draft = recognizeScreenshot([
    line("Router0", 40, 30), line("Cisco ISR4331", 40, 45),
    line("Switch0", 140, 30), line("PC0", 240, 30),
    line("FW1", 40, 110), line("AP1", 140, 110), line("DNS1", 240, 110),
    line("192.168.1.1", 130, 150), line("Router0", 50, 60), line("SW9", 70, 90, 12),
  ], image());
  assert.deepEqual(draft.devices.map(d => d.kind), ["router", "switch", "pc", "firewall", "ap", "server"]);
  assert.equal(draft.links.length, 0);
  assert.equal(draft.devices[0].confidence, 0.95);
});
test("links require a continuous visible stroke", () => {
  const img = image();
  horizontal(img, 50, 30, 170);
  const draft = recognizeScreenshot([line("R1", 30, 50), line("SW1", 170, 50)], img);
  assert.equal(draft.links.length, 1);
  assert.ok(draft.links[0].confidence >= 0.9);
  const blank = recognizeScreenshot([line("R1", 30, 50), line("SW1", 170, 50)], image());
  assert.equal(blank.links.length, 0);
  for (let x = 70; x < 110; x++) {
    const i = (50 * img.width + x) * 4;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = 255;
  }
  assert.equal(recognizeScreenshot([line("R1", 30, 50), line("SW1", 170, 50)], img).links.length, 0);
});
test("builds editable nodes with distinct names and valid unused ports", () => {
  const draft = recognizeScreenshot([line("R1", 30, 50), line("SW1", 170, 50)], image());
  draft.devices.push({ ...draft.devices[0], id: "third", x: 220, y: 120 });
  draft.links = [
    { source: "screenshot-0", target: "screenshot-1", confidence: 1 },
    { source: "screenshot-1", target: "screenshot-0", confidence: 1 },
    { source: "third", target: "screenshot-1", confidence: 1 },
    { source: "third", target: "missing", confidence: 1 },
    { source: "third", target: "third", confidence: 1 },
  ];
  const topology = buildScreenshotTopology(draft);
  assert.equal(topology.nodes.length, 3);
  assert.equal(topology.nodes[2].data.hostname, "R1-2");
  assert.equal(topology.edges.length, 2);
  assert.notEqual(topology.edges[0].targetHandle, topology.edges[1].targetHandle);
  assert.ok(topology.nodes.every(n => n.data.ports.every(p => !p.address)));
  assert.deepEqual(topology.nodes[0].position, { x: -60, y: 0 });
});
test("rejects malformed image and invalid boxes", () => {
  const img = image();
  assert.equal(recognizeScreenshot([line("R1", 30, 50)], { ...img, data: new Uint8ClampedArray(0) }).devices.length, 0);
  assert.equal(recognizeScreenshot([{ ...line("R1", 30, 50), x0: -1 }], img).devices.length, 0);
});
test("keeps separate generic diagram labels and ignores prose", () => {
  const draft = recognizeScreenshot([
    line("Router", 40, 30), line("Router", 180, 30),
    line("The router connects to the switch", 140, 110),
  ], image());
  assert.equal(draft.devices.length, 2);
  assert.deepEqual(buildScreenshotTopology(draft).nodes.map(n => n.data.hostname), ["Router", "Router-2"]);
});

test("connectors can begin at symbol boundaries and tolerate label offsets", () => {
  const img = image();
  horizontal(img, 50, 25, 115);
  horizontal(img, 50, 155, 255);
  const draft = recognizeScreenshot([line("R1", 10, 52), line("SW1", 135, 54), line("PC1", 275, 48)], img);
  assert.equal(draft.links.length, 2);
});

test("recognizes French typed labels and ignores a separate right-hand legend",()=>{
  const img={width:1000,height:800,data:new Uint8ClampedArray(1000*800*4).fill(255)};
  const lines:OcrLine[]=[
    {text:"Routeur : G2-RTR-",x0:200,y0:100,x1:320,y1:114,confidence:90},
    {text:"AG010-00-P-001",x0:205,y0:117,x1:320,y1:131,confidence:80},
    {text:"Routeur",x0:200,y0:100,x1:240,y1:114,confidence:95},
    {text:"Pare-feu : G2-FRW-AG010-00-P-001",x0:220,y0:300,x1:420,y1:315,confidence:95},
    {text:"Commutateur L2 :",x0:210,y0:500,x1:320,y1:515,confidence:90},
    {text:"G2-SWT-",x0:323,y0:500,x1:385,y1:515,confidence:80},
    {text:"AG011-00-P-201",x0:215,y0:517,x1:350,y1:531,confidence:85},
    line("Légende",920,25),line("Routeur",920,200),line("Pare-feu",920,400),
  ];
  assert.deepEqual(recognizeScreenshot(lines,img).devices.map(device=>device.name),["G2-RTR-AG010-00-P-001","G2-FRW-AG010-00-P-001","G2-SWT-AG011-00-P-201"]);
});

test("native draw.io frames, labels and explicit transit connectors are merged",()=>{
  const vertex=(id:string,text:string,style:string,x:number,y:number,width:number,height:number):DrawioCell=>({id,parent:"1",text,style,rect:{x,y,width,height}});
  const edge=(id:string,source:string,target:string):DrawioCell=>({id,parent:"1",text:"",style:"",source,target});
  const cells=[vertex("router","","",0,0,200,100),vertex("router-label","Routeur : G2-RTR-AG010","",80,100,120,20),vertex("router-icon","","shape=mxgraph.cisco.routers.router",170,40,60,55),
    vertex("firewall","","",0,220,200,100),vertex("firewall-label","Pare-feu : G2-FRW-AG010- 00-P-001","",80,320,120,20),vertex("firewall-icon","","shape=mxgraph.cisco.security.firewall",175,245,40,60),
    vertex("transit","172.29.55.0/30","",80,160,40,20),vertex("legend","Légende","",900,0,100,30),vertex("legend-icon","","shape=mxgraph.cisco.routers.router",880,70,40,40),edge("a","router","transit"),edge("b","transit","firewall")];
  const draft=drawioCellsToDraft(cells,1000,350);
  assert.deepEqual(draft.devices.map(device=>device.kind),["router","firewall"]);
  assert.equal(draft.devices[1].name,"G2-FRW-AG010-00-P-001");
  assert.equal(draft.links.length,1);
  assert.equal(buildScreenshotTopology(draft).edges.length,1);
});

test("extracts bounded mxfile text from PNG metadata",()=>{
  const xml='<mxfile><diagram><mxGraphModel/></diagram></mxfile>';
  const payload=new TextEncoder().encode("mxfile\0"+encodeURIComponent(xml));
  const bytes=new Uint8Array(8+12+payload.length);
  bytes.set([137,80,78,71,13,10,26,10]);new DataView(bytes.buffer).setUint32(8,payload.length);
  bytes.set(new TextEncoder().encode("tEXt"),12);bytes.set(payload,16);
  assert.equal(embeddedDrawioXml(bytes.buffer),xml);
  assert.equal(embeddedDrawioXml(bytes.slice(0,-1).buffer),undefined);
});


test("recovers native compressed Draw.io pages and rejects oversized or unsafe XML", () => {
  const encode = (xml: string) => Buffer.from(deflateSync(strToU8(encodeURIComponent(xml)))).toString("base64");
  const xml = '<mxGraphModel><root><mxCell id="0"/></root></mxGraphModel>';
  assert.equal(decodeDrawioPage(encode(xml)), xml);
  assert.equal(decodeDrawioPage("not base64!"), undefined);
  assert.equal(decodeDrawioPage(encode('<mxGraphModel><!ENTITY bad "x"></mxGraphModel>')), undefined);
  assert.equal(decodeDrawioPage(encode(`<mxGraphModel>${"a".repeat(2_000_001)}</mxGraphModel>`)), undefined);
});

test("imported hostnames are compatible with the configuration editor", () => {
  const draft = recognizeScreenshot([line("R1", 30, 50), line("SW1", 170, 50)], image());
  draft.devices[0].name = "8_AGENCE";
  draft.devices[1].name = "--- Switch 1 ---";
  const topology = buildScreenshotTopology(draft);
  assert.deepEqual(topology.nodes.map(node => node.data.hostname), ["Device-8-AGENCE", "Switch-1"]);
  assert.ok(topology.nodes.every(node => /^[a-zA-Z][a-zA-Z0-9-]{0,62}$/.test(node.data.hostname)));
});
