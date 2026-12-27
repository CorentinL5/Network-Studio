import { useContext, useEffect, useId, useMemo, useSyncExternalStore } from "react";
import { BaseEdge, getSmoothStepPath, useInternalNode, type EdgeProps } from "@xyflow/react";
import { roundedPortCable, routePortCable, type Bounds, type Point, type SocketDirection } from "../network/portCableRoute";
import type { CableMember } from "../network/cableGroups";

import { CableLabels, CableObstacles, CableRoutes } from "./CableRouteContext";
import type { CableRouteRequest } from "../network/cableRoutePlanner";
import type { CableSegment } from "../network/cableLabelLayout";
const noMembers: CableMember[] = [];
const noSubscribe = () => () => {};
type InternalNode = NonNullable<ReturnType<typeof useInternalNode>>;

function nodeBounds(node: InternalNode | undefined): Bounds | undefined {
  return node && node.measured.width && node.measured.height
    ? { ...node.internals.positionAbsolute, width: node.measured.width, height: node.measured.height } : undefined;
}

/** Fan out only inside the endpoint corridor, then use one shared trunk. */
function bundleEndpoint(node: InternalNode | undefined, names: (string | null)[], side: SocketDirection, fallback: Point, lane: number) {
  const bounds = nodeBounds(node);
  if (!node || !bounds) return { point: fallback, branch: "", segments: [] as CableSegment[] };
  const byId = new Map((node.internals.handleBounds?.source ?? []).map(handle => [handle.id, handle]));
  const points = names.flatMap(name => {
    const handle = byId.get(name);
    if (!handle) return [];
    return [{ x: bounds.x + handle.x + handle.width / 2,
      y: bounds.y + handle.y + (side === "bottom" ? handle.height : 0) }];
  });
  if (points.length < 2) return { point: fallback, branch: "", segments: [] as CableSegment[] };
  const gap = 9 + lane * 6;
  const busY = side === "top" ? bounds.y - gap : bounds.y + bounds.height + gap;
  const minX = Math.min(...points.map(point => point.x));
  const maxX = Math.max(...points.map(point => point.x));
  const segments: CableSegment[] = [...points.map(point => [point, { x: point.x, y: busY }] as CableSegment), [{ x: minX, y: busY }, { x: maxX, y: busY }]];
  const branch = segments.map(([a,b]) => `M ${a.x} ${a.y} L ${b.x} ${b.y}`).join(" ");
  return { point: { x: (minX + maxX) / 2, y: busY }, branch, segments };
}

export function PortCableEdge(props: EdgeProps) {
  const { id, source, target, sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, data, style, label, labelStyle, labelShowBg, labelBgStyle, labelBgPadding, labelBgBorderRadius, markerStart, markerEnd, interactionWidth } = props;
  const a = useInternalNode(source), b = useInternalNode(target);
  const obstacles = useContext(CableObstacles);
  const registry = useContext(CableLabels);
  const planner = useContext(CableRoutes);
  const maskId = useId();
  const offset = typeof data?.routeOffset === "number" ? data.routeOffset : 18;
  const members = Array.isArray(data?.members) ? data.members as CableMember[] : noMembers;
  const sourceSide = sourcePosition === "top" ? "top" : "bottom";
  const targetSide = targetPosition === "top" ? "top" : "bottom";
  const aBounds = useMemo(() => nodeBounds(a), [a]);
  const bBounds = useMemo(() => nodeBounds(b), [b]);
  const bundled = members.length > 1;
  const sourceLane = typeof data?.sourceLane === "number" ? data.sourceLane : 0;
  const targetLane = typeof data?.targetLane === "number" ? data.targetLane : 0;
  const start = useMemo(() => {
    const point = { x: sourceX, y: sourceY };
    return bundled ? bundleEndpoint(a, members.map(member => member.sourceHandle), sourceSide, point, sourceLane) : { point, branch: "", segments: [] as CableSegment[] };
  }, [a, members, sourceSide, sourceX, sourceY, sourceLane, bundled]);
  const end = useMemo(() => {
    const point = { x: targetX, y: targetY };
    return bundled ? bundleEndpoint(b, members.map(member => member.targetHandle), targetSide, point, targetLane) : { point, branch: "", segments: [] as CableSegment[] };
  }, [b, members, targetSide, targetX, targetY, targetLane, bundled]);
  const request = useMemo<CableRouteRequest | undefined>(()=>aBounds && bBounds ? {
    id, source, target, start:start.point, end:end.point, a:aBounds, b:bBounds, sourceSide,targetSide,
    offset:bundled ? 12 : offset, branches:[...start.segments,...end.segments], logical:Boolean(data?.logical),
    priority: data?.logical ? 2 : bundled ? 0 : 1,
  } : undefined,[id,source,target,start,end,aBounds,bBounds,sourceSide,targetSide,bundled,offset,data?.logical]);
  const key = request ? JSON.stringify(request) : "";
  useEffect(()=>{
    if (planner && request) planner.set(request,key,obstacles);
  },[planner,request,key,obstacles]);
  useEffect(()=>()=>planner?.remove(id),[planner,id]);
  const planned = useSyncExternalStore(planner?.subscribe ?? noSubscribe,()=>planner?.get(id));
  const currentPlan = planned?.key===key ? planned?.route : undefined;
  const route = useMemo(() => {
    if (currentPlan) return { ...roundedPortCable(currentPlan.points), points:currentPlan.points };
    const points = aBounds && bBounds ? routePortCable(start.point, end.point, aBounds, bBounds, sourceSide, targetSide, bundled ? 12 : offset, obstacles.filter(obstacle => obstacle.id !== source && obstacle.id !== target)) : undefined;
    if (points) return { ...roundedPortCable(points), points };
    const fallback = getSmoothStepPath({ sourceX: start.point.x, sourceY: start.point.y, targetX: end.point.x, targetY: end.point.y, sourcePosition, targetPosition, offset: Math.min(24, offset), borderRadius: 6 });
    return { path: fallback[0], labelX: fallback[1], labelY: fallback[2], points: [] as Point[] };
  }, [currentPlan, aBounds, bBounds, start, end, sourceSide, targetSide, bundled, offset, obstacles, source, target, sourcePosition, targetPosition]);
  const text = typeof label === "string" ? label : "";
  const fontSize = typeof labelStyle?.fontSize === "number" ? labelStyle.fontSize : 12;
  const priority = data?.focused ? 4 : bundled ? 3 : data?.logical ? 2 : 1;
  const stroke = typeof style?.stroke === "string" ? style.stroke : "#7891ad";
  const dimmed = Number(style?.opacity ?? 1) < 0.5;
  useEffect(() => {
    if (!registry) return;
    const routeSegments: CableSegment[] = route.points.slice(1).map((point,i) => [route.points[i],point]);
    registry.set({ id, text, members: members.map(member=>member.id), priority, fontSize, color: stroke,
      preferred: { x: route.labelX, y: route.labelY }, route: routeSegments,
      segments: dimmed ? [] : [...routeSegments, ...start.segments, ...end.segments] });
    return () => registry.remove(id);
  }, [registry, id, text, members, priority, fontSize, stroke, route, start, end, dimmed]);
  const gaps = currentPlan?.gaps ?? [];
  const bounds = gaps.length ? { x:Math.min(...route.points.map(p=>p.x))-20, y:Math.min(...route.points.map(p=>p.y))-20, width:Math.max(...route.points.map(p=>p.x))-Math.min(...route.points.map(p=>p.x))+40, height:Math.max(...route.points.map(p=>p.y))-Math.min(...route.points.map(p=>p.y))+40 } : undefined;
  return <>
    {bounds && <defs><mask id={maskId} maskUnits="userSpaceOnUse" {...bounds}><rect {...bounds} fill="white"/>{gaps.map((p,i)=><circle key={i} cx={p.x} cy={p.y} r={5} fill="black"/>)}</mask></defs>}
    {bundled && <path d={`${start.branch} ${end.branch}`} fill="none" stroke={style?.stroke} strokeWidth="1.2" strokeDasharray={style?.strokeDasharray} opacity={Math.min(0.85, Number(style?.opacity ?? 1))} pointerEvents="none"/>}
    <BaseEdge id={id} path={route.path} labelX={route.labelX} labelY={route.labelY} style={bounds ? {...style,mask:`url(#${maskId})`} : style} label={registry ? undefined : label} labelStyle={labelStyle} labelShowBg={labelShowBg} labelBgStyle={labelBgStyle} labelBgPadding={labelBgPadding} labelBgBorderRadius={labelBgBorderRadius} markerStart={markerStart} markerEnd={markerEnd} interactionWidth={interactionWidth}/>
  </>;
}
