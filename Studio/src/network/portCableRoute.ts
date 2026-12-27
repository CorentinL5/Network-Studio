type Point = { x: number; y: number };
type Bounds = Point & { width: number; height: number };
type SocketDirection = "top" | "bottom";

/** Route the cable outside the two connected chassis. Other canvas objects remain freely movable. */
export function routePortCable(source: Point, target: Point, a: Bounds, b: Bounds, sourceSide: SocketDirection, targetSide: SocketDirection, offset = 28): Point[] | undefined {
  const aRight = a.x + a.width, bRight = b.x + b.width;
  const aBottom = a.y + a.height, bBottom = b.y + b.height;
  const sourceExit = sourceSide === "top" ? Math.min(source.y, a.y) - offset : Math.max(source.y, aBottom) + offset;
  const targetExit = targetSide === "top" ? Math.min(target.y, b.y) - offset : Math.max(target.y, bBottom) + offset;
  const left = aRight <= b.x ? aRight : bRight <= a.x ? bRight : undefined;
  const right = aRight <= b.x ? b.x : bRight <= a.x ? a.x : undefined;
  if (left !== undefined && right !== undefined) {
    if (sourceSide === targetSide) {
      const y = sourceSide === "top" ? Math.min(sourceExit, targetExit) : Math.max(sourceExit, targetExit);
      return [source, { x: source.x, y }, { x: target.x, y }, target];
    }
    const center = (left + right) / 2;
    const shift = Math.min(Math.max(0, (right - left) / 2 - 8), Math.max(0, offset - 28) / 3);
    const x = center + shift;
    return [source, { x: source.x, y: sourceExit }, { x, y: sourceExit }, { x, y: targetExit }, { x: target.x, y: targetExit }, target];
  }
  const upper = aBottom <= b.y ? aBottom : bBottom <= a.y ? bBottom : undefined;
  const lower = aBottom <= b.y ? b.y : bBottom <= a.y ? a.y : undefined;
  if (upper === undefined || lower === undefined) return undefined;
  const middleY = (upper + lower) / 2;
  const sourceFacesTarget = aBottom <= b.y ? sourceSide === "bottom" : sourceSide === "top";
  const targetFacesSource = aBottom <= b.y ? targetSide === "top" : targetSide === "bottom";
  if (sourceFacesTarget && targetFacesSource) {
    return [source, { x: source.x, y: middleY }, { x: target.x, y: middleY }, target];
  }
  const leftSide = Math.min(a.x, b.x) - offset;
  const rightSide = Math.max(aRight, bRight) + offset;
  const x = Math.abs(source.x - leftSide) + Math.abs(target.x - leftSide) <= Math.abs(source.x - rightSide) + Math.abs(target.x - rightSide) ? leftSide : rightSide;
  const sy = sourceFacesTarget ? middleY : sourceExit;
  const ty = targetFacesSource ? middleY : targetExit;
  return [source, { x: source.x, y: sy }, { x, y: sy }, { x, y: ty }, { x: target.x, y: ty }, target];
}

export function roundedPortCable(points: Point[], radius = 6) {
  const route = points.filter((point, index) => !index || point.x !== points[index - 1].x || point.y !== points[index - 1].y);
  let path = `M ${route[0].x} ${route[0].y}`;
  let longest = 0;
  let longestHorizontal = 0;
  let label = route[0];
  let horizontalLabel = route[0];
  for (let i = 1; i < route.length; i++) {
    const previous = route[i - 1], current = route[i], next = route[i + 1];
    const length = Math.hypot(current.x - previous.x, current.y - previous.y);
    const midpoint = { x: (previous.x + current.x) / 2, y: (previous.y + current.y) / 2 };
    if (length > longest) { longest = length; label = midpoint; }
    if (previous.y === current.y && length > longestHorizontal) { longestHorizontal = length; horizontalLabel = midpoint; }
    if (!next || (previous.x === current.x && current.x === next.x) || (previous.y === current.y && current.y === next.y)) {
      path += ` L ${current.x} ${current.y}`;
      continue;
    }
    const nextLength = Math.hypot(next.x - current.x, next.y - current.y);
    const bend = Math.min(radius, length / 2, nextLength / 2);
    const before = { x: current.x + (previous.x - current.x) / length * bend, y: current.y + (previous.y - current.y) / length * bend };
    const after = { x: current.x + (next.x - current.x) / nextLength * bend, y: current.y + (next.y - current.y) / nextLength * bend };
    path += ` L ${before.x} ${before.y} Q ${current.x} ${current.y} ${after.x} ${after.y}`;
  }
  if (longestHorizontal >= 44) label = horizontalLabel;
  return { path, labelX: label.x, labelY: label.y };
}
