import { siteFor, sitesOf } from "./audit.ts";
import type { Device, Port } from "./model.ts";
import type { Project } from "./projects.ts";
import { planCableRoutes, type CableRouteRequest } from "./cableRoutePlanner.ts";
import { placeCableLabels, type CableSegment } from "./cableLabelLayout.ts";
import { roundedPortCable, routePortCable, type Point, type SocketDirection } from "./portCableRoute.ts";

export type DiagramView = "physical" | "switching" | "routing" | "multisite";
export const diagramTitles: Record<DiagramView, string> = {
  physical: "Physical / L1",
  switching: "Switching / L2",
  routing: "Routing / L3",
  multisite: "Multisite / WAN",
};

const kindOrder: Record<Device["kind"], number> = {
  router: 0, firewall: 0, switch: 1, server: 2, nas: 2, ap: 3, pc: 4,
};
const kindColor: Record<Device["kind"], string> = {
  router: "#2563a6", firewall: "#b45138", switch: "#495fa0",
  server: "#387459", nas: "#387459", ap: "#975da8", pc: "#4b7282",
};
const cardWidth = 250, cardHeight = 108, gapX = 44, gapY = 54;

export interface DiagramNode {
  id: string;
  hostname: string;
  model: string;
  kind: Device["kind"];
  detail: string;
  zones?: string[];
  deviceCount?: number;
  gatewayCount?: number;
  siteId?: string;
  x: number;
  y: number;
}
export interface DiagramLink {
  number: number;
  source: DiagramNode;
  target: DiagramNode;
  detail: string;
  logical: boolean;
  transport?: string;
  caption?: string;
  members?: string[];
}
export interface DiagramGroup { name: string; x: number; y: number; width: number; height: number }
export interface Diagram {
  title: string;
  width: number;
  height: number;
  graphHeight: number;
  nodes: DiagramNode[];
  links: DiagramLink[];
  groups: DiagramGroup[];
}

function compact(value: string, limit: number) {
  return value.length > limit ? value.slice(0, limit - 1) + "…" : value;
}
function portLabel(port: Port | undefined, view: DiagramView) {
  if (!port) return "Port ?";
  if (view === "switching")
    return port.mode === "trunk" ? `trunk [${port.allowedVlans}]` :
      port.mode === "access" ? `VLAN ${port.vlan}` : "routed";
  if (view === "routing") {
    const addresses = [port.address ? `${port.address}/${port.prefix}` : "", port.ipv6 ?? "",
      ...(port.subinterfaces ?? []).filter((sub) => sub.enabled && sub.address).map((sub) => `${sub.address}/${sub.prefix}`)].filter(Boolean);
    return addresses.join(", ") || (port.dhcp ? "DHCP" : "L2");
  }
  return port.name;
}

/** Apply the saved arrangement only to the matching view and site scope. */
export function buildDiagram(project:Project,view:DiagramView,onlySite?:string,maximumColumns=4):Diagram {
  const saved=project.topology.diagramPositions?.filter(position=>position.view===view&&position.site===(view==="multisite"?undefined:onlySite))??[];
  const diagram=buildAutomaticDiagram(project,view,onlySite,saved.length?4:maximumColumns);
  if(!saved.length)return diagram;
  const byId=new Map(saved.map(position=>[position.id,position]));
  const nodes=diagram.nodes.map(node=>{const position=byId.get(node.id);return position?{...node,x:position.x,y:position.y}:node;});
  const nodeById=new Map(nodes.map(node=>[node.id,node]));
  const links=diagram.links.map(link=>({...link,source:nodeById.get(link.source.id)!,target:nodeById.get(link.target.id)!}));
  const groups=view==="multisite"?[]:sitesOf(project.topology).flatMap(site=>{
    const members=nodes.filter(node=>node.siteId===site.id);
    if(!members.length)return [];
    const x=Math.max(0,Math.min(...members.map(node=>node.x))-24),y=Math.max(70,Math.min(...members.map(node=>node.y))-42);
    return [{name:site.name,x,y,width:Math.max(...members.map(node=>node.x+cardWidth))+24-x,height:Math.max(...members.map(node=>node.y+cardHeight))+42-y}];
  });
  const cleanGroups=groups.filter(group=>!groups.some(other=>other!==group&&group.x<other.x+other.width&&group.x+group.width>other.x&&group.y<other.y+other.height&&group.y+group.height>other.y));
  const width=Math.max(400,...nodes.map(node=>node.x+cardWidth+60),...cleanGroups.map(group=>group.x+group.width+16));
  const graphHeight=Math.max(220,...nodes.map(node=>node.y+cardHeight+84),...cleanGroups.map(group=>group.y+group.height+24));
  return {...diagram,nodes,links,groups:cleanGroups,width,graphHeight,height:graphHeight+68+links.length*22};
}
function buildAutomaticDiagram(project: Project, view: DiagramView, onlySite?: string, maximumColumns=4): Diagram {
  const { topology } = project;
  if(view==="multisite") return buildMultisiteDiagram(project,maximumColumns);
  const sites = sitesOf(topology).filter((site) => !onlySite || site.id === onlySite);
  const groups: DiagramGroup[] = [], nodes: DiagramNode[] = [];
  const devices = new Map(topology.nodes.map((node) => [node.id, node.data]));
  const neighbors=new Map(topology.nodes.map(node=>[node.id,new Set<string>()]));
  for(const edge of topology.edges){neighbors.get(edge.source)?.add(edge.target);neighbors.get(edge.target)?.add(edge.source);}
  const placements = new Map(topology.physical?.placements.map((placement) => [placement.nodeId, placement]) ?? []);
  const racks = new Map(topology.physical?.racks.map((rack) => [rack.id, rack.name]) ?? []);
  const cables = new Map(topology.physical?.cables.map((cable) => [cable.edgeId, cable.medium]) ?? []);
  const columns = Math.max(1,Math.min(maximumColumns,Math.max(1,...sites.map(site=>topology.nodes.filter(node=>siteFor(topology,node.data).id===site.id).length))));
  const width = columns * cardWidth + (columns + 1) * gapX;
  let rowY = 90;
  for (const site of sites) {
    const candidates = topology.nodes.filter((node) => siteFor(topology, node.data).id === site.id)
      .sort((a, b) => kindOrder[a.data.kind] - kindOrder[b.data.kind] || a.data.hostname.localeCompare(b.data.hostname));
    const local=new Map(candidates.map(node=>[node.id,node])),visited=new Set<string>();
    const siteNodes:typeof candidates=[];
    for(const root of candidates){
      if(visited.has(root.id))continue;
      const queue=[root];visited.add(root.id);
      for(let index=0;index<queue.length;index++){
        const node=queue[index];siteNodes.push(node);
        for(const id of neighbors.get(node.id)??[]){const peer=local.get(id);if(peer&&!visited.has(id)){visited.add(id);queue.push(peer);}}
      }
    }
    if (!siteNodes.length) continue;
    const rows = Math.ceil(siteNodes.length / columns);
    const height = 50 + rows * (cardHeight + gapY);
    groups.push({ name: site.name, x: 16, y: rowY, width: width - 32, height });
    siteNodes.forEach(({ id, data }, index) => {
      const placement = placements.get(id);
      const detail = view === "physical"
        ? placement ? `${racks.get(placement.rackId) ?? "Rack"} · U${placement.bottomU}` : `${data.ports.length} interfaces`
        : view === "switching"
          ? [data.vlans.length ? `VLAN ${data.vlans.map((vlan) => vlan.id).join(", ")}` : "", ...(data.ssids ?? []).map((ssid) => ssid.name)].filter(Boolean).join(" · ") || "L2"
          : data.ports.filter((port) => port.enabled).flatMap((port) => [
              port.address ? `${port.address}/${port.prefix}` : "",
              port.ipv6 ?? "", ...(port.subinterfaces ?? []).filter((sub) => sub.enabled && sub.address).map((sub) => `${sub.address}/${sub.prefix}`),
            ]).filter(Boolean).join(" · ") || (data.ports.some((port) => port.dhcp) ? "DHCP" : "—");
      nodes.push({
        id, hostname: data.hostname, model: data.model || data.vendor,
        kind: data.kind, detail, siteId:site.id, zones:[...new Set([...data.ports.filter(port=>port.enabled&&port.zone).map(port=>port.zone!.toUpperCase()),...data.vlans.map(vlan=>"VLAN "+vlan.id+" "+vlan.name),...data.ports.filter(port=>port.enabled&&port.mode==="access"&&!data.vlans.some(vlan=>vlan.id===port.vlan)).map(port=>"VLAN "+port.vlan)])], x: gapX + index % columns * (cardWidth + gapX),
        y: rowY + 48 + Math.floor(index / columns) * (cardHeight + gapY),
      });
    });
    rowY += height + 24;
  }
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const links: DiagramLink[] = [];
  for (const edge of topology.edges) {
    const source = byId.get(edge.source), target = byId.get(edge.target);
    if (!source || !target) continue;
    const a = devices.get(edge.source)?.ports.find((port) => port.name === edge.sourceHandle);
    const b = devices.get(edge.target)?.ports.find((port) => port.name === edge.targetHandle);
    const vlans=[...new Set([a,b].flatMap(port=>port?.mode==="access"?[port.vlan]:[]))];
    const caption=[...new Set([a,b].flatMap(port=>port?.zone?[port.zone.toUpperCase()]:[])),...(vlans.length?["VLAN "+vlans.join(",")]:[]),...([a,b].some(port=>port?.mode==="trunk")?["Trunk"]:[])].join(" · ");
    const detail = `${source.hostname} ${portLabel(a, view)} ↔ ${target.hostname} ${portLabel(b, view)}` +
      (view === "physical" ? ` · ${cables.get(edge.id) ?? "medium ?"}` : "") +
      (!a?.enabled || !b?.enabled ? " · disabled" : "");
    links.push({ number: links.length + 1, source, target, detail, logical: false, caption, members:[edge.id] });
  }
  if (view === "routing")
    for (const edge of topology.siteLinks ?? []) {
      const source = byId.get(edge.source), target = byId.get(edge.target);
      if (source && target)
        links.push({ number: links.length + 1, source, target, detail: `${source.hostname} ↔ ${target.hostname} · ${edge.transport.toUpperCase()} (logical)`, logical: true, transport:edge.transport });
    }
  const graphHeight = Math.max(rowY, 170);
  const height = graphHeight + 68 + links.length * 22;
  return { title: `${project.name} · ${diagramTitles[view]}`, width, height, graphHeight, nodes, links, groups };
}

function buildMultisiteDiagram(project: Project,maximumColumns:number): Diagram {
  const {topology}=project;
  const sites=sitesOf(topology);
  const owners=new Map(topology.nodes.map(node=>[node.id,siteFor(topology,node.data).id]));
  const columns=Math.max(1,Math.min(maximumColumns,Math.ceil(Math.sqrt(sites.length))));
  const nodes:DiagramNode[]=sites.map((site,index)=>{
    const devices=topology.nodes.filter(node=>owners.get(node.id)===site.id);
    const gateways=devices.filter(node=>node.data.kind==="router"||node.data.kind==="firewall").length;
    return {id:site.id,siteId:site.id,hostname:site.name,kind:"router",model:`${devices.length} devices · ${gateways} gateways`,
      detail:`${site.network}/${site.prefix}`,deviceCount:devices.length,gatewayCount:gateways,x:gapX+index%columns*(cardWidth+100),y:105+Math.floor(index/columns)*(cardHeight+104)};
  });
  const byId=new Map(nodes.map(node=>[node.id,node]));
  const grouped=new Map<string,DiagramLink>();
  function add(sourceId:string,targetId:string,transport:string,member?:string) {
    const source=byId.get(sourceId),target=byId.get(targetId);
    if(!source||!target||source===target)return;
    const key=JSON.stringify([[sourceId,targetId].sort(),transport]);
    let group=grouped.get(key);
    if(!group){
      group={number:grouped.size+1,source,target,detail:"",logical:transport!=="physical",transport,members:[]};grouped.set(key,group);
    }
    group.members!.push(member??transport);
    group.detail=`${group.source.hostname} ↔ ${group.target.hostname} · ${transport.toUpperCase()} ×${group.members!.length}`;
  }
  for(const edge of topology.edges) add(owners.get(edge.source)??"",owners.get(edge.target)??"","physical",edge.id);
  for(const link of topology.siteLinks??[]) add(owners.get(link.source)??"",owners.get(link.target)??"",link.transport);
  const width=Math.max(400,columns*(cardWidth+100));
  const graphHeight=Math.max(220,105+Math.ceil(nodes.length/columns)*(cardHeight+104));
  const links=[...grouped.values()];
  return {title:`${project.name} · ${diagramTitles.multisite}`,width,height:graphHeight+68+links.length*22,graphHeight,nodes,links,groups:[]};
}

export interface DiagramPath {
  links: DiagramLink[];
  points: Point[];
  path: string;
  label?: Point;
  anchor?: Point;
  text: string;
}

/** One visible path per device pair and transport. The register keeps every cable. */
export function diagramPaths(diagram:Diagram):DiagramPath[] {
  const pairs=new Map<string,DiagramLink[]>();
  for(const link of diagram.links) {
    const key=JSON.stringify([[link.source.id,link.target.id].sort(),link.transport??(link.logical?"logical":"physical")]);
    const group=pairs.get(key)??[];group.push(link);pairs.set(key,group);
  }
  const boxes=diagram.nodes.map(n=>({id:n.id,siteId:n.siteId,x:n.x,y:n.y,width:cardWidth,height:cardHeight}));
  const byId=new Map(boxes.map(box=>[box.id,box]));
  const groups=[...pairs.values()];
  const ends=new Map<string,{index:number;end:"start"|"end";peerX:number}[]>();
  const specs=groups.map((links,index)=>{
    const first=links[0],a=byId.get(first.source.id)!,b=byId.get(first.target.id)!;
    const sourceSide:SocketDirection=a.y<=b.y?"bottom":"top";
    const targetSide:SocketDirection=a.y===b.y?sourceSide:sourceSide==="bottom"?"top":"bottom";
    const result:CableRouteRequest={id:String(index),source:a.id,target:b.id,a,b,start:{x:a.x+cardWidth/2,y:sourceSide==="bottom"?a.y+cardHeight:a.y},
      end:{x:b.x+cardWidth/2,y:targetSide==="bottom"?b.y+cardHeight:b.y},sourceSide,targetSide,offset:18+(index%4)*8,branches:[],logical:first.logical,priority:first.logical?2:1};
    for(const [key,end,peerX] of [[a.id+"-"+sourceSide,"start",b.x],[b.id+"-"+targetSide,"end",a.x]] as const) {
      const slots=ends.get(key)??[];slots.push({index,end,peerX});ends.set(key,slots);
    }
    return result;
  });
  for(const slots of ends.values()) slots.sort((a,b)=>a.peerX-b.peerX||a.index-b.index).forEach(({index,end},i)=>{
    const request=specs[index],box=end==="start"?request.a:request.b;
    request[end].x=box.x+cardWidth*(i+1)/(slots.length+1);
  });
  const planned=specs.length<=100?planCableRoutes(specs,boxes):new Map();
  const raw=specs.map((request,index)=>{
    const links=groups[index],first=links[0];
    const {start,end,a,b,sourceSide,targetSide,offset}=request;
    const points:Point[]=planned.get(request.id)?.points??routePortCable(start,end,a,b,sourceSide,targetSide,offset,boxes)??[start,{x:start.x,y:end.y},end];
    const rounded=roundedPortCable(points);
    const captions=[...new Set(links.map(link=>link.caption).filter(Boolean))];
    const count=first.members?.length??1;
    const text=first.transport ? `${first.transport.toUpperCase()}${count>1 ? " ×"+count : ""}` :
      `#${first.number}${links.length>1 ? " +"+(links.length-1) : ""}${captions.length===1?" · "+captions[0]:""}`;
    const segments:CableSegment[]=points.slice(1).map((point,i)=>[points[i],point]);
    return {links,points,path:rounded.path,preferred:{x:rounded.labelX,y:rounded.labelY},text,segments};
  });
  const labels=placeCableLabels(raw.map((route,index)=>({id:String(index),text:route.text,members:[],priority:route.links[0].logical?3:2,
    fontSize:10,color:"#7891ad",preferred:route.preferred,segments:route.segments,route:route.segments})),boxes);
  const labelById=new Map(labels.map(label=>[label.id,label]));
  return raw.map((route,index)=>{
    const placement=labelById.get(String(index));
    return {links:route.links,points:route.points,path:route.path,text:route.text,
      ...(placement?{label:{x:placement.x,y:placement.y},anchor:placement.anchor}: {})};
  });
}
function escapeXml(value: string) {
  return [...value].filter((char) => char.charCodeAt(0) >= 32 || ["\t", "\r", "\n"].includes(char)).join("")
    .replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[char]!);
}

export function diagramSvg(diagram: Diagram) {
  const text = (value: string, x: number, y: number, color = "#18324f", size = 14, weight = 400) =>
    `<text x="${x}" y="${y}" font-size="${size}" font-weight="${weight}" fill="${color}">${escapeXml(value)}</text>`;
  const paths=diagramPaths(diagram);
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${diagram.width}" height="${diagram.height}" viewBox="0 0 ${diagram.width} ${diagram.height}" role="img">`,
    `<title>${escapeXml(diagram.title)}</title>`,
    "<g font-family='system-ui, Arial, sans-serif'>",
    `<rect width="${diagram.width}" height="${diagram.height}" fill="#f3f6fa"/>`,
    text(compact(diagram.title, 90), 30, 42, "#18324f", 27, 700),
    text("Network Studio · Design topology · Numbered links / link register below", 30, 65, "#536d88", 13),
    ...diagram.groups.map((group) =>
      `<rect x="${group.x}" y="${group.y}" width="${group.width}" height="${group.height}" rx="14" fill="#ffffff" stroke="#d5e0ec"/>` +
      text(compact(group.name, 110), group.x + 14, group.y + 28, "#2165ad", 17, 650)),
    ...paths.map(route=>`<path d="${route.path}" fill="none" stroke="${route.links[0].logical?"#7a55a0":"#7c9ab7"}" stroke-width="2.5"${route.links[0].logical?' stroke-dasharray="7 5"':""}/>`),
    ...diagram.nodes.map((node) =>
      `<rect x="${node.x}" y="${node.y}" width="${cardWidth}" height="${cardHeight}" rx="10" fill="white" stroke="#b8c9da"/>` +
      `<rect x="${node.x}" y="${node.y}" width="7" height="${cardHeight}" rx="3" fill="${kindColor[node.kind]}"/>` +
      text(compact(node.hostname, 25), node.x + 15, node.y + 27, "#18324f", 18, 700) +
      text(compact(node.model, 32), node.x + 15, node.y + 49, "#536d88", 12) +
      text(compact(node.detail, 34), node.x + 15, node.y + 76, "#2165ad", 12) +
      text(compact((node.zones??[]).join(" · "), 36), node.x+15,node.y+96,node.zones?.includes("DMZ")?"#b45138":"#536d88",10)),
    ...paths.flatMap(route=>{
      if(!route.label)return [];
      const {x,y}=route.label, width=Math.max(26,route.text.length*7+10);
      return (route.anchor?`<line x1="${route.anchor.x}" y1="${route.anchor.y}" x2="${x}" y2="${y}" stroke="#7891ad"/>`:"")+`<rect x="${x-width/2}" y="${y-10}" width="${width}" height="20" rx="2" fill="white" stroke="#7891ad"/>`+
        `<text x="${x}" y="${y+4}" text-anchor="middle" font-size="10" fill="#18324f">${escapeXml(route.text)}</text>`;
    }),
    text("Link register", 30, diagram.graphHeight + 26, "#18324f", 17, 650),
    ...diagram.links.map((link, index) => text(`#${link.number}  ${compact(link.detail, 175)}`, 30, diagram.graphHeight + 52 + index * 22)),
    "</g></svg>",
  ].join("\n");
}

/** Rasterize only the locally generated SVG. Bound memory consumption on mobile. */
export function diagramPng(diagram: Diagram): Promise<Blob> { return rasterizeDiagramSvg(diagramSvg(diagram),diagram.width,diagram.height); }
export async function rasterizeDiagramSvg(svg:string,width:number,height:number):Promise<Blob> {
  const scale = Math.min(2, 4096 / width, 8192 / height, Math.sqrt(16_000_000 / (width * height)));
  const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml;charset=utf-8" }));
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("PNG rendering unavailable.");
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return await new Promise<Blob>((resolve, reject) => canvas.toBlob((blob) =>
      blob ? resolve(blob) : reject(new Error("PNG export failed.")), "image/png"));
  } finally {
    URL.revokeObjectURL(url);
  }
}
