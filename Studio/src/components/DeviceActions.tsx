import { useState } from "react";
import { ChevronRight } from "lucide-react";
import type { Device } from "../network/model";
import { canBulkEditPorts } from "../network/bulkPorts";
import type { DeviceSection } from "./DeviceSettings";

export type DeviceAction = {
  section: Exclude<DeviceSection,"all">;
  page?: string;
  fr: string;
  en: string;
  group: "network" | "security" | "services" | "hardware";
};

function deviceActions(device: Device): DeviceAction[] {
  const actions: DeviceAction[] = [];
  const add = (group: DeviceAction["group"], section: DeviceAction["section"], page: string|undefined, fr: string, en: string) => actions.push({group,section,page,fr,en});
  const switchport = (device.kind === "switch" || device.kind === "ap") && device.vendor !== "generic-unmanaged";
  const cisco = device.vendor === "cisco" && device.kind !== "pc";
  const forti = device.vendor === "fortinet", vdom = forti && Boolean(device.vdoms?.length);
  const router = device.kind === "router" && (cisco || device.vendor === "mikrotik");
  const server = device.kind === "server" || device.kind === "nas";
  if(device.vendor!=="generic-unmanaged") add("network","interfaces","ports","Interfaces et adresses","Interfaces and addresses");
  if(switchport) add("network","interfaces","vlans","VLAN","VLANs");
  if(device.kind==="ap") add("network","interfaces","wifi","Wi-Fi et SSID","Wi-Fi and SSIDs");
  if(cisco && switchport) {
    add("network","advanced","stp","Spanning Tree","Spanning Tree");
    add("network","advanced","etherchannel","EtherChannel / LACP","EtherChannel / LACP");
  }
  if(router || forti&&!vdom) add("network","services","routes","Routes statiques","Static routes");
  if(cisco && device.kind==="router" || forti&&!vdom) add("network","services","ospf","OSPF","OSPF");
  if(cisco && device.kind==="router") add("network","monitoring","routing","BGP et VRRP","BGP and VRRP");
  if(vdom) {
    add("network","firewall","domains","Domaines VDOM","VDOM domains");
    add("network","firewall","assignments","Affecter les interfaces","Assign interfaces");
    add("network","firewall","links","Liens inter-VDOM","Inter-VDOM links");
    add("network","firewall","routes","Routes VDOM","VDOM routes");
    add("security","firewall","objects","Objets, filtrage et NAT","Objects, filtering and NAT");
    add("services","firewall","dhcp","DHCP / relais VDOM","VDOM DHCP / relay");
  }
  if(router || forti&&!vdom || server) add("services","services","dhcp","Pools DHCP","DHCP pools");
  if(cisco && device.kind==="router") add("security","services","security","ACL et NAT","ACL and NAT");
  if(forti&&!vdom) {
    add("network","firewall","interfaces","Zones et interfaces","Zones and interfaces");
    add("security","firewall","policies","Filtrage et NAT","Filtering and NAT");
    add("security","firewall","objects","Objets réseau","Network objects");
    add("security","firewall","publication","VIP et relais DHCP","VIP and DHCP relay");
    add("security","firewall","vpn","VPN et SD-WAN","VPN and SD-WAN");
    add("security","firewall","domains","VDOM et haute disponibilité","VDOM and high availability");
    add("services","firewall","management","Services de gestion","Management services");
  }
  if(server) {
    add("services","server","address","DHCP et DNS","DHCP and DNS");
    add("services","server","identity","Annuaire et RADIUS","Directory and RADIUS");
    add("services","server","monitor","NTP, SNMP et journaux","NTP, SNMP and logs");
    add("hardware","server","system","Rôle et système","Role and operating system");
  }
  if(cisco) {
    add("services","monitoring","ntp","NTP","NTP");
    add("services","monitoring","syslog","Syslog","Syslog");
    add("services","monitoring","snmp","SNMP","SNMP");
    if(device.model==="Catalyst C9200L-24T-4G" || device.model==="ISR 4331") {
      add("security","telemetry","aaa","AAA / RADIUS","AAA / RADIUS");
      if(device.kind==="switch") add("security","telemetry","qos","NAC, SPAN et QoS","NAC, SPAN and QoS");
      else add("services","telemetry","flow","NetFlow","NetFlow");
    }
  }
  add("hardware","general","hardware","Matériel et nombre de ports","Hardware and port count");
  add("hardware","general",undefined,"Nom, site et firmware","Name, site and firmware");
  return actions;
}

export function DeviceActions({device, language, open, bulk}: { device:Device; language:"fr"|"en"; open:(action:DeviceAction)=>void; bulk:()=>void }) {
  const actions = deviceActions(device);
  const groups = [...new Set(actions.map(action=>action.group))];
  const [selectedGroup,setSelectedGroup] = useState<DeviceAction["group"]>(groups[0]);
  const group = groups.includes(selectedGroup) ? selectedGroup : groups[0];
  const labels = {network:{fr:"Réseau",en:"Network"},security:{fr:"Sécurité",en:"Security"},services:{fr:"Services",en:"Services"},hardware:{fr:"Matériel",en:"Hardware"}};
  return <section className="device-shortcuts">
    <header>{language==="fr" ? "Configuration directe" : "Quick settings"}</header>
    {canBulkEditPorts(device)&&<button className="device-shortcut-bulk" onClick={bulk}>{language==="fr" ? "Modifier plusieurs ports" : "Edit multiple ports"}<ChevronRight size={14}/></button>}
    {groups.length>1&&<nav aria-label={language==="fr" ? "Catégories de réglages" : "Settings categories"}>{groups.map(id=><button key={id} aria-pressed={group===id} onClick={()=>setSelectedGroup(id)}>{labels[id][language]}</button>)}</nav>}
    <div className="device-shortcut-list">{actions.filter(action=>action.group===group).map(action=><button key={`${action.section}-${action.page}-${action.en}`} onClick={()=>open(action)}>{action[language]}<ChevronRight size={14}/></button>)}</div>
  </section>;
}
