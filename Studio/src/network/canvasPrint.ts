import type { Project } from "./projects.ts";
import type { CableLabelEntry, CableSegment } from "./cableLabelLayout.ts";
import { placeCableLabels } from "./cableLabelLayout.ts";
import type { Bounds,Point } from "./portCableRoute.ts";
import { siteFor } from "./audit.ts";

export interface PrintSocket extends Bounds { name:string; enabled:boolean; ordinal?:number }
export interface PrintDevice extends Bounds { id:string; hostname:string; model:string; kind:string; sockets:PrintSocket[]; siteId?:string; siteName?:string }
export interface PrintCable { id:string; segments:CableSegment[]; gaps:Point[]; color:string; logical:boolean; conflict?:boolean; deviceIds?:string[]; label?:{x:number;y:number;text:string}; members:string[] }
export interface CanvasPrintPlan { title:string;language:"fr"|"en";width:number;height:number;devices:PrintDevice[];cables:PrintCable[] }

function xml(value:string) {
  return [...value].filter(char=>char.charCodeAt(0)>=32).join("").replace(/[&<>"']/g,char=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&apos;"})[char]!);
}

function paperColor(value:string) {
  if(/^#[\da-f]{6}$/i.test(value))return value;
  const hsl=/^hsl\(([\d.]+)\s+([\d.]+)%\s+([\d.]+)%\)$/.exec(value);
  if(!hsl)return "#456879";
  const h=Number(hsl[1])%360,s=Math.min(1,Number(hsl[2])/100),l=Math.min(.48,Number(hsl[3])/100);
  const a=s*Math.min(l,1-l);
  const channel=(n:number)=>{const k=(n+h/30)%12;return Math.round(255*(l-a*Math.max(-1,Math.min(k-3,9-k,1)))).toString(16).padStart(2,"0");};
  return "#"+channel(0)+channel(8)+channel(4);
}
/** Snapshot geometry in canvas coordinates and translate it as a whole onto paper. */
export function buildCanvasPrint(project:Project,devices:PrintDevice[],entries:CableLabelEntry[],language:"fr"|"en"="en"):CanvasPrintPlan|undefined {
  if(!devices.length)return undefined;
  const ids=new Set(devices.map(device=>device.id));
  const links=new Map(project.topology.edges.filter(edge=>ids.has(edge.source)&&ids.has(edge.target)).map(edge=>[edge.id,edge]));
  const logical=new Map<string,NonNullable<Project["topology"]["siteLinks"]>[number]>();
  const logicalGroups=new Set<string>();
  for(const link of project.topology.siteLinks??[]){
    if(!ids.has(link.source)||!ids.has(link.target))continue;
    const key=JSON.stringify([[link.source,link.target].sort(),link.transport]);
    if(logicalGroups.has(key))continue;
    logicalGroups.add(key);
    logical.set("logical-"+link.id,link);
  }
  const valid=entries.filter(entry=>!entry.pending&&(entry.pickSegments?.length||entry.route.length)&&(entry.logical?logical.has(entry.id):entry.members.some(id=>links.has(id))));
  // A stale or not-yet-mounted plan cannot silently lose physical cables.
  const actual=new Set(valid.flatMap(entry=>entry.members));
  if([...links.keys()].some(id=>!actual.has(id)))return undefined;
  const visibleLogical=new Set(valid.filter(entry=>entry.logical).map(entry=>entry.id));
  if([...logical.keys()].some(id=>!visibleLogical.has(id)))return undefined;
  let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;
  function include(point:Point) {
    minX=Math.min(minX,point.x); minY=Math.min(minY,point.y);
    maxX=Math.max(maxX,point.x); maxY=Math.max(maxY,point.y);
  }
  for(const node of devices){include(node);include({x:node.x+node.width,y:node.y+node.height});}
  for(const entry of valid)for(const segment of entry.pickSegments?.map(part=>part.segment)??entry.route)for(const point of segment)include(point);
  const dx=40-minX,dy=76-minY;
  const translate=(point:Point)=>({x:point.x+dx,y:point.y+dy});
  const projectNodes=new Map(project.topology.nodes.map(node=>[node.id,node.data]));
  const shifted=devices.map(node=>{
    const data=projectNodes.get(node.id),site=data?siteFor(project.topology,data):undefined;
    return {...node,x:node.x+dx,y:node.y+dy,siteId:site?.id,siteName:site?.name,sockets:node.sockets.map(socket=>({...socket,x:socket.x+dx,y:socket.y+dy}))};
  });
  const labels=placeCableLabels(valid.map(entry=>{
    const segments=entry.pickSegments?.map(part=>part.segment)??entry.route;
    const label=entry.printText|| (entry.logical?logical.get(entry.id)!.transport.toUpperCase():entry.members.length>1?`×${entry.members.length}`:"");
    return {...entry,text:[label||entry.text,entry.conflict?(language==="fr"?"Trajet à corriger":"Review route"):""].filter(Boolean).join(" · "),fontSize:12,segments,priority:entry.conflict?4:entry.members.length>1?3:2};
  }),devices);
  const labelById=new Map(labels.map(label=>[label.id,label]));
  const hostnameById=new Map(project.topology.nodes.map(node=>[node.id,node.data.hostname]));
  const cables=valid.map(entry=>{
    const parts=entry.pickSegments?.map(part=>part.segment)??entry.route;
    const label=labelById.get(entry.id);
    // Keep medium/VLAN color and ensure strong contrast on white paper.
    const color=entry.conflict?"#a2482d":paperColor(entry.printColor??entry.color);
    const logicalLink=entry.logical?logical.get(entry.id):undefined;
    const physicalLinks=entry.members.flatMap(id=>{const link=links.get(id);return link?[link]:[];});
    const deviceIds=[...new Set((logicalLink?[logicalLink]:physicalLinks).flatMap(link=>[link.source,link.target]))];
    return {id:entry.id,color,logical:Boolean(entry.logical),conflict:entry.conflict,deviceIds,segments:parts.map(([a,b])=>[translate(a),translate(b)] as CableSegment),
      gaps:(entry.gaps??[]).map(translate),members:logicalLink?[`${hostnameById.get(logicalLink.source)} ↔ ${hostnameById.get(logicalLink.target)} · ${logicalLink.transport.toUpperCase()}`]:physicalLinks.map(edge=>`${hostnameById.get(edge.source)} ${edge.sourceHandle} ↔ ${hostnameById.get(edge.target)} ${edge.targetHandle}`),
      ...(label?{label:{...translate(label),text:label.text}}:{})};
  });
  return {title:project.name,language,width:Math.max(300,maxX-minX+80),height:Math.max(200,maxY-minY+116),devices:shifted,cables};
}

/** Split visible cable strokes at crossing marks, for SVG and vector PDF. */
export function visiblePrintSegments(cable:PrintCable):CableSegment[] {
  return cable.segments.flatMap(([a,b])=>{
    const horizontal=a.y===b.y,axis=horizontal?"x":"y",cross=horizontal?"y":"x";
    const low=Math.min(a[axis],b[axis]),high=Math.max(a[axis],b[axis]);
    const breaks=cable.gaps.filter(gap=>Math.abs(gap[cross]-a[cross])<.01&&gap[axis]>low+5&&gap[axis]<high-5).map(gap=>gap[axis]).sort((a,b)=>a-b);
    const result:CableSegment[]=[];let cursor=low;
    const point=(value:number)=>horizontal?{x:value,y:a.y}:{x:a.x,y:value};
    for(const cut of breaks){if(cut-4.5>cursor)result.push([point(cursor),point(cut-4.5)]);cursor=Math.max(cursor,cut+4.5);}
    if(cursor<high)result.push([point(cursor),point(high)]);
    return result;
  });
}

/** Additional printable site sheets preserve the drawn positions and internal routes. */
export function canvasPrintSitePlans(plan: CanvasPrintPlan): CanvasPrintPlan[] {
  const sites=new Map<string, PrintDevice[]>();
  for(const device of plan.devices){
    if(!device.siteId)continue;
    const members=sites.get(device.siteId)??[];
    members.push(device);sites.set(device.siteId,members);
  }
  if(sites.size<2||plan.devices.length<=8)return [];
  return [...sites.values()].map(devices=>{
    const ids=new Set(devices.map(device=>device.id));
    const cables=plan.cables.filter(cable=>cable.deviceIds?.length&&cable.deviceIds.every(id=>ids.has(id)));
    let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;
    const include=(point: Point)=>{
      minX=Math.min(minX,point.x);minY=Math.min(minY,point.y);
      maxX=Math.max(maxX,point.x);maxY=Math.max(maxY,point.y);
    };
    for(const device of devices){include(device);include({x:device.x+device.width,y:device.y+device.height});}
    for(const cable of cables){
      for(const segment of cable.segments)for(const point of segment)include(point);
      if(cable.label){include({x:cable.label.x-cable.label.text.length*4,y:cable.label.y-12});include({x:cable.label.x+cable.label.text.length*4,y:cable.label.y+12});}
    }
    const shift=(point:Point)=>({x:point.x-minX+40,y:point.y-minY+76});
    return {...plan,title:`${plan.title} · ${devices[0].siteName??devices[0].siteId}`,
      width:Math.max(300,maxX-minX+80),height:Math.max(200,maxY-minY+116),
      devices:devices.map(device=>({...device,...shift(device),sockets:device.sockets.map(socket=>({...socket,...shift(socket)}))})),
      cables:cables.map(cable=>({...cable,segments:cable.segments.map(([a,b])=>[shift(a),shift(b)] as CableSegment),gaps:cable.gaps.map(shift),...(cable.label?{label:{...cable.label,...shift(cable.label)}}:{})}))};
  });
}

export function canvasPrintSvg(plan:CanvasPrintPlan) {
  const text=(value:string,x:number,y:number,size:number,color="#25313a")=>`<text x="${x}" y="${y}" font-family="Arial,sans-serif" font-size="${size}" fill="${color}">${xml(value)}</text>`;
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${plan.width}" height="${plan.height}" viewBox="0 0 ${plan.width} ${plan.height}" role="img"><title>${xml(plan.title)}</title><rect width="100%" height="100%" fill="#fff"/>`,
    text(plan.title,20,30,22),text(plan.language==="fr"?"Network Studio · Plan physique":"Network Studio · Physical canvas",20,49,12,"#53606c"),
    `<line x1="20" y1="61" x2="${plan.width-20}" y2="61" stroke="#c5cdd3"/>`,
    ...plan.cables.map(cable=>`<g><title>${xml(cable.members.join(" | ")||"Logical link")}${cable.conflict?xml(plan.language==="fr"?" · Trajet à corriger":" · Route needs review"):""}</title>${visiblePrintSegments(cable).map(([a,b])=>`<path d="M ${a.x} ${a.y} L ${b.x} ${b.y}" fill="none" stroke="${cable.color}" stroke-width="2" stroke-linecap="round"${cable.conflict||cable.logical?' stroke-dasharray="8 5"':""}/>`).join("")}</g>`),
    ...plan.devices.map(device=>{
      const top=device.y+40;
      return `<rect x="${device.x+4}" y="${top}" width="${Math.max(1,device.width-8)}" height="${Math.max(12,device.y+device.height-top-4)}" rx="2" fill="#eef2f5" stroke="#718493"/>`+
        text(device.hostname,device.x+7,device.y+16,14)+text(device.model,device.x+7,device.y+32,11,"#53606c")+
        device.sockets.map(socket=>`<rect x="${socket.x}" y="${socket.y}" width="${socket.width}" height="${socket.height}" rx="1" fill="#263544" stroke="${socket.enabled?"#647d8e":"#a2aab0"}"><title>${xml(socket.name)}</title></rect>`+text(String(socket.ordinal??socket.name),socket.x+2,socket.y-3,8)).join("");
    }),
    ...plan.cables.flatMap(cable=>{if(!cable.label)return [];const {x,y,text:caption}=cable.label,w=caption.length*6.6+10;return [`<rect x="${x-w/2}" y="${y-9}" width="${w}" height="18" rx="2" fill="white" stroke="#b3c1cd"/><text x="${x}" y="${y+4}" text-anchor="middle" font-family="Arial,sans-serif" font-size="11" fill="#25313a">${xml(caption)}</text>`];}),
    "</svg>",
  ].join("\n");
}
