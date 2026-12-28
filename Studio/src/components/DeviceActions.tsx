import { useState } from "react";
import { ChevronRight, Search } from "lucide-react";
import type { Device } from "../network/model";
import { canBulkEditPorts } from "../network/bulkPorts";
import { deviceActions, deviceActionGroups, filterDeviceActions, type DeviceAction } from "./deviceActionCatalog";
export type { DeviceAction } from "./deviceActionCatalog";

export function DeviceActions({device, language, open, bulk}: { device:Device; language:"fr"|"en"; open:(action:DeviceAction)=>void; bulk:()=>void }) {
  const [query,setQuery]=useState("");
  const actions=filterDeviceActions(deviceActions(device),query);
  const groups=[...new Set(actions.map(action=>action.group))];
  const bulkLabel=language==="fr"?"Modifier plusieurs ports":"Edit multiple ports";
  const showBulk=canBulkEditPorts(device)&&(!query.trim()||/port|bulk|group|multiple|vlan/i.test(query));
  return <section className="device-feature-directory">
    <div className="feature-search"><Search size={16}/><input aria-label={language==="fr"?"Rechercher un réglage":"Find a setting"} placeholder={language==="fr"?"VLAN, OSPF, DHCP, VPN…":"VLAN, OSPF, DHCP, VPN…"} value={query} onChange={event=>setQuery(event.target.value)} onKeyDown={event=>{if(event.key==="Enter"&&actions.length===1){event.preventDefault();open(actions[0]);}}}/></div>
    <div className="feature-groups">
    {showBulk&&<section className="feature-group"><h4>{language==="fr"?"Ports":"Ports"}</h4><button type="button" onClick={bulk}>{bulkLabel}<ChevronRight size={14}/></button></section>}
    {groups.map(group=><section className="feature-group" key={group}><h4>{deviceActionGroups[group][language]}</h4>{actions.filter(action=>action.group===group).map(action=><button type="button" key={`${action.section}-${action.page}-${action.en}`} onClick={()=>open(action)}>{action[language]}<ChevronRight size={14}/></button>)}</section>)}
    </div>
    {!groups.length&&!showBulk&&<p className="muted">{language==="fr"?"Aucun réglage trouvé.":"No settings found."}</p>}
  </section>;
}
