import { vendors } from "../vendors/index.ts";
import { defaultsFor, validateWizardOptions } from "./templates.ts";
import { readTopology, type NetworkNode, type Topology } from "./projects.ts";
import type { DeviceKind, FirewallSettings } from "./model.ts";

/** A two-agency starting design. WAN uses a documentation network, each agency has a private /16. */
export function buildAgencyDesign(addressBase: string): Topology {
  const { first, second } = validateWizardOptions({ ...defaultsFor("multisite"), addressBase, siteCount: 2 });
  const topology: Topology = { nodes: [], edges: [], sites: [], siteLinks: [], flowTests: [], plan: [], agencyEntries: [] };
  const routers: NetworkNode[] = [];
  const users: NetworkNode[] = [];
  function link(a: NetworkNode, ai: number, b: NetworkNode, bi: number) {
    const left = a.data.ports[ai], right = b.data.ports[bi];
    left.enabled = right.enabled = true;
    topology.edges.push({ id: `${a.id}-${ai}-${b.id}-${bi}`, source: a.id, target: b.id, sourceHandle: left.name, targetHandle: right.name });
  }
  for (let index = 0; index < 2; index++) {
    const site = { id: `agency-${index + 1}`, name: `Agence ${index + 1}`, network: `${first}.${second + index}.0.0`, prefix: 16 };
    topology.sites!.push(site);
    const ip = (vlan: number, host: number) => `${first}.${second + index}.${vlan}.${host}`;
    const remote = `${first}.${second + 1 - index}`;
    const suffix = index + 1;
    const x = index * 1200;
    const vlans = [{ id: 15, name: "USERS" }, { id: 70, name: "MANAGEMENT" }, { id: 80, name: "SERVERS" }];
    for (const vlan of [...vlans, { id: 250, name: "DMZ" }]) topology.plan!.push({
      name: `${site.name} - ${vlan.name}`, hosts: vlan.id === 15 ? 200 : 20,
      network: ip(vlan.id,0), prefix: 24, first: ip(vlan.id,1), last: ip(vlan.id,254), broadcast: ip(vlan.id,255),
    });
    function add(vendor: string, kind: DeviceKind, prefix: string, px: number, py: number, profile?: string) {
      const id = `${prefix}${suffix}`;
      const node: NetworkNode = { id, type: "device", position: { x: x + px, y: py }, data: { ...vendors[vendor].createDevice(kind, id, profile), siteId: site.id } };
      topology.nodes.push(node); return node;
    }
    function endpoint(node: NetworkNode, vlan: number, address: number) {
      Object.assign(node.data.ports[0], { address: ip(vlan,address), prefix: 24, gateway: ip(vlan,1), enabled: true });
    }
    const router = add("cisco", "router", "R", 350, 0, "isr4331");
    const fw = add("fortinet", "firewall", "FW", 350, 200);
    const sw = add("cisco", "switch", "SW", 350, 420, "c9200l-24t-4g");
    const user = add("cisco", "pc", "PC", 0, 680);
    const admin = add("cisco", "pc", "ADM", 200, 680);
    const windows = add("servers", "server", "SRV", 400, 680, "windows2025");
    const radius = add("servers", "server", "RAD", 600, 680, "linux");
    const ap = add("unifi", "ap", "AP", 800, 680);
    const dmz = add("servers", "server", "WEB", 800, 240, "linux");
    routers.push(router); users.push(user);
    router.data.ports.forEach(port => { port.enabled = false; });
    Object.assign(router.data.ports[0], { address: `192.0.2.${suffix}`, prefix: 30, zone: "wan" });
    Object.assign(router.data.ports[1], { address: ip(254,1), prefix: 30 });
    router.data.routes = [{ network: site.network, prefix: 16, nextHop: ip(254,2) }, { network: `${remote}.0.0`, prefix: 16, nextHop: `192.0.2.${3-suffix}` }];
    // Routed private transit to the WAN router, not an Internet-facing interface.
    Object.assign(fw.data.ports[0], { address: ip(254,2), prefix: 30, zone: "lan" });
    Object.assign(fw.data.ports[1], { zone: "lan", subinterfaces: vlans.map(vlan => ({ vlan: vlan.id, address: ip(vlan.id,1), prefix: 24, enabled: true, zone: vlan.id === 70 ? "management" : "lan" })) });
    Object.assign(fw.data.ports[2], { address: ip(250,1), prefix: 24, zone: "dmz" });
    fw.data.routes = [{ network: `${remote}.0.0`, prefix: 16, nextHop: ip(254,1) }];
    fw.data.dhcpPools = [{ name: "USERS", address: ip(15,0), prefix: 24, first: ip(15,100), last: ip(15,200), gateway: ip(15,1), dns: ip(80,10) }];
    const firewall: FirewallSettings = { objects: [{ name: "USERS", address: ip(15,0), prefix: 24 }, { name: "REMOTE_USERS", address: `${remote}.15.0`, prefix: 24 }, { name: "SERVERS", address: ip(80,0), prefix: 24 }, { name: "DMZ", address: ip(250,0), prefix: 24 }], policies: [
      { name: "InteragencyOut", from: "port2v15", to: "port1", source: "USERS", destination: "REMOTE_USERS", services: ["PING"], action: "accept", nat: false },
      { name: "InteragencyIn", from: "port1", to: "port2v15", source: "REMOTE_USERS", destination: "USERS", services: ["PING"], action: "accept", nat: false },
      { name: "UsersDNS", from: "port2v15", to: "port2v80", source: "USERS", destination: "SERVERS", services: ["DNS"], action: "accept", nat: false },
      { name: "UsersWeb", from: "port2v15", to: "port3", source: "USERS", destination: "DMZ", services: ["HTTPS"], action: "accept", nat: false },
    ], vips: [], vpn: [], relays: [] };
    fw.data.firewall = firewall;
    sw.data.vlans = vlans;
    sw.data.ports.forEach(port => { port.enabled = false; });
    Object.assign(sw.data.ports[0], { mode: "trunk", allowedVlans: "1,15,70,80", nativeVlan: 1 });
    [15,70,80,80].forEach((vlan, port) => Object.assign(sw.data.ports[port+1], { vlan }));
    Object.assign(sw.data.ports[5], { mode: "trunk", allowedVlans: "15,80", nativeVlan: 80 });
    endpoint(user,15,10); endpoint(admin,70,10); endpoint(windows,80,10); endpoint(radius,80,11); endpoint(dmz,250,10);
    windows.data.services = { os: "windows2025", dns: { zone: `agency${suffix}.example.test`, forwarders: [], records: [{ name: "web", address: ip(250,10) }] } };
    radius.data.services = { os: "linux", radius: { group: "Employees", clients: [{ name: ap.data.hostname, address: ip(80,20) }] } };
    ap.data.vlans = vlans.filter(vlan => vlan.id !== 70);
    ap.data.management = { address: ip(80,20), prefix: 24, gateway: ip(80,1) };
    Object.assign(ap.data.ports[0], { allowedVlans: "15,80", nativeVlan: 80 });
    ap.data.ssids = [{ name: `Agency${suffix}-Staff`, vlan: 15, security: "wpa2-enterprise", radius: ip(80,11), dynamicVlans: [15] }];
    link(router,1,fw,0); link(fw,1,sw,0); link(fw,2,dmz,0);
    link(sw,1,user,0); link(sw,2,admin,0); link(sw,3,windows,0); link(sw,4,radius,0); link(sw,5,ap,0);
    topology.flowTests!.push({ id: `isolation-${suffix}`, name: `Agency ${suffix}: user/management isolation`, source: user.id, target: admin.id, protocol: "icmp", sourcePort: 49152, destinationPort: 443, expected: "blocked" }, { id: `dmz-${suffix}`, name: `Agency ${suffix}: HTTPS to DMZ`, source: user.id, target: dmz.id, protocol: "tcp", sourcePort: 49152, destinationPort: 443, expected: "reachable" });
  }
  link(routers[0],0,routers[1],0);
  topology.siteLinks!.push({ id: "agency-wan", source: routers[0].id, target: routers[1].id, transport: "wan" });
  topology.flowTests!.push({ id: "agency-ping", name: "Inter-agency ICMP", source: users[0].id, target: users[1].id, protocol: "icmp", sourcePort: 49152, destinationPort: 443, expected: "reachable" });
  return readTopology(topology);
}
