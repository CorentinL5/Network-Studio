import { sitesOf } from "./audit.ts";
import { numberToIpv4, type Device, type Port } from "./model.ts";
import { networkOf } from "./validation.ts";
import type { Project } from "./projects.ts";
import { markCableCrossings, planCableRoutes, unresolvedCable, type CableRouteRequest, type PlannedCable } from "./cableRoutePlanner.ts";
import { CABLE_GAP_RADIUS, placeCableLabels, type CableSegment } from "./cableLabelLayout.ts";
import { roundedPortCable, routePortCable, type Point, type SocketDirection } from "./portCableRoute.ts";
import { diagramSymbol } from "./diagramSymbols.ts";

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

export type DiagramNetworkKind = "vlan" | "dmz" | "management" | "vdom" | "vdom-link";
export interface DiagramNetwork { site:string; siteId:string; kind:DiagramNetworkKind; label:string; cidrs?:string[] }
export interface DiagramNode {
  id: string;
  hostname: string;
  model: string;
  kind: Device["kind"];
  detail: string;
  zones?: string[];
  zoneDetails?: {kind:DiagramNetworkKind;label:string}[];
  deviceCount?: number;
  gatewayCount?: number;
  siteId?: string;
  vendor?: string;
  summaryLines?: string[];
  vdomNames?: string[];
  boundary?: boolean;
  remoteSiteId?: string;
  externalTransport?: string;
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
  sourceLabel?: string[];
  targetLabel?: string[];
}
export interface DiagramGroup { name: string; x: number; y: number; width: number; height: number; summary?:string }
export interface Diagram {
  view?: DiagramView;
  title: string;
  width: number;
  height: number;
  graphHeight: number;
  nodes: DiagramNode[];
  links: DiagramLink[];
  groups: DiagramGroup[];
  networks?: DiagramNetwork[];
}

export function diagramZoneLine(node:DiagramNode) {
  if(node.vdomNames?.length)return {text:`VDOM ${node.vdomNames.join(" · ")}`,kind:"vdom" as const};
  const zones=node.zoneDetails??[];
  if(!zones.length)return {text:(node.summaryLines??[]).join(" · ")};
  return {text:zones[0].label+(zones.length>1?` · +${zones.length-1}`:""),kind:zones[0].kind};
}
export const diagramZoneColors:Record<DiagramNetworkKind,string>={vlan:"#668aa1",dmz:"#c17a51",management:"#77947f",vdom:"#8a6da8","vdom-link":"#a78ac0"};

/** Inventory only declared VLANs and explicitly addressed interfaces. An access
 * port without an address does not establish a subnet. Sites have independent
 * VLAN namespaces. */
function networkInventory(project:Project,onlySite?:string):DiagramNetwork[] {
  const {topology}=project;
  const result:DiagramNetwork[]=[];
  const sites=sitesOf(topology);
  const siteIds=new Set(sites.map(site=>site.id));
  const owners=new Map(topology.nodes.map(node=>[node.id,node.data.siteId&&siteIds.has(node.data.siteId)?node.data.siteId:sites[0].id]));
  const siteNodes=new Map<string,typeof topology.nodes>();
  const siteEdges=new Map<string,typeof topology.edges>();
  for(const node of topology.nodes){
    const id=owners.get(node.id)!;
    const entries=siteNodes.get(id)??[];entries.push(node);siteNodes.set(id,entries);
  }
  for(const edge of topology.edges){
    const id=owners.get(edge.source);
    if(!id||id!==owners.get(edge.target))continue;
    const entries=siteEdges.get(id)??[];entries.push(edge);siteEdges.set(id,entries);
  }
  for(const site of sites.filter(item=>!onlySite||item.id===onlySite)){
    const entries=new Map<string,DiagramNetwork>();
    function add(key:string,kind:DiagramNetworkKind,label:string,address?:string,prefix?:number){
      let entry=entries.get(key);
      if(!entry){entry={site:site.name,siteId:site.id,kind,label};entries.set(key,entry);}
      else if(kind==="dmz"||(kind==="management"&&entry.kind==="vlan"))entry.kind=kind;
      if(address&&prefix!==undefined){
        try {
          const cidr=numberToIpv4(networkOf(address,prefix))+"/"+prefix;
          entry.cidrs=[...new Set([...(entry.cidrs??[]),cidr])].sort();
        } catch { /* Invalid addresses are reported by project validation. */ }
      }
    }
    const devices=siteNodes.get(site.id)??[];
    for(const {data} of devices)for(const vlan of data.vlans){
      const kind:DiagramNetworkKind=/\bdmz\b/i.test(vlan.name)?"dmz":/\b(management|gestion|admin)\b/i.test(vlan.name)?"management":"vlan";
      add("vlan:"+vlan.id,kind,`VLAN ${vlan.id}${vlan.name?" · "+vlan.name:""}`);
    }
    for(const {data} of devices){
      for (const domain of data.vdoms ?? []) {
        const key = `vdom:${data.hostname}:${domain.name}`;
        const label = `${data.hostname} · ${domain.name} · ${domain.interfaces.join(", ") || "—"}`;
        add(key,"vdom",label);
        for(const port of data.ports.filter(port=>port.enabled&&domain.interfaces.includes(port.name))) {
          if(port.address)add(key,"vdom",label,port.address,port.prefix);
          for(const sub of (port.subinterfaces??[]).filter(sub=>sub.enabled&&sub.address))add(key,"vdom",label,sub.address,sub.prefix);
        }
      }
      for (const link of data.vdomLinks ?? []) {
        const label = `${data.hostname} · ${link.a.vdom} [${link.name}0 ${link.a.address}/${link.a.prefix}] ↔ ${link.b.vdom} [${link.name}1 ${link.b.address}/${link.b.prefix}]`;
        add(`vdom-link:${data.hostname}:${link.name}`,"vdom-link",label,link.a.address,link.a.prefix);
      }
      if(data.management?.address)add("management","management","Management",data.management.address,data.management.prefix);
      for(const port of data.ports.filter(item=>item.enabled)){
        const zone=port.zone==="dmz"?"dmz":port.zone==="management"?"management":undefined;
        if(port.mode==="access"){
          add("vlan:"+port.vlan,zone??"vlan",`VLAN ${port.vlan}`,port.address,port.prefix);
        } else if(zone&&port.address){
          add("zone:"+zone,zone,zone==="dmz"?"DMZ":"Management",port.address,port.prefix);
        }
        for(const sub of (port.subinterfaces??[]).filter(item=>item.enabled)){
          const domain = data.vdoms?.find(item=>item.interfaces.includes(port.name));
          const subZone = sub.zone === "management" || sub.zone === "dmz" ? sub.zone : zone;
          add(domain?`vlan:${data.hostname}:${domain.name}:${sub.vlan}`:"vlan:"+sub.vlan,subZone??"vlan",`${domain?`${data.hostname}/${domain.name} · `:""}VLAN ${sub.vlan}`,sub.address,sub.prefix);
        }
      }
    }
    // A directly connected switch access port identifies the VLAN of the
    // addressed peer. Do not infer this across trunks or through other devices.
    const local=new Map(devices.map(node=>[node.id,node.data]));
    for(const edge of siteEdges.get(site.id)??[]){
      for(const [switchId,switchPort,peerId,peerPort] of [
        [edge.source,edge.sourceHandle,edge.target,edge.targetHandle],
        [edge.target,edge.targetHandle,edge.source,edge.sourceHandle],
      ]){
        if(!switchId||!peerId)continue;
        const sw=local.get(switchId),peer=local.get(peerId);
        if(sw?.kind!=="switch"||!peer)continue;
        const access=sw.ports.find(port=>port.name===switchPort);
        const addressed=peer.ports.find(port=>port.name===peerPort);
        if(!access?.enabled||access.mode!=="access"||!addressed?.enabled||!addressed.address)continue;
        const zone=access.zone==="dmz"?"dmz":access.zone==="management"?"management":undefined;
        add("vlan:"+access.vlan,zone??"vlan",`VLAN ${access.vlan}`,addressed.address,addressed.prefix);
      }
    }
    result.push(...[...entries.values()].sort((a,b)=>a.label.localeCompare(b.label,undefined,{numeric:true})));
  }
  return result;
}
function deviceZoneDetails(data:Device):NonNullable<DiagramNode["zoneDetails"]> {
  const items=new Map<string,{kind:DiagramNetworkKind;label:string}>();
  for(const vlan of data.vlans){
    const kind:DiagramNetworkKind=/\bdmz\b/i.test(vlan.name)?"dmz":/\b(management|gestion|admin)\b/i.test(vlan.name)?"management":"vlan";
    items.set(String(vlan.id),{kind,label:`VLAN ${vlan.id}${vlan.name?" · "+vlan.name:""}`});
  }
  for(const port of data.ports.filter(item=>item.enabled)){
    const kind=port.zone==="dmz"?"dmz":port.zone==="management"?"management":undefined;
    if(port.mode==="access"&&!items.has(String(port.vlan)))items.set(String(port.vlan),{kind:kind??"vlan",label:`VLAN ${port.vlan}`});
    if(kind)items.set("zone:"+kind,{kind,label:kind==="dmz"?"DMZ":"Management"});
    for(const sub of (port.subinterfaces??[]).filter(item=>item.enabled)){
      if(!items.has(String(sub.vlan)))items.set(String(sub.vlan),{kind:kind??"vlan",label:`VLAN ${sub.vlan}`});
    }
  }
  const priority:Record<DiagramNetworkKind,number>={vdom:0,"vdom-link":0,dmz:1,management:2,vlan:3};
  return [...items.values()].sort((a,b)=>priority[a.kind]-priority[b.kind]);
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
/** Interface details come from the project. Do not infer a gateway or address. */
function interfaceLines(port:Port|undefined):string[] {
  if(!port)return ["Port ?"];
  const mode=port.mode==="access" ? `Access · VLAN ${port.vlan}` :
    port.mode==="trunk" ? `Trunk · VLAN ${port.allowedVlans || "—"}${port.nativeVlan!==undefined?` · Native ${port.nativeVlan}`:""}` : "Routed";
  const addresses=[port.address?`${port.address}/${port.prefix}`:"",port.ipv6??"",port.dhcp?"DHCP":"",
    ...(port.subinterfaces??[]).filter(sub=>sub.enabled&&sub.address).map(sub=>`VLAN ${sub.vlan} · ${sub.address}/${sub.prefix}`)].filter(Boolean);
  return [port.name,[mode,port.zone?.toUpperCase(),port.enabled?"":"Disabled"].filter(Boolean).join(" · "),
    ...addresses,...(port.gateway?[`GW ${port.gateway}`]:[]),...(port.ipv6Gateway?[`GW6 ${port.ipv6Gateway}`]:[])];
}

/** Apply the saved arrangement only to the matching view and site scope. */
export function buildDiagram(project:Project,view:DiagramView,onlySite?:string,maximumColumns=4):Diagram {
  const saved=project.topology.diagramPositions?.filter(position=>position.view===view&&position.site===(view==="multisite"?undefined:onlySite))??[];
  const diagram=buildAutomaticDiagram(project,view,onlySite,saved.length?4:maximumColumns);
  if(!saved.length)return diagram;
  const byId=new Map(saved.map(position=>[position.id,position]));
  const nodes=diagram.nodes.map(node=>{const position=byId.get(node.id);return position?{...node,x:position.x,y:position.y}:node;});
  // An external WAN marker is derived from declared links and must not overwrite
  // a manually arranged device position from an earlier project version.
  const occupied=nodes.filter(node=>!node.boundary);
  for(const marker of nodes.filter(node=>node.boundary)){
    if(occupied.some(node=>marker.x<node.x+cardWidth+20&&marker.x+cardWidth+20>node.x&&marker.y<node.y+cardHeight+20&&marker.y+cardHeight+20>node.y))
      marker.x=Math.max(...occupied.map(node=>node.x+cardWidth))+80;
    occupied.push(marker);
  }
  const nodeById=new Map(nodes.map(node=>[node.id,node]));
  const links=diagram.links.map(link=>({...link,source:nodeById.get(link.source.id)!,target:nodeById.get(link.target.id)!}));
  const groups=view==="multisite"?[]:sitesOf(project.topology).flatMap(site=>{
    const members=nodes.filter(node=>node.siteId===site.id);
    if(!members.length)return [];
    const x=Math.max(0,Math.min(...members.map(node=>node.x))-24),y=Math.max(70,Math.min(...members.map(node=>node.y))-42);
    return [{name:site.name,x,y,width:Math.max(...members.map(node=>node.x+cardWidth))+24-x,height:Math.max(...members.map(node=>node.y+cardHeight))+42-y,summary:site.network?`${site.network}/${site.prefix}`:undefined}];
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
  const siteById=new Map(sitesOf(topology).map(site=>[site.id,site]));
  const defaultSite=sitesOf(topology)[0].id;
  const owners=new Map(topology.nodes.map(node=>[node.id,node.data.siteId&&siteById.has(node.data.siteId)?node.data.siteId:defaultSite]));
  const nodesBySite=new Map<string,typeof topology.nodes>();
  for(const node of topology.nodes){
    const id=owners.get(node.id)!;
    const members=nodesBySite.get(id)??[];members.push(node);nodesBySite.set(id,members);
  }
  const neighbors=new Map(topology.nodes.map(node=>[node.id,new Set<string>()]));
  for(const edge of topology.edges){neighbors.get(edge.source)?.add(edge.target);neighbors.get(edge.target)?.add(edge.source);}
  const placements = new Map(topology.physical?.placements.map((placement) => [placement.nodeId, placement]) ?? []);
  const racks = new Map(topology.physical?.racks.map((rack) => [rack.id, rack.name]) ?? []);
  const cables = new Map(topology.physical?.cables.map((cable) => [cable.edgeId, cable.medium]) ?? []);
  const rank:Record<Device["kind"],number>={router:0,firewall:1,switch:2,server:3,nas:3,ap:3,pc:4};
  const columns = Math.max(1,Math.min(maximumColumns,Math.max(1,...sites.map(site=>{
    const members=nodesBySite.get(site.id)??[];
    if(view!=="routing")return members.length;
    const tiers=new Map<number,number>();
    for(const node of members)tiers.set(rank[node.data.kind],(tiers.get(rank[node.data.kind])??0)+1);
    return Math.max(1,...tiers.values());
  }))));
  const logicalGap=view==="routing"?(maximumColumns===1?150:116):gapY;
  const width = view==="routing"?Math.max(maximumColumns===1?400:620,columns*(cardWidth+gapX)+gapX+120):columns * cardWidth + (columns + 1) * gapX;
  const external=new Map<string,{site:ReturnType<typeof sitesOf>[number];transport:string;id:string}>();
  const externalLinks=view==="routing"&&onlySite?(topology.siteLinks??[]).filter(link=>{
    const a=owners.get(link.source),b=owners.get(link.target);
    return !!a&&!!b&&a!==b&&(a===onlySite||b===onlySite);
  }):[];
  const knownIds=new Set(devices.keys());
  function declareBoundary(remote:string|undefined,transport:string){
    const site=remote?siteById.get(remote):undefined;
    if(!site)return;
    const key=JSON.stringify([site.id,transport]);
    if(external.has(key))return;
    let id=`external-${external.size}`;
    while(knownIds.has(id))id+="-";
    knownIds.add(id);external.set(key,{site,transport,id});
  }
  for(const link of externalLinks){
    const remote=owners.get(link.source)===onlySite?owners.get(link.target):owners.get(link.source);
    declareBoundary(remote,link.transport);
  }
  const linkPair=(a:string,b:string)=>JSON.stringify([a,b].sort());
  const transportByPair=new Map<string,string>();
  for(const link of externalLinks){const key=linkPair(link.source,link.target);if(!transportByPair.has(key))transportByPair.set(key,link.transport);}
  const physicalBoundaryTransport=new Map<string,string>();
  if(view==="routing"&&onlySite)for(const edge of topology.edges){
    const a=owners.get(edge.source),b=owners.get(edge.target);
    if(!a||!b||a===b||(a!==onlySite&&b!==onlySite))continue;
    const transport=transportByPair.get(linkPair(edge.source,edge.target))??"physical";
    declareBoundary(a===onlySite?b:a,transport);
    physicalBoundaryTransport.set(edge.id,transport);
  }
  const boundaryRows=Math.ceil(external.size/columns);
  [...external.values()].forEach(({site,transport,id},index)=>{
    const count=Math.min(columns,external.size-Math.floor(index/columns)*columns);
    nodes.push({id,hostname:site.name,model:transport.toUpperCase(),kind:"router",detail:site.network?`${site.network}/${site.prefix}`:"—",boundary:true,remoteSiteId:site.id,externalTransport:transport,
      x:(width-count*(cardWidth+gapX)+gapX)/2+(index%columns)*(cardWidth+gapX),y:90+Math.floor(index/columns)*(cardHeight+64)});
  });
  let rowY = 90+(boundaryRows?boundaryRows*(cardHeight+64)+10:0);
  for (const site of sites) {
    const candidates = [...(nodesBySite.get(site.id)??[])]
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
    // L3 follows the path from the edge to access and endpoints. Keep each
    // tier together, even when the equipment was added in a different order.
    const positions=new Map<string,Point>();
    let rows=0;
    if(view==="routing"){
      const tiers=new Map<number,typeof siteNodes>();
      for(const node of siteNodes){
        const tier=rank[node.data.kind];
        const members=tiers.get(tier)??[];members.push(node);tiers.set(tier,members);
      }
      for(const [,tier] of [...tiers].sort(([a],[b])=>a-b)){
        for(let i=0;i<tier.length;i++){
          const row=Math.floor(i/columns), count=Math.min(columns,tier.length-row*columns);
          positions.set(tier[i].id,{x:(width-count*(cardWidth+gapX)+gapX)/2+(i%columns)*(cardWidth+gapX),y:rowY+48+(rows+row)*(cardHeight+logicalGap)});
        }
        rows+=Math.ceil(tier.length/columns);
      }
    }else{
      rows=Math.ceil(siteNodes.length/columns);
    }
    const height = 50 + rows * (cardHeight + logicalGap);
    groups.push({ name: site.name, x: 16, y: rowY, width: width - 32, height, summary:site.network?`${site.network}/${site.prefix}`:undefined });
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
        kind: data.kind, detail, siteId:site.id, vendor:data.vendor,
        ...(data.vdoms?.length?{vdomNames:data.vdoms.map(scope=>scope.name)}:{}),
        summaryLines:[...(data.ospf?[`OSPF · ${data.ospf.routerId}`]:[]),...(data.bgp?[`BGP · AS ${data.bgp.asn}`]:[]),
          ...(data.vdoms??[]).map(scope=>`VDOM ${scope.name}: ${scope.interfaces.join(", ")}`),
          ...(data.vdomLinks??[]).map(link=>`${link.a.vdom} ${link.a.address}/${link.a.prefix} ↔ ${link.b.vdom} ${link.b.address}/${link.b.prefix}`),
          ...(data.firewall?["Firewall"]:[]),...(data.services?.dns?["DNS"]:[]),...(data.services?.dhcp||data.dhcpPools?.length?["DHCP"]:[])],
        zoneDetails:deviceZoneDetails(data),
        zones:[...new Set([...data.ports.filter(port=>port.enabled&&port.zone).map(port=>port.zone!.toUpperCase()),...data.vlans.map(vlan=>"VLAN "+vlan.id+" "+vlan.name),...data.ports.filter(port=>port.enabled&&port.mode==="access"&&!data.vlans.some(vlan=>vlan.id===port.vlan)).map(port=>"VLAN "+port.vlan)])],
        x: positions.get(id)?.x ?? gapX + index % columns * (cardWidth + gapX),
        y: positions.get(id)?.y ?? rowY + 48 + Math.floor(index / columns) * (cardHeight + gapY),
      });
    });
    rowY += height + 24;
  }
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const links: DiagramLink[] = [];
  for (const edge of topology.edges) {
    let source = byId.get(edge.source), target = byId.get(edge.target);
    const boundaryTransport=physicalBoundaryTransport.get(edge.id);
    if(boundaryTransport&&(!source||!target)){
      const remote=source?owners.get(edge.target):target?owners.get(edge.source):undefined;
      const marker=external.get(JSON.stringify([remote,boundaryTransport]));
      if(marker){if(!source)source=byId.get(marker.id);else if(!target)target=byId.get(marker.id);}
    }
    if (!source || !target) continue;
    const a = devices.get(edge.source)?.ports.find((port) => port.name === edge.sourceHandle);
    const b = devices.get(edge.target)?.ports.find((port) => port.name === edge.targetHandle);
    const vlans=[...new Set([a,b].flatMap(port=>port?.mode==="access"?[port.vlan]:[]))];
    const caption=[...new Set([a,b].flatMap(port=>port?.zone?[port.zone.toUpperCase()]:[])),...(vlans.length?["VLAN "+vlans.join(",")]:[]),...([a,b].some(port=>port?.mode==="trunk")?["Trunk"]:[])].join(" · ");
    const detail = view==="routing"
      ? `${devices.get(edge.source)?.hostname??source.hostname} · ${interfaceLines(a).join(" · ")} ↔ ${devices.get(edge.target)?.hostname??target.hostname} · ${interfaceLines(b).join(" · ")}`
      : `${source.hostname} ${portLabel(a, view)} ↔ ${target.hostname} ${portLabel(b, view)}` +
      (view === "physical" ? ` · ${cables.get(edge.id) ?? "medium ?"}` : "") +
      (!a?.enabled || !b?.enabled ? " · disabled" : "");
    links.push({ number: links.length + 1, source, target, detail, logical: false, caption, members:[edge.id],
      ...(view==="routing"?{sourceLabel:interfaceLines(a),targetLabel:interfaceLines(b)}:{}) });
  }
  if (view === "routing")
    for (const edge of topology.siteLinks ?? []) {
      let source = byId.get(edge.source), target = byId.get(edge.target);
      if(onlySite&&(!source||!target)){
        const remote=source?owners.get(edge.target):target?owners.get(edge.source):undefined;
        const boundary=external.get(JSON.stringify([remote,edge.transport]));
        if(boundary){if(!source)source=byId.get(boundary.id);else if(!target)target=byId.get(boundary.id);}
      }
      if (source && target)
        links.push({ number: links.length + 1, source, target, detail: `${devices.get(edge.source)?.hostname??source.hostname} ↔ ${devices.get(edge.target)?.hostname??target.hostname} · ${edge.transport.toUpperCase()} (logical)`, logical: true, transport:edge.transport, members:[edge.id] });
    }
  const graphHeight = Math.max(rowY, 170);
  const height = graphHeight + 68 + links.length * 22;
  return { view, title: `${project.name} · ${diagramTitles[view]}`, width, height, graphHeight, nodes, links, groups,
    ...(view==="routing"||view==="switching"?{networks:networkInventory(project,onlySite)}:{}) };
}

function buildMultisiteDiagram(project: Project,maximumColumns:number): Diagram {
  const {topology}=project;
  const sites=sitesOf(topology);
  const siteIds=new Set(sites.map(site=>site.id));
  const owners=new Map(topology.nodes.map(node=>[node.id,node.data.siteId&&siteIds.has(node.data.siteId)?node.data.siteId:sites[0].id]));
  const counts=new Map<string,{devices:number;gateways:number}>();
  for(const node of topology.nodes){
    const id=owners.get(node.id)!;const count=counts.get(id)??{devices:0,gateways:0};
    count.devices++;if(node.data.kind==="router"||node.data.kind==="firewall")count.gateways++;counts.set(id,count);
  }
  const degree=new Map(sites.map(site=>[site.id,new Set<string>()]));
  for(const link of [...topology.edges,...(topology.siteLinks??[])]){
    const a=owners.get(link.source),b=owners.get(link.target);
    if(a&&b&&a!==b){degree.get(a)?.add(b);degree.get(b)?.add(a);}
  }
  const ordered=[...sites].sort((a,b)=>(degree.get(b.id)?.size??0)-(degree.get(a.id)?.size??0)||a.name.localeCompare(b.name));
  const hub=ordered.length>2&&(degree.get(ordered[0].id)?.size??0)>1;
  const columns=Math.max(1,Math.min(maximumColumns,Math.ceil(Math.sqrt(sites.length-(hub?1:0)))));
  const rows:typeof sites[]=hub?[[ordered[0]]]:[];
  const remaining=hub?ordered.slice(1):ordered;
  for(let i=0;i<remaining.length;i+=columns)rows.push(remaining.slice(i,i+columns));
  const width=Math.max(400,columns*(cardWidth+100));
  const positions=new Map(rows.flatMap((row,y)=>row.map((site,x)=>[site.id,{
    x:(width-row.length*(cardWidth+100))/2+50+x*(cardWidth+100),y:105+y*(cardHeight+104)
  }] as const)));
  const networks=networkInventory(project);
  const nodes:DiagramNode[]=ordered.map(site=>{
    const {devices,gateways}=counts.get(site.id)??{devices:0,gateways:0};
    return {id:site.id,siteId:site.id,hostname:site.name,kind:"router",model:`${devices} devices · ${gateways} gateways`,
      detail:site.network?`${site.network}/${site.prefix}`:"—",deviceCount:devices,gatewayCount:gateways,...positions.get(site.id)!};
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
  for(const link of topology.siteLinks??[]) add(owners.get(link.source)??"",owners.get(link.target)??"",link.transport,link.id);
  const graphHeight=Math.max(220,105+rows.length*(cardHeight+104));
  const links=[...grouped.values()];
  return {view:"multisite",title:`${project.name} · ${diagramTitles.multisite}`,width,height:graphHeight+68+links.length*22,graphHeight,nodes,links,groups:[],networks};
}

export interface DiagramPath {
  links: DiagramLink[];
  points: Point[];
  path: string;
  label?: Point;
  anchor?: Point;
  text: string;
  annotations?: {x:number;y:number;lines:string[];anchor?:Point}[];
  gaps?: Point[];
  conflict?: boolean;
}

/** Place interface notes beside their sockets without covering equipment or other notes. */
function placeInterfaceNotes(diagram:Diagram, raw:{links:DiagramLink[];points:Point[]}[]) {
  const occupied=[...diagram.nodes.map(node=>({x:node.x,y:node.y,width:cardWidth,height:cardHeight})),
    ...diagram.groups.map(group=>({x:group.x+8,y:group.y+5,width:Math.min(group.width-16,Math.max(145,group.name.length*9+22)),height:40}))];
  const result=new Map<number,NonNullable<DiagramPath["annotations"]>>();
  if(diagram.view!=="routing"||raw.length>100)return result;
  for(let index=0;index<raw.length;index++){
    const route=raw[index],link=route.links[0],notes:NonNullable<DiagramPath["annotations"]>=[];
    for(const [lines,anchor] of [[link.sourceLabel,route.points[0]],[link.targetLabel,route.points.at(-1)]] as const){
      if(!lines?.length||!anchor)continue;
      const shown=lines.slice(0,4).map((line,i)=>compact(i===0&&route.links.length>1?`${line} +${route.links.length-1}`:line,34));
      const width=Math.max(36,...shown.map(line=>line.length*6.3+16)),height=shown.length*14+12;
      const candidates:Point[]=[];
      const neighbor=anchor===route.points[0]?route.points[1]:route.points.at(-2);
      const outward=neighbor&&neighbor.y<anchor.y?-1:1;
      for(const distance of [8,20,40,64,96]){
        const y=outward>0?anchor.y+distance:anchor.y-height-distance;
        for(const side of [12,25,48])candidates.push({x:anchor.x+side,y},{x:anchor.x-width-side,y});
      }
      for(const distance of [10,28,52,84,120,168]){
        candidates.push({x:anchor.x+distance,y:anchor.y-height/2},{x:anchor.x-distance-width,y:anchor.y-height/2},
          {x:anchor.x-width/2,y:anchor.y+distance},{x:anchor.x-width/2,y:anchor.y-distance-height});
      }
      const crossings=(point:Point)=>raw.reduce((count,other,otherIndex)=>count+other.points.slice(1).filter((b,i)=>{
        const a=other.points[i];
        return Math.max(a.x,b.x)>point.x&&Math.min(a.x,b.x)<point.x+width&&Math.max(a.y,b.y)>point.y&&Math.min(a.y,b.y)<point.y+height;
      }).length*(otherIndex===index?1:3),0);
      const chosen=candidates.filter(p=>p.x>=4&&p.y>=4&&p.x+width<=diagram.width-4&&p.y+height<=diagram.graphHeight-4)
        .filter(p=>(p.y+height/2-anchor.y)*outward>=-1)
        .filter(p=>!occupied.some(box=>p.x<box.x+box.width+4&&p.x+width+4>box.x&&p.y<box.y+box.height+4&&p.y+height+4>box.y))
        .map(point=>({point,score:crossings(point)*1000+Math.hypot(point.x+width/2-anchor.x,point.y+height/2-anchor.y)}))
        .sort((a,b)=>a.score-b.score)[0]?.point;
      if(!chosen)continue;
      notes.push({...chosen,lines:shown,anchor});
      occupied.push({...chosen,width,height});
    }
    if(notes.length)result.set(index,notes);
  }
  return result;
}

/** One visible path per device pair and transport. The register keeps every cable. */
export function diagramPaths(diagram:Diagram, optimized?:boolean):DiagramPath[] {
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
  const usePlanner=optimized??specs.length<=200;
  const planned=usePlanner?planCableRoutes(specs,boxes):new Map<string,PlannedCable>();
  if(!usePlanner){
    for(const request of specs){
      const {id,start,end,a,b,sourceSide,targetSide,offset}=request;
      const points=routePortCable(start,end,a,b,sourceSide,targetSide,offset,boxes);
      planned.set(id,points?{points,gaps:[]}:unresolvedCable(request));
    }
    markCableCrossings(specs,planned);
  }
  const raw=specs.map((request,index)=>{
    const links=groups[index],first=links[0];
    const {start,end,a,b,sourceSide,targetSide,offset}=request;
    const plan=planned.get(request.id);
    const direct=plan?.points??routePortCable(start,end,a,b,sourceSide,targetSide,offset,boxes);
    const points:Point[]=direct??unresolvedCable(request).points;
    const rounded=roundedPortCable(points);
    const captions=[...new Set(links.map(link=>link.caption).filter(Boolean))];
    const count=links.reduce((sum,link)=>sum+(link.members?.length??1),0);
    const text=first.transport ? `${first.transport.toUpperCase()}${count>1 ? " ×"+count : ""}` :
      `#${first.number}${links.length>1 ? " +"+(links.length-1) : ""}${captions.length===1?" · "+captions[0]:""}`;
    const segments:CableSegment[]=points.slice(1).map((point,i)=>[points[i],point]);
    return {links,points,path:rounded.path,preferred:{x:rounded.labelX,y:rounded.labelY},text,segments,gaps:plan?.gaps,conflict:plan?.conflict||!direct};
  });
  const annotations=placeInterfaceNotes(diagram,raw);
  const annotationBoxes=[...annotations.values()].flatMap(notes=>notes.map(note=>({x:note.x,y:note.y,width:Math.max(36,...note.lines.map(line=>line.length*6.3+16)),height:note.lines.length*14+12})));
  const groupHeaders=diagram.groups.map(group=>({x:group.x+8,y:group.y+5,width:Math.min(group.width-16,Math.max(145,group.name.length*9+22)),height:40}));
  const labels=placeCableLabels(raw.map((route,index)=>({id:String(index),text:route.text+(route.links[0].logical?"    ":""),members:[],priority:route.links[0].logical?3:2,
    fontSize:10,color:"#7891ad",preferred:route.preferred,segments:route.segments,route:route.segments})),[...boxes,...annotationBoxes,...groupHeaders]);
  const labelById=new Map(labels.map(label=>[label.id,label]));
  return raw.map((route,index)=>{
    const placement=labelById.get(String(index));
    return {links:route.links,points:route.points,path:route.path,text:route.text,
      ...(annotations.has(index)?{annotations:annotations.get(index)}:{}),
      ...(route.gaps?.length?{gaps:route.gaps}:{}),...(route.conflict?{conflict:true}:{}),
      ...(placement?{label:{x:placement.x,y:placement.y},anchor:placement.anchor}: {})};
  });
}
function escapeXml(value: string) {
  return [...value].filter((char) => char.charCodeAt(0) >= 32 || ["\t", "\r", "\n"].includes(char)).join("")
    .replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[char]!);
}

export function diagramNetworkText(network:DiagramNetwork,language:"fr"|"en") {
  const kind=network.kind==="management"?(language==="fr"?"Gestion":"Management"):network.kind.toUpperCase();
  return `${network.site} · ${kind} · ${network.label} · ${network.cidrs?.join(", ") || (language==="fr"?"Sous-réseau non déclaré":"Subnet unspecified")}`;
}
function registerRows(diagram: Diagram, lines=diagram.links.map(link=>`#${link.number}  ${link.detail}`)): string[] {
  const limit=Math.max(24,Math.floor((diagram.width-60)/7));
  return lines.flatMap(line=>{
    let remaining=line,rows:string[]=[];
    while(remaining.length>limit){
      const separator=remaining.lastIndexOf(" ",limit);
      const end=separator>limit/2?separator:limit;
      rows.push(remaining.slice(0,end));remaining=remaining.slice(end).trimStart();
    }
    if(remaining)rows.push(remaining);
    return rows;
  });
}
function diagramExportHeight(diagram:Diagram,language:"fr"|"en") {
  const networks=registerRows(diagram,(diagram.networks??[]).map(network=>diagramNetworkText(network,language)));
  return Math.max(diagram.height,diagram.graphHeight+68+registerRows(diagram).length*18+(networks.length?44+networks.length*18:0));
}

export function diagramDocumentTitle(diagram:Diagram,language:"fr"|"en") {
  if(language==="en"||!diagram.view)return diagram.title;
  const titles:Record<DiagramView,string>={physical:"Physique / L1",switching:"Commutation / L2",routing:"Architecture logique / L3",multisite:"Multisite / WAN"};
  const suffix=` · ${diagramTitles[diagram.view]}`;
  return diagram.title.endsWith(suffix)?diagram.title.slice(0,-suffix.length)+` · ${titles[diagram.view]}`:diagram.title;
}

export function diagramSvg(diagram: Diagram, language:"fr"|"en"="en", paths=diagramPaths(diagram)) {
  const text = (value: string, x: number, y: number, color = "#18324f", size = 14, weight = 400) =>
    `<text x="${x}" y="${y}" font-size="${size}" font-weight="${weight}" fill="${color}">${escapeXml(value)}</text>`;
  const architectural=diagram.view==="routing"||diagram.view==="multisite";
  const height=diagramExportHeight(diagram,language),tr=(fr:string,en:string)=>language==="fr"?fr:en;
  const networkRows=registerRows(diagram,(diagram.networks??[]).map(network=>diagramNetworkText(network,language)));
  const networkY=diagram.graphHeight+76+registerRows(diagram).length*18;
  const title=diagramDocumentTitle(diagram,language);
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${diagram.width}" height="${height}" viewBox="0 0 ${diagram.width} ${height}" role="img">`,
    `<title>${escapeXml(title)}</title>`,
    "<g font-family='system-ui, Arial, sans-serif'>",
    `<rect width="${diagram.width}" height="${height}" fill="#fff"/>`,
    text(compact(title, Math.max(20,Math.floor((diagram.width-60)/13))), 30, 38, "#233c48", 22, 700),
    text(compact(tr("Network Studio · Plan réseau · Registre des liaisons ci-dessous","Network Studio · Network diagram · Link register below"),Math.floor((diagram.width-60)/6.2)), 30, 59, "#536671", 11),
    `<line x1="30" y1="70" x2="${diagram.width-30}" y2="70" stroke="#b6c4ca"/>`,
    ...diagram.groups.map((group) =>
      `<rect x="${group.x}" y="${group.y}" width="${group.width}" height="${group.height}" fill="#f8fafb" stroke="#aebec6" stroke-dasharray="5 4"/>` +
      text(compact(group.name, Math.max(10,Math.floor((group.width-28)/8))), group.x + 14, group.y + 24, "#304b5a", 15, 650)+
      (group.summary?text(compact(group.summary,Math.floor((group.width-28)/6.4)),group.x+14,group.y+40,"#536671",10):"")),
    ...paths.map((route,index)=>{
      const gaps=route.gaps??[],mask=gaps.length?`<defs><mask id="cross-${index}" maskUnits="userSpaceOnUse" x="0" y="0" width="${diagram.width}" height="${diagram.graphHeight}"><rect width="${diagram.width}" height="${diagram.graphHeight}" fill="white"/>${gaps.map(point=>`<circle cx="${point.x}" cy="${point.y}" r="${CABLE_GAP_RADIUS}" fill="black"/>`).join("")}</mask></defs>`:"";
      return mask+`<path d="${route.path}" fill="none" stroke="${route.conflict?"#a2482d":route.links[0].logical?"#70589a":"#536b78"}" stroke-width="2"${route.links[0].logical||route.conflict?' stroke-dasharray="7 5"':""}${gaps.length?` mask="url(#cross-${index})"`:""}/>`;
    }),
    ...diagram.nodes.map((node) =>
      architectural?`<g><title>${escapeXml([node.hostname,node.model,node.detail,...(node.zones??[]),...(node.summaryLines??[])].join(" · "))}</title><rect x="${node.x}" y="${node.y}" width="250" height="108" rx="2" fill="white" stroke="#8297a1"/>`+
        diagramSymbol(node.boundary?(node.externalTransport==="physical"?"site":"wan"):diagram.view==="multisite"?"site":node.kind,node.x+10,node.y+9,40)+
        text(compact(node.hostname,23),node.x+58,node.y+25,"#233c48",16,700)+
        text(compact(node.model,30),node.x+58,node.y+42,"#536671",11)+
        `<line x1="${node.x+10}" y1="${node.y+57}" x2="${node.x+240}" y2="${node.y+57}" stroke="#d5dee2"/>`+
        text(compact(node.detail,36),node.x+12,node.y+75,"#304b5a",12,550)+
        (diagramZoneLine(node).kind?`<rect x="${node.x+12}" y="${node.y+84}" width="3" height="13" fill="${diagramZoneColors[diagramZoneLine(node).kind!]}"/>`:"")+
        text(compact(diagramZoneLine(node).text,38),node.x+(diagramZoneLine(node).kind?20:12),node.y+94,"#536671",10)+"</g>":
      `<rect x="${node.x}" y="${node.y}" width="${cardWidth}" height="${cardHeight}" rx="2" fill="white" stroke="#b8c9da"/>` +
      `<rect x="${node.x}" y="${node.y}" width="7" height="${cardHeight}" rx="3" fill="${kindColor[node.kind]}"/>` +
      text(compact(node.hostname, 25), node.x + 15, node.y + 27, "#18324f", 18, 700) +
      text(compact(node.model, 32), node.x + 15, node.y + 49, "#536d88", 12) +
      text(compact(node.detail, 34), node.x + 15, node.y + 76, "#2165ad", 12) +
      text(compact((node.zones??[]).join(" · "), 36), node.x+15,node.y+96,node.zones?.includes("DMZ")?"#b45138":"#536d88",10)),
    ...paths.flatMap(route=>{
      if(!route.label)return [];
      const {x,y}=route.label,cloud=architectural&&route.links[0].logical&&!!route.links[0].transport,width=Math.max(26,route.text.length*7+10)+(cloud?24:0);
      return (route.anchor?`<line x1="${route.anchor.x}" y1="${route.anchor.y}" x2="${x}" y2="${y}" stroke="#7891ad"/>`:"")+`<rect x="${x-width/2}" y="${y-10}" width="${width}" height="20" rx="2" fill="white" stroke="#7891ad"/>`+
        (cloud?diagramSymbol("wan",x-width/2+3,y-10,20):"")+`<text x="${x+(cloud?10:0)}" y="${y+4}" text-anchor="middle" font-size="10" fill="#18324f">${escapeXml(route.text)}</text>`;
    }),
    ...paths.flatMap(route=>(route.annotations??[]).map(annotation=>{
      const {x,y,lines,anchor}=annotation,w=Math.max(36,...lines.map(line=>line.length*6.3+16)),h=lines.length*14+12;
      return (anchor?`<line x1="${anchor.x}" y1="${anchor.y}" x2="${x+w/2}" y2="${y+h/2}" stroke="#8297a1"/>`:"")+
        `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="2" fill="white" stroke="#aebec6"/>`+
        lines.map((line,index)=>text(line,x+8,y+15+index*14,"#304b5a",11,index===0?650:400)).join("");
    })),
    `<line x1="30" y1="${diagram.graphHeight+6}" x2="${diagram.width-30}" y2="${diagram.graphHeight+6}" stroke="#b6c4ca"/>`,
    text(tr("Registre des liaisons","Link register"), 30, diagram.graphHeight + 26, "#18324f", 17, 650),
    ...registerRows(diagram).map((line, index) => text(line, 30, diagram.graphHeight + 52 + index * 18,"#304b5a",12)),
    ...(networkRows.length?[text(tr("Registre des réseaux","Network register"),30,networkY,"#18324f",17,650),...networkRows.map((line,index)=>text(line,30,networkY+22+index*18,"#304b5a",12))]:[]),
    "</g></svg>",
  ].join("\n");
}

/** Rasterize only the locally generated SVG. Bound memory consumption on mobile. */
export function diagramPng(diagram: Diagram,language:"fr"|"en"="en",paths?:DiagramPath[]): Promise<Blob> { return rasterizeDiagramSvg(diagramSvg(diagram,language,paths),diagram.width,diagramExportHeight(diagram,language)); }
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
