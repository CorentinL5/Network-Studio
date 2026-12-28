import {
  ipv4ToNumber,
  subnetMask,
  firewallInterfaces,
  fortigateInterfaceName,
  type Device,
  type VendorAdapter,
} from "../network/model.ts";
import { hasValidGenericPorts } from "../network/portLayouts.ts";
import { projectVdomDevice, validateFortigateVdoms } from "../network/vdom.ts";
import { fortigateLabArtifacts } from "../network/fortigateLabPlans.ts";
import {
  contains,
  networkOf,
  validateDhcp,
  validateHost,
  validateNetwork,
  validIdentifier,
  ensureAdvancedSupport,
} from "../network/validation.ts";

const services = new Set([
  "ALL",
  "HTTP",
  "HTTPS",
  "DNS",
  "SSH",
  "PING",
  "NTP",
  "SMTP",
  "RDP",
]);
function requireName(name: string) {
  if (!validIdentifier(name))
    throw new Error(`Nom FortiGate invalide : ${name}`);
  return `"${name}"`;
}
function ip(value: string) {
  ipv4ToNumber(value);
  if (value.split(".").some((part) => String(Number(part)) !== part))
    throw new Error(`IPv4 non canonique : ${value}`);
  return value;
}
function unique(values: string[], label: string) {
  if (new Set(values).size !== values.length)
    throw new Error(`${label} en double.`);
}

function vpnEndpoint(value: string) {
  ip(value);
  const first = Number(value.split(".")[0]);
  if (first === 0 || first === 127 || first >= 224)
    throw new Error(`Adresse de pair IPsec invalide : ${value}`);
  return value;
}

export const fortigateVpnProcedure = [
  "Sur les deux sites, sauvegardez la configuration et conservez un accès d’administration hors du tunnel.",
  "Dans VPN > IPsec Wizard, créez un VPN Site to Site avec une clé partagée saisie séparément sur chaque équipement. Choisissez l’interface WAN et l’adresse joignable du pair. Si un NAT existe en amont, vérifiez l’accessibilité IKE et NAT-T avec l’administrateur réseau.",
  "Sur le site A, définissez le sélecteur local comme réseau A et le distant comme réseau B. Sur le site B, inversez exactement les sélecteurs. Configurez des propositions IKE/IPsec compatibles, l’authentification, les identifiants et les durées de vie sur les deux pairs.",
  "Sur chaque site, ajoutez une route vers le réseau distant via le tunnel et des règles explicites LAN vers tunnel et tunnel vers LAN pour les seuls services nécessaires. Désactivez le NAT entre sites sauf besoin validé. Vérifiez le chemin retour et prévoyez une route de rejet de secours si le tunnel tombe, sans détour par la route par défaut.",
  "Depuis un hôte de chaque réseau, testez un service autorisé dans les deux sens et un service interdit. Vérifiez les compteurs des règles et les journaux. Dans VPN Monitor ou avec diagnose vpn ike gateway list et diagnose vpn tunnel list, vérifiez les associations IKE et IPsec et les compteurs. Ne partagez pas les sorties contenant des secrets.",
];

export const fortigateSdwanProcedure = [
  "Sauvegardez la configuration et préparez un accès d’administration hors bande. Vérifiez les adresses et passerelles de chaque accès WAN.",
  "Dans Network > SD-WAN, créez ou sélectionnez une zone SD-WAN et ajoutez les interfaces WAN comme membres avec leurs passerelles. Avant la migration, repérez les routes et règles qui utilisent directement ces ports.",
  "Dans Performance SLAs, choisissez une cible de contrôle joignable par chaque lien et configurez les seuils adaptés au service. Activez la mise à jour des routes statiques si elle correspond au comportement voulu. Définissez la règle de sélection et la priorité des membres.",
  "Dans Network > Static Routes, créez la route par défaut vers la zone SD-WAN. Adaptez les règles de sortie pour utiliser cette zone et le NAT requis. Vérifiez les anciennes routes et règles avant de les retirer pour éviter une coupure.",
  "Contrôlez les SLA et la route active. Pendant une fenêtre de maintenance, simulez la perte de chaque lien, vérifiez la continuité et le retour au lien prévu. Le basculement peut interrompre les sessions existantes.",
];

/** Validate a planned SD-WAN migration without changing physical policies or routes. */
export function validateFortigateSdwan(device: Device) {
  const plan = device.firewall?.sdwan;
  if (!plan) return;
  if (plan.members.length < 2) throw new Error("SD-WAN : ajoutez au moins deux interfaces WAN.");
  unique(plan.members.map(member => member.interface), "Interfaces SD-WAN");
  if (new Set(plan.members.map(member => member.priority)).size !== plan.members.length)
    throw new Error("SD-WAN : attribuez une priorité distincte à chaque membre.");
  for (const member of plan.members) {
    const port = device.ports.find(p => p.name === member.interface);
    if (!port?.enabled || !port.address || port.zone !== "wan")
      throw new Error(`SD-WAN : interface WAN active requise pour ${member.interface}.`);
    validateHost(ip(member.gateway), port.prefix);
    if (!contains(port, member.gateway) || member.gateway === port.address)
      throw new Error(`SD-WAN : passerelle hors du réseau de ${member.interface} ou identique à son adresse.`);
    if (!Number.isInteger(member.priority) || member.priority < 1 || member.priority > 255)
      throw new Error("SD-WAN : la priorité doit être comprise entre 1 et 255.");
  }
  vpnEndpoint(plan.probeTarget);
  if (device.ports.some(port => port.address === plan.probeTarget))
    throw new Error("SD-WAN : la cible de contrôle doit être distante.");
  if (!Number.isInteger(plan.latencyMs) || plan.latencyMs < 1 || plan.latencyMs > 60000 ||
      !Number.isInteger(plan.lossPercent) || plan.lossPercent < 0 || plan.lossPercent > 100)
    throw new Error("SD-WAN : seuil de latence ou de perte invalide.");
}

/** FortiOS 7.4 candidate for a new SD-WAN configuration. Review existing IDs first. */
export function fortigateSdwanCandidate(device: Device): string | undefined {
  const plan = device.firewall?.sdwan;
  if (!plan) return undefined;
  if (device.vendor !== "fortinet" || device.kind !== "firewall")
    throw new Error("SD-WAN : profil FortiGate requis.");
  validateFortigateSdwan(device);
  const members = [...plan.members].sort((a, b) => a.priority - b.priority);
  if (members.some(member => !/^port[1-9][0-9]*$/.test(member.interface)))
    throw new Error("SD-WAN : nom d'interface physique invalide.");
  const ids = members.map((_, index) => index + 1).join(" ");
  const lines = [
    "# FortiOS 7.4 - candidat SD-WAN pour une configuration neuve.",
    "# Vérifiez les identifiants, les membres existants et l'accès de secours avant application.",
    "# Migrez ensuite les routes et politiques physiques vers virtual-wan-link.",
    "config system sdwan", " set status enable", " config members",
  ];
  members.forEach((member, index) => lines.push(
    `  edit ${index + 1}`, `   set interface "${member.interface}"`,
    `   set gateway ${member.gateway}`, '   set zone "virtual-wan-link"', "  next",
  ));
  lines.push(
    " end", " config health-check", '  edit "NS_SLA"',
    '   set protocol ping', `   set server "${plan.probeTarget}"`, `   set members ${ids}`,
    "   config sla", "    edit 1", "     set link-cost-factor latency packet-loss",
    `     set latency-threshold ${plan.latencyMs}`, `     set packetloss-threshold ${plan.lossPercent}`,
    "    next", "   end", "  next", " end", " config service", "  edit 1",
    '   set name "NS_WAN"', "   set mode sla", '   set src "all"', '   set dst "all"',
    "   config sla", '    edit "NS_SLA"', "     set id 1", "    next", "   end",
    `   set priority-members ${ids}`, "  next", " end", "end", "",
  );
  const defaultRoutes = (device.routes ?? []).filter(route => route.network === "0.0.0.0" && route.prefix === 0 && members.some(member => member.gateway === route.nextHop));
  if (defaultRoutes.length === members.length && members.every(member => defaultRoutes.some(route => route.nextHop === member.gateway))) {
    lines.push(
      "# Candidat de route par défaut. Vérifiez les routes physiques avant activation.",
      "config router static", " edit 9000", '  set sdwan-zone "virtual-wan-link"',
      "  set dst 0.0.0.0 0.0.0.0", "  set distance 1", " next", "end", "",
    );
  }
  lines.push("# Migrez les politiques physiques vers virtual-wan-link après revue de leur portée.", "");
  return lines.join("\n");
}

export const fortigateAdapter = {
  id: "fortinet",
  name: "Fortinet FortiGate / FortiOS 7.4",
  deviceKinds: ["firewall"],
  createDevice(kind, hostname) {
    if (kind !== "firewall")
      throw new Error("Ce profil prend en charge les FortiGate.");
    return {
      vendor: "fortinet",
      kind,
      hostname,
      model: "FortiGate générique (4 ports)",
      vlans: [],
      ports: Array.from({ length: 4 }, (_, i) => ({
        name: `port${i + 1}`,
        mode: "routed",
        vlan: 1,
        allowedVlans: "",
        address: "",
        prefix: 24,
        enabled: false,
      })),
    };
  },
  generate(device: Device, scoped = false) {
    if (!scoped && (device.vdoms !== undefined || device.vdomLinks !== undefined)) {
      return generateFortigateVdoms(device);
    }
    ensureAdvancedSupport(device);
    if (device.vendor !== "fortinet" || device.kind !== "firewall")
      throw new Error("Profil FortiGate invalide.");
    requireName(device.hostname);
    const labArtifacts = fortigateLabArtifacts(device);
    if (!scoped && !hasValidGenericPorts(device))
      throw new Error("Interfaces FortiGate incompatibles avec le profil générique.");
    if (device.firmware && !/^7\.4(?:\.\d+)?$/.test(device.firmware))
      throw new Error("Ce générateur cible FortiOS 7.4.");
    if (
      device.vlans.length ||
      device.ssids?.length ||
      device.bgp ||
      device.vrrp?.length ||
      device.acls?.length ||
      device.ipv6Routes?.length ||
      device.management ||
      device.nat ||
      device.stp ||
      device.bundles?.length ||
      device.services?.os ||
      device.services?.dhcp ||
      device.services?.dns ||
      device.services?.ad ||
      device.services?.radius
    )
      throw new Error(
        "Option non prise en charge par ce profil FortiGate. Retirez-la avant la génération.",
      );
    unique(
      device.ports.map((p) => p.name),
      "Interfaces",
    );
    const interfaces = firewallInterfaces(device);
    unique(interfaces.map(port => port.name), "Interfaces physiques et VLAN");
    const portNames = new Set(interfaces.map((p) => p.name));
    const portRef = (name: string) => {
      if (!portNames.has(name)) throw new Error(`Interface inconnue : ${name}`);
      return requireName(name);
    };
    const activePortRef = (name: string) => {
      if (!interfaces.some(port => port.name === name && port.enabled && !port.subinterfaces?.length))
        throw new Error(`Interface active requise : ${name}.`);
      return portRef(name);
    };
    validateFortigateSdwan(device);
    const lines = [
      "# FortiOS 7.4 : vérifier sur un équipement de test avant application.",
      "config system global",
      ` set hostname ${device.hostname}`,
      "end",
      "config system interface",
    ];
    for (const p of device.ports) {
      // Reserved HA links are reviewed separately. Do not shut them down in the main candidate.
      if (device.fortigateLabPlans?.ha?.heartbeat.includes(p.name)) continue;
      if (
        p.mode !== "routed" ||
        p.nativeVlan !== undefined ||
        p.ipv6 ||
        p.gateway ||
        p.aclIn ||
        p.natRole ||
        p.portfast ||
        p.dhcp
      )
        throw new Error(`Option non prise en charge sur ${p.name}.`);
      if (p.zone && !["lan", "wan", "dmz", "management"].includes(p.zone))
        throw new Error("Zone invalide.");
      lines.push(
        ` edit ${p.name}`,
        `  set status ${p.enabled ? "up" : "down"}`,
      );
      if (p.address) {
        validateHost(ip(p.address), p.prefix);
        lines.push(
          "  set mode static",
          `  set ip ${p.address} ${subnetMask(p.prefix)}`,
        );
      }
      if (p.dhcpRelay) {
        if (!p.address)
          throw new Error(`Adresse requise pour le relais ${p.name}.`);
        lines.push(
          "  set dhcp-relay-service enable",
          `  set dhcp-relay-ip ${ip(p.dhcpRelay)}`,
        );
      }
      const relay =
        device.firewall?.relays.filter((r) => r.interface === p.name) ?? [];
      if (relay.length) {
        if (p.dhcpRelay || relay.length !== 1 || !p.address)
          throw new Error(`Relais DHCP invalide sur ${p.name}.`);
        lines.push(
          "  set dhcp-relay-service enable",
          `  set dhcp-relay-ip ${ip(relay[0].server)}`,
        );
      }
      lines.push(" next");
      if (p.subinterfaces?.length) {
        if (p.address || p.dhcpRelay || p.zone === "wan" || p.ospfArea !== undefined)
          throw new Error(`Le parent VLAN ${p.name} doit être dédié aux VLAN, sans IPv4, relais ou OSPF.`);
        const vlans = new Set<number>();
        for (const sub of p.subinterfaces) {
          if (!Number.isInteger(sub.vlan) || sub.vlan < 1 || sub.vlan > 4094 || vlans.has(sub.vlan))
            throw new Error(`VLAN invalide ou dupliqué sur ${p.name}.`);
          vlans.add(sub.vlan);
          if (!sub.address) throw new Error(`Adresse IPv4 requise pour le VLAN ${sub.vlan}.`);
          validateHost(ip(sub.address), sub.prefix);
          const name = fortigateInterfaceName(p.name, sub.vlan);
          const relay = device.firewall?.relays.filter(r => r.interface === name) ?? [];
          if (relay.length > 1 || relay.length && (!p.enabled || !sub.enabled)) throw new Error(`Relais DHCP invalide sur ${name}.`);
          lines.push(` edit ${portRef(name)}`, '  set vdom "root"', "  set type vlan", `  set interface ${portRef(p.name)}`, `  set vlanid ${sub.vlan}`, `  set status ${p.enabled && sub.enabled ? "up" : "down"}`, "  set mode static", `  set ip ${sub.address} ${subnetMask(sub.prefix)}`);
          if (relay.length) lines.push("  set dhcp-relay-service enable", `  set dhcp-relay-ip ${ip(relay[0].server)}`);
          lines.push(" next");
        }
      }
    }
    for (const r of device.firewall?.relays ?? []) portRef(r.interface);
    lines.push("end");
    const connected = (address: string) =>
      interfaces.filter(
        (p) => p.enabled && p.address && contains(p, address),
      );
    if (device.routes?.length) {
      lines.push("config router static");
      device.routes.forEach((r, i) => {
        validateNetwork(ip(r.network), r.prefix);
        ip(r.nextHop);
        if (r.distance !== undefined && (!Number.isInteger(r.distance) || r.distance < 1 || r.distance > 254))
          throw new Error("Distance administrative invalide : utilisez un entier de 1 à 254.");
        const ports = connected(r.nextHop);
        if (ports.length !== 1)
          throw new Error(
            `Interface de route ambiguë ou absente : ${r.nextHop}`,
          );
        validateHost(r.nextHop, ports[0].prefix);
        if (ports[0].address === r.nextHop) throw new Error("Le prochain saut ne peut pas être une adresse locale.");
        lines.push(
          ` edit ${i + 1}`,
          `  set dst ${r.network} ${subnetMask(r.prefix)}`,
          `  set gateway ${r.nextHop}`,
          `  set device ${portRef(ports[0].name)}`,
          ...(r.distance === undefined ? [] : [`  set distance ${r.distance}`]),
          " next",
        );
      });
      lines.push("end");
    }
    validateDhcp(device);
    if (device.dhcpPools?.length) {
      lines.push("config system dhcp server");
      device.dhcpPools.forEach((pool, i) => {
        const ports = connected(pool.gateway).filter(
          (p) => p.address === pool.gateway && p.prefix === pool.prefix,
        );
        if (
          ports.length !== 1 ||
          ports[0].dhcpRelay ||
          device.firewall?.relays.some((r) => r.interface === ports[0].name)
        )
          throw new Error(
            `Interface DHCP absente ou relais actif : ${pool.name}`,
          );
        lines.push(
          ` edit ${i + 1}`,
          `  set interface ${portRef(ports[0].name)}`,
          `  set default-gateway ${ip(pool.gateway)}`,
          `  set netmask ${subnetMask(pool.prefix)}`,
        );
        if (pool.dns)
          lines.push(
            "  set dns-service specify",
            `  set dns-server1 ${ip(pool.dns)}`,
          );
        else lines.push("  set dns-service default");
        lines.push(
          "  config ip-range",
          "   edit 1",
          `    set start-ip ${ip(pool.first)}`,
          `    set end-ip ${ip(pool.last)}`,
          "   next",
          "  end",
          " next",
        );
      });
      lines.push("end");
    }
    if (device.ospf) {
      if (device.ospf.process !== 1)
        throw new Error(
          "FortiOS utilise un seul processus OSPF dans ce profil.",
        );
      validateHost(ip(device.ospf.routerId), 32);
      const ports = device.ports.filter((p) => p.ospfArea !== undefined);
      if (!ports.length)
        throw new Error("Définissez une zone OSPF sur une interface.");
      const areas = [...new Set(ports.map((p) => p.ospfArea!))];
      const areaIp = (a: number) => {
        if (!Number.isInteger(a) || a < 0 || a > 4294967295)
          throw new Error("Zone OSPF invalide.");
        return [24, 16, 8, 0].map((s) => (a >>> s) & 255).join(".");
      };
      lines.push(
        "config router ospf",
        ` set router-id ${device.ospf.routerId}`,
        " config area",
      );
      for (const area of areas) lines.push(`  edit ${areaIp(area)}`, "  next");
      lines.push(" end", " config network");
      ports.forEach((p, i) => {
        if (!p.address || !p.enabled)
          throw new Error(`Interface OSPF inactive : ${p.name}`);
        const network = [24, 16, 8, 0]
          .map((s) => (networkOf(p.address, p.prefix) >>> s) & 255)
          .join(".");
        lines.push(
          `  edit ${i + 1}`,
          `   set prefix ${network} ${subnetMask(p.prefix)}`,
          `   set area ${areaIp(p.ospfArea!)}`,
          "  next",
        );
      });
      lines.push(" end", "end");
    } else if (device.ports.some((p) => p.ospfArea !== undefined))
      throw new Error("Processus OSPF manquant.");
    const fw = device.firewall;
    if (fw) {
      if (fw.dos) {
        const dos = fw.dos;
        if (!interfaces.some(port => port.name === dos.interface && port.enabled && port.address) || !Number.isInteger(dos.threshold) || dos.threshold < 1 || dos.threshold > 10000000 || !["pass", "block"].includes(dos.action))
          throw new Error("DoS : interface IPv4 active, seuil et action valides requis.");
        lines.push("# DoS : vérifier l’ID et mesurer le trafic normal avant blocage.", "config firewall DoS-policy", " edit 1", '  set name "NS_SYN_FLOOD"', `  set interface ${activePortRef(dos.interface)}`, '  set srcaddr "all"', '  set dstaddr "all"', '  set service "ALL"', "  set status enable", "  config anomaly", '   edit "tcp_syn_flood"', "    set status enable", "    set log enable", `    set action ${dos.action}`, `    set threshold ${dos.threshold}`, "   next", "  end", " next", "end");
      }
      unique(
        [...fw.objects.map((o) => o.name), ...fw.vips.map((v) => v.name)],
        "Objets et VIP",
      );
      if ([...fw.objects, ...fw.vips].some(object => object.name.toLowerCase() === "all")) throw new Error("Le nom all est réservé aux objets FortiOS.");
      unique(
        fw.policies.map((p) => p.name),
        "Règles",
      );
      unique(
        fw.vpn.map((v) => v.name),
        "VPN",
      );
      const objects = new Set([
        "all",
        ...fw.objects.map((o) => o.name),
        ...fw.vips.map((v) => v.name),
      ]);
      if (fw.objects.length) {
        lines.push("config firewall address");
        for (const o of fw.objects) {
          validateNetwork(ip(o.address), o.prefix);
          lines.push(
            ` edit ${requireName(o.name)}`,
            `  set subnet ${o.address} ${subnetMask(o.prefix)}`,
            " next",
          );
        }
        lines.push("end");
      }
      if (fw.vips.length) {
        lines.push("config firewall vip");
        for (const v of fw.vips) {
          if (
            ![v.externalPort, v.mappedPort].every(
              (n) => Number.isInteger(n) && n >= 1 && n <= 65535,
            ) ||
            !["tcp", "udp"].includes(v.protocol)
          )
            throw new Error("Port VIP invalide.");
          lines.push(
            ` edit ${requireName(v.name)}`,
            `  set extintf ${activePortRef(v.interface)}`,
            `  set extip ${ip(v.externalIp)}`,
            `  set mappedip ${ip(v.mappedIp)}`,
            "  set portforward enable",
            `  set protocol ${v.protocol}`,
            `  set extport ${v.externalPort}`,
            `  set mappedport ${v.mappedPort}`,
            " next",
          );
        }
        lines.push("end");
      }
      if (fw.policies.length) {
        const security = fw.securityProfiles;
        const selected = new Set(security?.policyNames ?? []);
        if (security) {
          if (selected.size !== security.policyNames.length ||
              [...selected].some(name => !fw.policies.some(p => p.name === name && p.action === "accept")))
            throw new Error("Profils de sécurité : sélectionnez uniquement des règles d’autorisation existantes.");
          if (security.sharedShaperKbps !== undefined &&
              (!Number.isInteger(security.sharedShaperKbps) || security.sharedShaperKbps < 1 || security.sharedShaperKbps > 10000000))
            throw new Error("Débit partagé invalide : utilisez de 1 à 10000000 kbit/s.");
        }
        if (fw.policies.length > 999)
          throw new Error(
            "Trop de règles pour la plage d’identifiants réservée.",
          );
        lines.push("config firewall policy");
        fw.policies.forEach((p, i) => {
          if (
            !objects.has(p.source) ||
            !objects.has(p.destination) ||
            !p.services.length ||
            p.services.some((s) => !services.has(s)) ||
            !["accept", "deny"].includes(p.action) ||
            (p.action === "deny" && p.nat)
          )
            throw new Error(`Règle invalide : ${p.name}`);
          if (fw.vips.some((v) => v.name === p.source))
            throw new Error("Un VIP ne peut pas être une source.");
          lines.push(
            ` edit ${1000 + i}`,
            `  set name ${requireName(p.name)}`,
            `  set srcintf ${activePortRef(p.from)}`,
            `  set dstintf ${activePortRef(p.to)}`,
            `  set srcaddr ${p.source === "all" ? '"all"' : requireName(p.source)}`,
            `  set dstaddr ${p.destination === "all" ? '"all"' : requireName(p.destination)}`,
            `  set action ${p.action}`,
            "  set schedule always",
            `  set service ${p.services.map((s) => `"${s}"`).join(" ")}`,
          );
          if (p.action === "accept") {
            lines.push(`  set nat ${p.nat ? "enable" : "disable"}`);
            if (security && selected.has(p.name)) {
              if (security.ips || security.applicationControl) {
                lines.push("  set utm-status enable", '  set ssl-ssh-profile "certificate-inspection"');
                if (security.ips) lines.push('  set ips-sensor "default"');
                if (security.applicationControl) lines.push('  set application-list "default"');
              }
              if (security.logAll) lines.push("  set logtraffic all");
            }
          }
          lines.push(" next");
        });
        // Explicit terminal denies for each active physical interface pair.
        let denyId = 2000;
        for (const from of interfaces.filter((p) => p.enabled && !p.subinterfaces?.length)) {
          for (const to of interfaces.filter(
            (p) => p.enabled && !p.subinterfaces?.length && p.name !== from.name,
          )) {
            lines.push(
              ` edit ${denyId++}`,
              `  set name "${from.name.length + to.name.length > 18 ? `DefaultDeny_${denyId - 1}` : `DefaultDeny_${from.name}_${to.name}`}"`,
              `  set srcintf ${portRef(from.name)}`,
              `  set dstintf ${portRef(to.name)}`,
              '  set srcaddr "all"',
              '  set dstaddr "all"',
              "  set action deny",
              "  set schedule always",
              '  set service "ALL"',
              " next",
            );
          }
        }
        lines.push("end");
        if (security?.sharedShaperKbps && selected.size) {
          lines.push("# Limite partagée dans le sens aller. Vérifiez les règles de shaping existantes.",
            "config firewall shaper traffic-shaper", ' edit "NS_SHARED_LIMIT"',
            "  set bandwidth-unit kbps", `  set maximum-bandwidth ${security.sharedShaperKbps}`,
            "  set per-policy disable", " next", "end", "config firewall shaping-policy");
          fw.policies.forEach((p, i) => {
            if (!selected.has(p.name)) return;
            lines.push(` edit ${1000 + i}`, `  set srcintf ${activePortRef(p.from)}`,
              `  set dstintf ${activePortRef(p.to)}`,
              `  set srcaddr ${requireName(p.source)}`, `  set dstaddr ${requireName(p.destination)}`,
              `  set service ${p.services.map(s => `"${s}"`).join(" ")}`,
              "  set schedule always", '  set traffic-shaper "NS_SHARED_LIMIT"', " next");
          });
          lines.push("end");
        }
      }
      if (fw.securityProfiles && !fw.policies.length && fw.securityProfiles.policyNames.length)
        throw new Error("Profils de sécurité : aucune règle sélectionnée n’existe.");
      if (fw.vpn.length) {
        lines.push(
          "# VPN : créer les tunnels IPsec dans le GUI avant les règles et routes correspondantes.",
        );
        lines.push(
          "# Utiliser une clé partagée saisie localement et des paramètres IKE compatibles avec le pair.",
        );
        lines.push(
          "# Ajouter les routes et règles du tunnel après sa création.",
        );
        const overlaps = (a: {address: string; prefix: number}, b: {address: string; prefix: number}) =>
          contains(a, b.address) || contains(b, a.address);
        for (const [index, v] of fw.vpn.entries()) {
          requireName(v.name);
          portRef(v.interface);
          vpnEndpoint(v.remoteGateway);
          validateNetwork(ip(v.localNetwork), v.localPrefix);
          validateNetwork(ip(v.remoteNetwork), v.remotePrefix);
          const wan = device.ports.find(p => p.name === v.interface);
          if (!wan?.enabled || !wan.address || (wan.zone && wan.zone !== "wan"))
            throw new Error(`VPN ${v.name} : sélectionnez une interface WAN active avec une adresse IPv4.`);
          if (interfaces.some(p => p.address === v.remoteGateway))
            throw new Error(`VPN ${v.name} : le pair est une adresse locale.`);
          const local = {address: v.localNetwork, prefix: v.localPrefix};
          const remote = {address: v.remoteNetwork, prefix: v.remotePrefix};
          if (!v.localPrefix || !v.remotePrefix || overlaps(local, remote))
            throw new Error(`VPN ${v.name} : les sélecteurs doivent être distincts, sans chevauchement ni route par défaut.`);
          if (contains(local, v.remoteGateway) || contains(remote, v.remoteGateway))
            throw new Error(`VPN ${v.name} : l’adresse du pair doit rester hors des sélecteurs protégés.`);
          if (interfaces.some(p => p.enabled && p.address && overlaps(remote, p)))
            throw new Error(`VPN ${v.name} : le réseau distant chevauche un réseau connecté.`);
          if (fw.vpn.slice(0, index).some(other => overlaps(remote, {address: other.remoteNetwork, prefix: other.remotePrefix})))
            throw new Error(`VPN ${v.name} : réseaux distants de tunnels en conflit.`);
          lines.push(
            `# VPN ${v.name} : interface ${v.interface}, pair ${v.remoteGateway}, local ${v.localNetwork}/${v.localPrefix}, distant ${v.remoteNetwork}/${v.remotePrefix}.`,
          );
        }
        lines.push(...fortigateVpnProcedure.map((step, i) => `# VPN ${i + 1}. ${step}`));
      }
    }
    if (device.services?.ntp) {
      const servers = device.services.ntp.servers;
      if (!servers.length || servers.length > 3)
        throw new Error("Indiquez de 1 à 3 serveurs NTP IPv4.");
      unique(servers, "Serveurs NTP");
      lines.push("config system ntp", " set type custom", " config ntpserver");
      servers.forEach((server, i) =>
        lines.push(`  edit ${i + 1}`, `   set server ${ip(server)}`, "  next"),
      );
      lines.push(" end", " set ntpsync enable", "end");
    }
    if (device.services?.syslog) {
      lines.push(
        "config log syslogd setting",
        ` set server ${ip(device.services.syslog.destination)}`,
        " set status enable",
        "end",
      );
    }
    let instructions =
      "FortiOS 7.4. Utilisez une configuration de test sauvegardée. Les zones sont des étiquettes de conception : les règles utilisent les interfaces physiques ou VLAN. Les règles suivent l’ordre indiqué. Vérifiez les ID et l’ordre des règles sur un équipement existant. Les règles de refus finales couvrent les paires d’interfaces actives. Les nouvelles interfaces VLAN utilisent le VDOM root : vérifiez le parent physique, son appartenance au VDOM et le trunk avant application. Pour chaque VPN, créez un tunnel IPsec site à site dans le GUI avec les réseaux indiqués, une clé partagée saisie localement et des paramètres IKE compatibles avec le pair. Ajoutez les routes et règles du tunnel après sa création. Documentation : https://docs.fortinet.com/document/fortigate/7.4.0/cli-reference/59620/config-system-dhcp-server";
    if (device.firewall?.dos) instructions += "\n\nDoS TCP SYN flood : vérifiez l’ID et la position de la politique. Mesurez les pics légitimes avant de passer en mode blocage. Consultez les événements et les compteurs d’anomalies pendant une recette contrôlée. Documentation : https://docs.fortinet.com/document/fortigate/7.4.3/administration-guide/771644/dos-policy";
    for (const vpn of device.firewall?.vpn ?? [])
      instructions += `\n\nVPN ${vpn.name} — WAN ${vpn.interface}, pair ${vpn.remoteGateway}, site A ${vpn.localNetwork}/${vpn.localPrefix}, site B ${vpn.remoteNetwork}/${vpn.remotePrefix}.\n` +
        `Site A : sélecteur local ${vpn.localNetwork}/${vpn.localPrefix}, distant ${vpn.remoteNetwork}/${vpn.remotePrefix}.\n` +
        `Site B : sélecteur local ${vpn.remoteNetwork}/${vpn.remotePrefix}, distant ${vpn.localNetwork}/${vpn.localPrefix}. Utilisez l’adresse WAN joignable du site A comme pair.\n` +
        `Sur chaque site, créez une route vers le réseau distant via le tunnel et une route Blackhole de distance 200 pour le même réseau. Vérifiez les distances des routes existantes.\n` +
        fortigateVpnProcedure.map((step, i) => `${i + 1}. ${step}`).join("\n") + "\nDocumentation : https://docs.fortinet.com/document/fortigate/7.4.10/administration-guide/913287/basic-site-to-site-vpn-with-pre-shared-key";
    const wans = device.ports.filter(p => p.enabled && p.address && p.zone === "wan");
    const sdwan = device.firewall?.sdwan;
    if (sdwan) {
      const members = [...sdwan.members].sort((a, b) => a.priority - b.priority);
      const notice = "SD-WAN : migration manuelle requise. Le script décrit les interfaces, routes et règles physiques avant migration. Vérifiez-le avant application.";
      const memberList = members.map(m => `${m.interface} · passerelle ${m.gateway} · priorité ${m.priority}`).join("\n");
      const routeList = (device.routes ?? []).filter(r => members.some(m => m.gateway === r.nextHop))
        .map(r => `${r.network}/${r.prefix} via ${r.nextHop}`).join(", ") || "aucune route statique identifiée";
      const policyList = (device.firewall?.policies ?? []).filter(p => members.some(m => m.interface === p.from || m.interface === p.to))
        .map(p => p.name).join(", ") || "aucune règle identifiée";
      const details = `Membres par priorité croissante :\n${memberList}\nContrôle ICMP ${sdwan.probeTarget} · latence maximale ${sdwan.latencyMs} ms · perte maximale ${sdwan.lossPercent} %.\nRoutes physiques à examiner : ${routeList}.\nRègles physiques à examiner : ${policyList}.`;
      lines.push(`# ${notice}`, ...details.split("\n").map(line => `# ${line}`));
      instructions += `\n\n${notice}\n${details}\n` + fortigateSdwanProcedure.map((step, i) => `${i + 1}. ${step}`).join("\n") + "\nDocumentation : https://docs.fortinet.com/document/fortigate/7.4.3/administration-guide/723056/link-monitoring-and-failover";
    } else if (wans.length >= 2) {
      const notice = `SD-WAN manuel (${wans.map(p => p.name).join(", ")}) : le script conserve les routes et règles physiques. Adaptez-les avant toute migration vers SD-WAN.`;
      lines.push(`# ${notice}`, ...fortigateSdwanProcedure.map((step, i) => `# SD-WAN ${i + 1}. ${step}`));
      instructions += `\n\n${notice}\n` + fortigateSdwanProcedure.map((step, i) => `${i + 1}. ${step}`).join("\n") + "\nDocumentation : https://docs.fortinet.com/document/fortigate/7.4.3/administration-guide/723056/link-monitoring-and-failover";
    }
    if (device.services?.snmp) {
      const { manager, username } = device.services.snmp;
      ip(manager);
      requireName(username);
      lines.push(
        `# SNMPv3 : configurer manuellement l’utilisateur ${username} pour le gestionnaire ${manager}.`,
      );
      lines.push(
        "# System > SNMP : activer SNMP, choisir auth-priv et saisir les deux secrets localement.",
      );
      lines.push(
        "# Limiter les requêtes et notifications au gestionnaire indiqué.",
      );
      lines.push(
        "# Autoriser SNMP sur l’interface de gestion en conservant ses accès existants.",
      );
      instructions += ` SNMPv3 : dans System > SNMP, activez SNMP et créez l’utilisateur ${username} avec le niveau auth-priv. Saisissez séparément les secrets d’authentification et de confidentialité. Limitez les requêtes et notifications au gestionnaire ${manager}. Sur l’interface de gestion, autorisez SNMP sans retirer les accès existants. Documentation : https://docs.fortinet.com/document/fortigate/7.4.0/cli-reference/55620/config-system-snmp-user`;
    }
    const vpnCandidates: string[] = [];
    for (const vpn of device.firewall?.vpn ?? []) {
      const traffic = vpn.traffic;
      if (!traffic) continue;
      const localPorts = interfaces.filter(port => port.enabled && port.address && port.name !== vpn.interface && port.zone !== "wan" && port.prefix === vpn.localPrefix && networkOf(port.address, port.prefix) === networkOf(vpn.localNetwork, vpn.localPrefix));
      if (vpn.name.length > 15 || interfaces.some(port => port.name === vpn.name) || localPorts.length !== 1 || traffic.services.some(service => !services.has(service)) || ((traffic.inbound || traffic.outbound) && !traffic.services.length)) {
        instructions += `\nVPN ${vpn.name}: candidate CLI unavailable. Check the tunnel name, local interface and services.`;
        continue;
      }
      const local = `NSVPN_${vpn.name}_L`, remote = `NSVPN_${vpn.name}_R`;
      const policyNames = [`NSVPN_${vpn.name}_OUT`, `NSVPN_${vpn.name}_IN`];
      const fw = device.firewall!;
      if ([...fw.objects, ...fw.vips].some(object => [local, remote].includes(object.name)) || fw.policies.some(policy => policyNames.includes(policy.name))) {
        instructions += `\nVPN ${vpn.name}: candidate CLI unavailable because generated names overlap existing names.`;
        continue;
      }
      const port = requireName(localPorts[0].name), tunnel = requireName(vpn.name);
      vpnCandidates.push(`# ${vpn.name}: create the named IPsec interface and review existing routes, objects and policy order first.`);
      if (traffic.route || traffic.blackhole) {
        vpnCandidates.push("config router static");
        if (traffic.route) vpnCandidates.push(" edit 0", `  set dst ${vpn.remoteNetwork} ${subnetMask(vpn.remotePrefix)}`, `  set device ${tunnel}`, "  set distance 10", " next");
        if (traffic.blackhole) vpnCandidates.push(" edit 0", `  set dst ${vpn.remoteNetwork} ${subnetMask(vpn.remotePrefix)}`, "  set blackhole enable", "  set distance 200", " next");
        vpnCandidates.push("end");
      }
      if (traffic.outbound || traffic.inbound) {
        vpnCandidates.push("config firewall address", ` edit ${requireName(local)}`, `  set subnet ${vpn.localNetwork} ${subnetMask(vpn.localPrefix)}`, " next", ` edit ${requireName(remote)}`, `  set subnet ${vpn.remoteNetwork} ${subnetMask(vpn.remotePrefix)}`, " next", "end", "config firewall policy");
        for (const outbound of [true, false]) {
          if (!(outbound ? traffic.outbound : traffic.inbound)) continue;
          vpnCandidates.push(" edit 0", `  set name ${requireName(policyNames[outbound ? 0 : 1])}`, `  set srcintf ${outbound ? port : tunnel}`, `  set dstintf ${outbound ? tunnel : port}`, `  set srcaddr ${requireName(outbound ? local : remote)}`, `  set dstaddr ${requireName(outbound ? remote : local)}`, "  set action accept", '  set schedule "always"', `  set service ${traffic.services.map(requireName).join(" ")}`, "  set nat disable", "  set logtraffic all", " next");
        }
        vpnCandidates.push("end");
      }
    }
    if (vpnCandidates.length) instructions += "\n\nVPN: separate CLI candidate for declared routes and policies. Create IPsec interfaces and enter authentication secrets locally first. Review names, existing routes and rule order before use in a test environment.";
    const candidate = fortigateSdwanCandidate(device);
    if (candidate) {
      instructions += "\n\nCandidat CLI SD-WAN dans le fichier séparé joint au dossier. " +
        "Vérifiez les identifiants existants, puis migrez les routes et politiques vers virtual-wan-link. " +
        "La migration et les contrôles doivent être réalisés sur un équipement de test.\n" +
        "Documentation : https://docs.fortinet.com/document/fortigate/7.4.0/administration-guide/810981/sd-wan-segmentation-over-a-single-overlay";
    }
    return {
      filename: `${device.hostname}.conf`,
      text: lines.join("\n") + "\n",
      instructions,
      ...((candidate || vpnCandidates.length || labArtifacts.length) ? { attachments: [
        ...(candidate ? [{ filename: `${device.hostname}-sdwan-candidat.conf`, text: candidate }] : []),
        ...(vpnCandidates.length ? [{ filename: `${device.hostname}-vpn-candidat.conf`, text: vpnCandidates.join("\n") + "\n" }] : []),
        ...labArtifacts,
      ] } : {}),
    };
  },
} satisfies VendorAdapter;

/** Build a new-device candidate. Global interface assignment precedes per-VDOM policy. */
function generateFortigateVdoms(device: Device) {
  validateFortigateVdoms(device);
  if (!hasValidGenericPorts(device))
    throw new Error("Interfaces FortiGate incompatibles avec le profil générique.");
  requireName(device.hostname);
  const global = [
    "# FortiOS 7.4 : candidat VDOM pour une configuration neuve.",
    "# VDOM multi-tenant doit déjà être activé. Utilisez un compte administrateur global.",
    "# Sauvegardez la configuration et conservez un accès hors bande avant toute modification.",
    "config global", "config system global", ` set hostname ${device.hostname}`, "end",
    "end",
    "config vdom",
    ...(device.vdoms ?? []).flatMap(scope => [` edit ${requireName(scope.name)}`, " next"]),
    "end", "config global",
  ];
  if (device.vdomLinks?.length) {
    global.push("config system vdom-link");
    for (const link of device.vdomLinks) global.push(` edit ${requireName(link.name)}`, " next");
    global.push("end");
  }
  const contexts: string[] = [];
  for (const scope of device.vdoms ?? []) {
    const candidate = fortigateAdapter.generate(projectVdomDevice(device, scope.name), true);
    const marker = "config system interface\n";
    const start = candidate.text.indexOf(marker);
    const end = candidate.text.indexOf("\nend\n", start);
    if (start < 0 || end < 0)
      throw new Error("Configuration VDOM non prise en charge.");
    const interfaces = candidate.text.slice(start + marker.length, end)
      .replace(/^  set vdom "root"\n/gm, "")
      .replace(/^ edit (.+)$/gm, ` edit $1\n  set vdom ${requireName(scope.name)}`);
    global.push("config system interface", interfaces, "end");
    const body = candidate.text.slice(end + "\nend\n".length).trim();
    if (body) contexts.push("config vdom", ` edit ${requireName(scope.name)}`, body, " next", "end");
  }
  global.push("end", ...contexts, "");
  return {
    filename: `${device.hostname}.conf`,
    text: global.join("\n"),
    instructions: "FortiOS 7.4 : candidat pour une configuration neuve avec VDOM multi-tenant déjà activé. " +
      "Vérifiez les limites de VDOM du modèle, les noms et les interfaces existantes. " +
      "L’affectation des interfaces peut interrompre l’accès. Sauvegardez la configuration, utilisez un accès hors bande et testez sur un équipement de laboratoire. " +
      "Ajoutez les règles et routes dans chaque VDOM pour autoriser le trafic inter-VDOM. " +
      "Documentation : https://docs.fortinet.com/document/fortigate/7.4.6/administration-guide/317358/inter-vdom-routing-configuration-example-partial-mesh-vdoms",
  };
}
