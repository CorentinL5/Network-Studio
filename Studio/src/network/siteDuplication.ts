import { siteFor, sitesOf } from "./audit.ts";
import { duplicateCanvasSelection } from "./canvasOperations.ts";
import { ipv4ToNumber, numberToIpv4, type Device } from "./model.ts";
import { readDevice, readTopology, type Topology } from "./projects.ts";
import { contains, validateNetwork } from "./validation.ts";

const addressKeys = new Set(["address", "gateway", "network", "nextHop", "first", "last", "broadcast", "dns", "routerId", "virtualIp", "externalIp", "mappedIp", "remoteGateway", "localNetwork", "remoteNetwork", "server", "collector", "probeTarget", "manager", "destination", "radius", "dhcpRelay", "servers", "forwarders"]);

/** Clone a site draft and translate IPv4 values within its declared range by the same offset. */
export function duplicateSite(topology: Topology, sourceId: string, name: string, network: string, createId: () => string = () => crypto.randomUUID()) {
  const sites = sitesOf(topology), source = sites.find(site => site.id === sourceId);
  if (!source?.network || !name.trim() || name.length > 120 || sites.some(site => site.name.toLowerCase() === name.trim().toLowerCase())) throw new Error("Choisissez un site avec un réseau déclaré et un nom distinct.");
  validateNetwork(source.network, source.prefix);
  validateNetwork(network, source.prefix);
  const size = 2 ** (32 - source.prefix), oldStart = ipv4ToNumber(source.network), start = ipv4ToNumber(network);
  for (const site of sites.filter(site => site.network)) {
    validateNetwork(site.network, site.prefix);
    const other = ipv4ToNumber(site.network);
    if (start < other + 2 ** (32 - site.prefix) && other < start + size) throw new Error("La plage du nouveau site chevauche une plage existante.");
  }
  const originals = topology.nodes.filter(node => siteFor(topology, node.data).id === sourceId);
  if (!originals.length) throw new Error("Le site ne contient aucun équipement.");
  const originalPhysical = topology.physical;
  const used = new Set([...sites.map(site => site.id), ...topology.nodes.map(node => node.id), ...topology.edges.map(edge => edge.id), ...(topology.siteLinks ?? []).map(link => link.id), ...(topology.flowTests ?? []).map(test => test.id), ...(originalPhysical?.racks ?? []).map(rack => rack.id), ...(originalPhysical?.assets ?? []).map(asset => asset.id)]);
  function fresh() {
    const id = createId();
    if (!id || used.has(id)) throw new Error("Identifiant dupliqué.");
    used.add(id); return id;
  }
  const id = fresh();
  const shift = (value: string) => {
    if (!/^\d{1,3}(?:\.\d{1,3}){3}$/.test(value)) return value;
    const number = ipv4ToNumber(value);
    return number >= oldStart && number < oldStart + size ? numberToIpv4(number - oldStart + start) : value;
  };
  function remap(value: unknown, key = "", parent?: Record<string, unknown>): unknown {
    if (typeof value === "string" && addressKeys.has(key)) {
      if ((key === "network" || key === "localNetwork" || key === "remoteNetwork" || key === "address") && parent) {
        const prefix = parent[key === "localNetwork" ? "localPrefix" : key === "remoteNetwork" ? "remotePrefix" : "prefix"];
        if (typeof prefix === "number" && prefix < source!.prefix) return value;
      }
      return shift(value);
    }
    if (Array.isArray(value)) return value.map(item => remap(item, key, parent));
    if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([field, item]) => [field, remap(item, field, value as Record<string, unknown>)]));
    return value;
  }
  const cloned = duplicateCanvasSelection(topology, originals.map(node => node.id), fresh);
  const mapping = new Map(originals.map((node, index) => [node.id, cloned.nodeIds[index]]));
  const copied = new Set(cloned.nodeIds);
  const next = cloned.topology;
  next.sites = [...sites, { id, name: name.trim(), network, prefix: source.prefix }];
  const warnings: string[] = [];
  const offsetX = Math.max(...topology.nodes.map(node => node.position.x)) - Math.min(...next.nodes.filter(node => copied.has(node.id)).map(node => node.position.x)) + 320;
  next.nodes = next.nodes.map(node => {
    if (!copied.has(node.id)) return node;
    const data = readDevice(remap(node.data)) as Device;
    data.siteId = id;
    if (data.firewall?.vpn.length) { data.firewall.vpn = []; warnings.push(`${data.hostname} · VPN à recréer`); }
    // Provider-assigned WAN addresses cannot be reused by the copied site.
    const wanNetworks = data.ports.filter(port => port.zone === "wan" && port.address)
      .map(port => ({ address: port.address, prefix: port.prefix }));
    if (data.firewall?.sdwan && data.ports.some(port => port.zone === "wan")) {
      delete data.firewall.sdwan;
      warnings.push(`${data.hostname} · SD-WAN à reconfigurer`);
    }
    if (data.firewall) {
      const wanPorts = new Set(data.ports.filter(port => port.zone === "wan").map(port => port.name));
      const removedVips = new Set(data.firewall.vips.filter(vip => wanPorts.has(vip.interface)).map(vip => vip.name));
      if (removedVips.size) {
        data.firewall.vips = data.firewall.vips.filter(vip => !removedVips.has(vip.name));
        data.firewall.policies = data.firewall.policies.filter(policy => {
          if (!removedVips.has(policy.source) && !removedVips.has(policy.destination)) return true;
          warnings.push(`${data.hostname} / ${policy.name} · règle liée à un VIP retirée, à recréer`);
          return false;
        });
        if (data.firewall.securityProfiles) data.firewall.securityProfiles.policyNames = data.firewall.securityProfiles.policyNames.filter(name => data.firewall!.policies.some(policy => policy.name === name));
        warnings.push(`${data.hostname} · VIP WAN retirés, à reconfigurer`);
      }
    }
    for (const port of data.ports.filter(port => port.zone === "wan")) {
      if (port.address || port.ipv6) warnings.push(`${data.hostname} / ${port.name} · WAN à reconfigurer`);
      port.address = "";
      delete port.gateway;
      delete port.ipv6;
      delete port.ipv6Gateway;
      port.enabled = false;
      if (data.firewall?.dos?.interface === port.name) { delete data.firewall.dos; warnings.push(`${data.hostname} · protection DoS WAN à reconfigurer`); }
      if (data.ciscoTelemetry?.netflow?.interface === port.name) { delete data.ciscoTelemetry.netflow; warnings.push(`${data.hostname} · NetFlow WAN à reconfigurer`); }
    }
    const usesWan = (nextHop: string) => wanNetworks.some(network => {
      try { return contains(network, nextHop); } catch { return false; }
    });
    if (data.routes?.some(route => usesWan(route.nextHop))) {
      data.routes = data.routes.filter(route => !usesWan(route.nextHop));
      warnings.push(`${data.hostname} · routes WAN retirées, à recréer`);
    }
    for (const port of data.ports) if (port.ipv6 || port.address && shift(port.address) === port.address && !((ipv4ToNumber(port.address) >= start) && (ipv4ToNumber(port.address) < start + size))) warnings.push(`${data.hostname} / ${port.name} · adressage à vérifier`);
    return { ...node, position: { x: node.position.x + offsetX, y: node.position.y }, data };
  });
  if (originalPhysical && next.physical) {
    const rackMap = new Map<string, string>();
    for (const rack of originalPhysical.racks.filter(rack => (rack.siteId ?? sites[0].id) === sourceId)) {
      const rackId = fresh(); rackMap.set(rack.id, rackId); next.physical.racks = [...next.physical.racks, { ...rack, id: rackId, siteId: id }];
    }
    next.physical.placements = [...next.physical.placements, ...originalPhysical.placements.flatMap(placement => mapping.has(placement.nodeId) && rackMap.has(placement.rackId) ? [{ ...placement, nodeId: mapping.get(placement.nodeId)!, rackId: rackMap.get(placement.rackId)! }] : [])];
    if (originalPhysical.assets) next.physical.assets = [...originalPhysical.assets, ...originalPhysical.assets.flatMap(asset => rackMap.has(asset.rackId) ? [{ ...asset, id: fresh(), rackId: rackMap.get(asset.rackId)! }] : [])];
  }
  const plan = (topology.plan ?? []).filter(subnet => subnet.prefix >= source.prefix && shift(subnet.network) !== subnet.network).map(subnet => ({ ...subnet, name: `${name.trim()} · ${subnet.name}`, network: shift(subnet.network), first: shift(subnet.first), last: shift(subnet.last), broadcast: shift(subnet.broadcast) }));
  if (plan.length) next.plan = [...(topology.plan ?? []), ...plan];
  const copies = (topology.flowTests ?? []).flatMap(test => {
    const from = mapping.get(test.source), to = mapping.get(test.target);
    if (!from || !to) return [];
    const old = topology.edges.find(edge => edge.id === test.failureEdge);
    const failed = old && next.edges.find(edge => edge.source === mapping.get(old.source) && edge.target === mapping.get(old.target) && edge.sourceHandle === old.sourceHandle && edge.targetHandle === old.targetHandle);
    if (test.failureEdge && !failed) return [];
    return [{ ...test, id: fresh(), name: `${name.trim()} · ${test.name}`.slice(0, 120), source: from, target: to, failureEdge: failed?.id }];
  });
  if (copies.length) next.flowTests = [...(topology.flowTests ?? []), ...copies];
  return { topology: readTopology(next), siteId: id, warnings };
}
