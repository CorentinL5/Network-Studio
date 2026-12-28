import { useCallback, useContext, useEffect, useId, useMemo, useState, useSyncExternalStore } from "react";
import { BaseEdge, getSmoothStepPath, useInternalNode, useReactFlow, type EdgeProps } from "@xyflow/react";
import { roundedPortCable, routePortCable, manualPortCable, manualRouteConflict, type Bounds, type Point, type SocketDirection } from "../network/portCableRoute";
import type { CableMember } from "../network/cableGroups";
import { useLanguage } from "../i18n/Language";

import { CableLabels, CableObstacles, CableRoutes } from "./CableRouteContext";
import { bundleJunctionX, sameCableRequest, type CableRouteRequest } from "../network/cableRoutePlanner";
import { CABLE_GAP_RADIUS, pickCableAtPoint, splitCableBus, type CableSegment, type CablePickSegment } from "../network/cableLabelLayout";
const noMembers: CableMember[] = [];
const noGaps: Point[] = [];
const noSubscribe = () => () => {};
type InternalNode = NonNullable<ReturnType<typeof useInternalNode>>;
const branchPath=(segments:CableSegment[])=>segments.map(([a,b])=>`M ${a.x} ${a.y} L ${b.x} ${b.y}`).join(" ");
const socketOffset=(value:number)=>Math.round(value+.02);

function useNodeBounds(node: InternalNode | undefined): Bounds | undefined {
  const x = node?.internals.positionAbsolute.x, y = node?.internals.positionAbsolute.y;
  const width = node?.measured.width, height = node?.measured.height;
  return useMemo(() => x !== undefined && y !== undefined && width && height ? { x, y, width, height } : undefined, [x, y, width, height]);
}

/** Fan out only inside the endpoint corridor, then use one shared trunk. */
function bundleEndpoint(bounds: Bounds | undefined, handles: NonNullable<InternalNode["internals"]["handleBounds"]>["source"] | undefined, members: {id:string;name:string|null}[], side: SocketDirection, fallback: Point, lane: number, connectedPorts: unknown, logicalPort: unknown) {
  if (!bounds) return { point: fallback, branch: "", segments: [] as CableSegment[], picks: [] as CablePickSegment[] };
  const byId = new Map((handles ?? []).map(handle => [handle.id, handle]));
  const sockets = members.flatMap(({id,name}) => {
    const handle = byId.get(name);
    if (!handle) return [];
    return [{ id, point:{ x: bounds.x + socketOffset(handle.x + handle.width / 2),
      y: bounds.y + socketOffset(handle.y + (side === "bottom" ? handle.height : 0)) } }];
  });
  const points=sockets.map(socket=>socket.point);
  if (points.length < 2) return { point: fallback, branch: "", segments: [] as CableSegment[], picks: [] as CablePickSegment[] };
  const gap = 12 + lane * 9;
  const busY = side === "top" ? bounds.y - gap : bounds.y + bounds.height + gap;
  const minX = Math.min(...points.map(point => point.x));
  const maxX = Math.max(...points.map(point => point.x));
  const segments: CableSegment[] = [...points.map(point => [point, { x: point.x, y: busY }] as CableSegment), [{ x: minX, y: busY }, { x: maxX, y: busY }]];
  const branch = branchPath(segments);
  const picks:CablePickSegment[]=sockets.map((socket,index)=>({segment:segments[index],members:[socket.id]}));
  picks.push({segment:segments.at(-1)!});
  // Compact rendering removes unconnected handles. Use the same cable-bearing sockets at every zoom level.
  const connected = Array.isArray(connectedPorts) ? new Set([...connectedPorts, logicalPort, ...members.map(member => member.name)]) : undefined;
  const socketXs=[...byId.values()].filter(handle => !connected || connected.has(handle.id)).map(handle=>bounds.x+socketOffset(handle.x+handle.width/2));
  return { point: { x: bundleJunctionX(minX,maxX,socketXs), y: busY }, branch, segments, picks };
}

export function PortCableEdge(props: EdgeProps) {
  const { id, source, target, sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, data, style, label, labelStyle, labelShowBg, labelBgStyle, labelBgPadding, labelBgBorderRadius, markerStart, markerEnd } = props;
  const a = useInternalNode(source), b = useInternalNode(target);
  const obstacles = useContext(CableObstacles);
  const registry = useContext(CableLabels);
  const planner = useContext(CableRoutes);
  const maskId = useId();
  const flow = useReactFlow();
  const {language}=useLanguage();
  const [dragged, setDragged] = useState<{ index:number; point:Point } | null>(null);
  const manual = Array.isArray(data?.manual) ? data.manual as Point[] : undefined;
  const editing = Boolean(data?.editingRoute);
  const moveWaypoint = data?.moveWaypoint as ((index:number, point:Point)=>void) | undefined;
  const commitRoute = data?.commitRoute as ((points:Point[])=>void) | undefined;
  const [segmentDrag,setSegmentDrag]=useState<{index:number;original:Point[];point:Point}|null>(null);
  function segmentWaypoints(points:Point[],index:number,point:Point) {
    const horizontal=points[index].y===points[index+1].y;
    return points.slice(1,-1).map((value,i)=>i===index-1||i===index?{...value,...(horizontal?{y:point.y}:{x:point.x})}:value);
  }
  const offset = typeof data?.routeOffset === "number" ? data.routeOffset : 18;
  const members = Array.isArray(data?.members) ? data.members as CableMember[] : noMembers;
  const sourceSide = sourcePosition === "top" ? "top" : "bottom";
  const targetSide = targetPosition === "top" ? "top" : "bottom";
  const aBounds = useNodeBounds(a), bBounds = useNodeBounds(b);
  const aHandles = a?.internals.handleBounds?.source, bHandles = b?.internals.handleBounds?.source;
  const sourceOccupied = a?.data.occupiedPorts, targetOccupied = b?.data.occupiedPorts;
  const sourceLogical = a?.data.logicalPort, targetLogical = b?.data.logicalPort;
  const bundled = members.length > 1;
  const sourceLane = typeof data?.sourceLane === "number" ? data.sourceLane : 0;
  const targetLane = typeof data?.targetLane === "number" ? data.targetLane : 0;
  const start = useMemo(() => {
    const point = aBounds?{x:aBounds.x+socketOffset(sourceX-aBounds.x),y:aBounds.y+socketOffset(sourceY-aBounds.y)}:{x:sourceX,y:sourceY};
    return bundled ? bundleEndpoint(aBounds, aHandles, members.map(member => ({id:member.id,name:member.sourceHandle})), sourceSide, point, sourceLane, sourceOccupied, sourceLogical) : { point, branch: "", segments: [] as CableSegment[], picks: [] as CablePickSegment[] };
  }, [aHandles,aBounds, members, sourceSide, sourceX, sourceY, sourceLane, bundled,sourceOccupied,sourceLogical]);
  const end = useMemo(() => {
    const point = bBounds?{x:bBounds.x+socketOffset(targetX-bBounds.x),y:bBounds.y+socketOffset(targetY-bBounds.y)}:{x:targetX,y:targetY};
    return bundled ? bundleEndpoint(bBounds, bHandles, members.map(member => ({id:member.id,name:member.targetHandle})), targetSide, point, targetLane, targetOccupied, targetLogical) : { point, branch: "", segments: [] as CableSegment[], picks: [] as CablePickSegment[] };
  }, [bHandles,bBounds, members, targetSide, targetX, targetY, targetLane, bundled,targetOccupied,targetLogical]);
  const request = useMemo<CableRouteRequest | undefined>(()=>aBounds && bBounds ? {
    id, source, target, start:start.point, end:end.point, a:aBounds, b:bBounds, sourceSide,targetSide,
    offset:bundled ? 12 : offset, branches:[...start.segments,...end.segments], logical:Boolean(data?.logical),
    priority: data?.logical ? 2 : bundled ? 0 : 1, manual,
  } : undefined,[id,source,target,start,end,aBounds,bBounds,sourceSide,targetSide,bundled,offset,data?.logical,manual]);
  const key = useMemo(() => request ? JSON.stringify(request) : "", [request]);
  useEffect(()=>{
    if (planner && request) planner.set(request,key,obstacles);
  },[planner,request,key,obstacles]);
  useEffect(()=>()=>planner?.remove(id),[planner,id]);
  const subscribe=useCallback((listener:()=>void)=>planner?planner.subscribe(id,listener):noSubscribe(),[planner,id]);
  const planned = useSyncExternalStore(subscribe,()=>planner?.get(id,obstacles));
  const currentPlan = planned&&request&&(planned.key===key||sameCableRequest(planned.request,request)) ? planned.route : undefined;
  const branches=useMemo(()=>currentPlan&&planned?planned.request.branches:[...start.segments,...end.segments],[currentPlan,planned,start,end]);
  const branchPicks=useMemo(()=>[...start.picks,...end.picks].map((part,index)=>({...part,segment:branches[index]??part.segment})),[start,end,branches]);
  const focusedBranches:CableSegment[]=[];
  const remainingBranches:CableSegment[]=[];
  const focusedMember=typeof data?.focusedMember==="string"?data.focusedMember:undefined;
  for(const [endpoint,offset] of [[start,0],[end,start.picks.length]] as const) {
    const selected=endpoint.picks.findIndex(part=>part.members?.includes(focusedMember??""));
    endpoint.picks.forEach((part,index)=>{
      const segment=branches[offset+index]??part.segment;
      if(selected<0||index<endpoint.picks.length-1&&index!==selected)remainingBranches.push(segment);
      else if(index===selected)focusedBranches.push(segment);
      else {
        const split=splitCableBus(segment,(branches[offset+selected]??endpoint.picks[selected].segment)[0],endpoint.point);
        focusedBranches.push(...split.selected);
        remainingBranches.push(...split.remaining);
      }
    });
  }
  const route = useMemo(() => {
    if(aBounds&&bBounds&&segmentDrag){const points=manualPortCable(start.point,end.point,aBounds,bBounds,sourceSide,targetSide,segmentWaypoints(segmentDrag.original,segmentDrag.index,segmentDrag.point),obstacles.filter(box=>box.id!==source&&box.id!==target));return {...roundedPortCable(points),points};}
    if (aBounds && bBounds && manual?.length && (dragged || !currentPlan)) {
      const waypoints=manual.map((point,index)=>dragged?.index===index ? dragged.point : point);
      const points=manualPortCable(start.point,end.point,aBounds,bBounds,sourceSide,targetSide,waypoints,obstacles.filter(box=>box.id!==source&&box.id!==target));
      return {...roundedPortCable(points),points};
    }
    if (currentPlan) return { ...roundedPortCable(currentPlan.points), points:currentPlan.points };
    const points = aBounds && bBounds ? routePortCable(start.point, end.point, aBounds, bBounds, sourceSide, targetSide, bundled ? 12 : offset, (obstacles.length>150&&planner?[]:obstacles.filter(obstacle => obstacle.id !== source && obstacle.id !== target))) : undefined;
    if (points) return { ...roundedPortCable(points), points };
    const fallback = getSmoothStepPath({ sourceX: start.point.x, sourceY: start.point.y, targetX: end.point.x, targetY: end.point.y, sourcePosition, targetPosition, offset: Math.min(24, offset), borderRadius: 6 });
    return { path: fallback[0], labelX: fallback[1], labelY: fallback[2], points: [] as Point[] };
  }, [currentPlan, manual, dragged, segmentDrag, aBounds, bBounds, start, end, sourceSide, targetSide, bundled, offset, obstacles, source, target, sourcePosition, targetPosition,planner]);
  const conflict=Boolean(dragged||segmentDrag||(!currentPlan&&manual?.length)
    ? aBounds&&bBounds&&manualRouteConflict(route.points,aBounds,bBounds,obstacles.filter(box=>box.id!==source&&box.id!==target))
    : currentPlan?.conflict);
  const text = !editing && typeof label === "string" ? label : "";
  const fontSize = typeof labelStyle?.fontSize === "number" ? labelStyle.fontSize : 12;
  const priority = data?.focused ? 4 : bundled ? 3 : data?.logical ? 2 : 1;
  const stroke = typeof style?.stroke === "string" ? style.stroke : "#7891ad";
  // A shared trunk and its socket branches use the same width. Butt caps keep
  // their ends flush at junctions, including at fractional canvas zoom levels.
  const cableWidth = data?.focused ? 2.2 : data?.logical ? 2.1 : 1.65;
  const gaps = dragged || segmentDrag ? noGaps : currentPlan?.gaps ?? noGaps;
  const pick = data?.pickCable as ((members:string[],logicalId?:string,edit?:boolean)=>void) | undefined;
  const selectPath=(event:React.MouseEvent<SVGPathElement>,edit=false)=>{
    event.stopPropagation();event.preventDefault();
    const point=flow.screenToFlowPosition({x:event.clientX,y:event.clientY});
    const nearest=pickCableAtPoint(registry?.snapshot()??[],point,flow.getZoom());
    if(nearest)pick?.(nearest.members,nearest.logicalId,edit);
    else if(!registry||!route.points.length)pick?.(members.map(member=>member.id),data?.logical?id:undefined,edit);
  };
  useEffect(() => {
    if (!registry) return;
    const routeSegments: CableSegment[] = route.points.slice(1).map((point,i) => [route.points[i],point]);
    registry.set({ id, text, members: members.map(member=>member.id), priority, fontSize, color: stroke,
      preferred: { x: route.labelX, y: route.labelY }, route: routeSegments,
      segments: [...routeSegments, ...branches],
      pickSegments:[...routeSegments.map(segment=>({segment,trunk:true})),...branchPicks],gaps,logical:Boolean(data?.logical),
      pending:Boolean(planner&&!currentPlan),conflict,printText:typeof data?.printText==="string"?data.printText:undefined,printColor:typeof data?.printColor==="string"?data.printColor:undefined });
    return () => registry.remove(id);
  }, [registry, id, text, members, priority, fontSize, stroke, route, start, end, gaps,data?.logical,data?.printText,data?.printColor,planner,currentPlan,conflict,branches,branchPicks]);
  const maskPoints = gaps.length ? [...route.points,...branches.flat()] : [];
  const bounds = maskPoints.length ? { x:Math.min(...maskPoints.map(p=>p.x))-20, y:Math.min(...maskPoints.map(p=>p.y))-20, width:Math.max(...maskPoints.map(p=>p.x))-Math.min(...maskPoints.map(p=>p.x))+40, height:Math.max(...maskPoints.map(p=>p.y))-Math.min(...maskPoints.map(p=>p.y))+40 } : undefined;
  return <>
    {conflict&&<title>{language==="fr"?"Trajet à corriger : aucun passage libre confirmé":"Route needs review: no clear path confirmed"}</title>}
    {bounds && <defs><mask id={maskId} maskUnits="userSpaceOnUse" {...bounds}><rect {...bounds} fill="white"/>{gaps.map((p,i)=><circle key={i} cx={p.x} cy={p.y} r={CABLE_GAP_RADIUS} fill="black"/>)}</mask></defs>}
    {bundled && <path d={branchPath(remainingBranches)} fill="none" style={{stroke:focusedBranches.length?String(data?.printColor??stroke):stroke,strokeWidth:focusedBranches.length?1.65:cableWidth,strokeLinecap:"butt",strokeLinejoin:"round",strokeDasharray:style?.strokeDasharray,opacity:focusedBranches.length ? .68 : Number(style?.opacity ?? 1)}} mask={bounds ? `url(#${maskId})` : undefined} pointerEvents="none" className="cable-branch"/>}
    {!!focusedBranches.length&&<path d={branchPath(focusedBranches)} fill="none" style={{stroke,strokeWidth:cableWidth,strokeLinecap:"butt",strokeLinejoin:"round"}} mask={bounds ? `url(#${maskId})` : undefined} pointerEvents="none" className="cable-highlight"/>}
    <BaseEdge id={id} path={route.path} labelX={route.labelX} labelY={route.labelY} style={{...style,strokeWidth:cableWidth,strokeLinecap:"butt",strokeLinejoin:"round",...(bounds?{mask:`url(#${maskId})`}:{}),...(conflict?{stroke:"#d57a59",strokeDasharray:"5 4"}:{})}} label={registry ? undefined : label} labelStyle={labelStyle} labelShowBg={labelShowBg} labelBgStyle={labelBgStyle} labelBgPadding={labelBgPadding} labelBgBorderRadius={labelBgBorderRadius} markerStart={markerStart} markerEnd={markerEnd} interactionWidth={0}/>
    {pick && <path d={route.path} fill="none" stroke="transparent" strokeWidth={18} vectorEffect="non-scaling-stroke" className="cable-pick-path" pointerEvents="stroke"
      role="button" tabIndex={0} aria-label={`${language==="fr"?"Sélectionner la liaison":"Select link"} ${String(a?.data.hostname??source)} ↔ ${String(b?.data.hostname??target)}${conflict?(language==="fr"?" · Trajet à corriger":" · Route needs review"):""}`}
      onClick={selectPath} onDoubleClick={event=>selectPath(event,true)}
      onKeyDown={event=>{if(event.key==="Enter"||event.key===" "){event.preventDefault();event.stopPropagation();pick(members.map(member=>member.id),data?.logical?id:undefined,event.shiftKey);}}}/>}
    {pick && bundled && <path d={branchPath(branches)} fill="none" stroke="transparent" strokeWidth={12} vectorEffect="non-scaling-stroke" className="cable-pick-path" pointerEvents="stroke" onClick={selectPath} onDoubleClick={event=>selectPath(event,true)}/>}
    {editing && (segmentDrag?.original??route.points).slice(1,-2).map((point,i)=>{
      const original=segmentDrag?.original??route.points,index=i+1,next=original[index+1];
      if(original.length>34||Math.hypot(next.x-point.x,next.y-point.y)<60)return null;
      const horizontal=point.y===next.y,center={x:(point.x+next.x)/2,y:(point.y+next.y)/2};
      if(segmentDrag?.index===index){if(horizontal)center.y=segmentDrag.point.y;else center.x=segmentDrag.point.x;}
      return <g key={"segment-"+index} className="manual-segment-handle nodrag nopan" style={{cursor:horizontal?"ns-resize":"ew-resize"}} aria-label={language==="fr"?"Déplacer le segment":"Move cable segment"} role="button" tabIndex={0}
        onPointerDown={event=>{event.stopPropagation();event.currentTarget.setPointerCapture(event.pointerId);setSegmentDrag({index,original,point:center});}}
        onPointerMove={event=>{if(segmentDrag?.index===index)setSegmentDrag({...segmentDrag,point:flow.screenToFlowPosition({x:event.clientX,y:event.clientY},{snapToGrid:true,snapGrid:[5,5]})});}}
        onPointerUp={event=>{event.stopPropagation();if(segmentDrag?.index===index)commitRoute?.(segmentWaypoints(original,index,flow.screenToFlowPosition({x:event.clientX,y:event.clientY},{snapToGrid:true,snapGrid:[5,5]})));setSegmentDrag(null);}}
        onPointerCancel={()=>setSegmentDrag(null)} onClick={event=>event.stopPropagation()} onKeyDown={event=>{const delta=horizontal?(event.key==="ArrowUp"?-5:event.key==="ArrowDown"?5:0):(event.key==="ArrowLeft"?-5:event.key==="ArrowRight"?5:0);if(delta){event.preventDefault();event.stopPropagation();commitRoute?.(segmentWaypoints(original,index,{x:center.x+(horizontal?0:delta),y:center.y+(horizontal?delta:0)}));}}}>
        <rect x={center.x-6} y={center.y-6} width={12} height={12} rx={2} className="manual-segment"/>
        <rect x={center.x-6} y={center.y-6} width={12} height={12} rx={2} className="manual-handle-hit" vectorEffect="non-scaling-stroke"/>
      </g>;
    })}
    {editing && manual?.map((point,index)=>{
      const position=dragged?.index===index ? dragged.point : point;
      return <g key={index} className="manual-waypoint-handle nodrag nopan"
        role="button" tabIndex={0} aria-label={`${language==="fr"?"Point de passage":"Waypoint"} ${index+1}`}
        onPointerDown={event=>{ event.stopPropagation(); event.currentTarget.setPointerCapture(event.pointerId); setDragged({index,point}); }}
        onPointerMove={event=>{ if(dragged?.index===index) setDragged({index,point:flow.screenToFlowPosition({x:event.clientX,y:event.clientY},{snapToGrid:true,snapGrid:[5,5]})}); }}
        onPointerUp={event=>{ event.stopPropagation(); if(dragged?.index===index) moveWaypoint?.(index,flow.screenToFlowPosition({x:event.clientX,y:event.clientY},{snapToGrid:true,snapGrid:[5,5]})); setDragged(null); }}
        onPointerCancel={()=>setDragged(null)} onClick={event=>event.stopPropagation()}
        onKeyDown={event=>{const delta:Record<string,Point>={ArrowLeft:{x:-5,y:0},ArrowRight:{x:5,y:0},ArrowUp:{x:0,y:-5},ArrowDown:{x:0,y:5}};const change=delta[event.key];if(change){event.preventDefault();event.stopPropagation();moveWaypoint?.(index,{x:point.x+change.x,y:point.y+change.y});}}}
      >
        <circle cx={position.x} cy={position.y} r={8} className="manual-waypoint"/>
        <circle cx={position.x} cy={position.y} r={8} className="manual-handle-hit" vectorEffect="non-scaling-stroke"/>
      </g>;
    })}
  </>;
}
