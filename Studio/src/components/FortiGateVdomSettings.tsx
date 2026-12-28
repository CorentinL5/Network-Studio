import { useState } from "react";
import { useLanguage } from "../i18n/Language";
import { fortigateInterfaceName, type Device, type FirewallSettings, type FortigateVdom, type FortigateVdomLink } from "../network/model";
import { Section } from "./FortiGateRows";
import { SettingsNumber, SettingsPage, SettingsTabs } from "./SettingsTabs";

const emptyFirewall = (): FirewallSettings => ({ objects: [], policies: [], vips: [], vpn: [], relays: [] });

export function FortiGateVdomSettings({ device, change }: { device: Device; change: (patch: Partial<Device>) => void }) {
  const { language } = useLanguage();
  const tr = (fr: string, en: string) => language === "fr" ? fr : en;
  const [name, setName] = useState("");
  const [selected, setSelected] = useState("root");
  const [error, setError] = useState("");
  const domains = device.vdoms ?? [];
  const links = device.vdomLinks ?? [];
  const domain = domains.find(item => item.name === selected) ?? domains[0];
  const plainFirewall = device.firewall;
  const unsupported = device.fortigateLabPlans || Object.values(device.services ?? {}).some(Boolean) || device.ospf || device.ports.some(port => port.ospfArea !== undefined) || plainFirewall?.vpn.length || plainFirewall?.vips.length || plainFirewall?.sdwan || plainFirewall?.securityProfiles || plainFirewall?.dos;
  if (!domain) return <details className="settings-section"><summary>VDOM · {tr("Pare-feu virtuels", "Virtual firewalls")}</summary>
    <p>{tr("Chaque VDOM possède ses interfaces, routes, règles et pools DHCP. Les liens inter-VDOM sont des interfaces virtuelles. Le mode multi-VDOM exige des droits administrateur et une vérification sur le FortiGate.", "Each VDOM owns its interfaces, routes, policies and DHCP pools. Inter-VDOM links are virtual interfaces. Multi-VDOM mode requires administrative access and verification on the FortiGate.")}</p>
    {unsupported ? <p className="field-help">{tr("Retirez les services de gestion, paramètres réseau avancés et plans de laboratoire existants avant de passer au profil VDOM statique.", "Remove existing management services, advanced network settings and lab plans before switching to the static VDOM profile.")}</p> : <button type="button" className="secondary" onClick={() => change({ vdoms: [{ name: "root", interfaces: device.ports.map(port => port.name), firewall: plainFirewall, routes: device.routes, dhcpPools: device.dhcpPools }], vdomLinks: [], firewall: undefined, routes: undefined, dhcpPools: undefined, services: undefined })}>{tr("Préparer le mode VDOM", "Prepare VDOM mode")}</button>}
  </details>;

  const firewall = domain.firewall ?? emptyFirewall();
  const patchDomain = (patch: Partial<FortigateVdom>) => change({ vdoms: domains.map(item => item.name === domain.name ? { ...item, ...patch } : item) });
  const updateFirewall = <K extends keyof FirewallSettings>(key: K, value: FirewallSettings[K]) => patchDomain({ firewall: { ...firewall, [key]: value } });
  const interfaceNames = [
    ...device.ports.filter(port => domain.interfaces.includes(port.name)).flatMap(port => port.subinterfaces?.length ? port.subinterfaces.map(sub => fortigateInterfaceName(port.name, sub.vlan)) : [port.name]),
    ...links.flatMap(link => [ ...(link.a.vdom === domain.name ? [link.name + "0"] : []), ...(link.b.vdom === domain.name ? [link.name + "1"] : []) ]),
  ];
  const objectNames = ["all", ...firewall.objects.map(object => object.name)];
  function addDomain() {
    const value = name.trim();
    if (domains.length >= 16 || value.toLowerCase() === "global" || !/^[A-Za-z][A-Za-z0-9_-]{0,14}$/.test(value) || domains.some(item => item.name.toLowerCase() === value.toLowerCase())) {
      setError(tr("Nom de VDOM unique, 1 à 15 caractères alphanumériques, tirets ou underscores.", "Use a unique VDOM name, 1–15 alphanumeric characters, hyphens or underscores.")); return;
    }
    change({ vdoms: [...domains, { name: value, interfaces: [], firewall: emptyFirewall() }] });
    setSelected(value); setName(""); setError("");
  }
  const removable = domain.name !== "root" && !domain.interfaces.length && !links.some(link => link.a.vdom === domain.name || link.b.vdom === domain.name) && !domain.routes?.length && !domain.dhcpPools?.length && !firewall.objects.length && !firewall.policies.length && !firewall.relays.length;
  const patchLink = (index: number, patch: Partial<FortigateVdomLink>) => change({ vdomLinks: links.map((link, i) => i === index ? {...link, ...patch} : link) });
  function addLink() {
    let index = 1;
    while (links.some(link => link.name === `IVL${index}`)) index++;
    change({ vdomLinks: [...links, { name: `IVL${index}`, a: { vdom: "root", address: "", prefix: 30 }, b: { vdom: domains.find(item => item.name !== "root")!.name, address: "", prefix: 30 } }] });
  }
  return <section className="vdom-settings">
    <h3>VDOM · {tr("Domaines virtuels", "Virtual domains")}</h3>
    <p className="field-help">{tr("Les interfaces doivent appartenir à un seul domaine. Les VLAN héritent du VDOM de leur port parent. Les modifications de domaine nécessitent une migration et un accès console. Ce profil couvre IPv4 statique, DHCP et filtrage ; VPN, OSPF et fonctions avancées restent à configurer séparément.", "Each interface belongs to one domain. VLANs inherit their parent port VDOM. Moving interfaces requires migration and console access. This profile covers static IPv4, DHCP and filtering; VPN, OSPF and advanced functions require separate configuration.")}</p>
    <label>{tr("Domaine à configurer", "Domain to configure")}<select value={domain.name} onChange={event => setSelected(event.target.value)}>{domains.map(item => <option key={item.name}>{item.name}</option>)}</select></label>
    <SettingsTabs label={tr("Configuration VDOM", "VDOM settings")}>
    <SettingsPage id="domains" title={tr("Domaines", "Domains")}>
    <div className="settings-grid"><label>{tr("Nouveau VDOM", "New VDOM")}<input value={name} onChange={event => setName(event.target.value)} maxLength={15}/></label><button type="button" className="secondary" disabled={!name.trim()} onClick={addDomain}>{tr("Ajouter un VDOM", "Add VDOM")}</button></div>
    {error && <p className="error" role="alert">{error}</p>}
    {removable && <button className="secondary" type="button" onClick={() => {change({vdoms:domains.filter(item => item.name !== domain.name)});setSelected("root");}}>{tr("Retirer ce VDOM vide", "Remove empty VDOM")}</button>}
    {domains.length === 1 && !links.length && <button type="button" className="secondary" onClick={() => change({ vdoms: undefined, vdomLinks: undefined, firewall: domain.firewall, routes: domain.routes, dhcpPools: domain.dhcpPools })}>{tr("Revenir au mode simple", "Return to single VDOM")}</button>}
    </SettingsPage>
    <SettingsPage id="assignments" title={tr("Interfaces", "Interfaces")}>
    <details className="settings-section" open><summary>{tr("Affectation des interfaces", "Interface assignments")}</summary>
      <div className="settings-grid">{device.ports.map(port => <div key={port.name} className="settings-card"><label>{port.name} · VDOM<select value={domains.find(item => item.interfaces.includes(port.name))?.name ?? "root"} onChange={event => change({ vdoms: domains.map(item => ({ ...item, interfaces: [...item.interfaces.filter(value => value !== port.name), ...(item.name === event.target.value ? [port.name] : [])] })) })}>{domains.map(item => <option key={item.name}>{item.name}</option>)}</select></label><label>{tr("Zone de sécurité", "Security zone")}<select value={port.zone??""} onChange={event=>change({ports:device.ports.map(item=>item.name===port.name?{...item,zone:(event.target.value||undefined) as typeof port.zone}:item)})}><option value="">{tr("Non défini", "Undefined")}</option><option value="lan">LAN</option><option value="wan">WAN</option><option value="dmz">DMZ</option><option value="management">{tr("Gestion", "Management")}</option></select></label></div>)}</div>
    </details>
    </SettingsPage>
    <SettingsPage id="links" title={tr("Liens inter-VDOM", "Inter-VDOM links")}>
    <details className="settings-section" open><summary>{tr("Liens inter-VDOM", "Inter-VDOM links")} ({links.length})</summary>
      {links.map((link,index) => <div key={index} className="settings-card"><div className="card-title"><strong>{link.name}0 ↔ {link.name}1</strong><button type="button" className="secondary" onClick={() => change({ vdomLinks: links.filter((_,i) => i !== index) })}>{tr("Retirer", "Remove")}</button></div><label>{tr("Nom du lien", "Link name")}<input value={link.name} maxLength={12} onChange={event => patchLink(index,{name:event.target.value})}/></label><div className="settings-grid">{(["a","b"] as const).map(end => <section key={end}><strong>{link.name}{end === "a" ? "0" : "1"}</strong><label>VDOM<select value={link[end].vdom} onChange={event => patchLink(index,{[end]:{...link[end],vdom:event.target.value}})}>{domains.map(item => <option key={item.name}>{item.name}</option>)}</select></label><label>IPv4<input value={link[end].address} onChange={event => patchLink(index,{[end]:{...link[end],address:event.target.value}})}/></label><label>CIDR<SettingsNumber min={30} max={31} value={link[end].prefix} onChange={event => patchLink(index,{[end]:{...link[end],prefix:Number(event.target.value)}})}/></label></section>)}</div></div>)}
      <button type="button" className="secondary" disabled={domains.length < 2 || links.length >= 16} onClick={addLink}>{tr("Ajouter un lien inter-VDOM", "Add inter-VDOM link")}</button>
    </details>
    </SettingsPage>
    <SettingsPage id="routes" title={tr("Routage", "Routing")}>
    <p className="field-help">{tr("Interfaces", "Interfaces")} · {interfaceNames.join(", ") || "—"}</p>
    <Section title="Routes statiques" items={domain.routes ?? []} change={routes => patchDomain({routes})} create={() => ({network:"0.0.0.0",prefix:0,nextHop:""})} fields={[{key:"network",label:"Réseau destination"},{key:"prefix",label:"Préfixe CIDR",number:true},{key:"nextHop",label:"Prochain saut"}]}/>
    </SettingsPage>
    <SettingsPage id="objects" title={tr("Objets et filtrage", "Objects and filtering")}>
    <Section title="Objets réseau" items={firewall.objects} change={value => updateFirewall("objects",value)} create={() => ({ name:`NET${firewall.objects.length+1}`,address:"",prefix:24 })} fields={[{key:"name",label:"Nom"},{key:"address",label:"Adresse réseau"},{key:"prefix",label:"Préfixe CIDR",number:true}]}/>
    <Section title="Règles de filtrage et NAT" items={firewall.policies} change={value => updateFirewall("policies",value)} create={() => ({name:`Rule${firewall.policies.length+1}`,from:interfaceNames[0]??"",to:interfaceNames[1]??"",source:"all",destination:"all",services:["PING"],action:"accept" as const,nat:false})} fields={[{key:"name",label:"Nom"},{key:"from",label:"Port source",options:interfaceNames},{key:"to",label:"Port destination",options:interfaceNames},{key:"source",label:"Objet source ou all",options:objectNames},{key:"destination",label:"Objet ou VIP destination",options:objectNames},{key:"services",label:"Services séparés par des virgules (HTTPS, DNS, HTTP, SSH, PING, NTP, SMTP, RDP, ALL)",list:true},{key:"action",label:"Action",options:["accept","deny"]},{key:"nat",label:"NAT source",check:true}]}/>
    </SettingsPage>
    <SettingsPage id="dhcp" title="DHCP">
    <Section title="DHCP" items={domain.dhcpPools ?? []} change={dhcpPools => patchDomain({dhcpPools})} create={() => ({name:`POOL${(domain.dhcpPools?.length??0)+1}`,address:"",prefix:24,gateway:"",first:"",last:"",dns:""})} fields={[{key:"name",label:"Nom"},{key:"address",label:"Adresse réseau"},{key:"prefix",label:"Préfixe CIDR",number:true},{key:"gateway",label:"Passerelle"},{key:"first",label:"Première adresse"},{key:"last",label:"Dernière adresse"},{key:"dns",label:"DNS"}]}/>
    <Section title="Relais DHCP" items={firewall.relays} change={value => updateFirewall("relays",value)} create={() => ({interface:interfaceNames[0]??"",server:""})} fields={[{key:"interface",label:"Interface",options:interfaceNames},{key:"server",label:"Adresse du serveur DHCP"}]}/>
    </SettingsPage>
    </SettingsTabs>
  </section>;
}
