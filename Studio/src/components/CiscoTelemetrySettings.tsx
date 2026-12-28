import { SettingsPage, SettingsTabs } from "./SettingsTabs";
import { useLanguage } from "../i18n/Language";
import type { CiscoTelemetry, Device } from "../network/model";
import { CiscoNacSettings } from "./CiscoNacSettings";

export function CiscoTelemetrySettings({ device, change }: {
  device: Device;
  change: (patch: Partial<Device>) => void;
}) {
  const { language } = useLanguage();
  const label = (fr: string, en: string) => language === "en" ? en : fr;
  const settings = device.ciscoTelemetry ?? {};
  const spanAndQos = device.kind === "switch" && device.model === "Catalyst C9200L-24T-4G";
  const netflow = device.kind === "router" && device.model === "ISR 4331";
  if (!spanAndQos && !netflow) return null;
  const update = (patch: Partial<CiscoTelemetry>) => change({ ciscoTelemetry: { ...settings, ...patch } });
  const ports = device.ports.filter(port => port.enabled);
  const first = ports[0]?.name ?? "";
  const portField = (title: string, value: string, onChange: (value: string) => void) =>
    <label>{title}<select value={value} onChange={event => onChange(event.target.value)}>
      <option value="">{label("Choisir un port actif", "Select an active port")}</option>
      {ports.map(port => <option key={port.name} value={port.name}>{port.name}</option>)}
    </select></label>;
  return <section>
    <h3>{label("Observation et contrôle du trafic", "Traffic monitoring and control")}</h3>
    <SettingsTabs label={label("Configuration", "Configuration")}>
      <SettingsPage id="aaa" title={language === "fr" ? "AAA / RADIUS" : "AAA / RADIUS"}>
    <details open>
      <summary>AAA / RADIUS</summary>
      <label className="check"><input type="checkbox" checked={!!settings.aaa} onChange={event => update({ aaa: event.target.checked ? { server: "" } : undefined })}/>{label("Préparer l’authentification administrative RADIUS", "Prepare RADIUS administrative authentication")}</label>
      {settings.aaa && <><label>{label("IPv4 du serveur RADIUS", "RADIUS server IPv4")}<input value={settings.aaa.server} onChange={event => update({ aaa: { server: event.target.value } })}/></label><p className="field-help">{label("Le guide fournit les commandes et la recette. Conservez un accès console et un compte local testés.", "The guide provides commands and acceptance tests. Keep tested console access and a local account.")}</p></>}
    </details>
      </SettingsPage>
      <SettingsPage id="qos" title={language === "fr" ? "NAC, SPAN et QoS" : "NAC, SPAN and QoS"}>
    {spanAndQos && <>
      <CiscoNacSettings device={device} update={update}/>
      <details open>
        <summary>SPAN</summary>
        <label className="check"><input type="checkbox" checked={!!settings.span}
          onChange={event => update({ span: event.target.checked
            ? { source: first, destination: ports[1]?.name ?? "", direction: "both" } : undefined })}/>
          {label("Activer la copie de trafic", "Enable traffic mirroring")}</label>
        {settings.span && <>
          {portField(label("Port source", "Source port"), settings.span.source,
            source => update({ span: { ...settings.span!, source } }))}
          {portField(label("Port de capture", "Capture port"), settings.span.destination,
            destination => update({ span: { ...settings.span!, destination } }))}
          <label>{label("Direction", "Direction")}<select value={settings.span.direction}
            onChange={event => update({ span: { ...settings.span!, direction: event.target.value as "both" | "rx" | "tx" } })}>
            <option value="both">{label("Entrée et sortie", "Input and output")}</option>
            <option value="rx">{label("Entrée", "Input")}</option>
            <option value="tx">{label("Sortie", "Output")}</option>
          </select></label>
          <p className="field-help">{label("Réservez le port de capture à Wireshark.", "Reserve the capture port for Wireshark.")}</p>
        </>}
      </details>
      <details open>
        <summary>QoS - {label("Classes DSCP", "DSCP classes")}</summary>
        <label className="check"><input type="checkbox" checked={!!settings.classQos}
          onChange={event => update({ classQos: event.target.checked
            ? { interface: first, classes: [{ dscp: "ef", rateBps: 10000000 }] } : undefined })}/>
          {label("Limiter par classe", "Police by class")}</label>
        {settings.classQos && <>
          {portField(label("Port entrant", "Ingress port"), settings.classQos.interface,
            name => update({ classQos: { ...settings.classQos!, interface: name } }))}
          {(["ef", "af31", "af21"] as const).map(dscp => {
            const qos = settings.classQos!;
            const entry = qos.classes.find(item => item.dscp === dscp);
            return <div key={dscp}>
              <label className="check"><input type="checkbox" checked={!!entry}
                onChange={event => update({ classQos: { ...qos, classes: event.target.checked
                  ? [...qos.classes, { dscp, rateBps: 10000000 }]
                  : qos.classes.filter(item => item.dscp !== dscp) } })}/>{dscp.toUpperCase()}</label>
              {entry && <label>{label("Debit maximal (bit/s)", "Maximum rate (bit/s)")}
                <input type="number" min={8000} max={1000000000} value={entry.rateBps}
                  onChange={event => update({ classQos: { ...qos, classes: qos.classes.map(item =>
                    item.dscp === dscp ? { ...item, rateBps: Number(event.target.value) } : item) } })}/></label>}
            </div>;
          })}
          <p className="field-help">{label("Selectionnez au moins une classe. Les paquets excedentaires sont rejetes.", "Select at least one class. Excess packets are dropped.")}</p>
        </>}
      </details>
      <details open>
        <summary>QoS · {label("Limitation entrante", "Ingress policing")}</summary>
        <label className="check"><input type="checkbox" checked={!!settings.policing}
          onChange={event => update({ policing: event.target.checked
            ? { interface: first, rateBps: 10000000, burstBytes: 100000 } : undefined })}/>
          {label("Activer le policing", "Enable policing")}</label>
        {settings.policing && <>
          {portField(label("Port limité", "Policed port"), settings.policing.interface,
            name => update({ policing: { ...settings.policing!, interface: name } }))}
          <label>{label("Débit maximal (bit/s)", "Maximum rate (bit/s)")}<input type="number" min={8000} max={1000000000}
            value={settings.policing.rateBps} onChange={event => update({ policing: { ...settings.policing!, rateBps: Number(event.target.value) } })}/></label>
          <label>{label("Rafale (octets)", "Burst (bytes)")}<input type="number" min={1000} max={512000000}
            value={settings.policing.burstBytes} onChange={event => update({ policing: { ...settings.policing!, burstBytes: Number(event.target.value) } })}/></label>
          <p className="field-help">{label("Les paquets dépassant la limite sont rejetés.", "Packets exceeding the limit are dropped.")}</p>
        </>}
      </details>
    </>}
      </SettingsPage>
      <SettingsPage id="flow" title={language === "fr" ? "NetFlow" : "NetFlow"}>
    {netflow && <details open>
      <summary>Flexible NetFlow</summary>
      <label className="check"><input type="checkbox" checked={!!settings.netflow}
        onChange={event => update({ netflow: event.target.checked
          ? { interface: first, exporter: "NS_FLOW", collector: "", udpPort: 2055 } : undefined })}/>
        {label("Activer l’export entrant", "Enable ingress export")}</label>
      {settings.netflow && <>
        {portField(label("Interface observée", "Monitored interface"), settings.netflow.interface,
          name => update({ netflow: { ...settings.netflow!, interface: name } }))}
        <label>{label("Nom de l’exporteur", "Exporter name")}<input value={settings.netflow.exporter}
          onChange={event => update({ netflow: { ...settings.netflow!, exporter: event.target.value } })}/></label>
        <label>{label("IPv4 du collecteur", "Collector IPv4")}<input value={settings.netflow.collector}
          onChange={event => update({ netflow: { ...settings.netflow!, collector: event.target.value } })}/></label>
        <label>{label("Port UDP", "UDP port")}<input type="number" min={1} max={65535}
          value={settings.netflow.udpPort} onChange={event => update({ netflow: { ...settings.netflow!, udpPort: Number(event.target.value) } })}/></label>
      </>}
    </details>}
      </SettingsPage>
    </SettingsTabs>
  </section>;
}
