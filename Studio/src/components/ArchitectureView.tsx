import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { Minus, Plus, Maximize, Network, Move, MousePointer2 } from "lucide-react";
import { buildDiagram, diagramZoneLine, type DiagramNetworkKind } from "../network/diagrams";
import { useDiagramPaths } from "./useDiagramPaths";
import { CABLE_GAP_RADIUS, pickCableAtPoint, type CableLabelEntry } from "../network/cableLabelLayout";
import { diagramSymbol } from "../network/diagramSymbols";
import type { DiagramPosition, Project } from "../network/projects";

export function ArchitectureView({project,mode,site,language,onDevice,onSite,onLinks,onLogical,onArrange}:{
  project:Project; mode:"logical"|"sites"; site?:string; language:"fr"|"en";
  onDevice:(id:string)=>void; onSite:(id:string)=>void; onLinks:(ids:string[])=>void; onLogical:()=>void; onArrange:(positions:DiagramPosition[])=>void;
}) {
  const viewRef=useRef<HTMLDivElement>(null);
  const maskPrefix=useId().replace(/[^a-zA-Z0-9_-]/g,"");
  const [available,setAvailable]=useState({width:800,height:500});
  const [zoom,setZoom]=useState<number|null>(null);
  const [selectedPath,setSelectedPath]=useState<string|null>(null);
  const [editingLayout,setEditingLayout]=useState(false);
  const [drag,setDrag]=useState<{id:string;startX:number;startY:number;originX:number;originY:number;x:number;y:number}|null>(null);
  // Automatic arrangements adapt to a phone; explicitly saved positions remain independent.
  const columns=available.width<600?1:4;
  const diagram=useMemo(()=>buildDiagram(project,mode==="sites"?"multisite":"routing",site,columns),[project,mode,site,columns]);
  const {paths,pending,failed}=useDiagramPaths(diagram);
  const pickEntries=useMemo<CableLabelEntry[]>(()=>paths.map(route=>{
    const id=JSON.stringify([mode,site??"",route.links[0].source.id,route.links[0].target.id,route.links[0].transport??route.links[0].logical,route.links.flatMap(link=>link.members??[]).sort()]);
    const segments=route.points.slice(1).map((point,index):[typeof point,typeof point]=>[route.points[index],point]);
    return {id,text:"",members:[],priority:1,fontSize:10,color:"",preferred:route.points[0],route:segments,segments,pickSegments:segments.map(segment=>({segment})),gaps:route.gaps,logical:true};
  }),[paths,mode,site]);
  const selected=paths[pickEntries.findIndex(entry=>entry.id===selectedPath)];
  const selectedPhysical=selected?.links.filter(link=>!link.logical).flatMap(link=>link.members??[])??[];
  useEffect(()=>{
    const element=viewRef.current;
    if(!element)return;
    const observer=new ResizeObserver(([entry])=>{
      const width=Math.round(entry.contentRect.width),height=Math.round(entry.contentRect.height);
      setAvailable(previous=>previous.width===width&&previous.height===height?previous:{width,height});
    });
    observer.observe(element);
    return ()=>observer.disconnect();
  },[]);
  const tr=(fr:string,en:string)=>language==="fr"?fr:en;
  const fitWidth=(available.width-24)/diagram.width;
  const fit=Math.min(fitWidth,(available.height-24)/diagram.graphHeight);
  const scale=zoom??Math.min(1,Math.max(0.72,columns===1?fitWidth:fit));
  const view=mode==="sites"?"multisite":"routing";
  const scope=mode==="logical"?site:undefined;
  const moveNode=(id:string,x:number,y:number)=>onArrange(diagram.nodes.filter(node=>!node.boundary).map(node=>({view,site:scope,id:node.id,x:node.id===id?x:node.x,y:node.id===id?y:node.y})));
  const snap=(value:number,min:number)=>Math.max(min,Math.min(1_000_000,Math.round(value/10)*10));
  const keyboard=(event:KeyboardEvent,action:()=>void)=>{if(event.key==="Enter"||event.key===" "){event.preventDefault();action();}};
  const changeZoom=(factor:number)=>setZoom(Math.min(3,Math.max(0.15,scale*factor)));
  const networkKinds:DiagramNetworkKind[]=["vlan","dmz","management","vdom","vdom-link"];
  const networkKindLabel=(kind:DiagramNetworkKind)=>kind==="vlan"?"VLAN":kind==="dmz"?"DMZ":kind==="vdom"?"VDOM":kind==="vdom-link"?"Inter-VDOM":tr("Gestion","Management");
  const networks=diagram.networks??[];
  return <div className="architecture-view">
    <div className="architecture-scroll" ref={viewRef} aria-busy={pending}>
      <svg className={`architecture-svg ${editingLayout?"layout-editing":""}`} width={diagram.width*scale} height={diagram.graphHeight*scale}
        viewBox={`0 0 ${diagram.width} ${diagram.graphHeight}`} role="group" aria-label={mode==="sites"?tr("Architecture multisite","Multisite architecture"):tr("Architecture logique","Logical architecture")}>
        {diagram.groups.map(group=><g key={group.name+"-"+group.y} className="architecture-site-frame" aria-hidden="true">
          <rect className="architecture-group" x={group.x} y={group.y} width={group.width} height={group.height} rx="4"/>
          <text className="architecture-group-title" x={group.x+14} y={group.y+25}>{group.name}</text>
          {group.summary&&<text className="architecture-group-summary" x={group.x+14} y={group.y+40}>{group.summary}</text>}
        </g>)}
        {paths.map((route,index)=>{
          const number=route.links[0].number;
          const key=pickEntries[index].id;
          const select=()=>{if(!editingLayout)setSelectedPath(key);};
          const maskId=`${maskPrefix}-cross-${number}`;
          return <g key={key} className={`architecture-link ${route.links[0].logical?"logical":""} ${route.conflict?"conflict":""} ${selectedPath===key?"selected":selected?"muted-path":""}`}>
            {!!route.gaps?.length&&<defs><mask id={maskId} maskUnits="userSpaceOnUse" x="0" y="0" width={diagram.width} height={diagram.graphHeight}>
              <rect width={diagram.width} height={diagram.graphHeight} fill="white"/>
              {route.gaps.map((point,index)=><circle key={index} cx={point.x} cy={point.y} r={CABLE_GAP_RADIUS} fill="black"/>)}
            </mask></defs>}
            <path d={route.path} className="architecture-line" mask={route.gaps?.length?`url(#${maskId})`:undefined}/>
            <path d={route.path} className="architecture-hit" vectorEffect="non-scaling-stroke" onClick={event=>{
              if(editingLayout)return;
              const transform=event.currentTarget.getScreenCTM();
              if(!transform){select();return;}
              const point=new DOMPoint(event.clientX,event.clientY).matrixTransform(transform.inverse());
              const closest=pickCableAtPoint(pickEntries,point,scale);
              if(closest?.logicalId)setSelectedPath(closest.logicalId);
            }} role="button" aria-label={route.links.map(link=>link.detail).join("; ")} tabIndex={0} onKeyDown={event=>keyboard(event,select)}/>
          </g>;
        })}
        {diagram.nodes.map(node=>{
          const action=()=>{if(!editingLayout){if(node.boundary&&node.remoteSiteId)onSite(node.remoteSiteId);else if(mode==="sites")onSite(node.id);else onDevice(node.id);}};
          const active=drag?.id===node.id;
          const transform=active?`translate(${drag.x-node.x} ${drag.y-node.y})`:undefined;
          const lines=[node.detail,[...(node.zones??[]),...(node.summaryLines??[])].join(" · ")];
          const title=node.hostname.length>23?node.hostname.slice(0,22)+"…":node.hostname;
          const model=mode==="sites"?`${node.deviceCount} ${tr("équip.","devices")} · ${node.gatewayCount} ${node.gatewayCount===1?tr("passerelle","gateway"):tr("passerelles","gateways")}`:node.externalTransport==="physical"?tr("Liaison physique","Physical link"):node.model||node.vendor||"";
          const compact=(value:string,n:number)=>value.length>n?value.slice(0,n-1)+"…":value;
          const zone=diagramZoneLine(node);
          return <g key={node.id} className={`architecture-node kind-${node.kind}${node.boundary?" boundary":""}${active?" dragging":""}`} transform={transform} role="button" tabIndex={0}
            aria-label={`${node.hostname} · ${mode==="sites"||node.boundary?tr("Ouvrir le site","Open site"):tr("Configurer","Configure")}`}
            onClick={action} onKeyDown={event=>{if(editingLayout&&!node.boundary){const delta:Record<string,[number,number]>={ArrowLeft:[-10,0],ArrowRight:[10,0],ArrowUp:[0,-10],ArrowDown:[0,10]};if(delta[event.key]){event.preventDefault();const [dx,dy]=delta[event.key];moveNode(node.id,snap(node.x+dx,20),snap(node.y+dy,90));}}else keyboard(event,action);}}
            onPointerDown={event=>{if(!editingLayout||node.boundary)return;event.preventDefault();event.currentTarget.setPointerCapture(event.pointerId);setDrag({id:node.id,startX:event.clientX,startY:event.clientY,originX:node.x,originY:node.y,x:node.x,y:node.y});}}
            onPointerMove={event=>{if(drag?.id!==node.id)return;setDrag({...drag,x:snap(drag.originX+(event.clientX-drag.startX)/scale,20),y:snap(drag.originY+(event.clientY-drag.startY)/scale,90)});}}
            onPointerCancel={()=>setDrag(null)} onPointerUp={event=>{if(drag?.id!==node.id)return;event.preventDefault();const x=snap(drag.originX+(event.clientX-drag.startX)/scale,20),y=snap(drag.originY+(event.clientY-drag.startY)/scale,90);setDrag(null);if(x!==drag.originX||y!==drag.originY)moveNode(node.id,x,y);}}>
            <title>{[node.hostname,node.model,...lines].join(" · ")}</title>
            <rect x={node.x} y={node.y} width={250} height={108} rx="4" className="architecture-card"/>
            <g aria-hidden="true" dangerouslySetInnerHTML={{__html:diagramSymbol(node.boundary?(node.externalTransport==="physical"?"site":"wan"):mode==="sites"?"site":node.kind,node.x+10,node.y+9,40)}}/>
            <text x={node.x+58} y={node.y+25} className="architecture-name">{title}</text>
            <text x={node.x+58} y={node.y+42} className="architecture-detail">{compact(model,30)}</text>
            <line x1={node.x+10} y1={node.y+57} x2={node.x+240} y2={node.y+57} className="architecture-divider"/>
            <text x={node.x+12} y={node.y+75} className="architecture-address">{compact(node.detail,36)}</text>
            {mode==="sites" || node.boundary
              ? <text x={node.x+12} y={node.y+94} className="architecture-zone">{compact((node.summaryLines??[]).join(" · "),40)}</text>
              : <g>
                  {zone.kind ? <>
                    <rect x={node.x+12} y={node.y+85} width="3" height="13" className={`architecture-zone-mark ${zone.kind}`}/>
                    <text x={node.x+20} y={node.y+95} className="architecture-zone">
                      {compact(zone.text,38)}
                    </text>
                  </> : <text x={node.x+12} y={node.y+95} className="architecture-zone">{compact(zone.text,40)}</text>}
                </g>}
          </g>;
        })}
        {paths.map((route,index)=>{
          if(!route.label)return null;
          const {x,y}=route.label,cloud=route.links[0].logical && !!route.links[0].transport;
          const width=Math.max(26,route.text.length*7+10)+(cloud?24:0);
          const key=pickEntries[index].id;
          return <g key={key} className={`architecture-link-label selectable${selectedPath===key?" selected":selected?" muted-path":""}`} aria-hidden="true" onClick={()=>{if(!editingLayout)setSelectedPath(key);}}>
            {route.anchor&&<line x1={route.anchor.x} y1={route.anchor.y} x2={x} y2={y} className="architecture-label-leader"/>}
            <rect x={x-width/2} y={y-10} width={width} height={20} rx="3"/>
            {cloud&&<g dangerouslySetInnerHTML={{__html:diagramSymbol("wan",x-width/2+3,y-10,20)}}/>}
            <text x={x+(cloud?10:0)} y={y+4} textAnchor="middle">{language==="fr"?route.text.replace(/^PHYSICAL/,"CÂBLES"):route.text}</text>
          </g>;
        })}
        {paths.flatMap((route,routeIndex)=>(route.annotations??[]).map((annotation,index)=>{
          const {x,y,lines,anchor}=annotation,w=Math.max(36,...lines.map(line=>line.length*6.3+16)),h=lines.length*14+12;
          const key=pickEntries[routeIndex].id;
          return <g key={key+"-note-"+index} className={`architecture-annotation${selectedPath===key?" selected":selected?" muted-path":""}`} aria-hidden="true" onClick={()=>{if(!editingLayout)setSelectedPath(key);}}>
            {anchor&&<line x1={anchor.x} y1={anchor.y} x2={x+w/2} y2={y+h/2}/>}
            <rect x={x} y={y} width={w} height={h} rx="2"/>
            {lines.map((line,i)=><text key={i} x={x+8} y={y+15+i*14}>{line}</text>)}
          </g>;
        }))}
        {!diagram.nodes.length&&<text className="architecture-name" x={32} y={100}>{tr("Aucun équipement","No devices")}</text>}
      </svg>
    </div>
    {(pending||failed)&&<div className="architecture-calculation" role="status">{pending?tr("Calcul des liaisons…","Calculating links…"):tr("Les liaisons n’ont pas pu être calculées.","Links could not be calculated.")}</div>}
    {!!networks.length&&<details className="architecture-networks">
      <summary>
        <span className="architecture-networks-title">{tr("Réseaux déclarés","Declared networks")}</span>
        {networkKinds.map(kind=>{const count=networks.filter(item=>item.kind===kind).length;return count?<span key={kind} className={`architecture-network-key ${kind}`}>{networkKindLabel(kind)} · {count}</span>:null;})}
      </summary>
      <div className="architecture-networks-list">
        {[...new Set(networks.map(item=>item.siteId))].map(id=>{
          const entries=networks.filter(item=>item.siteId===id);
          return <section key={id}><h4>{entries[0].site}</h4>
            {entries.map(item=><div key={item.kind+":"+item.label} className="architecture-network-row">
              <span className={`architecture-network-key ${item.kind}`}>{networkKindLabel(item.kind)}</span>
              <span>{item.label}</span><code>{item.cidrs?.join(" · ")||"—"}</code>
            </div>)}
          </section>;
        })}
      </div>
    </details>}
    <div className="architecture-controls" aria-label={tr("Zoom de la vue","View zoom")}>
      <button title={tr("Zoom arrière","Zoom out")} aria-label={tr("Zoom arrière","Zoom out")} onClick={()=>changeZoom(0.8)}><Minus size={16}/></button>
      <button title={tr("Zoom avant","Zoom in")} aria-label={tr("Zoom avant","Zoom in")} onClick={()=>changeZoom(1.25)}><Plus size={16}/></button>
      <button title={tr("Ajuster","Fit view")} aria-label={tr("Ajuster","Fit view")} onClick={()=>setZoom(Math.max(0.15,Math.min(1,fit)))}><Maximize size={16}/></button>
      <span>{Math.round(scale*100)}%</span>
      <button className="architecture-arrange" title={tr("Organiser la vue","Arrange view")} aria-pressed={editingLayout} onClick={()=>{setEditingLayout(value=>!value);setSelectedPath(null);}}><Move size={16}/><span>{tr("Organiser","Arrange")}</span></button>
    </div>
    <div className="architecture-caption">{editingLayout ? <><Move size={14}/><span>{tr("Glissez les équipements pour organiser la vue.","Drag devices to arrange the view.")}</span><button onClick={()=>onArrange([])}>{tr("Automatique","Automatic")}</button><button onClick={()=>setEditingLayout(false)}>{tr("Terminer","Done")}</button></> : selected ? <><Network size={14}/><span className="architecture-selected-text">{selected.links[0].source.hostname} ↔ {selected.links[0].target.hostname} · {selected.links[0].transport?.toUpperCase()??`${selectedPhysical.length} ${tr("liaison(s)","link(s)")}`}</span><button onClick={()=>selectedPhysical.length?onLinks(selectedPhysical):onLogical()}>{tr("Détails","Details")}</button><button aria-label={tr("Désélectionner","Clear selection")} onClick={()=>setSelectedPath(null)}>×</button></>:<><MousePointer2 size={14}/><span>{mode==="sites"?tr("Sélectionnez un site ou une liaison.","Select a site or link."):paths.length>100?tr("Sélectionnez une liaison ou un site pour ses détails.","Select a link or site for its details."):tr("Sélectionnez un équipement ou une liaison.","Select a device or link.")}</span></>}</div>
  </div>;
}
