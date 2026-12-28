import { ipv4ToNumber, type Device } from "./model.ts";
import { validateHost, validateNetwork, validIdentifier } from "./validation.ts";

function identifier(value: string) {
  if (!validIdentifier(value) || value.length > 32) throw new Error("Nom de plan invalide (32 caractères maximum).");
}
function distinct(values: string[], label: string) {
  if (new Set(values.map(value => value.toLowerCase())).size !== values.length)
    throw new Error(label + " en double.");
}
function address(value: string) {
  ipv4ToNumber(value);
  if (value.split(".").some(part => String(Number(part)) !== part)) throw new Error("IPv4 non canonique.");
  const first = Number(value.split(".")[0]);
  if (first === 0 || first === 127 || first >= 224) throw new Error("Adresse IPv4 unicast requise.");
}
function model(value: string) {
  return /^(?:FG[TVM]?[-_][A-Za-z0-9-]{1,24}|FortiGate [A-Za-z0-9-]{1,24})$/i.test(value);
}

/** Return separate review artifacts only. No HA command is executed or included in the main configuration. */
export function fortigateLabArtifacts(device: Device): { filename: string; text: string }[] {
  const plans = device.fortigateLabPlans;
  if (!plans) return [];
  if (device.vendor !== "fortinet" || device.kind !== "firewall" || device.vdoms !== undefined)
    throw new Error("Plans de laboratoire : profil FortiGate sans VDOM requis.");
  const artifacts: { filename: string; text: string }[] = [];
  if (plans.ha) {
    const ha = plans.ha;
    identifier(ha.groupName);
    if (ha.mode !== "active-passive" || !Number.isInteger(ha.groupId) || ha.groupId < 0 || ha.groupId > 1023 ||
        !Number.isInteger(ha.priority) || ha.priority < 2 || ha.priority > 255)
      throw new Error("HA : groupe ou priorité invalide.");
    if (!model(ha.localModel) || !model(ha.peerModel) || ha.localModel.toLowerCase() !== ha.peerModel.toLowerCase() ||
        !/^7\.4\.\d{1,2}$/.test(ha.localFirmware) || ha.localFirmware !== ha.peerFirmware ||
        (device.firmware && device.firmware !== "7.4" && device.firmware !== ha.localFirmware))
      throw new Error("HA : indiquez le même modèle réel et la même version FortiOS 7.4 précise pour les deux membres.");
    if (ha.heartbeat.length < 1 || ha.heartbeat.length > 2)
      throw new Error("HA : choisissez une ou deux interfaces heartbeat dédiées.");
    distinct(ha.heartbeat, "Interfaces heartbeat");
    for (const name of ha.heartbeat) {
      const port = device.ports.find(item => item.name === name);
      if (!/^port[1-9][0-9]*$/.test(name) || !port || port.mode !== "routed" || port.enabled ||
          port.address || port.ipv6 || port.ipv6Gateway || port.ipv6Advertisement || port.vrf ||
          port.subinterfaces?.length || port.dhcpRelay || port.dhcp || port.gateway || port.zone ||
          port.aclIn || port.natRole || port.portfast || port.nativeVlan !== undefined || port.ospfArea !== undefined)
        throw new Error("HA : choisissez des ports physiques réservés, désactivés et sans adresse ni configuration : " + name);
    }
    const hb = ha.heartbeat.map((name, i) => '"' + name + '" ' + (100 - i * 10)).join(" ");
    artifacts.push({
      filename: device.hostname + "-ha-revue.conf",
      text: [
        "# FortiOS 7.4 - candidat HA actif-passif, laboratoire uniquement.",
        "# Toutes les commandes sont commentées. Aucune activation automatique.",
        "# Modèle déclaré : " + ha.localModel + " / " + ha.peerModel,
        "# Version déclarée : " + ha.localFirmware,
        "# Vérifiez les modèles, les options matérielles, les licences et les liens directs heartbeat.",
        "# Sauvegardez chaque membre. Prévoyez un accès console hors bande.",
        "# Vérifiez les interfaces réservées et retirez leur status down avant la préparation.",
        "# Saisissez un secret HA commun directement sur chaque équipement, hors du Studio.",
        "# Vérifiez les priorités et les risques de synchronisation avant activation manuelle.",
        "# config system ha",
        "#  set group-id " + ha.groupId,
        '#  set group-name "' + ha.groupName + '"',
        "#  set hbdev " + hb,
        "#  set priority " + ha.priority,
        "#  set mode a-p",
        "# end",
        "# Sur le second membre, utilisez une priorité inférieure et les mêmes groupe et heartbeat.",
        "# Vérifiez get system ha status et diagnose sys ha checksum cluster.",
        "# Testez le basculement pendant une fenêtre de maintenance. Restaurez depuis la console si nécessaire.",
        "# https://docs.fortinet.com/document/fortigate/7.4.2/administration-guide/62403",
        "",
      ].join("\n"),
    });
  }
  if (plans.advpn) {
    const plan = plans.advpn;
    address(plan.hub);
    const [network, prefix, extra] = plan.overlay.split("/");
    if (extra !== undefined || !/^\d{1,2}$/.test(prefix ?? "") || Number(prefix) < 8 || Number(prefix) > 30)
      throw new Error("ADVPN : préfixe overlay invalide.");
    address(network);
    validateNetwork(network, Number(prefix));
    if (!plan.spokes.length || plan.spokes.length > 32) throw new Error("ADVPN : indiquez de 1 à 32 agences.");
    plan.spokes.forEach(identifier);
    distinct(plan.spokes, "Agences ADVPN");
    artifacts.push({ filename: device.hostname + "-advpn-guide.txt", text: [
      "ADVPN FortiOS 7.4 - plan de laboratoire",
      "Hub : " + plan.hub, "Overlay : " + plan.overlay, "Agences : " + plan.spokes.join(", "),
      "1. Vérifiez les réseaux LAN, WAN, les routes et l’absence de chevauchement de l’overlay.",
      "2. Choisissez une architecture ADVPN avec BGP et définissez ASN, loopbacks, pairs et politiques.",
      "3. Configurez les tunnels et l’authentification localement. Ne stockez aucun secret dans le projet.",
      "4. Vérifiez les routes et les raccourcis entre agences, puis testez la perte du hub.",
      "5. Sauvegardez avant modification et conservez un accès hors bande.",
      "Aucune configuration ADVPN exécutable n’est produite par ce plan.",
      "https://docs.fortinet.com/document/fortigate/7.4.4/administration-guide/820072/advpn-with-bgp-as-the-routing-protocol", "",
    ].join("\n") });
  }
  if (plans.ztna) {
    const plan = plans.ztna;
    identifier(plan.name);
    address(plan.destination);
    validateHost(plan.destination, 32);
    if (!Number.isInteger(plan.port) || plan.port < 1 || plan.port > 65535 ||
        !plan.allowedGroups.length || plan.allowedGroups.length > 32)
      throw new Error("ZTNA : port ou groupes invalides.");
    plan.allowedGroups.forEach(identifier);
    distinct(plan.allowedGroups, "Groupes ZTNA");
    artifacts.push({ filename: device.hostname + "-ztna-guide.txt", text: [
      "ZTNA FortiOS 7.4 - plan de laboratoire", "Application : " + plan.name,
      "Serveur : " + plan.destination + ":" + plan.port, "Groupes : " + plan.allowedGroups.join(", "),
      "1. Vérifiez la disponibilité du proxy ZTNA, de FortiClient EMS et des licences nécessaires.",
      "2. Préparez le certificat du proxy, la chaîne de confiance et les tags EMS.",
      "3. Créez le proxy et les règles avec les groupes et tags validés par le responsable.",
      "4. Testez un accès autorisé et un accès refusé. Contrôlez les journaux.",
      "5. Sauvegardez avant modification et conservez un accès hors bande.",
      "Aucune configuration ZTNA exécutable n’est produite par ce plan.",
      "https://docs.fortinet.com/document/fortigate/7.4.12/administration-guide/325639/ztna-https-access-proxy-example", "",
    ].join("\n") });
  }
  return artifacts;
}
