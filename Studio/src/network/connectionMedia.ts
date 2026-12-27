import { media, type Medium } from './physical.ts';
import type { Topology } from './projects.ts';

export const mediumNames: Record<Medium, { fr: string; en: string }> = {
  copper: { fr: 'Ethernet RJ45', en: 'Ethernet RJ45' },
  fiber: { fr: 'Fibre optique', en: 'Fiber optic' },
  dac: { fr: 'DAC', en: 'DAC' },
  wireless: { fr: 'Wi-Fi / radio', en: 'Wi-Fi / radio' },
};

export function compatibleMedia(topology: Topology, source: string, sourceHandle: string | null | undefined, target: string, targetHandle: string | null | undefined): Medium[] {
  const profiles = topology.physical?.ports ?? [];
  const a = profiles.find(p => p.nodeId === source && p.port === sourceHandle)?.media;
  const b = profiles.find(p => p.nodeId === target && p.port === targetHandle)?.media;
  return media.filter(medium => (!a || a.includes(medium)) && (!b || b.includes(medium)));
}

export function portMediaPresentation(topology: Topology): Map<string, Map<string, Medium>> {
  const ports = new Map<string, Map<string, Medium>>();
  const set = (id: string, port: string, medium: Medium) => {
    const values = ports.get(id) ?? new Map<string, Medium>();
    values.set(port, medium);
    ports.set(id, values);
  };
  for (const profile of topology.physical?.ports ?? []) {
    if (profile.media.length === 1) set(profile.nodeId, profile.port, profile.media[0]);
  }
  const links = new Map(topology.physical?.cables.map(cable => [cable.edgeId, cable.medium]));
  for (const edge of topology.edges) {
    const medium = links.get(edge.id);
    if (!medium) continue;
    if (edge.sourceHandle) set(edge.source, edge.sourceHandle, medium);
    if (edge.targetHandle) set(edge.target, edge.targetHandle, medium);
  }
  return ports;
}
