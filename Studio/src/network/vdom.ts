import { firewallInterfaces, type Device, type Port } from "./model.ts";
import { networkOf, validateHost } from "./validation.ts";

/** Project a declared FortiGate VDOM into an independent routing context.
 * Link endpoints are logical interfaces. No physical cable is created.
 */
export function projectVdomDevice(device: Device, name: string): Device {
  validateFortigateVdoms(device);
  const scope = device.vdoms!.find(item => item.name === name);
  if (!scope) throw new Error("VDOM inconnue : " + name);
  const ports: Port[] = device.ports.filter(port => scope.interfaces.includes(port.name));
  for (const link of device.vdomLinks ?? []) {
    for (const [index, endpoint] of [link.a, link.b].entries()) {
      if (endpoint.vdom !== name) continue;
      ports.push({
        name: link.name + index, mode: "routed", vlan: 1, allowedVlans: "",
        address: endpoint.address, prefix: endpoint.prefix, enabled: true,
      });
    }
  }
  return {
    ...device, ports, firewall: scope.firewall, routes: scope.routes, dhcpPools: scope.dhcpPools,
    vdoms: undefined, vdomLinks: undefined,
  };
}

export function validateFortigateVdoms(device: Device): void {
  if (device.vendor !== "fortinet" || device.kind !== "firewall")
    throw new Error("Les VDOM nécessitent un profil FortiGate.");
  const scopes = device.vdoms ?? [];
  const links = device.vdomLinks ?? [];
  if (!scopes.length || scopes.length > 16 || links.length > 16)
    throw new Error("Déclarez de 1 à 16 VDOM et au maximum 16 liens.");
  if (device.firewall || device.routes?.length || device.dhcpPools?.length ||
      device.ospf || device.services || device.bgp || device.vrrp?.length ||
      device.ipv6Routes?.length || device.acls?.length || device.nat || device.stp ||
      device.bundles?.length || device.management || device.ciscoTelemetry || device.fortigateLabPlans)
    throw new Error("En mode VDOM, placez les routes, le DHCP et les règles dans leur VDOM. Les autres services globaux ne sont pas pris en charge.");
  const names = new Set<string>();
  const assigned = new Set<string>();
  const physical = new Set(device.ports.map(port => port.name));
  if (physical.size !== device.ports.length) throw new Error("Interfaces physiques en double.");
  for (const scope of scopes) {
    if (!/^[a-zA-Z][a-zA-Z0-9_-]{0,14}$/.test(scope.name) ||
        scope.name.toLowerCase() === "global" ||
        names.has(scope.name.toLowerCase()) ||
        (scope.name.toLowerCase() === "root" && scope.name !== "root"))
      throw new Error("Nom de VDOM invalide ou dupliqué : " + scope.name);
    names.add(scope.name.toLowerCase());
    for (const port of scope.interfaces) {
      if (!physical.has(port) || assigned.has(port))
        throw new Error("Interface physique inconnue ou affectée deux fois : " + port);
      assigned.add(port);
    }
    const firewall = scope.firewall;
    if (firewall && (firewall.vips.length || firewall.vpn.length || firewall.sdwan ||
        firewall.dos || firewall.securityProfiles))
      throw new Error("VIP, VPN, SD-WAN et profils avancés ne sont pas disponibles en mode VDOM.");
    if (scope.routes?.some(route => route.vrf))
      throw new Error("Les routes VRF ne sont pas disponibles en mode VDOM.");
  }
  if (!names.has("root") || assigned.size !== physical.size)
    throw new Error("Déclarez root et affectez chaque interface physique à une seule VDOM.");
  const interfaceNames = new Set(firewallInterfaces(device).map(port => port.name.toLowerCase()));
  const linkNames = new Set<string>();
  const networks = new Map<string, { address: string; prefix: number }[]>();
  for (const scope of scopes) {
    networks.set(scope.name, firewallInterfaces(device).filter(port =>
      scope.interfaces.includes(port.name) || scope.interfaces.some(parent =>
        device.ports.find(p => p.name === parent)?.subinterfaces?.some(sub => parent + "v" + sub.vlan === port.name)
      )).filter(port => port.enabled && !!port.address));
  }
  for (const link of links) {
    if (!/^[a-zA-Z][a-zA-Z0-9_]{0,11}$/.test(link.name) ||
        linkNames.has(link.name.toLowerCase()) ||
        interfaceNames.has((link.name + "0").toLowerCase()) ||
        interfaceNames.has((link.name + "1").toLowerCase()))
      throw new Error("Nom de lien VDOM invalide ou en conflit : " + link.name);
    linkNames.add(link.name.toLowerCase());
    if (link.a.vdom === link.b.vdom || !scopes.some(s => s.name === link.a.vdom) ||
        !scopes.some(s => s.name === link.b.vdom) ||
        link.a.prefix !== link.b.prefix || ![30, 31].includes(link.a.prefix) ||
        link.a.address === link.b.address)
      throw new Error("Le lien VDOM doit relier deux VDOM distinctes sur un /30 ou /31.");
    for (const endpoint of [link.a, link.b]) {
      const parts = endpoint.address.split(".");
      if (parts.some(part => String(Number(part)) !== part)) throw new Error("IPv4 non canonique.");
      validateHost(endpoint.address, endpoint.prefix);
      if (networkOf(endpoint.address, endpoint.prefix) !== networkOf(link.a.address, link.a.prefix))
        throw new Error("Les extrémités du lien doivent appartenir au même sous-réseau.");
      const prior = networks.get(endpoint.vdom)!;
      const start = networkOf(endpoint.address, endpoint.prefix);
      const end = start + 2 ** (32 - endpoint.prefix) - 1;
      if (prior.some(port => {
        const first = networkOf(port.address, port.prefix);
        const last = first + 2 ** (32 - port.prefix) - 1;
        return start <= last && first <= end;
      })) throw new Error("Sous-réseau de lien en conflit dans la VDOM " + endpoint.vdom + ".");
      prior.push(endpoint);
    }
  }
}
