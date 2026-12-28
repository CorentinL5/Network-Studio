import { useLanguage } from "../i18n/Language";
import { useEffect, useRef, useState } from "react";
import "./device-editor.css";
import { BookOpen, Settings2, ClipboardCheck, Eye, Network, Server, SlidersHorizontal, Trash2 } from "lucide-react";
import type { Device } from "../network/model";
import type { PlannedSubnet, Site } from "../network/projects";
import { DeviceSettings, type DeviceSection, type DeviceTechnology } from "./DeviceSettings";
import { canBulkEditPorts } from "../network/bulkPorts";
import { BulkPortEditor } from "./BulkPortEditor";
import { TechnologyGuide } from "./TechnologyGuide";
import { DeviceQuickPreview } from "./DeviceQuickPreview";
import { PortLayoutControls } from "./PortLayoutControls";
import type { Medium, PortProfile } from "../network/physical";
import { verificationCommands } from "../network/verification";
import {
  assessDeviceCompatibility,
  type Capability,
} from "../vendors/capabilities";
import { vendors } from "../vendors";
import { capabilityLabels, coverageLabels, qualificationForDevice } from "../network/qualification";
import { SettingsTarget } from "./SettingsTabs";

type SettingsSection = Exclude<DeviceSection, "all">;
const technologySections: Record<DeviceTechnology, SettingsSection> = {
  vlan: "interfaces", wifi: "interfaces", stp: "advanced", etherchannel: "advanced",
  ospf: "services", nat: "services", dhcp: "services", acl: "services",
  ntp: "monitoring", snmp: "monitoring", bgp: "monitoring", vrrp: "monitoring",
};

export function DeviceEditor({
  device,
  originalDevice,
  sites,
  siteId,
  plan,
  occupied,
  connectedPorts,
  change,
  onResize,
  mediaProfiles,
  onMedia,
  onRemove,
  initialPort,
  initialSection,
  initialTechnology,
  initialPage,
}: {
  device: Device;
  originalDevice?: Device;
  sites: Site[];
  siteId: string;
  plan: PlannedSubnet[];
  occupied: string[];
  connectedPorts: string[];
  change: (patch: Partial<Device>) => void;
  onResize: (count: number, uplinks: number, type: "Gi" | "Te") => void;
  mediaProfiles: PortProfile[];
  onMedia: (port: string, media: Medium[]) => void;
  onRemove: () => void;
  initialPort?: string;
  initialSection?: SettingsSection;
  initialTechnology?: DeviceTechnology;
  initialPage?: string;
}) {
  const { t, language } = useLanguage();
  const editorRef = useRef<HTMLDivElement>(null);
  const [tab, setTab] = useState<SettingsSection | "guide" | "verify" | "preview">(
    () => initialSection ?? (initialTechnology ? technologySections[initialTechnology] : initialPort && device.vendor !== "generic-unmanaged" ? "interfaces" : "general")
  );
  const [target, setTarget] = useState<{ technology?: string; port?: boolean } | null>(
    () => initialPage ? {technology:initialPage} : initialTechnology ? { technology: initialTechnology } : initialPort ? { port: true } : null
  );
  const [mode, setMode] = useState<"guided" | "advanced">(() => {
    if (initialPort || initialSection || initialTechnology) return "guided";
    try { return localStorage.getItem("network-studio-editor-mode") === "advanced" ? "advanced" : "guided"; }
    catch { return "guided"; }
  });
  useEffect(() => {
    if (!target) return;
    const frame = requestAnimationFrame(() => {
      const root = editorRef.current;
      if (!root) return;
      let element = target.port
        ? root.querySelector<HTMLElement>("[data-port-picker]")
        : root.querySelector<HTMLElement>(`[data-technology="${target.technology}"]`) ?? root.querySelector<HTMLElement>(`[data-settings-page="${target.technology}"]:not([hidden])`);
      // Shared service forms expose native disclosure headings.
      if (!element && target.technology) {
        element = Array.from(root.querySelectorAll<HTMLElement>("summary, label"))
          .find(item => !item.closest("[hidden]") && item.textContent?.toUpperCase().includes(target.technology!.toUpperCase())) ?? null;
      }
      if (!element) return;
      let parent: HTMLElement | null = element;
      while (parent && parent !== root) {
        if (parent instanceof HTMLDetailsElement) parent.open = true;
        parent = parent.parentElement;
      }
      const focus = element instanceof HTMLDetailsElement
        ? element.querySelector<HTMLElement>("summary") ?? element
        : element.querySelector<HTMLElement>("h3, select, input") ?? element;
      if (!focus.matches("button, input, select, summary, a[href]")) focus.tabIndex = -1;
      focus.focus({ preventScroll: true });
      focus.scrollIntoView({ block: "center", inline: "nearest" });
    });
    return () => cancelAnimationFrame(frame);
  }, [target, tab]);
  const navigate = (section: SettingsSection, technology?: DeviceTechnology) => {
    setTab(section);
    setTarget(technology ? { technology } : null);
  };
  const updateMode = (next: "guided" | "advanced") => {
    setMode(next);
    try { localStorage.setItem("network-studio-editor-mode", next); } catch { /* Storage may be disabled. */ }
  };
  const compatibility = assessDeviceCompatibility(device, vendors);
  const unmanaged = device.vendor === "generic-unmanaged";
  const hasServices = device.vendor === "fortinet" && !device.vdoms?.length || (device.vendor === "mikrotik" || device.vendor === "cisco") && device.kind === "router" || device.kind === "server" || device.kind === "nas";
  const hasAdvanced = device.vendor === "cisco" && (device.kind === "switch" || device.kind === "ap");
  const ciscoMonitoring = device.vendor === "cisco" && device.kind !== "pc";
  const label = (fr: string, en: string) => language === "en" ? en : fr;
  const settingsTab = tab !== "guide" && tab !== "verify" && tab !== "preview";
  const show = (section: Exclude<DeviceSection, "all">) => settingsTab && tab === section;
  const sections = [
    { id: "general" as const, label: label("Général", "General"), icon: Settings2 },
    ...(!unmanaged ? [{ id: "interfaces" as const, label: label("Ports et réseaux", "Ports and networks"), icon: Network }] : []),
    ...(hasServices ? [{ id: "services" as const, label: label("Services et routage", "Services and routing"), icon: Server }] : []),
    ...(device.vendor === "fortinet" ? [{ id: "firewall" as const, label: label("Pare-feu et VPN", "Firewall and VPN"), icon: SlidersHorizontal }] : []),
    ...(device.kind === "server" || device.kind === "nas" ? [{ id: "server" as const, label: label("Services du serveur", "Server services"), icon: Server }] : []),
    ...(ciscoMonitoring ? [{ id: "monitoring" as const, label: label("Supervision", "Monitoring"), icon: Server }] : []),
    ...(device.vendor === "cisco" && (device.model === "Catalyst C9200L-24T-4G" || device.model === "ISR 4331") ? [{ id: "telemetry" as const, label: label("Contrôle du trafic", "Traffic control"), icon: SlidersHorizontal }] : []),
    ...(hasAdvanced ? [{ id: "advanced" as const, label: label("Commutation avancée", "Advanced switching"), icon: SlidersHorizontal }] : []),
  ];
  return (
    <div ref={editorRef} className={`device-editor mode-${mode}`}>
      <aside className="editor-sidebar">
        <div className="editor-toolbar">
        <label>{label("Présentation", "View")}
          <select value={mode} onChange={event => updateMode(event.target.value as "guided" | "advanced")}>
            <option value="guided">{label("Guidée", "Guided")}</option>
            <option value="advanced">{label("Compacte", "Compact")}</option>
          </select>
        </label>

      </div>
      {settingsTab && <nav className="editor-sections" aria-label={label("Sections de configuration", "Configuration sections")}>
        <div className="editor-nav-title">{label("Configuration", "Configuration")}</div>
        <select className="editor-section-select" aria-label={label("Section de configuration", "Configuration section")}
          value={tab} onChange={event => navigate(event.target.value as SettingsSection)}>
          {sections.map(({ id, label: title }) => <option key={id} value={id}>{title}</option>)}
        </select>
        {sections.map(({ id, label: title, icon: Icon }) => <button key={id} className={tab === id ? "active" : ""}
          aria-current={tab === id ? "page" : undefined} onClick={() => navigate(id)}><Icon size={16}/>{title}</button>)}
      </nav>}
      {settingsTab && <label className="editor-quick-nav">
        {label("Accès rapide", "Quick navigation")}
        <select value="" onChange={event => {
          const value = event.target.value as DeviceTechnology;
          if (value) navigate(technologySections[value], value);
        }}>
          <option value="">{label("Fonction…", "Feature…")}</option>
          {(device.vendor !== "generic-unmanaged" && (device.kind === "switch" || device.kind === "ap")) && <option value="vlan">VLAN</option>}
          {device.kind === "ap" && <option value="wifi">Wi-Fi / SSID</option>}
          {device.vendor === "cisco" && (device.kind === "switch" || device.kind === "ap") && <>
            <option value="stp">Spanning Tree</option><option value="etherchannel">EtherChannel</option>
          </>}
          {hasServices && (device.vendor === "fortinet" || device.vendor === "cisco" && device.kind === "router") && <>
            <option value="ospf">OSPF</option><option value="dhcp">DHCP</option>
          </>}
          {(device.kind === "server" || device.kind === "nas" || device.vendor === "mikrotik" && device.kind === "router") && <option value="dhcp">DHCP</option>}
          {device.vendor === "cisco" && device.kind === "router" && <>
            <option value="nat">NAT</option><option value="acl">ACL</option>
            <option value="bgp">BGP</option><option value="vrrp">VRRP</option>
          </>}
          {device.vendor === "cisco" && device.kind !== "pc" && <>
            <option value="ntp">NTP</option><option value="snmp">SNMP</option>
          </>}
        </select>
      </label>}
      <div className="editor-actions">
        <div className="editor-nav-title">{label("Outils", "Tools")}</div>
          {!settingsTab && <button onClick={() => { setTarget(null); setTab("general"); }}><Settings2 size={16}/>{t("Configuration")}</button>}
          <button aria-pressed={tab === "guide"} className={tab === "guide" ? "active" : ""} onClick={() => { setTarget(null); setTab("guide"); }}><BookOpen size={16} />{t("Comprendre")}</button>
          <button aria-pressed={tab === "verify"} className={tab === "verify" ? "active" : ""} onClick={() => { setTarget(null); setTab("verify"); }}><ClipboardCheck size={16} />{t("Vérifier")}</button>
          <button aria-pressed={tab === "preview"} className={tab === "preview" ? "active" : ""} onClick={() => { setTarget(null); setTab("preview"); }}><Eye size={16} />{label("Aperçu", "Preview")}</button>
        </div>
      </aside>
      <div className="editor-main">
        <header className="editor-section-header">
          <h3>{tab === "guide" ? t("Comprendre") : tab === "verify" ? t("Vérifier") : tab === "preview" ? label("Aperçu", "Preview") : sections.find(section => section.id === tab)?.label}</h3>
        </header>
      {show("general") && <>
        <div className="settings-grid">
          <label>{t("Site")}<select value={siteId} onChange={e => change({ siteId: e.target.value })}>
            {sites.map(site => <option key={site.id} value={site.id}>{site.name}</option>)}
          </select></label>
          <label>{t("Version / firmware")}<input value={device.firmware ?? ""}
            onChange={e => change({ firmware: e.target.value, cpe: undefined })}
            placeholder={t("Version exacte, ex. 17.9.4")} /></label>
        </div>
      </>}
      {show("general") && <details className="editor-fold" data-technology="hardware">
        <summary>{label("Matériel et ports", "Hardware and ports")} · {device.ports.length}</summary>
        <PortLayoutControls key={"layout-" + device.ports.map(port => port.name).join("|")} device={device}
          onResize={onResize} mediaProfiles={mediaProfiles} onMedia={onMedia}/>
      </details>}
      {show("interfaces") && canBulkEditPorts(device) && <details className="editor-fold">
        <summary>{label("Modifier plusieurs ports", "Edit multiple ports")}</summary>
        <BulkPortEditor device={device} lang={language} connectedPorts={connectedPorts} onApply={ports => change({ ports })}/>
      </details>}
      {settingsTab && <SettingsTarget technology={target?.port ? "port" : target?.technology}><DeviceSettings
        key={"settings-" + device.ports.map(port => port.name).join("|")}
        device={device} plan={plan} occupied={occupied} change={change} initialPort={initialPort}
        section={tab}
      /></SettingsTarget>}
      {show("general") && <button className="danger full" onClick={onRemove}><Trash2 size={16}/>{t("Supprimer l’équipement")}</button>}
      {tab === "preview" && <DeviceQuickPreview device={device} originalDevice={originalDevice} />}
      {tab === "guide" && <TechnologyGuide device={device} />}
      {tab === "verify" && (
        <>
          <div className="compatibility-summary">
            <strong>{t("Qualification du matériel et de la version")}</strong>
            <p className="muted">{t("Les capacités déclarées décrivent les générateurs. Pour une intervention, consignez un essai réussi sur le modèle et la version réels.")}</p>
            <ul>
              {qualificationForDevice(device.hostname, device).features.map((feature) => (
                <li key={feature.capability}>{feature.label} — {coverageLabels[feature.mode]}</li>
              ))}
            </ul>
          </div>
          <div className="compatibility-summary">
            <strong>{t("Compatibilité du profil")}</strong>
            <p>
              {
                {
                  declared: "Modèle déclaré",
                  generic: "Profil générique",
                  unknown: "Modèle non identifié",
                  unsupported: "Profil hors périmètre",
                }[compatibility.status]
              }{" "}
              · Qualification matérielle non établie.
            </p>
            {compatibility.messages.map((message) => (
              <p key={message}>{message}</p>
            ))}
            {compatibility.profile && <p>{compatibility.profile.note}</p>}
            {compatibility.profile && (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>{t("Fonction")}</th>
                      <th>{t("Couverture du générateur")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {Object.entries(compatibility.profile.features).map(
                      ([feature, support]) => (
                        <tr key={feature}>
                          <td>{capabilityLabels[feature as Capability]}</td>
                          <td>
                            {support === "generated"
                              ? "Générée"
                              : "Guide manuel"}
                          </td>
                        </tr>
                      ),
                    )}
                  </tbody>
                </table>
              </div>
            )}
          </div>
          <p>{t("Après installation, vérifiez l’état de l’équipement avec ces commandes de lecture seule. La fenêtre Sécurité permet d’analyser les résultats localement.")}</p>
          <pre className="verification-output">
            {verificationCommands(device).join("\n")}
          </pre>
        </>
      )}
      </div>
    </div>
  );
}
