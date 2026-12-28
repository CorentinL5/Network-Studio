import { useLanguage } from "../i18n/Language";
import { useEffect, useRef, useState } from "react";
import "./device-editor.css";
import { BookOpen, Settings2, ClipboardCheck, Eye, Network, Server, SlidersHorizontal, Trash2, ListTree, ExternalLink } from "lucide-react";
import { DeviceActions } from "./DeviceActions";
import { deviceActions, deviceActionGroups, type DeviceAction } from "./deviceActionCatalog";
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
import { DeviceFace } from "./DeviceNode";
import { SettingsGuidanceProvider, SettingsGuidance } from "./SettingsGuidance";
import { documentationUrl } from "../network/documentationUrl";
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
  const [tab, setTab] = useState<SettingsSection | "overview" | "bulk" | "guide" | "verify" | "preview">(
    () => initialSection ?? (initialTechnology ? technologySections[initialTechnology] : initialPort && device.vendor !== "generic-unmanaged" ? "interfaces" : "overview")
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
      if (mode === "guided" && !target.port && root.querySelector(".settings-guidance")) {
        root.querySelector<HTMLElement>(".editor-main")?.scrollTo({ top: 0 });
      } else focus.scrollIntoView({ block: "center", inline: "nearest" });
    });
    return () => cancelAnimationFrame(frame);
  }, [target, tab, mode]);
  const navigate = (section: SettingsSection, technology?: string) => {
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
  const settingsTab = tab !== "guide" && tab !== "verify" && tab !== "preview" && tab !== "overview" && tab !== "bulk";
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
    <SettingsGuidanceProvider guided={mode==="guided"}>
    <div ref={editorRef} className={`device-editor mode-${mode}`}>
      <header className="device-identity">
        <div><strong>{device.hostname}</strong><span>{device.model??vendors[device.vendor]?.name??device.vendor} · {device.ports.length} {label("ports","ports")} · {sites.find(site=>site.id===siteId)?.name}</span></div>
        <a className="documentation-link" aria-label="Documentation" href={documentationUrl()} target="_blank" rel="noopener noreferrer"><BookOpen size={15}/><span>{label("Documentation","Documentation")}</span><ExternalLink size={13}/></a>
      </header>
      <header className="device-commandbar">
        <nav className="device-command-tabs" aria-label={label("Espace équipement","Device workspace")}>
          <button type="button" aria-pressed={tab==="overview"||settingsTab||tab==="bulk"} className={tab==="overview"||settingsTab||tab==="bulk"?"active":""} onClick={()=>{setTarget(null);setTab("overview");}}><Settings2 size={16}/>{label("Configuration","Configuration")}</button>
          <button type="button" aria-pressed={tab==="verify"} onClick={()=>{setTarget(null);setTab("verify");}}><ClipboardCheck size={16}/>{label("Contrôles","Checks")}</button>
          <button type="button" aria-pressed={tab==="preview"} onClick={()=>{setTarget(null);setTab("preview");}}><Eye size={16}/>{label("Script","Script")}</button>
          <button type="button" aria-pressed={tab==="guide"} onClick={()=>{setTarget(null);setTab("guide");}}><BookOpen size={16}/>{label("Aide","Help")}</button>
        </nav>
        <div className="device-display-mode" role="group" aria-label={label("Mode de présentation","Display mode")}>
          <button type="button" aria-pressed={mode==="advanced"} title={label("Formulaires essentiels, accès rapide aux paramètres","Essential forms, quick access to settings")} onClick={()=>updateMode("advanced")}>{label("Compact","Compact")}</button>
          <button type="button" aria-pressed={mode==="guided"} title={label("Explications, exemples et étapes de configuration","Explanations, examples and configuration steps")} onClick={()=>updateMode("guided")}>{label("Guidé","Guided")}</button>
        </div>
      </header>
      {(settingsTab||tab==="bulk")&&<div className="device-settings-bar">
        <button type="button" className="secondary" onClick={()=>{setTarget(null);setTab("overview");}}><ListTree size={15}/>{label("Tous les réglages","All settings")}</button>
        <label className="device-section-jump"><select aria-label={label("Accès direct aux réglages","Jump to settings")} value="" onChange={event=>{
          const value=event.target.value;
          if(value==="section:bulk"){setTarget(null);setTab("bulk");return;}
          if(value.startsWith("section:")){navigate(value.slice(8) as SettingsSection);return;}
          const action=deviceActions(device).find(item=>`${item.section}:${item.page??""}:${item.en}`===value);
          if(action)navigate(action.section,action.page);
        }}>
          <option value="">{label("Aller à un réglage…","Jump to a setting…")}</option>
          <optgroup label={label("Rubriques","Sections")}>{sections.map(section=><option key={section.id} value={"section:"+section.id}>{section.label}</option>)}{canBulkEditPorts(device)&&<option value="section:bulk">{label("Édition groupée des ports","Batch port editing")}</option>}</optgroup>
          {Object.entries(deviceActionGroups).map(([group,names])=>{const actions=deviceActions(device).filter(action=>action.group===group);return actions.length>0&&<optgroup key={group} label={names[language]}>{actions.map(action=><option key={action.en} value={`${action.section}:${action.page??""}:${action.en}`}>{action[language]}</option>)}</optgroup>;})}
        </select></label>
      </div>}
      <div className="editor-main">
        <header className="editor-section-header">
          <h3>{tab==="overview"?label("Réglages de l’équipement","Device settings"):tab==="bulk"?label("Édition groupée des ports","Batch port editing"):tab === "guide" ? t("Comprendre") : tab === "verify" ? t("Vérifier") : tab === "preview" ? label("Aperçu du script", "Script preview") : sections.find(section => section.id === tab)?.label}</h3>
        </header>
      {tab==="overview"&&<>
        <div className="device-face-preview" role="group" aria-label={label("Face avant de l’équipement","Device front panel")}>
          <DeviceFace preview data={{...device, occupiedPorts:connectedPorts, portPresentation:new Map(mediaProfiles.filter(profile=>profile.media.length===1).map(profile=>[profile.port,profile.media[0]]))}}/>
        </div>
        {mode==="guided"&&<div className="guided-overview"><strong>{label("Mode guidé","Guided mode")}</strong><p>{label("Choisissez un réglage. Chaque rubrique explique son rôle, un exemple concret et les étapes pour la configurer. Consultez le script et les contrôles avant d’enregistrer.","Choose a setting. Each section explains its purpose, a practical example and configuration steps. Review the script and checks before saving.")}</p></div>}
        <DeviceActions device={device} language={language} open={(action:DeviceAction)=>navigate(action.section,action.page)} bulk={()=>{setTarget(null);setTab("bulk");}}/>
      </>}
      {tab==="bulk"&&<SettingsGuidance page="bulk"/>}
      {tab==="bulk"&&canBulkEditPorts(device)&&<BulkPortEditor device={device} lang={language} connectedPorts={connectedPorts} onApply={ports=>change({ports})}/>}
      {show("general") && <>
        <SettingsGuidance page="hardware"/>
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
      {show("interfaces") && canBulkEditPorts(device) && <button className="secondary editor-bulk-shortcut" onClick={()=>{setTarget(null);setTab("bulk");}}>{label("Modifier plusieurs ports","Edit multiple ports")}</button>}
      {settingsTab && <SettingsTarget technology={target?.port ? "port" : target?.technology}><DeviceSettings
        key={"settings-" + device.ports.map(port => port.name).join("|")}
        device={device} plan={plan} occupied={occupied} change={change} initialPort={initialPort}
        section={tab as SettingsSection}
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
    </SettingsGuidanceProvider>
  );
}
