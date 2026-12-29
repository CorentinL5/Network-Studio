import { deviceFaceLayout } from "./portFaceLayout.ts";
import { readAgencyEntries, type AgencyEntry } from "./agencyRecords.ts";
import { readDossierDetails, type DossierDetails } from "./dossierDetails.ts";
import type { Edge, Node } from "@xyflow/react";
import type { Device, DeviceKind } from "./model.ts";
import { ipv4ToNumber } from "./model.ts";
import { validPhysical, type PhysicalPlan } from "./physical.ts";

export type NetworkNode = Node<Device, "device">;
export interface PlannedSubnet {
  name: string;
  hosts: number;
  network: string;
  prefix: number;
  first: string;
  last: string;
  broadcast: string;
}
export interface Site {
  id: string;
  name: string;
  network: string;
  prefix: number;
}
export interface SiteLink {
  id: string;
  source: string;
  target: string;
  transport: "wan" | "internet" | "vpn";
}
export interface FlowTest {
  id: string;
  name: string;
  source: string;
  target: string;
  protocol: "icmp" | "tcp" | "udp";
  sourcePort: number;
  destinationPort: number;
  expected: "reachable" | "blocked";
  failureEdge?: string;
}
export type CableWaypoint = { x: number; y: number };
export type CableRoute = { edgeId: string; points: CableWaypoint[] };
export type DiagramPosition = { view:"routing"|"multisite"; site?:string; id:string; x:number; y:number };
export type Topology = {
  nodes: NetworkNode[];
  edges: Edge[];
  plan?: PlannedSubnet[];
  sites?: Site[];
  siteLinks?: SiteLink[];
  physical?: PhysicalPlan;
  flowTests?: FlowTest[];
  agencyEntries?: AgencyEntry[];
  cableRoutes?: CableRoute[];
  diagramPositions?: DiagramPosition[];
};
export type ProjectSnapshot = { name: string; topology: Topology; dossier?: DossierDetails };
export type ProjectVersion = { id: string; label: string; createdAt: string; snapshot: ProjectSnapshot };
export type Project = ProjectSnapshot & { id: string; folder?: string; versions?: ProjectVersion[] };
export type ProjectStore = {
  version: 3;
  activeProjectId: string;
  projects: Project[];
  archived?: Project[];
  trash?: Project[];
};
export type History<T> = { past: T[]; present: T; future: T[] };

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function text(value: unknown): value is string {
  return typeof value === "string" && value.length <= 4096;
}
function finite(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}
function integer(value: unknown, min: number, max: number): value is number {
  return (
    finite(value) && Number.isInteger(value) && value >= min && value <= max
  );
}
function fail(): never {
  throw new Error("Projet JSON invalide ou version non prise en charge.");
}
type Shape = true | [Shape] | { [key: string]: Shape };

// Only these fields can cross the project boundary. Credentials have no project field.
const addressShape = { address: true, prefix: true } satisfies Shape;
const firewallShape = {
    dos: { interface: true, threshold: true, action: true },
    securityProfiles: { ips: true, applicationControl: true, logAll: true, policyNames: [true], sharedShaperKbps: true },
    sdwan: { members: [{ interface: true, gateway: true, priority: true }], probeTarget: true, latencyMs: true, lossPercent: true },
    objects: [{ name: true, ...addressShape }],
    policies: [
      {
        name: true,
        from: true,
        to: true,
        source: true,
        destination: true,
        services: [true],
        action: true,
        nat: true,
      },
    ],
    vips: [
      {
        name: true,
        externalIp: true,
        mappedIp: true,
        interface: true,
        externalPort: true,
        mappedPort: true,
        protocol: true,
      },
    ],
    vpn: [
      {
        name: true,
        interface: true,
        remoteGateway: true,
        localNetwork: true,
        localPrefix: true,
        remoteNetwork: true,
        remotePrefix: true,
        traffic: { services: [true], outbound: true, inbound: true, route: true, blackhole: true },
      },
    ],
    relays: [{ interface: true, server: true }],
  } satisfies Shape;

const deviceShape = {
  vendor: true,
  kind: true,
  hostname: true,
  model: true,
  firmware: true,
  cpe: true,
  siteId: true,
  monitorUpstreamIds: [true],
  management: { ...addressShape, gateway: true },
  vlans: [{ id: true, name: true }],
  ports: [
    {
      name: true,
      mode: true,
      vlan: true,
      allowedVlans: true,
      ...addressShape,
      enabled: true,
      gateway: true,
      dhcp: true,
      ipv6: true,
      ipv6Gateway: true,
      ipv6Advertisement: { mode: true, dns: true },
      vrf: true,
      ospfArea: true,
      natRole: true,
      aclIn: true,
      portfast: true,
      zone: true,
      dhcpRelay: true,
      nativeVlan: true,
      subinterfaces: [{ ...addressShape, vlan: true, enabled: true, zone: true }],
    },
  ],
  ssids: [
    { name: true, vlan: true, security: true, guest: true, radius: true, dynamicVlans: [true], privateKeyVlans: [true], captivePortal: true },
  ],
  radioPlan: [{ band: true, channel: true, powerDbm: true }],
  rogueDetection: true,
  services: {
    os: true,
    dhcp: true,
    dns: {
      zone: true,
      forwarders: [true],
      records: [{ name: true, address: true }],
    },
    ad: { domain: true, netbios: true },
    radius: { group: true, clients: [{ name: true, address: true }] },
    ntp: { servers: [true] },
    snmp: { manager: true, username: true },
    syslog: { destination: true },
  },
  firewall: firewallShape,
  vdoms: [{ name: true, interfaces: [true], firewall: firewallShape, routes: [{ network: true, prefix: true, nextHop: true, distance: true, vrf: true }], dhcpPools: [{ name: true, ...addressShape, gateway: true, first: true, last: true, dns: true }] }],
  vdomLinks: [{ name: true, a: { vdom: true, address: true, prefix: true }, b: { vdom: true, address: true, prefix: true } }],
  fortigateLabPlans: {
    ha: { groupId: true, groupName: true, priority: true, heartbeat: [true], mode: true, localModel: true, localFirmware: true, peerModel: true, peerFirmware: true },
    advpn: { hub: true, overlay: true, spokes: [true] },
    ztna: { name: true, destination: true, port: true, allowedGroups: [true] },
  },
  bgp: {
    asn: true,
    neighbors: [{ address: true, asn: true }],
    networks: [addressShape],
  },
  vrrp: [{ interface: true, group: true, virtualIp: true, priority: true }],
  routes: [{ network: true, prefix: true, nextHop: true, distance: true, vrf: true }],
  ipv6Routes: [{ destination: true, nextHop: true, distance: true }],
  dhcpPools: [
    {
      name: true,
      ...addressShape,
      gateway: true,
      first: true,
      last: true,
      dns: true,
    },
  ],
  ospf: { process: true, routerId: true },
  acls: [
    {
      name: true,
      rules: [
        {
          action: true,
          protocol: true,
          source: addressShape,
          destination: addressShape,
          destinationPort: true,
        },
      ],
    },
  ],
  nat: { network: true, prefix: true, outside: true },
  stp: true,
  bundles: [{ id: true, ports: [true] }],
  ciscoTelemetry: {
    nac: { server: true, ports: [true], authorizedVlan: true, quarantineVlan: true },
    aaa: { server: true },
    span: { source: true, destination: true, direction: true },
    netflow: { interface: true, exporter: true, collector: true, udpPort: true },
    policing: { interface: true, rateBps: true, burstBytes: true },
    classQos: { interface: true, classes: [{ dscp: true, rateBps: true }] },
  },
} satisfies Shape;

function projectFields(value: unknown, shape: Shape): unknown {
  if (shape === true)
    return typeof value === "string" ||
      typeof value === "number" ||
      typeof value === "boolean"
      ? value
      : undefined;
  if (Array.isArray(shape))
    return Array.isArray(value)
      ? value.map((item) => projectFields(item, shape[0]))
      : undefined;
  if (!record(value)) return undefined;
  return Object.fromEntries(
    Object.entries(shape)
      .filter(([key]) => Object.hasOwn(value, key))
      .map(([key, field]) => [key, projectFields(value[key], field)]),
  );
}

export const MAX_PROJECT_BYTES = 5 * 1024 * 1024;
function parseProjectJson(source: string): unknown {
  if (
    source.length > MAX_PROJECT_BYTES ||
    new TextEncoder().encode(source).byteLength > MAX_PROJECT_BYTES
  )
    fail();
  let value: unknown;
  try {
    value = JSON.parse(source);
  } catch {
    return fail();
  }
  checkBounds(value);
  return value;
}
function checkBounds(value: unknown): void {
  const pending: { value: unknown; depth: number }[] = [{ value, depth: 0 }];
  let count = 0;
  while (pending.length) {
    const item = pending.pop()!;
    if (++count > 400000 || item.depth > 32) fail();
    if (typeof item.value === "string" && !text(item.value)) fail();
    if (Array.isArray(item.value)) {
      if (item.value.length > 10000) fail();
      for (const child of item.value)
        pending.push({ value: child, depth: item.depth + 1 });
    } else if (record(item.value)) {
      for (const [key, child] of Object.entries(item.value)) {
        if (
          key.length > 128 ||
          ["__proto__", "prototype", "constructor"].includes(key)
        )
          fail();
        pending.push({ value: child, depth: item.depth + 1 });
      }
    }
  }
}

const kinds: DeviceKind[] = [
  "switch",
  "router",
  "pc",
  "firewall",
  "ap",
  "server",
  "nas",
];

function validAddress(value: unknown): boolean {
  return record(value) && text(value.address) && integer(value.prefix, 0, 32);
}
function optional(value: unknown, check: (item: unknown) => boolean): boolean {
  return value === undefined || check(value);
}
function listOf(value: unknown, check: (item: unknown) => boolean): boolean {
  return Array.isArray(value) && value.every(check);
}
function validPortSettings(port: Record<string, unknown>): boolean {
  return (
    optional(port.gateway, text) &&
    optional(port.dhcp, (item) => typeof item === "boolean") &&
    optional(port.ipv6, text) &&
    optional(port.ipv6Gateway, text) &&
    optional(port.ipv6Advertisement, item => record(item) && (item.mode === "slaac" || item.mode === "stateless" || item.mode === "stateful") && optional(item.dns, text)) &&
    optional(port.vrf, text) &&
    optional(port.ospfArea, (item) => integer(item, 0, 4294967295)) &&
    optional(port.natRole, (item) => item === "inside" || item === "outside") &&
    optional(port.aclIn, text) &&
    optional(port.portfast, (item) => typeof item === "boolean") &&
    optional(port.zone, (item) =>
      ["lan", "wan", "dmz", "management"].includes(String(item)),
    ) &&
    optional(port.dhcpRelay, text) &&
    optional(port.nativeVlan, (item) => integer(item, 1, 4094)) &&
    optional(port.subinterfaces, (item) =>
      listOf(
        item,
        (sub) =>
          record(sub) &&
          validAddress(sub) &&
          integer(sub.vlan, 1, 4094) &&
          typeof sub.enabled === "boolean" && optional(sub.zone, zone => ["lan", "dmz", "management"].includes(String(zone))),
      ),
    )
  );
}
function validDeviceSettings(device: Record<string, unknown>): boolean {
  return (
    optional(device.model, text) &&
    optional(device.siteId, text) &&
    optional(device.monitorUpstreamIds, value => listOf(value, text) &&
      Array.isArray(value) && value.length <= 256 && new Set(value).size === value.length) &&
    optional(device.firmware, text) &&
    optional(device.cpe, text) &&
    optional(
      device.management,
      (item) => record(item) && validAddress(item) && text(item.gateway),
    ) &&
    optional(device.services, validServices) &&
    optional(device.firewall, validFirewall) &&
      optional(device.fortigateLabPlans, plans => record(plans) &&
        optional(plans.ha, ha => record(ha) && integer(ha.groupId, 0, 1023) && text(ha.groupName) &&
          integer(ha.priority, 1, 255) && listOf(ha.heartbeat, text) && ha.mode === "active-passive" &&
          text(ha.localModel) && text(ha.localFirmware) && text(ha.peerModel) && text(ha.peerFirmware)) &&
        optional(plans.advpn, advpn => record(advpn) && text(advpn.hub) && text(advpn.overlay) && listOf(advpn.spokes, text)) &&
        optional(plans.ztna, ztna => record(ztna) && text(ztna.name) && text(ztna.destination) &&
          integer(ztna.port, 1, 65535) && listOf(ztna.allowedGroups, text))) &&
      optional(device.vdoms, items => listOf(items, item => record(item) && text(item.name) && listOf(item.interfaces, text) && optional(item.firewall, validFirewall) && optional(item.routes, routes => listOf(routes, route => record(route) && text(route.network) && integer(route.prefix, 0, 32) && text(route.nextHop) && optional(route.distance, n => integer(n, 1, 254)) && optional(route.vrf, text))) && optional(item.dhcpPools, pools => listOf(pools, pool => record(pool) && text(pool.name) && validAddress(pool) && text(pool.gateway) && text(pool.first) && text(pool.last) && text(pool.dns))))) &&
      optional(device.vdomLinks, items => listOf(items, item => record(item) && text(item.name) && [item.a, item.b].every(end => record(end) && text(end.vdom) && validAddress(end)))) &&
    optional(device.ciscoTelemetry, item => record(item) &&
      optional(item.nac, value => record(value) && text(value.server) &&
        listOf(value.ports, text) && Array.isArray(value.ports) && value.ports.length > 0 &&
        value.ports.length <= 256 && new Set(value.ports).size === value.ports.length &&
        integer(value.authorizedVlan, 1, 4094) && integer(value.quarantineVlan, 1, 4094) &&
        value.authorizedVlan !== value.quarantineVlan) &&
      optional(item.aaa, value => record(value) && text(value.server)) &&
      optional(item.span, value => record(value) && text(value.source) && text(value.destination) && ["both", "rx", "tx"].includes(String(value.direction))) &&
      optional(item.netflow, value => record(value) && text(value.interface) && text(value.exporter) && text(value.collector) && integer(value.udpPort, 1, 65535)) &&
      optional(item.classQos, value => record(value) && text(value.interface) &&
        listOf(value.classes, entry => record(entry) && ["ef", "af31", "af21"].includes(String(entry.dscp)) && integer(entry.rateBps, 8000, 1000000000)) &&
        Array.isArray(value.classes) && value.classes.length >= 1 && value.classes.length <= 3 &&
        new Set(value.classes.map(entry => entry.dscp)).size === value.classes.length) &&
      optional(item.policing, value => record(value) && text(value.interface) && integer(value.rateBps, 8000, 1000000000) && integer(value.burstBytes, 1000, 512000000))) &&
    optional(
      device.bgp,
      (item) =>
        record(item) &&
        integer(item.asn, 1, 4294967295) &&
        listOf(
          item.neighbors,
          (n) => record(n) && text(n.address) && integer(n.asn, 1, 4294967295),
        ) &&
        listOf(item.networks, validAddress),
    ) &&
    optional(device.vrrp, (item) =>
      listOf(
        item,
        (v) =>
          record(v) &&
          text(v.interface) &&
          integer(v.group, 1, 255) &&
          text(v.virtualIp) &&
          integer(v.priority, 1, 254),
      ),
    ) &&
    optional(device.ssids, (item) =>
      listOf(
        item,
        (ssid) =>
          record(ssid) &&
          text(ssid.name) &&
          integer(ssid.vlan, 1, 4094) &&
          optional(ssid.security, (v) =>
            [
              "wpa2-personal",
              "wpa3-personal",
              "wpa2-enterprise",
              "wpa3-enterprise",
            ].includes(String(v)),
          ) &&
          optional(ssid.guest, (v) => typeof v === "boolean") &&
          optional(ssid.radius, text) &&
          optional(ssid.dynamicVlans, value => listOf(value, vlan => integer(vlan, 1, 4094))) &&
          optional(ssid.privateKeyVlans, value => listOf(value, vlan => integer(vlan, 1, 4094))) &&
          optional(ssid.captivePortal, value => typeof value === "boolean"),
      ),
    ) &&
    optional(device.radioPlan, item => listOf(item, value => record(value) && ["2.4", "5"].includes(String(value.band)) && integer(value.channel, 1, 177) && integer(value.powerDbm, 0, 30))) &&
    optional(device.rogueDetection, item => typeof item === "boolean") &&
    optional(device.routes, (item) =>
      listOf(
        item,
        (route) =>
          record(route) &&
          text(route.network) &&
          integer(route.prefix, 0, 32) &&
          text(route.nextHop) && optional(route.distance, v => integer(v, 1, 254)) && optional(route.vrf, text),
      ),
    ) &&
    optional(device.ipv6Routes, item => listOf(item, route => record(route) && text(route.destination) && text(route.nextHop) && optional(route.distance, v => integer(v, 1, 254)))) &&
    optional(device.dhcpPools, (item) =>
      listOf(
        item,
        (pool) =>
          record(pool) &&
          validAddress(pool) &&
          text(pool.name) &&
          text(pool.gateway) &&
          text(pool.first) &&
          text(pool.last) &&
          text(pool.dns),
      ),
    ) &&
    optional(
      device.ospf,
      (item) =>
        record(item) && integer(item.process, 1, 65535) && text(item.routerId),
    ) &&
    optional(device.acls, (item) =>
      listOf(
        item,
        (acl) =>
          record(acl) &&
          text(acl.name) &&
          listOf(
            acl.rules,
            (rule) =>
              record(rule) &&
              (rule.action === "permit" || rule.action === "deny") &&
              ["ip", "icmp", "tcp", "udp"].includes(String(rule.protocol)) &&
              optional(rule.destinationPort, v => (rule.protocol === "tcp" || rule.protocol === "udp") && integer(v, 1, 65535)) &&
              validAddress(rule.source) &&
              validAddress(rule.destination),
          ),
      ),
    ) &&
    optional(
      device.nat,
      (item) =>
        record(item) &&
        text(item.network) &&
        integer(item.prefix, 0, 32) &&
        text(item.outside),
    ) &&
    optional(device.stp, (item) => item === "rapid-pvst" || item === "pvst") &&
    optional(device.bundles, (item) =>
      listOf(
        item,
        (bundle) =>
          record(bundle) &&
          integer(bundle.id, 1, 65535) &&
          listOf(bundle.ports, text),
      ),
    )
  );
}

function validServices(value: unknown): boolean {
  return (
    record(value) &&
    optional(value.os, (item) =>
      ["windows2022", "windows2025", "linux"].includes(String(item)),
    ) &&
    optional(value.dhcp, (item) => typeof item === "boolean") &&
    optional(
      value.dns,
      (item) =>
        record(item) &&
        text(item.zone) &&
        listOf(item.forwarders, text) &&
        listOf(
          item.records,
          (r) => record(r) && text(r.name) && text(r.address),
        ),
    ) &&
    optional(
      value.ad,
      (item) => record(item) && text(item.domain) && text(item.netbios),
    ) &&
    optional(
      value.radius,
      (item) =>
        record(item) &&
        text(item.group) &&
        listOf(
          item.clients,
          (c) => record(c) && text(c.name) && text(c.address),
        ),
    ) &&
    optional(value.ntp, (item) => record(item) && listOf(item.servers, text)) &&
    optional(
      value.snmp,
      (item) => record(item) && text(item.manager) && text(item.username),
    ) &&
    optional(value.syslog, (item) => record(item) && text(item.destination))
  );
}
function validFirewall(value: unknown): boolean {
  return (
    record(value) &&
    optional(value.dos, item => record(item) && text(item.interface) && integer(item.threshold, 1, 10000000) && ["pass", "block"].includes(String(item.action))) &&
    optional(value.securityProfiles, item => record(item) &&
      typeof item.ips === "boolean" && typeof item.applicationControl === "boolean" &&
      typeof item.logAll === "boolean" && listOf(item.policyNames, text) &&
      optional(item.sharedShaperKbps, rate => integer(rate, 1, 10000000))) &&
    optional(value.sdwan, item => record(item) &&
      listOf(item.members, member => record(member) && text(member.interface) && text(member.gateway) && integer(member.priority, 1, 255)) &&
      text(item.probeTarget) && integer(item.latencyMs, 1, 60000) && integer(item.lossPercent, 0, 100)) &&
    listOf(
      value.objects,
      (item) => record(item) && text(item.name) && validAddress(item),
    ) &&
    listOf(
      value.policies,
      (item) =>
        record(item) &&
        text(item.name) &&
        text(item.from) &&
        text(item.to) &&
        text(item.source) &&
        text(item.destination) &&
        listOf(item.services, text) &&
        (item.action === "accept" || item.action === "deny") &&
        typeof item.nat === "boolean",
    ) &&
    listOf(
      value.vips,
      (item) =>
        record(item) &&
        text(item.name) &&
        text(item.externalIp) &&
        text(item.mappedIp) &&
        text(item.interface) &&
        integer(item.externalPort, 1, 65535) &&
        integer(item.mappedPort, 1, 65535) &&
        (item.protocol === "tcp" || item.protocol === "udp"),
    ) &&
    listOf(
      value.vpn,
      (item) =>
        record(item) &&
        text(item.name) &&
        text(item.interface) &&
        text(item.remoteGateway) &&
        text(item.localNetwork) &&
        integer(item.localPrefix, 0, 32) &&
        text(item.remoteNetwork) &&
        integer(item.remotePrefix, 0, 32) &&
        optional(item.traffic, traffic => record(traffic) && listOf(traffic.services, text) &&
          ["outbound", "inbound", "route", "blackhole"].every(key => typeof traffic[key] === "boolean")),
    ) &&
    listOf(
      value.relays,
      (item) => record(item) && text(item.interface) && text(item.server),
    )
  );
}

export function readDevice(value: unknown): Device {
  if (
    !record(value) ||
    !text(value.vendor) ||
    !value.vendor ||
    !text(value.kind) ||
    !kinds.includes(value.kind as DeviceKind) ||
    !text(value.hostname) ||
    !Array.isArray(value.vlans) ||
    !Array.isArray(value.ports) ||
    value.vlans.length > 4094 ||
    value.ports.length > 256 ||
    !validDeviceSettings(value)
  )
    fail();
  const vlans = value.vlans.map((vlan: unknown) => {
    if (!record(vlan) || !integer(vlan.id, 1, 4094) || !text(vlan.name)) fail();
    return { ...vlan, id: vlan.id, name: vlan.name };
  });
  const ports = value.ports.map((port: unknown) => {
    if (
      !record(port) ||
      !text(port.name) ||
      !port.name ||
      !["access", "trunk", "routed"].includes(String(port.mode)) ||
      !integer(port.vlan, 1, 4094) ||
      !text(port.allowedVlans) ||
      !text(port.address) ||
      !integer(port.prefix, 0, 32) ||
      typeof port.enabled !== "boolean" ||
      !validPortSettings(port)
    )
      fail();
    return {
      ...port,
      name: port.name,
      mode: port.mode as "access" | "trunk" | "routed",
      vlan: port.vlan,
      allowedVlans: port.allowedVlans,
      address: port.address,
      prefix: port.prefix,
      enabled: port.enabled,
    };
  });
  if (
    new Set(ports.map((port) => port.name)).size !== ports.length ||
    new Set(vlans.map((vlan) => vlan.id)).size !== vlans.length
  )
    fail();
  return projectFields(
    {
      ...value,
      vendor: value.vendor,
      kind: value.kind as DeviceKind,
      hostname: value.hostname,
      vlans,
      ports,
    },
    deviceShape,
  ) as Device;
}

export function readTopology(value: unknown): Topology {
  checkBounds(value);
  if (
    !record(value) ||
    !Array.isArray(value.nodes) ||
    !Array.isArray(value.edges) ||
    value.nodes.length > 1500 ||
    value.edges.length > 3000
  )
    fail();
  const nodes: NetworkNode[] = value.nodes.map((node: unknown) => {
    if (
      !record(node) ||
      !text(node.id) ||
      !node.id ||
      !record(node.position) ||
      !finite(node.position.x) ||
      !finite(node.position.y) ||
      Math.abs(node.position.x) > 1_000_000 || Math.abs(node.position.y) > 1_000_000 ||
      (node.type !== undefined && node.type !== "device")
    )
      fail();
    return {
      id: node.id,
      type: "device",
      position: { x: node.position.x, y: node.position.y },
      data: readDevice(node.data),
    };
  });
  const byId = new Map(nodes.map((node) => [node.id, node]));
  if (byId.size !== nodes.length) fail();
  const occupied = new Set<string>();
  const edgeIds = new Set<string>();
  const edges: Edge[] = value.edges.map((edge: unknown) => {
    if (
      !record(edge) ||
      !text(edge.id) ||
      !edge.id ||
      edgeIds.has(edge.id) ||
      !text(edge.source) ||
      !text(edge.target) ||
      (edge.source === edge.target && (edge.sourceHandle === edge.targetHandle || byId.get(edge.source)?.data.kind !== "switch")) ||
      !text(edge.sourceHandle) ||
      !text(edge.targetHandle)
    )
      fail();
    for (const [id, handle] of [
      [edge.source, edge.sourceHandle],
      [edge.target, edge.targetHandle],
    ]) {
      if (!byId.get(id)?.data.ports.some((port) => port.name === handle))
        fail();
      const key = JSON.stringify([id, handle]);
      if (occupied.has(key)) fail();
      occupied.add(key);
    }
    edgeIds.add(edge.id);
    return {
      id: edge.id,
      source: edge.source,
      target: edge.target,
      sourceHandle: edge.sourceHandle,
      targetHandle: edge.targetHandle,
    };
  });
  if (
    value.plan !== undefined &&
    !listOf(
      value.plan,
      (item) =>
        record(item) &&
        text(item.name) &&
        integer(item.hosts, 1, 4294967294) &&
        text(item.network) &&
        integer(item.prefix, 0, 32) &&
        text(item.first) &&
        text(item.last) &&
        text(item.broadcast),
    )
  )
    fail();
  if (value.plan) {
    const subnets = (value.plan as PlannedSubnet[])
      .map((item) => {
        const start = ipv4ToNumber(item.network),
          size = 2 ** (32 - item.prefix);
        if (
          item.prefix > 30 ||
          start % size !== 0 ||
          item.hosts > size - 2 ||
          ipv4ToNumber(item.first) !== start + 1 ||
          ipv4ToNumber(item.last) !== start + size - 2 ||
          ipv4ToNumber(item.broadcast) !== start + size - 1
        )
          fail();
        return { start, end: start + size };
      })
      .sort((a, b) => a.start - b.start);
    if (
      subnets.some(
        (item, index) => index > 0 && item.start < subnets[index - 1].end,
      )
    )
      fail();
  }
  const cableRoutes = readCableRoutes(value.cableRoutes, edgeIds);
  const siteData = readSites(value, nodes);
  const diagramPositions=readDiagramPositions(value.diagramPositions,nodes,siteData.sites);
  const flowTests = readFlowTests(value.flowTests);
  const agencyEntries = readAgencyEntries(value.agencyEntries, siteData.sites?.map(site => site.id) ?? ["site-default"]);
  if (
    value.physical !== undefined &&
    !validPhysical(value.physical, { nodes, edges, ...siteData })
  )
    fail();
  return {
    nodes,
    edges,
    ...(value.plan
      ? {
          plan: projectFields(value.plan, [
            {
              name: true,
              hosts: true,
              network: true,
              prefix: true,
              first: true,
              last: true,
              broadcast: true,
            },
          ]) as PlannedSubnet[],
        }
      : {}),
    ...siteData,
    ...(flowTests ? { flowTests } : {}),
    ...(agencyEntries ? { agencyEntries } : {}),
    ...(cableRoutes?.length ? { cableRoutes } : {}),
    ...(diagramPositions?.length ? {diagramPositions}:{}),
    ...(value.physical !== undefined
      ? { physical: value.physical as PhysicalPlan }
      : {}),
  };
}

function positionBelongs(item:DiagramPosition,nodes:Map<string,NetworkNode>,sites:Set<string>,defaultId:string) {
  if(item.view==="multisite")return !item.site&&sites.has(item.id);
  const node=nodes.get(item.id);
  return Boolean(node&&(!item.site||(sites.has(item.site)&&(node.data.siteId??defaultId)===item.site)));
}
function readDiagramPositions(value:unknown,nodes:NetworkNode[],sites?:Site[]):DiagramPosition[]|undefined {
  if(value===undefined)return undefined;
  if(!Array.isArray(value)||value.length>4000)fail();
  const byId=new Map(nodes.map(node=>[node.id,node])),siteIds=new Set(sites?.map(site=>site.id)??["site-default"]),defaultId=sites?.[0]?.id??"site-default";
  const used=new Set<string>();
  return value.map(item=>{
    if(!record(item)||(item.view!=="routing"&&item.view!=="multisite")||!text(item.id)||!optional(item.site,text)||
      !finite(item.x)||!finite(item.y)||item.x<0||item.y<0||item.x>1_000_000||item.y>1_000_000)fail();
    const position:DiagramPosition={view:item.view,id:item.id,x:item.x,y:item.y,...(typeof item.site==="string"&&item.site?{site:item.site}:{})};
    const key=JSON.stringify([position.view,position.site??null,position.id]);
    if(used.has(key)||!positionBelongs(position,byId,siteIds,defaultId))fail();
    used.add(key);return position;
  });
}
function readCableRoutes(value: unknown, edgeIds: Set<string>): CableRoute[] | undefined {
  if (value === undefined) return undefined;
  if (!Array.isArray(value) || value.length > edgeIds.size) fail();
  const used = new Set<string>();
  return value.map(item => {
    if (!record(item) || !text(item.edgeId) || !edgeIds.has(item.edgeId) || used.has(item.edgeId) ||
        !Array.isArray(item.points) || !item.points.length || item.points.length > 32 ||
        !item.points.every(point => record(point) && finite(point.x) && finite(point.y) &&
          Math.abs(point.x) <= 1_000_000 && Math.abs(point.y) <= 1_000_000)) fail();
    used.add(item.edgeId);
    return { edgeId: item.edgeId, points: item.points.map(({x,y})=>({x,y})) };
  });
}
export function readFlowTests(value: unknown): FlowTest[] | undefined {
  if (value === undefined) return undefined;
  if (!Array.isArray(value) || value.length > 100 || !value.every(item => record(item) &&
      text(item.id) && item.id.length > 0 && text(item.name) && item.name.trim().length > 0 && item.name.length <= 120 &&
      text(item.source) && text(item.target) && item.source !== item.target &&
      (item.protocol === "icmp" || item.protocol === "tcp" || item.protocol === "udp") &&
      integer(item.sourcePort, 1, 65535) && integer(item.destinationPort, 1, 65535) &&
      (item.expected === "reachable" || item.expected === "blocked") && optional(item.failureEdge, text))) fail();
  if (new Set(value.map(item => item.id)).size !== value.length) fail();
  return value.map(({ id, name, source, target, protocol, sourcePort, destinationPort, expected, failureEdge }) => ({
    id, name, source, target, protocol, sourcePort, destinationPort, expected, ...(failureEdge ? { failureEdge } : {}),
  }));
}

function readSites(
  value: Record<string, unknown>,
  nodes: NetworkNode[],
): Pick<Topology, "sites" | "siteLinks"> {
  if (value.sites === undefined && value.siteLinks === undefined) return {};
  if (
    !listOf(
      value.sites,
      (item) =>
        record(item) &&
        text(item.id) &&
        !!item.id &&
        text(item.name) &&
        !!item.name.trim() &&
        text(item.network) &&
        integer(item.prefix, 0, 32),
    )
  )
    fail();
  const sites = value.sites as Site[];
  const ids = new Set(sites.map((s) => s.id));
  if (
    ids.size !== sites.length ||
    !ids.size ||
    nodes.some((n) => n.data.siteId && !ids.has(n.data.siteId))
  )
    fail();
  const links = value.siteLinks ?? [];
  if (
    !listOf(
      links,
      (item) =>
        record(item) &&
        text(item.id) &&
        text(item.source) &&
        text(item.target) &&
        item.source !== item.target &&
        ["wan", "internet", "vpn"].includes(String(item.transport)) &&
        nodes.some((n) => n.id === item.source) &&
        nodes.some((n) => n.id === item.target),
    )
  )
    fail();
  const siteLinks = links as SiteLink[];
  if (new Set(siteLinks.map((l) => l.id)).size !== siteLinks.length) fail();
  return {
    sites: sites.map(({ id, name, network, prefix }) => ({
      id,
      name,
      network,
      prefix,
    })),
    siteLinks: siteLinks.map(({ id, source, target, transport }) => ({
      id,
      source,
      target,
      transport,
    })),
  };
}

/** Remove React Flow's transient selection and measurement state before saving. */
export function snapshotTopology(topology: Topology): Topology {
  const edgeIds = new Set(topology.edges.map(edge=>edge.id));
  const cableRoutes = readCableRoutes(topology.cableRoutes?.filter(route=>edgeIds.has(route.edgeId)),edgeIds);
  const nodesById=new Map(topology.nodes.map(node=>[node.id,node])),siteIds=new Set(topology.sites?.map(site=>site.id)??["site-default"]);
  const diagramPositions=readDiagramPositions(topology.diagramPositions?.filter(item=>positionBelongs(item,nodesById,siteIds,topology.sites?.[0]?.id??"site-default")),topology.nodes,topology.sites);
  return {
    ...(cableRoutes?.length ? { cableRoutes } : {}),
    ...(diagramPositions?.length?{diagramPositions}:{}),
    ...(topology.flowTests ? { flowTests: readFlowTests(topology.flowTests) } : {}),
    ...(topology.agencyEntries ? { agencyEntries: readAgencyEntries(topology.agencyEntries.filter(entry => siteIds.has(entry.site)), [...siteIds]) } : {}),
    ...(topology.physical
      ? {
          physical: {
            racks: topology.physical.racks.map(
              ({ id, name, sizeU, siteId }) => ({ id, name, sizeU, siteId }),
            ),
            placements: topology.physical.placements.map(
              ({ nodeId, rackId, bottomU, heightU }) => ({
                nodeId,
                rackId,
                bottomU,
                heightU,
              }),
            ),
            ports: topology.physical.ports.map(
              ({ nodeId, port, media, poeMaxWatts, drawWatts }) => ({
                nodeId,
                port,
                media: [...media],
                poeMaxWatts,
                drawWatts,
              }),
            ),
            cables: topology.physical.cables.map(({ edgeId, medium }) => ({
              edgeId,
              medium,
            })),
            power: topology.physical.power.map(({ nodeId, watts }) => ({
              nodeId,
              watts,
            })),
            ...(topology.physical.assets
              ? {
                  assets: topology.physical.assets.map(
                    ({ id, rackId, name, kind, bottomU, heightU }) => ({
                      id,
                      rackId,
                      name,
                      kind,
                      bottomU,
                      heightU,
                    }),
                  ),
                }
              : {}),
          },
        }
      : {}),
    ...(topology.plan
      ? {
          plan: projectFields(topology.plan, [
            {
              name: true,
              hosts: true,
              network: true,
              prefix: true,
              first: true,
              last: true,
              broadcast: true,
            },
          ]) as PlannedSubnet[],
        }
      : {}),
    ...(topology.sites
      ? {
          sites: topology.sites.map(({ id, name, network, prefix }) => ({
            id,
            name,
            network,
            prefix,
          })),
          siteLinks: (topology.siteLinks ?? []).map(
            ({ id, source, target, transport }) => ({
              id,
              source,
              target,
              transport,
            }),
          ),
        }
      : {}),
    nodes: topology.nodes.map(({ id, type, position, data }) => ({
      id,
      type,
      position: { ...position },
      data: projectFields(data, deviceShape) as Device,
    })),
    edges: topology.edges.map(
      ({ id, source, target, sourceHandle, targetHandle }) => ({
        id,
        source,
        target,
        sourceHandle,
        targetHandle,
      }),
    ),
  };
}

function dossierProperty(value: unknown): { dossier?: DossierDetails } {
  const dossier = readDossierDetails(value);
  return dossier ? { dossier } : {};
}

function readProjectSnapshot(value: unknown): ProjectSnapshot {
  if (!record(value) || !text(value.name) || !value.name.trim()) return fail();
  return { name: value.name, topology: readTopology(value.topology), ...dossierProperty(value.dossier) };
}

function readStoredProject(value: unknown): Project {
  if (!record(value) || !text(value.id) || !value.id) return fail();
  const folder = text(value.folder) ? value.folder.trim().slice(0, 120) : "";
  const versions: ProjectVersion[] = [];
  if (value.versions !== undefined) {
    if (!Array.isArray(value.versions)) return fail();
    for (const version of value.versions) {
      if (!record(version) || !text(version.id) || !version.id || !text(version.label) || !version.label.trim() ||
          !text(version.createdAt) || !Number.isFinite(Date.parse(version.createdAt))) return fail();
      versions.push({ id: version.id, label: version.label, createdAt: version.createdAt, snapshot: readProjectSnapshot(version.snapshot) });
    }
    if (new Set(versions.map(version => version.id)).size !== versions.length) return fail();
  }
  return { id: value.id, ...readProjectSnapshot(value), ...(folder ? { folder } : {}), ...(versions.length ? { versions } : {}) };
}

export function projectSnapshot(project: ProjectSnapshot): ProjectSnapshot {
  return { name: project.name, topology: snapshotTopology(project.topology), ...dossierProperty(project.dossier) };
}

function storedProject(project: Project): Project {
  return {
    id: project.id, ...projectSnapshot(project),
    ...(project.folder?.trim() ? { folder: project.folder.trim().slice(0, 120) } : {}),
    ...(project.versions?.length ? { versions: project.versions.map(version => ({
      id: version.id, label: version.label, createdAt: version.createdAt, snapshot: projectSnapshot(version.snapshot),
    })) } : {}),
  };
}

export function createProjectStore(
  topology: Topology,
  name = "Projet 1",
  id = "project-1",
): ProjectStore {
  return {
    version: 3,
    activeProjectId: id,
    projects: [{ id, name, topology: snapshotTopology(topology) }],
  };
}

/** Decode the current local format without silently replacing invalid data. */
function decodeProjectStore(source: string): ProjectStore {
  const value: unknown = parseProjectJson(source);
  if (
    !record(value) ||
    (value.version !== 2 && value.version !== 3) ||
    !text(value.activeProjectId) ||
    !Array.isArray(value.projects) ||
    !value.projects.length
  )
    fail();
  const projects = value.projects.map(readStoredProject);
  if (value.archived !== undefined && !Array.isArray(value.archived) || value.trash !== undefined && !Array.isArray(value.trash)) return fail();
  const archived = (value.archived ?? []).map(readStoredProject);
  const trash = (value.trash ?? []).map(readStoredProject);
  const all = [...projects, ...archived, ...trash];
  if (new Set(all.map(project => project.id)).size !== all.length ||
      !projects.some(project => project.id === value.activeProjectId)) fail();
  return { version: 3, activeProjectId: value.activeProjectId, projects,
    ...(archived.length ? { archived } : {}), ...(trash.length ? { trash } : {}) };
}

/** Use this before autosave to preserve an unreadable local save for recovery. */
export function isReadableProjectStore(source: string): boolean {
  try {
    decodeProjectStore(source);
    return true;
  } catch {
    return false;
  }
}

export function recoverProjectStore(storageText: string | null, legacyText: string | null, fallback: Topology): { store: ProjectStore; unreadable: string | null } {
  if (storageText !== null) {
    try { return { store: decodeProjectStore(storageText), unreadable: null }; }
    catch { /* Preserve the unreadable save while loading the previous format or the example. */ }
  }
  if (legacyText) {
    try { return { store: createProjectStore(readTopology(parseProjectJson(legacyText))), unreadable: storageText }; }
    catch { /* Use the example if the legacy data is invalid. */ }
  }
  return { store: createProjectStore(fallback), unreadable: storageText };
}

export function loadProjectStore(storageText: string | null, legacyText: string | null, fallback: Topology): ProjectStore {
  return recoverProjectStore(storageText, legacyText, fallback).store;
}

export function serializeProjectStore(store: ProjectStore): string {
  const serialized = JSON.stringify({
    version: 3,
    activeProjectId: store.activeProjectId,
    projects: store.projects.map(storedProject),
    ...(store.archived?.length ? { archived: store.archived.map(storedProject) } : {}),
    ...(store.trash?.length ? { trash: store.trash.map(storedProject) } : {}),
  });
  // Reject a store that could not be loaded again, before replacing the prior save.
  decodeProjectStore(serialized);
  return serialized;
}

export class ProjectStorageConflictError extends Error {
  constructor() { super("Local project storage changed in another session."); }
}

/** Never overwrite a save that changed after this session loaded it. */
export function writeProjectStore(storage: Pick<Storage, "getItem" | "setItem">, key: string, previous: string | null, store: ProjectStore): string {
  const serialized = serializeProjectStore(store);
  const current = storage.getItem(key);
  if (current === serialized) return serialized;
  if (current !== previous) throw new ProjectStorageConflictError();
  storage.setItem(key, serialized);
  if (storage.getItem(key) !== serialized) throw new ProjectStorageConflictError();
  return serialized;
}

/** Use the same exclusive lock for autosave and library transactions.
 * The optimistic check remains active for browsers without Web Locks. */
export async function withProjectStoreLock<T>(key: string, operation: () => T, locks: LockManager | null | undefined = globalThis.navigator?.locks): Promise<T> {
  if (!locks) return operation();
  return locks.request(`network-studio-project-store:${key}`, { mode: "exclusive" }, operation);
}

export function exportProject(project: Project): string {
  const value = { version: 3, project: storedProject(project) };
  const pretty = JSON.stringify(value, null, 2);
  return new TextEncoder().encode(pretty).byteLength <= MAX_PROJECT_BYTES ? pretty : JSON.stringify(value);
}

export function importProject(source: string): Project {
  let value: unknown;
  try {
    value = parseProjectJson(source);
  } catch {
    return fail();
  }
  if (!record(value)) return fail();
  if (value.version !== undefined && value.version !== 2 && value.version !== 3)
    return fail();
  // The first studio version exported the topology directly.
  if (
    value.version === undefined &&
    Array.isArray(value.nodes) &&
    Array.isArray(value.edges)
  ) {
    return {
      id: "imported-project",
      name: "Projet importé",
      topology: readTopology(value),
    };
  }
  const project =
    value.version === 2 || value.version === 3 ? value.project : value;
  if (
    !record(project) ||
    !text(project.id) ||
    !project.id ||
    !text(project.name) ||
    !project.name.trim()
  )
    return fail();
  const imported = readStoredProject(project);
  return { ...imported, name: imported.name.trim() };
}

/** Import as a separate project when an ID already exists. */
export function addProject(
  store: ProjectStore,
  project: Project,
): ProjectStore {
  let id = project.id;
  let suffix = 2;
  while ([...store.projects, ...(store.archived ?? []), ...(store.trash ?? [])].some(existing => existing.id === id))
    id = `${project.id}-${suffix++}`;
  return {
    ...store,
    activeProjectId: id,
    projects: [...store.projects, { ...project, id }],
  };
}

/** Remove a local project while keeping a valid active project. */
export function deleteProject(store: ProjectStore, id: string, replacement: Project): ProjectStore {
  if (!store.projects.some(project => project.id === id)) return store;
  const projects = store.projects.filter(project => project.id !== id);
  if (!projects.length) return addProject({ ...store, projects }, replacement);
  return {
    ...store,
    projects,
    activeProjectId: store.activeProjectId === id ? projects[0].id : store.activeProjectId,
  };
}

export function duplicateProject(store: ProjectStore, id: string, newId: string, name: string): ProjectStore {
  const project = store.projects.find(item => item.id === id);
  if (!project) return store;
  return addProject(store, { ...structuredClone(project), id: newId, name });
}

/** Place each connected component in left-to-right breadth-first columns. */
export function layoutTopology(topology: Topology, direction: "horizontal" | "vertical" = "horizontal"): Topology {
  const sites = topology.sites ?? [];
  if (sites.length < 2) return layoutSingleTopology(topology, direction);
  const siteIds = new Set(sites.map(site => site.id));
  const groups = new Map(sites.map(site => [site.id, [] as NetworkNode[]]));
  for (const node of topology.nodes) {
    const site = node.data.siteId && siteIds.has(node.data.siteId) ? node.data.siteId : sites[0].id;
    groups.get(site)!.push(node);
  }
  const blocks = [...groups.values()].filter(nodes => nodes.length).map(nodes => {
    const ids = new Set(nodes.map(node => node.id));
    const layout = layoutSingleTopology({ ...topology, nodes, edges: topology.edges.filter(edge => ids.has(edge.source) && ids.has(edge.target)) }, direction);
    const width = Math.max(...layout.nodes.map(node => node.position.x + deviceFaceLayout(node.data).width));
    const height = Math.max(...layout.nodes.map(node => node.position.y + deviceFaceLayout(node.data).height));
    return { nodes: layout.nodes, width, height };
  });
  const siteOf = new Map(topology.nodes.map(node => [node.id, node.data.siteId ?? sites[0].id]));
  const intersiteCount = [...topology.edges, ...(topology.siteLinks ?? [])].filter(link => siteOf.get(link.source) !== siteOf.get(link.target)).length;
  const siteGap = 200 + Math.min(160, intersiteCount * 8);
  const origins = packLayoutBlocks(blocks, direction === "vertical" ? 1 : 3, siteGap, 1.75);
  const positions = new Map(blocks.flatMap((block, index) => block.nodes.map(node => [node.id, {
    x: node.position.x + origins[index].x, y: node.position.y + origins[index].y,
  }] as const)));
  return { ...topology, nodes: topology.nodes.map(node => ({ ...node, position: positions.get(node.id) ?? node.position })) };
}

/** Pack independent blocks into rows and columns according to their real dimensions. */
function packLayoutBlocks(blocks: { width: number; height: number }[], maximumColumns: number, gap: number, aspect: number) {
  const dimensions = (columns: number) => {
    const widths = Array<number>(columns).fill(0), heights: number[] = [];
    blocks.forEach((block, index) => {
      const col = index % columns, row = Math.floor(index / columns);
      widths[col] = Math.max(widths[col], block.width);
      heights[row] = Math.max(heights[row] ?? 0, block.height);
    });
    const width = widths.reduce((sum, value) => sum + value, 0) + gap * Math.max(0, widths.length - 1);
    const height = heights.reduce((sum, value) => sum + value, 0) + gap * Math.max(0, heights.length - 1);
    return { columns, widths, heights, score: Math.max(width / aspect, height) };
  };
  const maxColumns = Math.max(1, Math.min(maximumColumns, blocks.length));
  const { columns, widths, heights } = Array.from({ length: maxColumns }, (_, i) => dimensions(i + 1)).sort((a, b) => a.score - b.score)[0];
  const starts = (size: number[]) => { let offset = 0; return size.map(value => { const position = offset; offset += value + gap; return position; }); };
  const xs = starts(widths), ys = starts(heights);
  return blocks.map((_, index) => ({ x: xs[index % columns], y: ys[Math.floor(index / columns)] }));
}

function layoutSingleTopology(topology: Topology, direction: "horizontal" | "vertical"): Topology {
  const adjacency = new Map(
    topology.nodes.map((node) => [node.id, [] as string[]]),
  );
  for (const edge of topology.edges) {
    adjacency.get(edge.source)?.push(edge.target);
    adjacency.get(edge.target)?.push(edge.source);
  }
  const positions = new Map<string, { x: number; y: number }>();
  const faces = new Map(topology.nodes.map(node => [node.id, deviceFaceLayout(node.data)]));
  const maxPeers = Math.max(1, ...Array.from(adjacency.values(), peers => new Set(peers).size));
  const cableSpace = Math.min(100, Math.max(0, maxPeers - 2) * 10);
  const columnWidth = Math.max(270, ...Array.from(faces.values(), face => face.width + 80 + cableSpace));
  const rowHeight = Math.max(210, ...Array.from(faces.values(), face => face.height + 42 + cableSpace));
  const components: string[][] = [];
  const roots = [...topology.nodes].sort((a, b) => {
    const rank = (node: NetworkNode) =>
      (node.data.kind === "router" || node.data.kind === "firewall") ? 0 : node.data.kind === "switch" ? 1 : 2;
    return rank(a) - rank(b);
  });
  const isolated = roots.filter(root => !adjacency.get(root.id)?.length);
  for (const root of roots) {
    if (positions.has(root.id) || !adjacency.get(root.id)?.length) continue;
    const queue = [root.id];
    const visited = new Set(queue);
    const children = new Map<string, string[]>();
    for (let index = 0; index < queue.length; index++) {
      const id = queue[index];
      const descendants = [...new Set(adjacency.get(id) ?? [])].filter(neighbor => !visited.has(neighbor));
      children.set(id, descendants);
      for (const neighbor of descendants) {
        visited.add(neighbor);
        queue.push(neighbor);
      }
    }
    // Allocate each branch its own consecutive rows and center its parent over it.
    let nextRow = 0;
    function placeBranch(id: string, depth: number): number {
      const descendants = children.get(id) ?? [];
      const rows = descendants.map(child => placeBranch(child, depth + 1));
      const row = rows.length ? (rows[0] + rows[rows.length - 1]) / 2 : nextRow++;
      positions.set(id, direction === "vertical"
        ? { x: row * columnWidth, y: depth * rowHeight }
        : { x: depth * columnWidth, y: row * rowHeight });
      return row;
    }
    placeBranch(root.id, 0);
    components.push(queue);
  }
  // A wide switch needs room in its own column, not in every column of the plan.
  const offsets = (widths: number[]) => {
    let x = 0;
    return widths.map(width => { const position = x; x += width; return position; });
  };
  if (direction === "horizontal" && positions.size) {
    const widths: number[] = [];
    for (const [id, point] of positions) {
      const column = Math.round(point.x / columnWidth);
      widths[column] = Math.max(widths[column] ?? 270, (faces.get(id)?.width ?? 190) + 80 + cableSpace);
    }
    const starts = offsets(widths);
    for (const point of positions.values()) point.x = starts[Math.round(point.x / columnWidth)];
  }
  if (components.length > 1) {
    const blocks = components.map(ids => ({
      width: Math.max(...ids.map(id => positions.get(id)!.x + (faces.get(id)?.width ?? 190))),
      height: Math.max(...ids.map(id => positions.get(id)!.y + (faces.get(id)?.height ?? 168))),
    }));
    const origins = packLayoutBlocks(blocks, direction === "horizontal" ? 4 : 2, 96, direction === "horizontal" ? 1.75 : 0.65);
    components.forEach((ids, index) => ids.forEach(id => {
      const point = positions.get(id)!;
      point.x += origins[index].x;
      point.y += origins[index].y;
    }));
  }
  // Pack devices without links into a separate compact group below connected devices.
  const startY = positions.size ? Math.ceil(Math.max(...Array.from(positions.values(), point => point.y)) / rowHeight + 1) * rowHeight : 0;
  const isolatedColumns = direction === "vertical" ? 2 : 3;
  const isolatedWidths = Array<number>(isolatedColumns).fill(270);
  for (const [index, node] of isolated.entries()) {
    const column = index % isolatedColumns;
    isolatedWidths[column] = Math.max(isolatedWidths[column], (faces.get(node.id)?.width ?? 190) + 80);
  }
  const isolatedStarts = offsets(isolatedWidths);
  for (const [index, node] of isolated.entries()) {
    positions.set(node.id, { x: isolatedStarts[index % isolatedColumns], y: startY + Math.floor(index / isolatedColumns) * rowHeight });
  }
  return {
    ...topology,
    ...(topology.plan ? { plan: topology.plan } : {}),
    nodes: topology.nodes.map((node) => ({
      ...node,
      position: positions.get(node.id) ?? node.position,
    })),
  };
}

export function createHistory<T>(present: T): History<T> {
  return { past: [], present, future: [] };
}
export function recordHistory<T>(history: History<T>, present: T): History<T> {
  if (JSON.stringify(history.present) === JSON.stringify(present))
    return history;
  return {
    past: [...history.past, history.present].slice(-50),
    present,
    future: [],
  };
}
export function undoHistory<T>(history: History<T>): History<T> {
  if (!history.past.length) return history;
  return {
    past: history.past.slice(0, -1),
    present: history.past[history.past.length - 1],
    future: [history.present, ...history.future],
  };
}
export function redoHistory<T>(history: History<T>): History<T> {
  if (!history.future.length) return history;
  return {
    past: [...history.past, history.present],
    present: history.future[0],
    future: history.future.slice(1),
  };
}
