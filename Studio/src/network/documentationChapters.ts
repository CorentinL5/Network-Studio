export const documentationChapters = [
  { id: "start", fr: "Prise en main", en: "Getting started", topics: ["getting-started", "configuration-workflow"] },
  { id: "addressing", fr: "Adressage IP", en: "IP addressing", topics: ["ipv4", "vlsm", "ipv6"] },
  { id: "switching", fr: "Commutation et VLAN", en: "Switching and VLANs", topics: ["vlans", "redundancy"] },
  { id: "routing", fr: "Routage et multisite", en: "Routing and multisite", topics: ["static-routing", "ospf", "bgp", "vpn-wan"] },
  { id: "security", fr: "Pare-feu et sécurité", en: "Firewalls and security", topics: ["firewall-dmz", "nat", "vdom", "vulnerabilities"] },
  { id: "access", fr: "Wi-Fi et contrôle d’accès", en: "Wi-Fi and access control", topics: ["wifi", "network-access-control", "radius"] },
  { id: "services", fr: "Services et serveurs", en: "Services and servers", topics: ["dhcp", "dns", "active-directory"] },
  { id: "monitoring", fr: "Supervision et performances", en: "Monitoring and performance", topics: ["snmp", "ntp-syslog", "netflow", "qos"] },
  { id: "equipment", fr: "Matériel et interfaces", en: "Hardware and interfaces", topics: ["hardware"] },
] as const satisfies readonly { id: string; fr: string; en: string; topics: readonly string[] }[];

export function chapterForTopic(topic: string) {
  return documentationChapters.find(chapter => chapter.topics.some(id => id === topic)) ?? documentationChapters[0];
}

export function validDocumentationTopic(topic: string | undefined) {
  return topic && documentationChapters.some(chapter => chapter.topics.some(id => id === topic)) ? topic : "getting-started";
}
