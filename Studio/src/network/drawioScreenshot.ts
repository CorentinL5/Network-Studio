import { Inflate } from "fflate";
import type { DeviceKind } from "./model.ts";
import { identifyDiagramDevice, type ScreenshotDraft, type ScreenshotDevice } from "./screenshotTopology.ts";

const maxMetadata=2_000_000;
export function embeddedDrawioXml(buffer:ArrayBuffer):string|undefined {
  const bytes=new Uint8Array(buffer),view=new DataView(buffer),decoder=new TextDecoder();
  if(bytes.length<8||view.getUint32(0)!==0x89504e47||view.getUint32(4)!==0x0d0a1a0a)return;
  for(let offset=8;offset+12<=bytes.length;){
    const length=view.getUint32(offset),end=offset+12+length;
    if(end>bytes.length)return;
    if(length<=maxMetadata&&decoder.decode(bytes.subarray(offset+4,offset+8))==="tEXt"){
      const chunk=bytes.subarray(offset+8,offset+8+length),separator=chunk.indexOf(0);
      if(separator===6&&decoder.decode(chunk.subarray(0,separator))==="mxfile"){
        try {
          const value=decoder.decode(chunk.subarray(separator+1));
          const xml=/^%3c/i.test(value)?decodeURIComponent(value):value;
          if(xml.length<=maxMetadata&&!/<!DOCTYPE|<!ENTITY/i.test(xml)&&/^\s*<mxfile\b/i.test(xml))return xml;
        } catch { return; }
      }
    }
    offset=end;
  }
}

type Rect={x:number;y:number;width:number;height:number};
export type DrawioCell={id:string;parent:string;text:string;style:string;rect?:Rect;source?:string;target?:string};
const center=(r:Rect)=>({x:r.x+r.width/2,y:r.y+r.height/2});
const contains=(r:Rect,p:{x:number;y:number})=>p.x>=r.x&&p.x<=r.x+r.width&&p.y>=r.y&&p.y<=r.y+r.height;
function shapeKind(style:string):DeviceKind|undefined {
  const shape=/(?:^|;)shape=([^;]+)/i.exec(style)?.[1]?.toLowerCase()??"";
  if(/firewall|fortigate/.test(shape))return "firewall";
  if(/router/.test(shape))return "router";
  if(/switch/.test(shape))return "switch";
  if(/access_point|wireless_ap/.test(shape))return "ap";
  if(/(?:^|[._])server(?:$|[._])/.test(shape))return "server";
  if(/(?:^|[._])(?:pc|desktop|workstation|laptop)(?:$|[._])/.test(shape))return "pc";
}
const fallbackVendor:Record<DeviceKind,string>={router:"cisco",switch:"cisco",firewall:"fortinet",pc:"cisco",ap:"unifi",server:"servers",nas:"servers"};

export function drawioCellsToDraft(cells:DrawioCell[],width:number,height:number):ScreenshotDraft {
  const draft:ScreenshotDraft={width,height,devices:[],links:[],source:"drawio"};
  const vertices=cells.filter((cell):cell is DrawioCell&{rect:Rect}=>Boolean(cell.rect));
  if(!vertices.length)return draft;
  const minX=Math.min(...vertices.map(cell=>cell.rect.x)),minY=Math.min(...vertices.map(cell=>cell.rect.y));
  const maxX=Math.max(...vertices.map(cell=>cell.rect.x+cell.rect.width)),maxY=Math.max(...vertices.map(cell=>cell.rect.y+cell.rect.height));
  const legend=vertices.find(cell=>/^(?:légende|legende|legend)$/i.test(cell.text)&&cell.rect.x>minX+(maxX-minX)*.65);
  const main=legend?vertices.filter(cell=>center(cell.rect).x<legend.rect.x-(maxX-minX)*.07||cell.rect.y<legend.rect.y):vertices;
  const owners=new Map<string,string>(),containers=new Map<string,Rect>();
  function add(cell:DrawioCell&{rect:Rect},device:Omit<ScreenshotDevice,"id"|"x"|"y"|"confidence">,box:Rect,ownerId?:string){
    if(draft.devices.length>=100)return;
    const id=`drawio-${draft.devices.length}`,point=center(box);
    draft.devices.push({...device,id,confidence:1,x:(point.x-minX)*width/Math.max(1,maxX-minX),y:(point.y-minY)*height/Math.max(1,maxY-minY)});
    owners.set(cell.id,id);
    if(ownerId){owners.set(ownerId,id);containers.set(id,box);}
  }
  // Named labels attached directly beneath equipment frames identify the
  // original chassis. Connectors commonly terminate on that frame.
  for(const cell of main){
    if(!cell.text)continue;
    const device=identifyDiagramDevice(cell.text);
    if(!device)continue;
    const frame=main.filter(other=>other.id!==cell.id&&!other.text&&!shapeKind(other.style)&&other.rect.width>=cell.rect.width&&Math.abs(other.rect.y+other.rect.height-cell.rect.y)<=5&&cell.rect.x>=other.rect.x-4&&cell.rect.x+cell.rect.width<=other.rect.x+other.rect.width+4).sort((a,b)=>a.rect.width*a.rect.height-b.rect.width*b.rect.height)[0];
    add(cell,device,frame?.rect??cell.rect,frame?.id);
  }
  // Unlabelled native equipment symbols remain recognizable through their
  // stencil identifiers. Symbols already attached to a labelled frame merge.
  for(const cell of main){
    const kind=shapeKind(cell.style);
    if(!kind||owners.has(cell.id))continue;
    const point=center(cell.rect);
    const owner=[...containers].find(([,box])=>contains(box,point)||contains(box,{x:cell.rect.x,y:point.y}));
    if(owner){owners.set(cell.id,owner[0]);continue;}
    add(cell,{name:cell.text||`${kind.toUpperCase()}${draft.devices.length+1}`,kind,vendor:fallbackVendor[kind]},cell.rect);
  }
  const byCell=new Map(cells.map(cell=>[cell.id,cell]));
  const edges=cells.filter(cell=>cell.source&&cell.target);
  const pairKeys=new Set<string>();
  const link=(source:string|undefined,target:string|undefined,confidence:number)=>{
    if(!source||!target||source===target)return;
    const key=[source,target].sort().join("|");
    if(pairKeys.has(key))return;
    pairKeys.add(key);draft.links.push({source,target,confidence});
  };
  const ownerOf=(id:string)=>{
    const visited=new Set<string>();
    while(id&&!visited.has(id)){
      visited.add(id);
      const owner=owners.get(id);if(owner)return owner;
      id=byCell.get(id)?.parent??"";
    }
  };
  for(const edge of edges)link(ownerOf(edge.source!),ownerOf(edge.target!),1);
  // A standalone network-address label can split a point-to-point connector.
  // Collapse it only when exactly two distinct equipment endpoints meet it.
  for(const cell of main.filter(item=>/^(?:AR\s*:\s*)?(?:\d{1,3}\.){3}\d{1,3}\/\d{1,2}$/i.test(item.text)&&!owners.has(item.id))){
    const attached=edges.filter(edge=>edge.source===cell.id||edge.target===cell.id);
    if(attached.length!==2)continue;
    link(ownerOf(attached[0].source===cell.id?attached[0].target!:attached[0].source!),ownerOf(attached[1].source===cell.id?attached[1].target!:attached[1].source!),.95);
  }
  draft.devices.sort((a,b)=>a.y-b.y||a.x-b.x);
  return draft;
}

/** Draw.io stores compressed pages as base64 of raw DEFLATE over URI-encoded XML. */
export function decodeDrawioPage(payload: string): string | undefined {
  const encoded = payload.replace(/\s/g, "");
  if (!encoded || encoded.length > maxMetadata || !/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)) return;
  try {
    const compressed = Uint8Array.from(atob(encoded), character => character.charCodeAt(0));
    const decoder = new TextDecoder("utf-8", { fatal: true });
    let size = 0;
    let decoded = "";
    const inflater = new Inflate((chunk, final) => {
      size += chunk.length;
      if (size > maxMetadata) throw new Error("Draw.io page too large");
      decoded += decoder.decode(chunk, { stream: !final });
    });
    // Limit the output of each individual streaming inflate operation too.
    for (let offset = 0; offset < compressed.length; offset += 1024) {
      const end = Math.min(offset + 1024, compressed.length);
      inflater.push(compressed.subarray(offset, end), end === compressed.length);
    }
    const xml = decodeURIComponent(decoded);
    if (xml.length <= maxMetadata && /^\s*<mxGraphModel\b/i.test(xml) && !/<!DOCTYPE|<!ENTITY/i.test(xml)) return xml;
  } catch { return; }
}

export function readDrawioScreenshot(xml:string,width:number,height:number):ScreenshotDraft|undefined {
  if(xml.length>maxMetadata||/<!DOCTYPE|<!ENTITY/i.test(xml))return;
  const doc=new DOMParser().parseFromString(xml,"application/xml");
  if(doc.querySelector("parsererror"))return;
  const page = doc.querySelector("diagram");
  let model = page ? page.querySelector("mxGraphModel") : doc.querySelector("mxGraphModel");
  if (!model && page) {
    const expanded = decodeDrawioPage(page.textContent ?? "");
    if (!expanded) return;
    const graph = new DOMParser().parseFromString(expanded, "application/xml");
    if (graph.querySelector("parsererror")) return;
    model = graph.querySelector("mxGraphModel");
  }
  if(!model)return;
  const cells:DrawioCell[]=[];
  for(const element of model.querySelectorAll("mxCell")){
    if(cells.length>=5000)return;
    const id=element.getAttribute("id")??element.parentElement?.getAttribute("id");
    if(!id)continue;
    const geometry=element.querySelector(":scope > mxGeometry");
    const text=(element.getAttribute("value")??element.parentElement?.getAttribute("label")??"").replace(/<[^>]*>/g," ").replace(/&nbsp;|&#160;/g," ").replace(/\s+/g," ").trim();
    const cell:DrawioCell={id,parent:element.getAttribute("parent")??"",text,style:element.getAttribute("style")??"",source:element.getAttribute("source")??undefined,target:element.getAttribute("target")??undefined};
    if(element.getAttribute("vertex")==="1"&&geometry&&geometry.getAttribute("relative")!=="1"){
      const rect={x:Number(geometry.getAttribute("x")??0),y:Number(geometry.getAttribute("y")??0),width:Number(geometry.getAttribute("width")),height:Number(geometry.getAttribute("height"))};
      if(Object.values(rect).every(value=>Number.isFinite(value)&&Math.abs(value)<=1_000_000)&&rect.width>0&&rect.height>0)cell.rect=rect;
    }
    cells.push(cell);
  }
  const byId=new Map(cells.map(cell=>[cell.id,cell]));
  const localRects=new Map(cells.map(cell=>[cell.id,cell.rect]));
  for(const cell of cells){
    if(!cell.rect)continue;
    let parent=byId.get(cell.parent);const visited=new Set([cell.id]);
    let x=cell.rect.x,y=cell.rect.y;
    while(parent&&!visited.has(parent.id)){
      visited.add(parent.id);
      const local=localRects.get(parent.id);
      if(local){x+=local.x;y+=local.y;}
      parent=byId.get(parent.parent);
    }
    cell.rect={...cell.rect,x,y};
  }
  const draft=drawioCellsToDraft(cells,width,height);
  return draft.devices.length?draft:undefined;
}
