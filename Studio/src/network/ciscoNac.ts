import { ipv4ToNumber, type Device } from "./model.ts";

/** Separate review-only candidate. Never append commands to a deployment script. */
export function ciscoNacGuide(device: Device): string | undefined {
  const nac = device.ciscoTelemetry?.nac;
  if (!nac) return undefined;
  if (device.vendor !== "cisco" || device.kind !== "switch" || device.model !== "Catalyst C9200L-24T-4G")
    throw new Error("802.1X filaire requiert le profil Catalyst C9200L-24T-4G.");
  ipv4ToNumber(nac.server);
  if (nac.server.split(".").some(part => String(Number(part)) !== part))
    throw new Error("IPv4 RADIUS non canonique.");
  const vlanExists = (id: number) => Number.isInteger(id) && id >= 1 && id <= 4094 && device.vlans.some(v => v.id === id);
  if (!vlanExists(nac.authorizedVlan) || !vlanExists(nac.quarantineVlan) || nac.authorizedVlan === nac.quarantineVlan)
    throw new Error("Choisissez deux VLAN existants et distincts pour le NAC.");
  if (!nac.ports.length || nac.ports.length > 256 || new Set(nac.ports).size !== nac.ports.length)
    throw new Error("Sélectionnez des ports d’accès NAC distincts.");
  for (const name of nac.ports) {
    const port = device.ports.find(p => p.name === name);
    if (!port || !port.enabled || port.mode !== "access" ||
        !/^GigabitEthernet\d+(?:\/\d+){1,2}$/.test(name) ||
        port.zone === "management" || device.bundles?.some(bundle => bundle.ports.includes(name)) ||
        device.ciscoTelemetry?.span?.destination === name)
      throw new Error("Le NAC requiert des ports d’accès actifs dédiés, hors gestion et agrégations.");
  }
  return [
    "802.1X filaire — candidat manuel IOS XE 17.x. Ne collez pas ce bloc en production sans revue. Les commandes AAA globales peuvent affecter les sessions existantes. Conservez un accès console et un compte local de secours testés.",
    "Préparez le serveur RADIUS et la connectivité avant le port pilote. Remplacez <SECRET_LOCAL> par un secret partagé fort sur le terminal sécurisé. Ne stockez pas ce secret dans le projet.",
    "Sur RADIUS, autorisez le rôle explicite utilisateur conforme avec Tunnel-Type = VLAN (13), Tunnel-Medium-Type = IEEE-802 (6), Tunnel-Private-Group-ID = " + nac.authorizedVlan + ". Pour le rôle explicite quarantaine, renvoyez Access-Accept avec les mêmes attributs et Tunnel-Private-Group-ID = " + nac.quarantineVlan + ". Refusez les autres identités. N’accordez pas de VLAN par défaut aux identités inconnues.",
    "Le VLAN de quarantaine doit avoir des ACL ou un pare-feu qui ne permettent que les services de remédiation. Vérifiez DHCP, DNS, la politique RADIUS et l’absence de mécanisme de contournement ou de repli ouvert. Vérifiez les prérequis SISF et les politiques AAA existantes.",
    "Début du candidat à adapter :",
    "configure terminal", "aaa new-model", "radius server NS_NAC_RADIUS",
    " address ipv4 " + nac.server + " auth-port 1812 acct-port 1813", " key <SECRET_LOCAL>", " exit",
    "aaa group server radius NS_NAC_GROUP", " server name NS_NAC_RADIUS", " exit",
    "aaa authentication dot1x default group NS_NAC_GROUP",
    "aaa authorization network default group NS_NAC_GROUP", "dot1x system-auth-control",
    ...nac.ports.flatMap(name => ["interface " + name, " switchport mode access",
      " switchport access vlan " + nac.quarantineVlan, " authentication port-control auto",
      " dot1x pae authenticator", " exit"]),
    "end", "Fin du candidat.",
    "Testez un seul port pilote avant extension. Vérifiez show dot1x all et show authentication sessions interface <PORT>. Testez le rôle autorisé, le rôle quarantaine, un refus et une panne RADIUS. Vérifiez que les accès refusés restent bloqués. En cas d’échec, restaurez la configuration précédente depuis la console.",
    "Référence : https://www.cisco.com/c/en/us/td/docs/switches/lan/catalyst9200/software/release/17-18/configuration_guide/sec/b_1718_sec_9200_cg/configuring_ieee_802_1x_port_based_authentication.html",
  ].join("\n");
}
