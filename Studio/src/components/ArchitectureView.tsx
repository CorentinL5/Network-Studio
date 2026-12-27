import { useEffect, useMemo, useRef, useState } from "react";
import { Minus, Plus, Maximize, Network } from "lucide-react";
import { buildDiagram, diagramPaths } from "../network/diagrams";
import type { Project } from "../network/projects";

export function ArchitectureView({project,mode,site,language,onDevice,onSite,onLinks}:{
  project:Project; mode:"logical"|"sites"; site?:string; language:"fr"|"en";
  onDevice:(id:string)=>void; onSite:(id:string)=>void; onLinks:(ids:string[])=>void;
}) {
  const viewRef=useRef<HTMLDivElement>(null);
  const [available,setAvailable]=useState({width:800,height:500});
  const [magnification,setMagnification]=useState(1);
  const columns=available.width<600?1:4;
  const diagram=useMemo(()=>buildDiagram(project,mode==="sites"?"multisite":"routing",site,columns),[project,mode,site,columns]);
  const paths=useMemo(()=>diagramPaths(diagram),[diagram]);
  useEffect(()=>{
    const element=viewRef.current;
    if(!element)return;
    const observer=new ResizeObserver(([entry])=>setAvailable({width:entry.contentRect.width,height:entry.contentRect.height}));
    observer.observe(element);
    return ()=>observer.disconnect();
  },[]);
  const fitWidth=(available.width-32)/diagram.width,fitHeight=(available.height-24)/diagram.graphHeight;
  const scale=Math.min(1.25,Math.max(0.15,mode==="sites"&&columns>1?Math.min(fitWidth,fitHeight):fitWidth))*magnification;
  const tr=(fr:string,en:string)=>language==="fr"?fr:en;
  const keyboard=(event:React.KeyboardEvent,action:()=>void)=>{if(event.key==="Enter"||event.key===" "){event.preventDefault();action();}};
  return <div className="architecture-view">
    <div className="architecture-scroll" ref={viewRef}>
      <svg className="architecture-svg" width={diagram.width*scale} height={diagram.graphHeight*scale}
        viewBox={`0 0 ${diagram.width} ${diagram.graphHeight}`} role="group" aria-label={mode==="sites"?tr("Architecture multisite","Multisite architecture"):tr("Architecture logique","Logical architecture")}>
        {diagram.groups.map(group=><g key={group.name+"-"+group.y}><rect className="architecture-group" x={group.x} y={group.y} width={group.width} height={group.height} rx="3"/><text className="architecture-group-title" x={group.x+14} y={group.y+28}>{group.name}</text></g>)}
        {paths.map(route=>{
          const physical=route.links.filter(link=>!link.logical).flatMap(link=>link.members??[]);
          return <g key={route.links[0].number} className={route.links[0].logical?"architecture-link logical":"architecture-link"}>
            <path d={route.path} className="architecture-line"/>
            {physical.length>0&&<path d={route.path} className="architecture-hit" onClick={()=>onLinks(physical)} role="button" aria-label={route.links[0].detail} tabIndex={0} onKeyDown={event=>keyboard(event,()=>onLinks(physical))}/>}
          </g>;
        })}
        {diagram.nodes.map(node=>{
          const action=()=>mode==="sites"?onSite(node.id):onDevice(node.id);
          const title=node.hostname.length>28?node.hostname.slice(0,27)+"…":node.hostname;
          const detail=node.detail.length>35?node.detail.slice(0,34)+"…":node.detail;
          const zones=(node.zones??[]).slice(0,4).join(" · ");
          return <g key={node.id} className={`architecture-node kind-${node.kind}`} role="button" tabIndex={0} aria-label={`${title} · ${mode==="sites"?tr("Ouvrir le site","Open site"):tr("Configurer","Configure")}`}
            onClick={action} onKeyDown={event=>keyboard(event,action)}>
            <title>{[node.hostname,node.model,node.detail,...(node.zones??[])].join(" · ")}</title>
            <rect x={node.x} y={node.y} width={250} height={108} rx="3" className="architecture-card"/>
            <rect x={node.x} y={node.y} width={5} height={108} className="architecture-kind"/>
            <text x={node.x+14} y={node.y+24} className="architecture-name">{title}</text>
            <text x={node.x+14} y={node.y+45} className="architecture-detail">{mode==="sites" ? `${node.deviceCount} ${tr("équip.","devices")} · ${node.gatewayCount} ${node.gatewayCount===1?tr("passerelle","gateway"):tr("passerelles","gateways")}` : node.model.slice(0,35)}</text>
            <text x={node.x+14} y={node.y+67} className="architecture-address">{detail}</text>
            {zones&&<text x={node.x+14} y={node.y+91} className={node.zones?.includes("DMZ")?"architecture-zone dmz":"architecture-zone"}>{zones.slice(0,36)}</text>}
          </g>;
        })}
        {paths.map(route=>{
          if(!route.label)return null;
          const {x,y}=route.label,width=Math.max(26,route.text.length*7+10);
          return <g key={route.links[0].number} className="architecture-link-label">{route.anchor&&<line x1={route.anchor.x} y1={route.anchor.y} x2={x} y2={y} stroke="#7891ad"/>}<rect x={x-width/2} y={y-10} width={width} height={20} rx="2"/><text x={x} y={y+4} textAnchor="middle">{language==="fr"?route.text.replace(/^PHYSICAL/,"CÂBLES"):route.text}</text></g>;
        })}
        {!diagram.nodes.length&&<text className="architecture-name" x={32} y={100}>{tr("Aucun équipement","No devices")}</text>}
      </svg>
    </div>
    <div className="architecture-controls" aria-label={tr("Zoom de la vue","View zoom")}>
      <button title={tr("Zoom arrière","Zoom out")} aria-label={tr("Zoom arrière","Zoom out")} onClick={()=>setMagnification(value=>Math.max(0.4,value/1.25))}><Minus size={17}/></button>
      <button title={tr("Zoom avant","Zoom in")} aria-label={tr("Zoom avant","Zoom in")} onClick={()=>setMagnification(value=>Math.min(5,value*1.25))}><Plus size={17}/></button>
      <button title={tr("Ajuster","Fit view")} aria-label={tr("Ajuster","Fit view")} onClick={()=>setMagnification(1)}><Maximize size={16}/></button>
      <span>{Math.round(scale*100)}%</span>
    </div>
    <div className="architecture-caption"><Network size={13}/>{mode==="sites"?tr("Sélectionnez un site pour ouvrir son plan.","Select a site to open its canvas."):tr("Sélectionnez un équipement pour le configurer.","Select a device to configure it.")}</div>
  </div>;
}
