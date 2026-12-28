import { ipv4ToNumber, type Device } from "./model.ts";

/** Candidate configurations for the explicitly identified IOS XE platforms. */
export function ciscoTelemetryLines(device: Device): { lines: string[]; guidance: string[] } {
  const settings = device.ciscoTelemetry;
  const lines: string[] = [];
  const guidance: string[] = [];
  if (!settings) return { lines, guidance };
  if (device.vendor !== "cisco" || device.kind === "pc")
    throw new Error("La télémétrie Cisco requiert un équipement Cisco IOS XE.");
  if (settings.aaa) {
    const server = settings.aaa.server;
    ipv4ToNumber(server);
    if (server.split(".").some(part => String(Number(part)) !== part)) throw new Error("IPv4 RADIUS non canonique.");
    guidance.push([
      "AAA RADIUS — configuration séparée à valider avec un accès console et un compte local de secours testé. Vérifiez la route vers le serveur, configurez le client NAS FreeRADIUS et son secret local. Le script principal ne modifie pas les accès administratifs.",
      "Avant activation, sauvegardez la configuration et vérifiez les listes AAA existantes. Candidat IOS XE 17.x :",
      "```text", "aaa new-model", "radius server NS_RADIUS", ` address ipv4 ${server} auth-port 1812 acct-port 1813`, " key <SECRET_LOCAL>", " exit", "aaa group server radius NS_RADIUS_GROUP", " server name NS_RADIUS", " exit", "aaa authentication login NS_RADIUS_LOGIN group NS_RADIUS_GROUP local", "```",
      "Vérifiez la syntaxe, les journaux RADIUS et la disponibilité du compte local. Associez la liste nommée NS_RADIUS_LOGIN à une ligne VTY de test depuis la console, puis testez une nouvelle connexion SSH acceptée, une identité refusée et la panne du serveur. Le repli local se produit si le serveur est indisponible, pas en cas de refus. Rétablissez la méthode précédente depuis la console en cas d'échec.",
      "Référence : https://www.cisco.com/c/en/us/td/docs/routers/ios/config/17-x/sec-vpn/b-security-vpn/m_sec-cfg-radius.html",
    ].join("\n"));
  }
  function activePort(name: string) {
    const port = device.ports.find(item => item.name === name && item.enabled);
    if (!port || !/^(?:GigabitEthernet|TenGigabitEthernet)\d+(?:\/\d+){1,2}$/.test(name))
      throw new Error("Sélectionnez une interface physique Cisco active.");
    return port;
  }
  if (settings.span || settings.policing) {
    if (device.kind !== "switch" || device.model !== "Catalyst C9200L-24T-4G")
      throw new Error("SPAN local et policing requièrent le profil Catalyst C9200L-24T-4G.");
  }
  if (settings.span) {
    const { source, destination, direction } = settings.span;
    activePort(source);
    activePort(destination);
    if (source === destination || !["both", "rx", "tx"].includes(direction))
      throw new Error("Source, destination ou direction SPAN invalide.");
    if (device.bundles?.some(bundle => bundle.ports.includes(destination)) ||
        settings.policing?.interface === destination)
      throw new Error("Le port de destination SPAN doit être réservé à la capture.");
    lines.push(`monitor session 1 source interface ${source} ${direction}`,
      `monitor session 1 destination interface ${destination}`);
    guidance.push("SPAN local : réservez le port de destination à la capture Wireshark. Vérifiez show monitor session 1 et la capacité du port de capture. Vérifiez les sessions existantes avant d’appliquer.");
  }
  if (settings.policing) {
    const { interface: name, rateBps, burstBytes } = settings.policing;
    activePort(name);
    if (!Number.isInteger(rateBps) || rateBps < 8000 || rateBps > 1000000000 ||
        !Number.isInteger(burstBytes) || burstBytes < 1000 || burstBytes > 512000000)
      throw new Error("Policing invalide. Vérifiez le débit en bit/s et la rafale en octets.");
    lines.push("policy-map NS_INGRESS_POLICE", " class class-default",
      `  police ${rateBps} burst ${burstBytes} conform-action transmit exceed-action drop`,
      "  exit", " exit", `interface ${name}`, " service-policy input NS_INGRESS_POLICE", " exit");
    guidance.push("QoS : le policing entrant limite tout le trafic du port et rejette les paquets excédentaires. Vérifiez les politiques existantes et show policy-map interface avant et après intervention.");
  }
  if (settings.netflow) {
    if (device.kind !== "router" || device.model !== "ISR 4331")
      throw new Error("Flexible NetFlow requiert le profil ISR 4331.");
    const { interface: name, exporter, collector, udpPort } = settings.netflow;
    const port = activePort(name);
    if (port.mode !== "routed" || !port.address || port.vrf || port.subinterfaces?.length)
      throw new Error("NetFlow requiert une interface routée IPv4 globale.");
    if (!/^[A-Za-z][A-Za-z0-9_]{0,31}$/.test(exporter) ||
        !Number.isInteger(udpPort) || udpPort < 1 || udpPort > 65535)
      throw new Error("Nom d’export ou port UDP NetFlow invalide.");
    ipv4ToNumber(collector);
    lines.push(`flow record ${exporter}_RECORD`, " match ipv4 source address",
      " match ipv4 destination address", " match ipv4 protocol", " match transport source-port",
      " match transport destination-port", " collect counter bytes long",
      " collect counter packets long", " exit", `flow exporter ${exporter}`,
      ` destination ${collector}`, ` transport udp ${udpPort}`, " exit",
      `flow monitor ${exporter}_MONITOR`, ` record ${exporter}_RECORD`,
      ` exporter ${exporter}`, " exit", `interface ${name}`,
      ` ip flow monitor ${exporter}_MONITOR input`, " exit");
    guidance.push("Flexible NetFlow : vérifiez la licence, la route vers le collecteur et les capacités de la version IOS XE. Contrôlez show flow monitor, show flow exporter et la réception UDP sur le collecteur.");
  }
  return { lines, guidance };
}
