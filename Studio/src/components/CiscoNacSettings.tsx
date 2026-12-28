import { useLanguage } from "../i18n/Language";
import type { CiscoTelemetry, Device } from "../network/model";

export function CiscoNacSettings({ device, update }: { device: Device; update: (patch: Partial<CiscoTelemetry>) => void }) {
  const { language } = useLanguage();
  const t = (fr: string, en: string) => language === "en" ? en : fr;
  const nac = device.ciscoTelemetry?.nac;
  const ports = device.ports.filter(port => port.enabled && port.mode === "access" &&
    port.zone !== "management" && /^GigabitEthernet\d+(?:\/\d+){1,2}$/.test(port.name) &&
    !device.bundles?.some(bundle => bundle.ports.includes(port.name)) &&
    device.ciscoTelemetry?.span?.destination !== port.name);
  return <details>
    <summary>802.1X · NAC</summary>
    <label className="check"><input type="checkbox" checked={!!nac} onChange={event => update({
      nac: event.target.checked ? { server: "", ports: [], authorizedVlan: device.vlans[0]?.id ?? 0,
        quarantineVlan: device.vlans[1]?.id ?? 0 } : undefined,
    })}/>{t("Préparer le guide manuel NAC", "Prepare manual NAC guide")}</label>
    {nac && <>
      <label>{t("IPv4 du serveur RADIUS", "RADIUS server IPv4")}
        <input value={nac.server} onChange={event => update({ nac: { ...nac, server: event.target.value } })}/>
      </label>
      {(["authorizedVlan", "quarantineVlan"] as const).map(field => <label key={field}>
        {field === "authorizedVlan" ? t("VLAN autorisé", "Authorized VLAN") : t("VLAN de quarantaine", "Quarantine VLAN")}
        <select value={nac[field]} onChange={event => update({ nac: { ...nac, [field]: Number(event.target.value) } })}>
          <option value={0}>{t("Choisir un VLAN", "Select a VLAN")}</option>
          {device.vlans.map(vlan => <option key={vlan.id} value={vlan.id}>{vlan.id} · {vlan.name}</option>)}
        </select>
      </label>)}
      <p>{t("Ports d’accès dédiés", "Dedicated access ports")}</p>
      {ports.map(port => <label className="check" key={port.name}>
        <input type="checkbox" checked={nac.ports.includes(port.name)} onChange={event => update({
          nac: { ...nac, ports: event.target.checked ? [...nac.ports, port.name] : nac.ports.filter(p => p !== port.name) },
        })}/>{port.name}
      </label>)}
      <p className="field-help">{t("Le guide exige une revue manuelle. Configurez les rôles et les restrictions sur RADIUS et le réseau de quarantaine.", "Review the guide manually. Configure roles on RADIUS and restrictions on the quarantine network.")}</p>
    </>}
  </details>;
}
