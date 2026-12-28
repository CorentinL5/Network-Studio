import type { NetworkNode, Topology } from "./projects.ts";
import { projectVdomDevice } from "./vdom.ts";
import { fortigateAdapter } from "../vendors/fortigate.ts";

/** Expand only for logical checks; the physical project retains its single appliance. */
export function expandVdomTopology(topology: Topology) {
  const nodes: NetworkNode[] = [];
  const original = new Map<string,string>();
  const owners = new Map<string,string>();
  const scopes = new Map<string,string>();
  const used = new Set(topology.nodes.map(node => node.id));
  const links = [...topology.edges];
  const linkIds = new Set(links.map(link => link.id));
  function fresh(value: string, ids: Set<string>) {
    while (ids.has(value)) value += "_";
    ids.add(value); return value;
  }
  for (const node of topology.nodes) {
    if (!node.data.vdoms?.length) { nodes.push(node); continue; }
    // Reject invalid generated configurations before calculating any path.
    fortigateAdapter.generate(node.data);
    for (const scope of node.data.vdoms) {
      const id = scope.name === "root" ? node.id : fresh(`${node.id}-vdom-${scope.name}`, used);
      scopes.set(JSON.stringify([node.id, scope.name]), id);
      original.set(id,node.id);
      const data = projectVdomDevice(node.data, scope.name);
      data.hostname = `${node.data.hostname}/${scope.name}`;
      nodes.push({ ...node, id, data });
      for (const port of scope.interfaces) owners.set(JSON.stringify([node.id,port]),id);
    }
  }
  const edges = links.map(edge => ({ ...edge,
    source: owners.get(JSON.stringify([edge.source,edge.sourceHandle])) ?? edge.source,
    target: owners.get(JSON.stringify([edge.target,edge.targetHandle])) ?? edge.target,
  }));
  for (const node of topology.nodes) for (const link of node.data.vdomLinks ?? []) {
    const source = scopes.get(JSON.stringify([node.id,link.a.vdom]));
    const target = scopes.get(JSON.stringify([node.id,link.b.vdom]));
    if (!source || !target) throw new Error("Lien inter-VDOM non déclaré.");
    edges.push({ id: fresh(`${node.id}-vdom-link-${link.name}`,linkIds), source, target, sourceHandle: link.name+"0", targetHandle: link.name+"1" });
  }
  const path = (ids: string[]) => ids.map(id => original.get(id) ?? id).filter((id,index,all) => index === 0 || all[index-1] !== id);
  return { topology: { ...topology, nodes, edges }, path };
}
