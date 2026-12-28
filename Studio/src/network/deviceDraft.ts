import { positionAfterPortResize } from "./canvasOperations.ts";
import { sitesOf } from "./audit.ts";
import { emptyPhysical } from "./physical.ts";
import type { Topology } from "./projects.ts";

const same = (left: unknown, right: unknown) => left === right || JSON.stringify(left) === JSON.stringify(right);

function deviceConnections(topology: Topology, id: string) {
  const edges = topology.edges.filter(edge=>edge.source===id||edge.target===id);
  const edgeIds = new Set(edges.map(edge=>edge.id));
  return {
    edges,
    ports: topology.physical?.ports.filter(port=>port.nodeId===id)??[],
    media: topology.physical?.cables.filter(cable=>edgeIds.has(cable.edgeId))??[],
  };
}

/** A device form edits one device and its declared physical port profiles.
 * Compare only that device's dependencies against the committed project. */
export function inspectDeviceDraft(original:Topology, draft:Topology, current:Topology, id:string) {
  const originalNode=original.nodes.find(node=>node.id===id);
  const draftNode=draft.nodes.find(node=>node.id===id);
  const currentNode=current.nodes.find(node=>node.id===id);
  const originalPorts=original.physical?.ports.filter(port=>port.nodeId===id)??[];
  const draftPorts=draft.physical?.ports.filter(port=>port.nodeId===id)??[];
  const mediaChanged=!same(originalPorts,draftPorts);
  const dirty=!same(originalNode?.data,draftNode?.data)||!same(originalNode?.position,draftNode?.position)||mediaChanged;
  const conflict=!originalNode||!draftNode||!currentNode||!same(originalNode.data,currentNode.data)||
    (original!==current&&!same(deviceConnections(original,id),deviceConnections(current,id)))||
    Boolean(draftNode?.data.siteId&&!sitesOf(current).some(site=>site.id===draftNode.data.siteId));
  return { dirty, conflict, mediaChanged, draftNode, currentNode, draftPorts };
}

/** Merge an independent device edit onto the latest committed project. A port
 * resize recalculates its new footprint using current neighboring positions. */
export function mergeDeviceDraft(original:Topology,draft:Topology,current:Topology,id:string):Topology|null {
  const result=inspectDeviceDraft(original,draft,current,id);
  if(!result.dirty||result.conflict||!result.currentNode||!result.draftNode)return null;
  const { currentNode,draftNode }=result;
  const portsChanged=currentNode.data.ports.length!==draftNode.data.ports.length||
    currentNode.data.ports.some((port,index)=>port.name!==draftNode.data.ports[index]?.name);
  const updated={...currentNode,data:draftNode.data};
  if(portsChanged)updated.position=positionAfterPortResize(current.nodes,currentNode,updated);
  const physical=current.physical??emptyPhysical();
  return {
    ...current,
    nodes:current.nodes.map(node=>node.id===id?updated:node),
    ...(result.mediaChanged?{physical:{...physical,ports:[...physical.ports.filter(port=>port.nodeId!==id),...result.draftPorts]}}:{})
  };
}
