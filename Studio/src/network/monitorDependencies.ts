import type { NetworkNode } from "./projects.ts";
import { monitoringStatus, type MonitorReport, type MonitorTarget } from "./monitoring.ts";

/** A dependency is a hypothesis, never a replacement for an observed alarm. */
export function dependencyCycles(nodes: NetworkNode[]): Set<string> {
  const graph = new Map(nodes.map(node => [node.id, node.data.monitorUpstreamIds ?? []]));
  const reverse = new Map(nodes.map(node => [node.id, [] as string[]]));
  for (const [id, edges] of graph) for (const edge of edges) reverse.get(edge)?.push(id);
  const seen = new Set<string>();
  const order: string[] = [];
  for (const id of graph.keys()) {
    if (seen.has(id)) continue;
    seen.add(id);
    const stack: { id: string; index: number }[] = [{ id, index: 0 }];
    while (stack.length) {
      const top = stack[stack.length - 1];
      const edges = graph.get(top.id) ?? [];
      if (top.index >= edges.length) { order.push(top.id); stack.pop(); continue; }
      const next = edges[top.index++];
      if (graph.has(next) && !seen.has(next)) { seen.add(next); stack.push({ id: next, index: 0 }); }
    }
  }
  seen.clear();
  const cyclic = new Set<string>();
  for (const id of order.reverse()) {
    if (seen.has(id)) continue;
    const pending = [id];
    const component: string[] = [];
    while (pending.length) {
      const current = pending.pop()!;
      if (seen.has(current)) continue;
      seen.add(current);
      component.push(current);
      pending.push(...(reverse.get(current) ?? []));
    }
    if (component.length > 1 || graph.get(id)?.includes(id))
      for (const member of component) cyclic.add(member);
  }
  return cyclic;
}

/** Adding an upstream that already depends on this device would create a cycle. */
export function forbiddenUpstreams(nodes: NetworkNode[], id: string): Set<string> {
  const reverse = new Map<string, string[]>();
  for (const node of nodes) for (const upstream of node.data.monitorUpstreamIds ?? []) {
    const dependents = reverse.get(upstream) ?? [];
    dependents.push(node.id);
    reverse.set(upstream, dependents);
  }
  const result = new Set<string>();
  const pending = [id];
  while (pending.length) {
    const current = pending.pop()!;
    if (result.has(current)) continue;
    result.add(current);
    pending.push(...(reverse.get(current) ?? []));
  }
  return result;
}

export function correlateDependencies(nodes: NetworkNode[], report: MonitorReport, now = Date.now()) {
  const cycles = dependencyCycles(nodes);
  const matches = new Map<string, MonitorTarget>();
  const candidates = new Map<string, NetworkNode[]>();
  for (const node of nodes) {
    for (const key of new Set([node.data.hostname, node.data.management?.address].filter((v): v is string => !!v))) {
      candidates.set(key, [...(candidates.get(key) ?? []), node]);
    }
  }
  for (const node of nodes) {
    const keys = [node.data.hostname, node.data.management?.address].filter((v): v is string => !!v);
    const targets = report.targets.filter(target => keys.some(key => target.name === key || target.address === key));
    if (targets.length !== 1) continue;
    const target = targets[0];
    const owners = new Set([...(candidates.get(target.name) ?? []), ...(candidates.get(target.address ?? "") ?? [])]);
    if (owners.size === 1 && owners.has(node)) matches.set(node.id, target);
  }
  const result: { deviceId: string; upstreamIds: string[] }[] = [];
  for (const node of nodes) {
    const target = matches.get(node.id);
    if (!target || monitoringStatus(report, target, now) !== "down" || cycles.has(node.id)) continue;
    const upstreamIds = [...new Set(node.data.monitorUpstreamIds ?? [])].filter(id => {
      const upstream = matches.get(id);
      return id !== node.id && !cycles.has(id) && !!upstream && monitoringStatus(report, upstream, now) === "down";
    });
    if (upstreamIds.length) result.push({ deviceId: node.id, upstreamIds });
  }
  return result;
}
