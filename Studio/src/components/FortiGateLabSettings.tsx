import { SettingsNumber } from "./SettingsTabs";
import { useLanguage } from "../i18n/Language";
import type { Device, FortigateLabPlans } from "../network/model";

export function FortiGateLabSettings({ device, change }: {
  device: Device;
  change: (patch: Partial<Device>) => void;
}) {
  const { language } = useLanguage();
  const tr = (fr: string, en: string) => language === "fr" ? fr : en;
  const plans = device.fortigateLabPlans ?? {};
  const update = (patch: Partial<FortigateLabPlans>) => {
    const next = { ...plans, ...patch };
    change({ fortigateLabPlans: next.ha || next.advpn || next.ztna ? next : undefined });
  };
  const ha = plans.ha, advpn = plans.advpn, ztna = plans.ztna;
  const list = (value: string) => value.split(",").map(item => item.trim());
  return <details className="settings-section">
    <summary>{tr("Laboratoire · HA, ADVPN et ZTNA", "Lab · HA, ADVPN and ZTNA")}</summary>
    <p>{tr("Les plans produisent des documents séparés. Aucune activation automatique et aucun secret enregistré.", "Plans produce separate review documents. No automatic activation or stored secrets.")}</p>
    <label className="check"><input type="checkbox" checked={!!ha} onChange={event => update({
      ha: event.target.checked ? { mode: "active-passive", groupId: 1, groupName: "FG_CLUSTER", priority: 128,
        heartbeat: [], localModel: "", peerModel: "", localFirmware: "", peerFirmware: "" } : undefined,
    })}/>{tr("Préparer HA actif-passif", "Prepare active-passive HA")}</label>
    {ha && <>
      <p>{tr("Déclarez les modèles et versions réels des deux membres. Réservez des ports physiques libres et désactivés dans le projet.", "Enter the actual models and versions of both members. Reserve unused, disabled physical ports in the project.")}</p>
      {(["localModel", "peerModel", "localFirmware", "peerFirmware", "groupName"] as const).map((key, index) =>
        <label key={key}>{[
          tr("Modèle local", "Local model"), tr("Modèle du pair", "Peer model"),
          tr("FortiOS local (7.4.x)", "Local FortiOS (7.4.x)"), tr("FortiOS du pair (7.4.x)", "Peer FortiOS (7.4.x)"),
          tr("Nom du groupe", "Group name"),
        ][index]}<input value={ha[key]} onChange={event => update({ ha: { ...ha, [key]: event.target.value } })}/></label>)}
      <label>{tr("Identifiant du groupe", "Group ID")}<SettingsNumber min={0} max={1023} value={ha.groupId} onChange={event => update({ ha: { ...ha, groupId: Number(event.target.value) } })}/></label>
      <label>{tr("Priorité locale", "Local priority")}<SettingsNumber min={2} max={255} value={ha.priority} onChange={event => update({ ha: { ...ha, priority: Number(event.target.value) } })}/></label>
      <fieldset><legend>{tr("Ports heartbeat dédiés (1 ou 2)", "Dedicated heartbeat ports (1 or 2)")}</legend>
        {device.ports.filter(port => !port.enabled && !port.address && !port.subinterfaces?.length).map(port =>
          <label className="check" key={port.name}><input type="checkbox" checked={ha.heartbeat.includes(port.name)}
            onChange={event => update({ ha: { ...ha, heartbeat: event.target.checked ? [...ha.heartbeat, port.name] : ha.heartbeat.filter(name => name !== port.name) } })}/>{port.name}</label>)}
      </fieldset>
    </>}
    <label className="check"><input type="checkbox" checked={!!advpn} onChange={event => update({
      advpn: event.target.checked ? { hub: "", overlay: "", spokes: [] } : undefined,
    })}/>{tr("Préparer le guide ADVPN", "Prepare ADVPN guide")}</label>
    {advpn && <>
      <label>{tr("Adresse IPv4 du hub", "Hub IPv4 address")}<input value={advpn.hub} onChange={event => update({ advpn: { ...advpn, hub: event.target.value } })}/></label>
      <label>{tr("Réseau overlay CIDR", "Overlay network CIDR")}<input value={advpn.overlay} placeholder="10.200.0.0/24" onChange={event => update({ advpn: { ...advpn, overlay: event.target.value } })}/></label>
      <label>{tr("Agences séparées par une virgule", "Branches separated by commas")}<input value={advpn.spokes.join(",")} onChange={event => update({ advpn: { ...advpn, spokes: list(event.target.value) } })}/></label>
    </>}
    <label className="check"><input type="checkbox" checked={!!ztna} onChange={event => update({
      ztna: event.target.checked ? { name: "", destination: "", port: 443, allowedGroups: [] } : undefined,
    })}/>{tr("Préparer le guide ZTNA", "Prepare ZTNA guide")}</label>
    {ztna && <>
      <label>{tr("Nom de l’application", "Application name")}<input value={ztna.name} onChange={event => update({ ztna: { ...ztna, name: event.target.value } })}/></label>
      <label>{tr("IPv4 du serveur", "Server IPv4")}<input value={ztna.destination} onChange={event => update({ ztna: { ...ztna, destination: event.target.value } })}/></label>
      <label>{tr("Port du service", "Service port")}<SettingsNumber min={1} max={65535} value={ztna.port} onChange={event => update({ ztna: { ...ztna, port: Number(event.target.value) } })}/></label>
      <label>{tr("Groupes autorisés séparés par une virgule", "Allowed groups separated by commas")}<input value={ztna.allowedGroups.join(",")} onChange={event => update({ ztna: { ...ztna, allowedGroups: list(event.target.value) } })}/></label>
    </>}
  </details>;
}
