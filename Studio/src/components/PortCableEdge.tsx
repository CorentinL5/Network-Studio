import { useContext, useMemo } from "react";
import { BaseEdge, getSmoothStepPath, useInternalNode, type EdgeProps } from "@xyflow/react";
import { roundedPortCable, routePortCable, type Bounds, type Point, type SocketDirection } from "../network/portCableRoute";
import type { CableMember } from "../network/cableGroups";

import { CableObstacles } from "./CableRouteContext";
const noMembers: CableMember[] = [];
type InternalNode = NonNullable<ReturnType<typeof useInternalNode>>;

function nodeBounds(node: InternalNode | undefined): Bounds | undefined {
  return node && node.measured.width && node.measured.height
    ? { ...node.internals.positionAbsolute, width: node.measured.width, height: node.measured.height } : undefined;
}

/** Fan out only inside the endpoint corridor, then use one shared trunk. */
function bundleEndpoint(node: InternalNode | undefined, names: (string | null)[], side: SocketDirection, fallback: Point, lane: number) {
  const bounds = nodeBounds(node);
  if (!node || !bounds) return { point: fallback, branch: "" };
  const byId = new Map((node.internals.handleBounds?.source ?? []).map(handle => [handle.id, handle]));
  const points = names.flatMap(name => {
    const handle = byId.get(name);
    if (!handle) return [];
    return [{ x: bounds.x + handle.x + handle.width / 2,
      y: bounds.y + handle.y + (side === "bottom" ? handle.height : 0) }];
  });
  if (points.length < 2) return { point: fallback, branch: "" };
  const gap = 9 + lane * 6;
  const busY = side === "top" ? bounds.y - gap : bounds.y + bounds.height + gap;
  const minX = Math.min(...points.map(point => point.x));
  const maxX = Math.max(...points.map(point => point.x));
  const branch = [...points.map(point => `M ${point.x} ${point.y} L ${point.x} ${busY}`), `M ${minX} ${busY} L ${maxX} ${busY}`].join(" ");
  return { point: { x: (minX + maxX) / 2, y: busY }, branch };
}

export function PortCableEdge(props: EdgeProps) {
  const { id, source, target, sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, data, style, label, labelStyle, labelShowBg, labelBgStyle, labelBgPadding, labelBgBorderRadius, markerStart, markerEnd, interactionWidth } = props;
  const a = useInternalNode(source), b = useInternalNode(target);
  const obstacles = useContext(CableObstacles);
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
    return bundled ? bundleEndpoint(a, members.map(member => member.sourceHandle), sourceSide, point, sourceLane) : { point, branch: "" };
  }, [a, members, sourceSide, sourceX, sourceY, sourceLane, bundled]);
  const end = useMemo(() => {
    const point = { x: targetX, y: targetY };
    return bundled ? bundleEndpoint(b, members.map(member => member.targetHandle), targetSide, point, targetLane) : { point, branch: "" };
  }, [b, members, targetSide, targetX, targetY, targetLane, bundled]);
  const route = useMemo(() => {
    const points = aBounds && bBounds ? routePortCable(start.point, end.point, aBounds, bBounds, sourceSide, targetSide, bundled ? 12 : offset, obstacles.filter(obstacle => obstacle.id !== source && obstacle.id !== target)) : undefined;
    if (points) return roundedPortCable(points);
    const fallback = getSmoothStepPath({ sourceX: start.point.x, sourceY: start.point.y, targetX: end.point.x, targetY: end.point.y, sourcePosition, targetPosition, offset: Math.min(24, offset), borderRadius: 6 });
    return { path: fallback[0], labelX: fallback[1], labelY: fallback[2] };
  }, [aBounds, bBounds, start, end, sourceSide, targetSide, bundled, offset, obstacles, source, target, sourcePosition, targetPosition]);
  return <>
    {bundled && <path d={`${start.branch} ${end.branch}`} fill="none" stroke={style?.stroke} strokeWidth="1.5" strokeDasharray={style?.strokeDasharray} opacity={Math.min(0.85, Number(style?.opacity ?? 1))} pointerEvents="none"/>}
    <BaseEdge id={id} {...route} style={style} label={label} labelStyle={labelStyle} labelShowBg={labelShowBg} labelBgStyle={labelBgStyle} labelBgPadding={labelBgPadding} labelBgBorderRadius={labelBgBorderRadius} markerStart={markerStart} markerEnd={markerEnd} interactionWidth={interactionWidth}/>
  </>;
}
