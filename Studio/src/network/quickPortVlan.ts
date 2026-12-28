import type { Device } from "./model.ts";

export type QuickVlanChoice = { kind: "existing"; id: number } | { kind: "new"; id: string; name: string };
export type QuickVlanError = "port" | "mode" | "id" | "name" | "duplicate" | "missing" | "trunk" | "native" | "protected" | "portfast";

export function supportsQuickPort(device: Device) {
  return (device.kind === "switch" || device.kind === "ap") && device.vendor !== "generic-unmanaged";
}

export function supportsNativeVlan(device: Device) {
  return ["cisco", "unifi", "omada", "aruba", "alcatel", "huawei", "h3c"].includes(device.vendor);
}

/** Return only the fields changed by the quick editor. */
export function quickPortVlanPatch(device: Device, portName: string, choice: QuickVlanChoice):
  { patch: Partial<Device> } | { error: QuickVlanError } {
  const index = device.ports.findIndex(port => port.name === portName);
  if (!supportsQuickPort(device) || index < 0) return { error: "port" };
  const port = device.ports[index];
  if (port.mode !== "access") return { error: "mode" };
  let id: number;
  let vlans = device.vlans;
  if (choice.kind === "new") {
    if (!/^\d{1,4}$/.test(choice.id)) return { error: "id" };
    id = Number(choice.id);
    if (id < 2 || id > 4094) return { error: "id" };
    const name = choice.name.trim();
    if (!/^[a-zA-Z][a-zA-Z0-9_-]{0,31}$/.test(name)) return { error: "name" };
    if (vlans.some(vlan => vlan.id === id || vlan.name.toLowerCase() === name.toLowerCase())) return { error: "duplicate" };
    vlans = [...vlans, { id, name }];
  } else {
    id = choice.id;
    if (!Number.isInteger(id) || id < 1 || id > 4094 ||
        (id !== 1 && id !== port.vlan && !vlans.some(vlan => vlan.id === id))) return { error: "missing" };
  }
  const ports = device.ports.map((item, position) => position === index ? { ...item, vlan: id } : item);
  return { patch: choice.kind === "new" ? { ports, vlans } : { ports } };
}

export type QuickPortSettings = {
  mode: "access" | "trunk";
  access: QuickVlanChoice;
  trunkVlans: number[];
  nativeVlan: number;
  enabled: boolean;
};

/** Validate a complete port change before returning one atomic patch. */
export function quickPortSettingsPatch(device: Device, portName: string, settings: QuickPortSettings):
  { patch: Partial<Device> } | { error: QuickVlanError } {
  const index = device.ports.findIndex(port => port.name === portName);
  if (!supportsQuickPort(device) || index < 0) return { error: "port" };
  const port = device.ports[index];
  if (port.mode === "routed") return { error: "mode" };
  const protectedPort = port.address || port.ipv6 || port.gateway || port.dhcp || port.dhcpRelay ||
    port.subinterfaces?.length || port.ospfArea !== undefined || port.natRole || port.aclIn ||
    port.zone || port.vrf || port.ipv6Advertisement || device.bundles?.some(bundle => bundle.ports.includes(portName)) ||
    device.vrrp?.some(group => group.interface === portName) || device.nat?.outside === portName;
  if (port.mode !== settings.mode && protectedPort) return { error: "protected" };
  if (settings.mode === "trunk" && port.portfast) return { error: "portfast" };
  let patch: Partial<Device> = {};
  let next = { ...port, mode: settings.mode, enabled: settings.enabled };
  if (settings.mode === "access") {
    const candidate = { ...device, ports: device.ports.map((item, position) =>
      position === index ? { ...item, mode: "access" as const } : item) };
    const result = quickPortVlanPatch(candidate, portName, settings.access);
    if ("error" in result) return result;
    patch = result.patch;
    next = { ...next, vlan: result.patch.ports![index].vlan };
    delete next.nativeVlan;
  } else {
    const defined = new Set([1, ...device.vlans.map(vlan => vlan.id)]);
    const allowed = [...new Set(settings.trunkVlans)].sort((a, b) => a - b);
    if (!allowed.length || allowed.some(id => !Number.isInteger(id) || !defined.has(id))) return { error: "trunk" };
    if (supportsNativeVlan(device) && !allowed.includes(settings.nativeVlan)) return { error: "native" };
    next = { ...next, allowedVlans: allowed.join(",") };
    if (supportsNativeVlan(device)) next.nativeVlan = settings.nativeVlan;
    else delete next.nativeVlan;
  }
  if (protectedPort && JSON.stringify(next) !== JSON.stringify(port)) return { error: "protected" };
  if (device.kind === "ap") {
    const required = (device.ssids ?? []).flatMap(ssid => [ssid.vlan, ...(ssid.dynamicVlans ?? []), ...(ssid.privateKeyVlans ?? [])]);
    const allowed = settings.mode === "access" ? [next.vlan] : settings.trunkVlans;
    if (required.some(id => !allowed.includes(id))) return { error: "trunk" };
  }
  return { patch: { ...patch, ports: device.ports.map((item, position) => position === index ? next : item) } };
}
