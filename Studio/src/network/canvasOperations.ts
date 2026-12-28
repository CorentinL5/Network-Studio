import { deviceFaceLayout } from "./portFaceLayout.ts";
import { prunePhysical } from "./physical.ts";
import type { NetworkNode, Topology } from "./projects.ts";

type ConnectionTopology = Pick<Topology, "nodes" | "edges">;

export function freeConnectionPorts(topology: ConnectionTopology, id: string) {
  return topology.nodes.find(node => node.id === id)?.data.ports.filter(port =>
    !topology.edges.some(edge =>
      (edge.source === id && edge.sourceHandle === port.name) ||
      (edge.target === id && edge.targetHandle === port.name)
    )
  ) ?? [];
}

/** Index the occupancy once for a multi-device picker instead of scanning all
 * links for every port of every equipment. Include intersite edges. */
export function freeConnectionPortsIndex(topology:ConnectionTopology) {
  const occupied=new Map<string,Set<string>>();
  for (const edge of topology.edges) {
    for(const [id,handle] of [[edge.source,edge.sourceHandle],[edge.target,edge.targetHandle]] as const) {
      if(!handle)continue;
      const ports=occupied.get(id)??new Set<string>();
      ports.add(handle);
      occupied.set(id,ports);
    }
  }
  return new Map(topology.nodes.map(node=>[node.id,node.data.ports.filter(port=>!occupied.get(node.id)?.has(port.name))]));
}

export function canConnectPorts(topology: ConnectionTopology, connection: {
  source: string; target: string; sourceHandle?: string | null; targetHandle?: string | null;
}): boolean {
  const sameDevice = connection.source === connection.target;
  if (sameDevice && (connection.sourceHandle === connection.targetHandle || topology.nodes.find(node => node.id === connection.source)?.data.kind !== "switch")) return false;
  return (
    freeConnectionPorts(topology, connection.source).some(port => port.name === connection.sourceHandle) &&
    freeConnectionPorts(topology, connection.target).some(port => port.name === connection.targetHandle));
}

type Point = { x: number; y: number };

export function snapCanvasPosition(position: Point, grid = 20): Point {
  if (!Number.isFinite(grid) || grid <= 0 || !Number.isFinite(position.x) || !Number.isFinite(position.y))
    throw new Error("Invalid canvas position or grid.");
  return { x: Math.round(position.x / grid) * grid || 0, y: Math.round(position.y / grid) * grid || 0 };
}

function canvasNodeSize(item: NetworkNode) {
  const layout = deviceFaceLayout(item.data);
  return { width: item.measured?.width ?? layout.width + 10, height: item.measured?.height ?? layout.height };
}

function overlapsCanvasNode(point: Point, size: { width: number; height: number }, item: NetworkNode) {
  const other = canvasNodeSize(item);
  return point.x + size.width + 16 > item.position.x && point.x < item.position.x + other.width + 16 &&
    point.y + size.height + 16 > item.position.y && point.y < item.position.y + other.height + 16;
}

/** Pick nearby free canvas space when the catalog is clicked. Drag positions remain explicit. */
export function placeNewCanvasNode(nodes: readonly NetworkNode[], node: NetworkNode, center: Point): Point {
  const target = canvasNodeSize(node);
  const origin = snapCanvasPosition({ x: center.x - target.width / 2, y: center.y - target.height / 2 });
  const bounds = nodes.map(item => ({ ...item.position, ...canvasNodeSize(item) }));
  const free = (point: Point) => bounds.every(item => point.x + target.width + 16 <= item.x || point.x >= item.x + item.width + 16 || point.y + target.height + 16 <= item.y || point.y >= item.y + item.height + 16);
  if (free(origin)) return origin;
  const stepX = Math.ceil((target.width + 36) / 20) * 20;
  const stepY = Math.ceil((target.height + 36) / 20) * 20;
  const offsets = [[1, 0], [0, 1], [-1, 0], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]];
  for (let distance = 1; distance <= 3; distance++) {
    for (const [x, y] of offsets) {
      const point = { x: origin.x + x * stepX * distance, y: origin.y + y * stepY * distance };
      if (free(point)) return point;
    }
  }
  return { x: Math.ceil(Math.max(...bounds.map(item => item.x + item.width + 36)) / 20) * 20, y: origin.y };
}

/** Preserve the original position unless an enlarged front panel would collide. */
export function positionAfterPortResize(nodes: readonly NetworkNode[], original: NetworkNode, resized: NetworkNode): Point {
  const before = deviceFaceLayout(original.data);
  const after = deviceFaceLayout(resized.data);
  if (after.width <= before.width && after.height <= before.height) return original.position;
  const target = { ...resized, measured: undefined };
  const size = canvasNodeSize(target);
  const others = nodes.filter(item => item.id !== original.id);
  const free = (point: Point) => others.every(item => !overlapsCanvasNode(point, size, item));
  if (free(original.position)) return original.position;
  const verticalStep = Math.ceil((Math.max(before.height, after.height) + 36) / 20) * 20;
  for (const direction of [1, -1]) {
    const point = snapCanvasPosition({ x: original.position.x, y: original.position.y + direction * verticalStep });
    if (free(point)) return point;
  }
  return placeNewCanvasNode(others, target, { x: original.position.x + size.width / 2, y: original.position.y + size.height / 2 });
}

export function duplicateCanvasSelection(
  topology: Topology, ids: readonly string[], createId: () => string = () => crypto.randomUUID(),
): { topology: Topology; nodeIds: string[] } {
  const selected = new Set(ids);
  const originals = topology.nodes.filter(node => selected.has(node.id));
  if (!originals.length) return { topology, nodeIds: [] };
  const usedIds = new Set([
    ...topology.nodes.map(node => node.id), ...topology.edges.map(edge => edge.id),
    ...(topology.siteLinks ?? []).map(link => link.id),
  ]);
  const freshId = () => {
    for (let attempt = 0; attempt < 100; attempt++) {
      const id = createId();
      if (id && !usedIds.has(id)) { usedIds.add(id); return id; }
    }
    throw new Error("Could not create a unique ID.");
  };
  const hostnames = new Set(topology.nodes.map(node => node.data.hostname.toLowerCase()));
  const freshHostname = (name: string) => {
    for (let index = 1; ; index++) {
      const suffix = index === 1 ? "-copy" : `-copy-${index}`;
      const candidate = name.slice(0, 63 - suffix.length) + suffix;
      if (!hostnames.has(candidate.toLowerCase())) {
        hostnames.add(candidate.toLowerCase());
        return candidate;
      }
    }
  };
  const nodeMap = new Map<string, string>();
  const copies = originals.map(node => {
    const id = freshId();
    nodeMap.set(node.id, id);
    return {
      id, type: node.type, position: { x: node.position.x + 40, y: node.position.y + 40 },
      data: { ...structuredClone(node.data), hostname: freshHostname(node.data.hostname) }, selected: true,
    };
  });
  for (const copy of copies) {
    if (copy.data.monitorUpstreamIds) {
      copy.data.monitorUpstreamIds = copy.data.monitorUpstreamIds.flatMap(id => {
        const mapped = nodeMap.get(id);
        return mapped ? [mapped] : [];
      });
    }
  }
  const originalById = new Map(originals.map(node => [node.id, node]));
  const edgeMap = new Map<string, string>();
  const links = topology.edges.flatMap(edge => {
    const source = nodeMap.get(edge.source), target = nodeMap.get(edge.target);
    const sourceNode = originalById.get(edge.source);
    const targetNode = originalById.get(edge.target);
    if (!source || !target || !edge.sourceHandle || !edge.targetHandle ||
        !sourceNode?.data.ports.some(port => port.name === edge.sourceHandle) ||
        !targetNode?.data.ports.some(port => port.name === edge.targetHandle)) return [];
    const id = freshId();
    edgeMap.set(edge.id, id);
    return [{ ...structuredClone(edge), id, source, target, selected: false }];
  });
  const p = topology.physical;
  const result: Topology = {
    ...topology,
    nodes: [...topology.nodes.map(node => node.selected ? { ...node, selected: false } : node), ...copies],
    edges: [...topology.edges, ...links],
    ...(topology.cableRoutes?{cableRoutes:[...topology.cableRoutes,...topology.cableRoutes.flatMap(route=>{const edgeId=edgeMap.get(route.edgeId);return edgeId?[{edgeId,points:route.points.map(point=>({x:point.x+40,y:point.y+40}))}]:[];})]}:{}),
    ...(p ? { physical: {
      ...p,
      ports: [...p.ports, ...p.ports.flatMap(port => {
        const nodeId = nodeMap.get(port.nodeId);
        return nodeId ? [{ ...structuredClone(port), nodeId }] : [];
      })],
      cables: [...p.cables, ...p.cables.flatMap(cable => {
        const edgeId = edgeMap.get(cable.edgeId);
        return edgeId ? [{ ...cable, edgeId }] : [];
      })],
      power: [...p.power, ...p.power.flatMap(budget => {
        const nodeId = nodeMap.get(budget.nodeId);
        return nodeId ? [{ ...budget, nodeId }] : [];
      })],
    } } : {}),
  };
  return { topology: result, nodeIds: copies.map(node => node.id) };
}

export function removeCanvasSelection(topology: Topology, ids: readonly string[]): Topology {
  const removed = new Set(ids);
  return prunePhysical({
    ...topology,
    nodes: topology.nodes.filter(node => !removed.has(node.id)).map(node =>
      node.data.monitorUpstreamIds?.some(id => removed.has(id))
        ? { ...node, data: { ...node.data, monitorUpstreamIds: node.data.monitorUpstreamIds.filter(id => !removed.has(id)) } }
        : node),
    edges: topology.edges.filter(edge => !removed.has(edge.source) && !removed.has(edge.target)),
    ...(topology.siteLinks ? { siteLinks: topology.siteLinks.filter(link =>
      !removed.has(link.source) && !removed.has(link.target)) } : {}),
  });
}

export function alignCanvasSelection(topology: Topology, ids: readonly string[], axis: "left" | "top"): Topology {
  const selected = new Set(ids);
  const nodes = topology.nodes.filter(node => selected.has(node.id));
  if (nodes.length < 2) return topology;
  const coordinate = axis === "left" ? "x" : "y";
  const value = Math.min(...nodes.map(node => node.position[coordinate]));
  return { ...topology, nodes: topology.nodes.map(node => selected.has(node.id)
    ? { ...node, position: { ...node.position, [coordinate]: value } } : node) };
}

export function distributeCanvasSelection(
  topology: Topology, ids: readonly string[], axis: "horizontal" | "vertical",
): Topology {
  const selected = new Set(ids);
  const coordinate = axis === "horizontal" ? "x" : "y";
  const nodes = topology.nodes.filter(node => selected.has(node.id))
    .sort((a, b) => a.position[coordinate] - b.position[coordinate] || a.id.localeCompare(b.id));
  if (nodes.length < 3) return topology;
  const dimension = axis === "horizontal" ? "width" : "height";
  const sizes = nodes.map(node => canvasNodeSize(node)[dimension]);
  const start = nodes[0].position[coordinate];
  const end = Math.max(...nodes.map((node,index)=>node.position[coordinate]+sizes[index]));
  const gap = Math.max(16,(end-start-sizes.reduce((sum,size)=>sum+size,0))/(nodes.length-1));
  let cursor=start;
  const positions = new Map(nodes.map((node,index)=>{
    const position=cursor;
    cursor+=sizes[index]+gap;
    return [node.id,position];
  }));
  return { ...topology, nodes: topology.nodes.map(node => positions.has(node.id)
    ? { ...node, position: { ...node.position, [coordinate]: positions.get(node.id)! } } : node) };
}

export type AlignmentGuide = { axis:"x"|"y"; coordinate:number; from:number; to:number };

/** Use the same alignment candidates during the drag preview and on release. */
export function canvasAlignment(node:NetworkNode, nodes:readonly NetworkNode[], threshold=12):{node:NetworkNode;guides:AlignmentGuide[]} {
  const size=canvasNodeSize(node), original=node.position;
  const peers=nodes.filter(other=>other.id!==node.id && other.data.siteId===node.data.siteId);
  const position={...original},guides:AlignmentGuide[]=[];
  for(const axis of ["x","y"] as const) {
    const cross=axis==="x"?"y":"x", dimension=axis==="x"?"width":"height", otherDimension=axis==="x"?"height":"width";
    let best:{delta:number;coordinate:number;peer:NetworkNode;size:ReturnType<typeof canvasNodeSize>}|undefined;
    for(const peer of peers) {
      const other=canvasNodeSize(peer);
      if(Math.max(0,peer.position[cross]-original[cross]-size[otherDimension],original[cross]-peer.position[cross]-other[otherDimension])>500)continue;
      for(const ratio of [0,.5,1]) {
        const coordinate=peer.position[axis]+other[dimension]*ratio;
        const delta=coordinate-(original[axis]+size[dimension]*ratio);
        if(Math.abs(delta)<=threshold&&(!best||Math.abs(delta)<Math.abs(best.delta)))best={delta,coordinate,peer,size:other};
      }
    }
    if(!best)continue;
    position[axis]+=best.delta;
    guides.push({axis,coordinate:best.coordinate,from:Math.min(original[cross],best.peer.position[cross])-16,
      to:Math.max(original[cross]+size[otherDimension],best.peer.position[cross]+best.size[otherDimension])+16});
  }
  if(peers.some(peer=>overlapsCanvasNode(position,size,peer)))return {node,guides:[]};
  return {node:position.x===original.x&&position.y===original.y?node:{...node,position},guides};
}

export function magnetizeCanvasNode(node:NetworkNode,nodes:readonly NetworkNode[],threshold=12):NetworkNode {
  return canvasAlignment(node,nodes,threshold).node;
}
