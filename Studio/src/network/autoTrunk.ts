import type { Topology } from "./projects.ts";
import { canBulkEditPorts, previewBulkPorts } from "./bulkPorts.ts";
import { canConnectPorts } from "./canvasOperations.ts";

type EndpointPair = { source: string; target: string; sourceHandle?: string | null; targetHandle?: string | null };

/** Propose a trunk only between unused default access ports of supported switches. */
export function proposeAutoTrunk(topology: Topology, connection: EndpointPair) {
  if (connection.source === connection.target || !canConnectPorts(topology,connection)) return undefined;
  const a = topology.nodes.find(node => node.id === connection.source)?.data;
  const b = topology.nodes.find(node => node.id === connection.target)?.data;
  if (!a || !b || !canBulkEditPorts(a) || !canBulkEditPorts(b)) return undefined;
  const ai = a.ports.findIndex(port => port.name === connection.sourceHandle);
  const bi = b.ports.findIndex(port => port.name === connection.targetHandle);
  const p = a.ports[ai], q = b.ports[bi];
  if (!p || !q || p.mode !== "access" || q.mode !== "access" || p.vlan !== 1 || q.vlan !== 1 || p.portfast || q.portfast) return undefined;
  const aVlans = new Set([1, ...a.vlans.map(vlan => vlan.id)]);
  const bVlans = new Set([1, ...b.vlans.map(vlan => vlan.id)]);
  const vlans = [...aVlans].filter(id => bVlans.has(id)).sort((x,y)=>x-y);
  const omitted = [...new Set([...aVlans,...bVlans])].filter(id => !aVlans.has(id) || !bVlans.has(id)).sort((x,y)=>x-y);
  try {
    const change = {mode:"trunk" as const, trunkVlans:vlans, enabled:true};
    const sourcePorts = previewBulkPorts(a,{...change,selection:String(ai+1)}).ports;
    const targetPorts = previewBulkPorts(b,{...change,selection:String(bi+1)}).ports;
    return {vlans, omitted, sourcePorts, targetPorts};
  } catch { return undefined; }
}
