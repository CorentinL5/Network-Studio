import { auditInteroperability } from "./interop.ts";
import { auditPolicyCoverage } from "./policyAudit.ts";
import { ipv4ToNumber, firewallInterfaces, type Device } from "./model.ts";
import { type Topology, type Site } from "./projects.ts";
import { diagnose, type Diagnostic } from "./simulation.ts";
import { contains, validateNetwork } from "./validation.ts";
export type AuditTarget =
  | { kind: "device"; id: string; page?: string; port?: string }
  | { kind: "link"; id: string }
  | { kind: "sites"; siteId?: string; linkId?: string };
export interface AuditFinding {
  severity: "critical" | "warning" | "info";
  title: string;
  explanation: string;
  device?: string;
  target?: AuditTarget;
}
export const defaultSite: Site = {
  id: "site-default",
  name: "Site principal",
  network: "",
  prefix: 24,
};
export function sitesOf(topology: Topology): Site[] {
  return topology.sites?.length ? topology.sites : [defaultSite];
}
export function siteFor(topology: Topology, device: Device): Site {
  const sites = sitesOf(topology);
  return sites.find((site) => site.id === device.siteId) ?? sites[0];
}
/** Addresses belonging to a declared, enabled DHCP service or its VDOM. */
export function dhcpProviderAddresses(device: Device): Set<string> {
  const addresses = new Set<string>();
  if (device.vendor === "servers" && !device.services?.dhcp) return addresses;
  const addPorts = (ports: Device["ports"]) => {
    for (const port of ports) {
      if (!port.enabled) continue;
      if (port.address) addresses.add(port.address);
      for (const sub of port.subinterfaces ?? [])
        if (sub.enabled && sub.address) addresses.add(sub.address);
    }
  };
  if (device.vdoms?.length) {
    for (const scope of device.vdoms) {
      if (!scope.dhcpPools?.length) continue;
      addPorts(device.ports.filter(port => scope.interfaces.includes(port.name)));
      for (const link of device.vdomLinks ?? [])
        for (const endpoint of [link.a, link.b])
          if (endpoint.vdom === scope.name && endpoint.address) addresses.add(endpoint.address);
    }
  } else if (device.dhcpPools?.length) {
    if (device.management?.address) addresses.add(device.management.address);
    addPorts(device.ports);
  }
  return addresses;
}
function range(network: string, prefix: number) {
  validateNetwork(network, prefix);
  const start = ipv4ToNumber(network);
  return [start, start + 2 ** (32 - prefix)] as const;
}
export function auditTopology(topology: Topology, diagnostics: Diagnostic[] = diagnose(topology)): AuditFinding[] {
  const findings: AuditFinding[] = diagnostics.map((issue) => ({
    severity: issue.severity === "error" ? "critical" : "warning",
    title: "Cohérence réseau",
    explanation: issue.message,
    target: issue.target,
  }));
  findings.push(...auditInteroperability(topology));
  findings.push(...auditPolicyCoverage(topology));
  const push = (
    severity: AuditFinding["severity"],
    title: string,
    explanation: string,
    device?: string,
    target?: AuditTarget,
  ) => findings.push({ severity, title, explanation, device, target });
  const sites = sitesOf(topology),
    sitesById = new Map(sites.map(site=>[site.id,site])),
    nodesById = new Map(topology.nodes.map(node=>[node.id,node])),
    ranges: { name: string; start: number; end: number }[] = [];
  const assignedSite = (device: Device) => sitesById.get(device.siteId ?? "") ?? sites[0];
  const radiusAddresses = new Set(topology.nodes.flatMap(({data})=>data.services?.radius ? data.ports.map(port=>port.address) : []));
  const linksByPort = new Map<string,string[]>();
  for (const edge of topology.edges) {
    for (const [id,port,peer] of [[edge.source,edge.sourceHandle,edge.target],[edge.target,edge.targetHandle,edge.source]] as const) {
      const key = JSON.stringify([id,port]);
      const peers = linksByPort.get(key) ?? [];
      peers.push(peer); linksByPort.set(key,peers);
    }
  }
  // Address declarations identify candidate providers; the relay path still needs verification.
  const dhcpProviders = new Set(topology.nodes.flatMap(({ data }) => [...dhcpProviderAddresses(data)]));
  for (const site of sites) {
    if (!site.network) continue;
    try {
      const [start, end] = range(site.network, site.prefix);
      for (const existing of ranges)
        if (start < existing.end && existing.start < end)
          push(
            "critical",
            "Chevauchement des sites",
            `${site.name} et ${existing.name} utilisent des plages IPv4 qui se recouvrent. Attribuez des réseaux différents.`,
        undefined, {kind:"sites",siteId:site.id},
          );
      ranges.push({ name: site.name, start, end });
    } catch (e) {
      push(
        "critical",
        "Réseau de site invalide",
        `${site.name} : ${(e as Error).message}`,
        undefined, {kind:"sites",siteId:site.id},
      );
    }
  }
  for (const link of topology.siteLinks ?? []) {
    const a = nodesById.get(link.source),
      b = nodesById.get(link.target);
    if (!a || !b) {
      push(
        "critical",
        "Liaison intersite invalide",
        "Une passerelle est absente.",
        undefined, {kind:"sites",linkId:link.id},
      );
      continue;
    }
    if (assignedSite(a.data).id === assignedSite(b.data).id)
      push(
        "warning",
        "Liaison intersite locale",
        "Les deux passerelles sont dans le même site.",
        undefined, {kind:"sites",linkId:link.id},
      );
    if (
      link.transport === "vpn" &&
      (!a.data.firewall?.vpn.length || !b.data.firewall?.vpn.length)
    )
      push(
        "warning",
        "VPN à configurer",
        `Complétez les paramètres du tunnel aux deux extrémités ${a.data.hostname} et ${b.data.hostname}.`,
        undefined, {kind:"device",id:!a.data.firewall?.vpn.length?a.id:b.id,page:"vpn"},
      );
  }
  for (const { id, data: d } of topology.nodes) {
    const name = d.hostname,
      site = assignedSite(d);
    if (d.ciscoTelemetry?.span) {
      const capture = d.ciscoTelemetry.span.destination;
      const peers = linksByPort.get(JSON.stringify([id,capture])) ?? [];
      if (peers.some(peer => nodesById.get(peer)?.data.kind !== "pc"))
        push("critical", "Port de capture SPAN utilisé", `${capture} est relié à un équipement autre qu'un poste de capture. Réservez ce port à la capture.`, name, {kind:"device",id,page:"qos"});
    }
    if (d.kind !== "pc" && !d.firmware)
      push(
        "warning",
        "Version inconnue",
        "Renseignez le système et la version exacte avant une recherche de CVE.",
        name, {kind:"device",id,page:"firmware"},
      );
    for (const port of d.ports) {
      if (
        port.zone === "wan" &&
        port.address &&
        /^(192\.0\.2\.|198\.51\.100\.|203\.0\.113\.)/.test(port.address)
      )
        push(
          "warning",
          "Adresse WAN d’exemple",
          `${port.address} appartient à un réseau réservé à la documentation. Remplacez-le par l’adresse et la passerelle communiquées par votre opérateur.`,
          name, {kind:"device",id,port:port.name},
        );
      if (port.zone === "wan" && port.enabled && d.services?.snmp)
        push(
          "warning",
          "Supervision et WAN",
          "Vérifiez que SNMP est accessible uniquement depuis le réseau de gestion et le collecteur autorisé.",
          name, {kind:"device",id,page:"management"},
        );
      if (port.address && site.network && port.zone !== "wan")
        try {
          if (
            !contains(
              { address: site.network, prefix: site.prefix },
              port.address,
            )
          )
            push(
              "warning",
              "Adresse hors plan de site",
              `${port.name} (${port.address}) n’appartient pas à ${site.name}. Vérifiez les réseaux de transit.`,
              name, {kind:"device",id,port:port.name},
            );
        } catch {
          /* input already checked */
        }
    }
    if (d.kind === "firewall") {
      const policies = d.vdoms?.length ? d.vdoms.flatMap(scope => scope.firewall?.policies ?? []) : d.firewall?.policies ?? [];
      if (!policies.length)
        push(
          "warning",
          "Politique de pare-feu absente",
          "Définissez explicitement les flux autorisés. Les autres flux doivent être bloqués.",
          name, {kind:"device",id,page:d.vdoms?.length?"objects":"policies"},
        );
      if (d.vdoms?.length) for (const scope of d.vdoms) {
        if (!scope.firewall?.policies.length) push("info", "VDOM sans flux autorisé", `${scope.name} : aucun passage explicite n'est configuré.`, name);
      }
      for (const rule of policies.filter((p) => p.action === "accept")) {
        if (
          rule.services.some((s) => s.toUpperCase() === "ALL") &&
          rule.source.toLowerCase() === "all" &&
          rule.destination.toLowerCase() === "all"
        )
          push(
            "warning",
            "Règle trop large",
            `${rule.name} autorise tous les services entre tous les objets. Limitez les services et adresses au besoin.`,
            name, {kind:"device",id,page:d.vdoms?.length?"objects":"policies"},
          );
        if (
          rule.from !== rule.to &&
          firewallInterfaces(d).some((p) => p.name === rule.from && p.zone === "wan") &&
          firewallInterfaces(d).some((p) => p.name === rule.to && p.zone === "lan")
        )
          push(
            "critical",
            "Flux WAN vers LAN",
            `${rule.name} permet une entrée Internet vers le réseau interne. Vérifiez la destination et préférez une zone DMZ.`,
            name, {kind:"device",id,page:d.vdoms?.length?"objects":"policies"},
          );
      }
      if (
        firewallInterfaces(d).some((p) => p.zone === "dmz") &&
        !policies.some(
          (p) =>
            p.action === "accept" &&
            firewallInterfaces(d).some((port) => port.zone === "dmz" && port.name === p.to),
        )
      )
        push(
          "info",
          "DMZ isolée",
          "Aucun flux entrant explicite n’est configuré vers la DMZ.",
          name, {kind:"device",id,page:d.vdoms?.length?"objects":"policies"},
        );
    }
    for (const ssid of d.ssids ?? []) {
      if (!ssid.security)
        push(
          "warning",
          "Sécurité Wi-Fi à préciser",
          `Choisissez WPA2/WPA3 pour ${ssid.name}.`,
          name, {kind:"device",id,page:"wifi"},
        );
      if (ssid.security?.endsWith("enterprise") && !ssid.radius)
        push(
          "critical",
          "RADIUS manquant",
          `Le SSID ${ssid.name} requiert un serveur RADIUS.`,
          name, {kind:"device",id,page:"wifi"},
        );
      if (
        ssid.security?.endsWith("enterprise") &&
        ssid.radius &&
        !radiusAddresses.has(ssid.radius)
      )
        push(
          "warning",
          "Serveur RADIUS externe ou absent",
          `${ssid.name} utilise ${ssid.radius}. Confirmez que le serveur répond et autorise cette borne.`,
          name, {kind:"device",id,page:"wifi"},
        );
      if (ssid.guest && ssid.vlan === 1)
        push(
          "warning",
          "Invités sur VLAN par défaut",
          `Attribuez à ${ssid.name} un VLAN isolé.`,
          name, {kind:"device",id,page:"wifi"},
        );
    }
    const relayTargets = new Set([
      ...d.ports.filter(port => port.enabled && port.dhcpRelay).map(port => port.dhcpRelay!),
      ...(d.firewall?.relays ?? []).map(relay => relay.server),
      ...(d.vdoms ?? []).flatMap(scope => (scope.firewall?.relays ?? []).map(relay => relay.server)),
    ]);
    for (const target of relayTargets) {
      if (!dhcpProviders.has(target))
        push(
          "warning",
          "Relais DHCP",
          `Le serveur DHCP ${target} correspondant au relais n’est pas identifié sur une interface active du projet.`,
          name, {kind:"device",id,page:d.vdoms?.length?"dhcp":d.kind==="firewall"?"publication":undefined,port:d.ports.find(port=>port.dhcpRelay===target)?.name},
        );
    }
  }
  const pools = topology.nodes.flatMap((node) =>
    (node.data.dhcpPools ?? []).map((pool) => ({
      name: node.data.hostname,
      id: node.id,
      pool,
    })),
  );
  for (const [index, a] of pools.entries())
    for (const b of pools.slice(index + 1)) {
      if (a.id === b.id) continue;
      try {
        if (
          contains(a.pool, b.pool.address) ||
          contains(b.pool, a.pool.address)
        )
          push(
            "warning",
            "Pools DHCP de réseaux communs",
            `${a.name} et ${b.name} distribuent des adresses sur des réseaux qui se recouvrent. Vérifiez le relais ou la configuration de redondance DHCP.`,
            a.name, {kind:"device",id:a.id,page:"dhcp"},
          );
      } catch {
        /* validation already reports invalid pools */
      }
    }
  return findings;
}
/** Presentation edits do not change diagnostics. Keep only the latest result
 * so moving equipment and cable waypoints does not repeat the network audit. */
export function createTopologyAuditCache() {
  let key: string | undefined;
  let previous: { diagnostics: Diagnostic[]; findings: AuditFinding[] } | undefined;
  return (topology: Topology) => {
    const { nodes, cableRoutes: _cables, diagramPositions: _positions, ...network } = topology;
    const nextKey = JSON.stringify([network, nodes.map(({ id, type, data }) => ({ id, type, data }))]);
    if (previous && key === nextKey) return previous;
    const diagnostics = diagnose(topology);
    previous = { diagnostics, findings: auditTopology(topology, diagnostics) };
    key = nextKey;
    return previous;
  };
}

/** Resolve diagnostics to their affected site by stable IDs before falling
 * back to the device name. Global findings remain visible at every site. */
export function filterAuditBySite(topology: Topology, findings: AuditFinding[], site: string) {
  if (site === "all") return findings;
  const sites = sitesOf(topology);
  const knownSites = new Set(sites.map(item => item.id));
  const owner = new Map(topology.nodes.map(node => [node.id, knownSites.has(node.data.siteId ?? "") ? node.data.siteId! : sites[0].id]));
  const names = new Map<string, Set<string>>();
  for (const node of topology.nodes) {
    const locations = names.get(node.data.hostname) ?? new Set<string>();
    locations.add(owner.get(node.id)!);
    names.set(node.data.hostname, locations);
  }
  const physical = new Map(topology.edges.map(link => [link.id, link]));
  const logical = new Map((topology.siteLinks ?? []).map(link => [link.id, link]));
  const linkMatches = (link: { source: string; target: string } | undefined) =>
    !link || owner.get(link.source) === site || owner.get(link.target) === site;
  return findings.filter(finding => {
    const target = finding.target;
    if (target?.kind === "device") return !owner.has(target.id) || owner.get(target.id) === site;
    if (target?.kind === "link") return linkMatches(physical.get(target.id));
    if (target?.kind === "sites") {
      if (target.siteId) return target.siteId === site;
      if (target.linkId) return linkMatches(logical.get(target.linkId));
    }
    const locations = finding.device ? names.get(finding.device) : undefined;
    return !locations || locations.has(site);
  });
}

export function inspectConfiguration(text: string): AuditFinding[] {
  const checks: [RegExp, AuditFinding["severity"], string, string][] = [
    [
      /^\s*access-list\s+\d+\s+permit\s+any\b/im,
      "warning",
      "ACL très permissive",
      "Vérifiez que cette règle est limitée aux réseaux nécessaires.",
    ],
    [
      /^\s*permit\s+ip\s+any\s+any\b/im,
      "warning",
      "Tous les flux IP autorisés",
      "Limitez les adresses et les protocoles autorisés.",
    ],
    [
      /^\s*transport input[^\n]*\btelnet\b/im,
      "critical",
      "Telnet actif",
      "Préférez SSH, qui protège les sessions d’administration.",
    ],
    [
      /^\s*snmp-server community\b/im,
      "warning",
      "SNMP communautaire",
      "Privilégiez SNMPv3 authPriv et une adresse de supervision restreinte.",
    ],
    [
      /^\s*set allowaccess[^\n]*\btelnet\b/im,
      "critical",
      "Telnet FortiGate",
      "Retirez l’accès administratif Telnet et utilisez SSH sur le réseau de gestion.",
    ],
    [
      /^\s*ip http server\s*$/im,
      "warning",
      "HTTP administratif actif",
      "Utilisez HTTPS ou SSH selon le besoin.",
    ],
    [
      /^\s*set security-level no-auth-no-priv\s*$/im,
      "warning",
      "SNMPv3 sans protection",
      "Configurez l’authentification et le chiffrement (authPriv).",
    ],
  ];
  const findings = checks.flatMap(([pattern, severity, title, explanation]) =>
    pattern.test(text) ? [{ severity, title, explanation }] : [],
  );
  const policy = text.match(
    /^\s*config firewall policy\s*$([\s\S]*?)^\s*end\s*$/im,
  )?.[1];
  if (
    policy
      ?.split(/^\s*edit\s+\d+\s*$/im)
      .some(
        (block) =>
          /^\s*set action accept\s*$/im.test(block) &&
          /^\s*set service\s+"?ALL"?\s*$/im.test(block),
      )
  )
    findings.push({
      severity: "warning",
      title: "Tous les services FortiGate",
      explanation:
        "Une politique d’acceptation autorise tous les services. Limitez les flux aux besoins.",
    });
  return findings;
}
