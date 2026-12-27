import { BaseEdge, getSmoothStepPath, useInternalNode, type EdgeProps } from "@xyflow/react";
import { roundedPortCable, routePortCable } from "../network/portCableRoute";

export function PortCableEdge(props: EdgeProps) {
  const { id, source, target, sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, data, style, label, labelStyle, labelShowBg, labelBgStyle, labelBgPadding, labelBgBorderRadius, markerStart, markerEnd, interactionWidth } = props;
  const a = useInternalNode(source), b = useInternalNode(target);
  const offset = typeof data?.routeOffset === "number" ? data.routeOffset : 28;
  const bounds = (node: typeof a) => node && node.measured.width && node.measured.height ? { ...node.internals.positionAbsolute, width: node.measured.width, height: node.measured.height } : undefined;
  const aBounds = bounds(a), bBounds = bounds(b);
  const points = aBounds && bBounds && (sourcePosition === "top" || sourcePosition === "bottom") && (targetPosition === "top" || targetPosition === "bottom")
    ? routePortCable({ x: sourceX, y: sourceY }, { x: targetX, y: targetY }, aBounds, bBounds, sourcePosition, targetPosition, offset) : undefined;
  const fallback = getSmoothStepPath({ sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, offset, borderRadius: 6 });
  const route = points ? roundedPortCable(points) : { path: fallback[0], labelX: fallback[1], labelY: fallback[2] };
  return <BaseEdge id={id} {...route} style={style} label={label} labelStyle={labelStyle} labelShowBg={labelShowBg} labelBgStyle={labelBgStyle} labelBgPadding={labelBgPadding} labelBgBorderRadius={labelBgBorderRadius} markerStart={markerStart} markerEnd={markerEnd} interactionWidth={interactionWidth}/>;
}
