import type { Topology } from "./projects.ts";
import type { Medium } from "./physical.ts";
import type { SocketDirection } from "./portCableRoute.ts";
import { deviceFaceLayout } from "./portFaceLayout.ts";

export interface CableMember {
  id: string;
  sourceHandle: string | null;
  targetHandle: string | null;
  vlans: number[];
  trunk: boolean;
  enabled: boolean;
}
export interface CableGroup {
  source: string;
  target: string;
  sourceSide: SocketDirection;
  targetSide: SocketDirection;
  medium?: Medium;
  members: CableMember[];
  offset: number;
  sourceLane: number;
  targetLane: number;
}

/** Group actual links by the devices, socket rows and declared medium. Never modify topology. */
export function groupPhysicalCables(topology: Topology, grouped = true): CableGroup[] {
  const ports = new Map(topology.nodes.map(node => {
    const { rows } = deviceFaceLayout(node.data);
    const byName = new Map(rows.flatMap((row, i) => row.map(item => [item.port.name, {
      port: item.port, column: item.column, side: (rows.length > 1 && i < rows.length / 2 ? "top" : "bottom") as SocketDirection,
    }] as const)));
    return [node.id, byName] as const;
  }));
  const media = new Map(topology.physical?.cables.map(cable => [cable.edgeId, cable.medium]));
  const manual = new Set(topology.cableRoutes?.map(route=>route.edgeId));
  const groups = new Map<string, CableGroup>();
  const laneCounts = new Map<string, number>();
  // Stable lane assignment survives a reordered JSON import or history restore.
  for (const edge of [...topology.edges].sort((a,b)=>a.id.localeCompare(b.id))) {
    const reverse = edge.source > edge.target;
    const source = reverse ? edge.target : edge.source;
    const target = reverse ? edge.source : edge.target;
    const sourceHandle = (reverse ? edge.targetHandle : edge.sourceHandle) ?? null;
    const targetHandle = (reverse ? edge.sourceHandle : edge.targetHandle) ?? null;
    const a = sourceHandle ? ports.get(source)?.get(sourceHandle) : undefined;
    const b = targetHandle ? ports.get(target)?.get(targetHandle) : undefined;
    const medium = media.get(edge.id);
    const sourceSide = a?.side ?? "bottom", targetSide = b?.side ?? "bottom";
    const pair = JSON.stringify([source, target]);
    const key = JSON.stringify([pair, sourceSide, targetSide, medium ?? null, grouped && source !== target && a && b && !manual.has(edge.id) ? null : edge.id]);
    let group = groups.get(key);
    if (!group) {
      const lane = laneCounts.get(pair) ?? 0;
      group = { source, target, sourceSide, targetSide, medium, members: [], offset: 18 + Math.min(lane, 5) * 9, sourceLane: 0, targetLane: 0 };
      groups.set(key, group);
      laneCounts.set(pair, lane + 1);
    }
    const endpoints = [a?.port, b?.port];
    group.members.push({ id: edge.id, sourceHandle, targetHandle,
      vlans: [...new Set(endpoints.flatMap(port => port?.mode === "access" ? [port.vlan] : []))],
      trunk: endpoints.some(port => port?.mode === "trunk"), enabled: !!a?.port.enabled && !!b?.port.enabled,
    });
  }
  // Separate fan-out buses only where their port ranges overlap. Disjoint banks reuse the lane.
  const bundles = [...groups.values()];
  for(const group of bundles){
    const sourcePorts=ports.get(group.source),targetPorts=ports.get(group.target);
    const column=(map:typeof sourcePorts,name:string|null)=>name?map?.get(name)?.column??0:0;
    group.members.sort((a,b)=>column(sourcePorts,a.sourceHandle)-column(sourcePorts,b.sourceHandle)||column(targetPorts,a.targetHandle)-column(targetPorts,b.targetHandle)||a.id.localeCompare(b.id));
  }
  const intervals = new Map<string, { first: number; last: number; group: CableGroup; end: "source" | "target" }[]>();
  for (const group of bundles) {
    if (group.members.length < 2) continue;
    for (const end of ["source", "target"] as const) {
      const portMap = ports.get(group[end]);
      const columns = group.members.flatMap(member => {
        const name = end === "source" ? member.sourceHandle : member.targetHandle;
        const port = name ? portMap?.get(name) : undefined;
        return port ? [port.column] : [];
      });
      if (!columns.length) continue;
      const key = JSON.stringify([group[end], end === "source" ? group.sourceSide : group.targetSide]);
      const list = intervals.get(key) ?? [];
      list.push({ first: Math.min(...columns), last: Math.max(...columns), group, end });
      intervals.set(key, list);
    }
  }
  for (const list of intervals.values()) {
    const laneEnds: number[] = [];
    for (const item of list.sort((a, b) => a.first - b.first || a.last - b.last)) {
      let lane = laneEnds.findIndex(last => last < item.first);
      if (lane < 0) lane = laneEnds.length;
      laneEnds[lane] = item.last;
      if (item.end === "source") item.group.sourceLane = lane;
      else item.group.targetLane = lane;
    }
  }
  return bundles;
}

export function cableGroupVlans(members: CableMember[]) {
  return [...new Set(members.flatMap(member => member.vlans))].sort((a, b) => a - b);
}
