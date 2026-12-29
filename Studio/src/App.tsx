import { documentationRequestFromHash, replaceDocumentationHash } from "./network/documentationUrl";
import { SettingsNumber } from "./components/SettingsTabs";
import { PageScope } from "./components/WorkspacePages";
import { WorkspacePages, useWorkspacePages } from "./components/workspacePageState";
import { isCanvasTab, type CanvasTab, type EditorGroup, type SplitDirection } from "./components/editorLayout";
import { useState, useRef, useEffect, useMemo, useCallback, lazy, Suspense, Component, type ReactNode, type DragEvent, type CSSProperties } from "react";
import { version } from "../package.json";
import {
  addEdge,
  Background,
  BackgroundVariant,
  ConnectionMode,
  Controls,
  MiniMap,
  ReactFlow,
  ViewportPortal,
  getNodesBounds,
  type Connection,
  type Edge,
  type EdgeChangeset,
  type NodeChangeset,
  type ReactFlowInstance,
} from "@xyflow/react";
import {
  Cable,
  Download,
  Monitor,
  Network,
  Plus,
  Router,
  Server,
  Shield,
  Wifi,
  X,
  Undo2,
  Redo2,
  Search,
  HardDrive,
  FolderOpen, BookOpen, Moon, Sun, Copy, ChevronDown, Trash2, AlignStartHorizontal, AlignStartVertical, Settings2, MousePointer2, ListTree, Layers3, PanelRight, PanelBottom, AlertTriangle, FolderNetwork, Globe2, Terminal,
} from "lucide-react";
import {
  prepareDeployment,
} from "./network/configurations";
import "@xyflow/react/dist/style.css";
import "./App.css";
import "./components/DeviceNode.css";
import { canConnectPorts, duplicateCanvasSelection, removeCanvasSelection, alignCanvasSelection, distributeCanvasSelection, snapCanvasPosition, placeNewCanvasNode, canvasAlignment, type AlignmentGuide } from "./network/canvasOperations";
import { proposeAutoTrunk } from "./network/autoTrunk";
import {
  allocateSubnets,
  type Configuration,
  type Device,
  type DeviceKind,
} from "./network/model";
import {
  listDhcpLeases,
  simulateFlow,
  type FlowProbe,
  simulateLinkFailure,
  type SimulationResult,
} from "./network/simulation";
import { emptyPhysical, prunePhysical, type Medium } from "./network/physical";
import { compatibleMedia, portMediaPresentation, mediumNames } from "./network/connectionMedia";
import { DeviceNode } from "./components/DeviceNode";
import { VendorLogo } from "./components/VendorLogo";
import { QuickPortEditor } from "./components/QuickPortEditor";
import { canBulkEditPorts } from "./network/bulkPorts";
import { supportsQuickPort } from "./network/quickPortVlan";
import { BulkPortEditor } from "./components/BulkPortEditor";
import { deviceActions, type DeviceAction } from "./components/deviceActionCatalog";
import { PortCableEdge } from "./components/PortCableEdge";
import { CableObstacles, CableLabels, CableRoutes, createCableRouteStore, createCableLabelStore } from "./components/CableRouteContext";
import { CableLabelOverlay } from "./components/CableLabelOverlay";
import type { PrintDevice } from "./network/canvasPrint";
import { groupPhysicalCables, cableGroupVlans, type CableMember, type CableGroup } from "./network/cableGroups";
import { deviceFaceLayout } from "./network/portFaceLayout";
import { escapeCsvCell } from "./network/ipam";
import { buildDeviceQuickPreview } from "./network/deviceQuickPreview";
import { loadLabEvidence } from "./network/labEvidence";
import { interventionBlockers, type QualificationMode, type TestEvidence } from "./network/qualification";
import { projectRevision } from "./network/revision";
import { cloudConfigured, initializeCloud } from "./network/cloud";

import {
  type Topology,
  type CableWaypoint,
  type DiagramPosition,
  type NetworkNode,
  type Project,
  type ProjectStore,
  type PlannedSubnet,
  addProject,
  duplicateProject,
  createHistory,
  recoverProjectStore,
  writeProjectStore,
  withProjectStoreLock,
  ProjectStorageConflictError,
  exportProject, MAX_PROJECT_BYTES,
  importProject,
  layoutTopology,
  snapshotTopology,
  recordHistory,
  undoHistory,
  redoHistory,
} from "./network/projects";
import { moveProject } from "./network/projectLibrary";
import { Modal } from "./components/Modal";
import { PopupMenu } from "./components/PopupMenu";
import { createTopologyAuditCache, sitesOf, siteFor, type AuditTarget } from "./network/audit";
import { vendors } from "./vendors";
import { LanguageSelector, useLanguage } from "./i18n/Language";
import { ConnectionPicker } from "./components/ConnectionPicker";
import { StageActions, CommandPalette, ProjectMenuActions } from "./components/WorkspaceActions";
import { isProjectAction, type Stage, type ActionId, type ProjectActionId, type Availability } from "./network/workspaceActions";

const ProjectLibrary = lazy(() => import("./components/ProjectLibrary").then(module => ({ default: module.ProjectLibrary })));
const ProjectWizard = lazy(() => import("./components/ProjectWizard").then(module => ({ default: module.ProjectWizard })));
const QuickSwitch = lazy(() => import("./components/QuickSwitch").then(module => ({ default: module.QuickSwitch })));
const DeploymentPreparation = lazy(() => import("./components/DeploymentPreparation").then(module => ({ default: module.DeploymentPreparation })));
const CableInspector = lazy(() => import("./components/CableInspector").then(module => ({ default: module.CableInspector })));
const IpamInventoryPanel = lazy(() => import("./IpamInventory").then(module => ({ default: module.IpamInventoryPanel })));
const PhysicalRackPanel = lazy(() => import("./components/PhysicalRackPanel").then(module => ({ default: module.PhysicalRackPanel })));
const MonitorPanel = lazy(() => import("./components/MonitorPanel").then(module => ({ default: module.MonitorPanel })));
const SiteManager = lazy(() => import("./components/SiteManager").then(module => ({ default: module.SiteManager })));
const Documentation = lazy(() => import("./Documentation").then(module => ({ default: module.Documentation })));
const FlowPolicyPanel = lazy(() => import("./components/FlowPolicyPanel").then(module => ({ default: module.FlowPolicyPanel })));
const AgencyAcceptance = lazy(() => import("./components/AgencyAcceptance").then(module => ({ default: module.AgencyAcceptance })));
const AcceptancePanel = lazy(() => import("./components/AcceptancePanel").then(module => ({ default: module.AcceptancePanel })));
const Ipv6Planner = lazy(() => import("./components/Ipv6Planner").then(module => ({ default: module.Ipv6Planner })));
const MaterialBudget = lazy(() => import("./components/MaterialBudget").then(module => ({ default: module.MaterialBudget })));
const InventoryExport = lazy(() => import("./components/InventoryExport").then(module => ({ default: module.InventoryExport })));
const CloudProjects = lazy(() => import("./components/CloudProjects").then(module => ({ default: module.CloudProjects })));
const EncryptedBackup = lazy(() => import("./components/EncryptedBackup").then(module => ({ default: module.EncryptedBackup })));
const ReportDialog = lazy(() => import("./components/ReportDialog").then(module => ({ default: module.ReportDialog })));
const SecurityCenter = lazy(() => import("./components/SecurityCenter").then(module => ({ default: module.SecurityCenter })));
const DiagramExport = lazy(() => import("./components/DiagramExport").then(module => ({ default: module.DiagramExport })));
const ArchitectureView = lazy(() => import("./components/ArchitectureView").then(module => ({ default: module.ArchitectureView })));
const LabExchange = lazy(() => import("./components/LabExchange").then(module => ({ default: module.LabExchange })));
const NetBoxExchange = lazy(() => import("./components/NetBoxExchange").then(module => ({ default: module.NetBoxExchange })));
const LearningLabs = lazy(() => import("./components/LearningLabs").then(module => ({ default: module.LearningLabs })));
const ProductivityPanel = lazy(() => import("./components/ProductivityPanel").then(module => ({ default: module.ProductivityPanel })));
const ScreenshotImport = lazy(() => import("./components/ScreenshotImport").then(module => ({ default: module.ScreenshotImport })));
const DeviceEditorDialog = lazy(() => import("./components/DeviceEditorDialog").then(module => ({ default: module.DeviceEditorDialog })));

class PanelLoadBoundary extends Component<{ children: ReactNode; language: string }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    if (!this.state.failed) return this.props.children;
    const french = this.props.language === "fr";
    return <div className="deferred-panel" role="alert"><p>{french ? "Impossible de charger cet outil. Actualisez la page après avoir sauvegardé votre projet." : "Could not load this tool. Refresh the page after saving your project."}</p><button className="secondary" onClick={() => window.location.reload()}>{french ? "Actualiser" : "Refresh"}</button></div>;
  }
}

function DeferredPanel({ children }: { children: ReactNode }) {
  const { language } = useLanguage();
  return <PanelLoadBoundary language={language}><Suspense fallback={<div className="deferred-panel" role="status">{language === "fr" ? "Chargement de l’outil…" : "Loading tool…"}</div>}>{children}</Suspense></PanelLoadBoundary>
}

const kinds = {
  switch: { name: "Switch L2", icon: Server, prefix: "SW" },
  router: { name: "Routeur", icon: Router, prefix: "R" },
  pc: { name: "Poste client", icon: Monitor, prefix: "PC" },
  firewall: { name: "Pare-feu", icon: Shield, prefix: "FW" },
  ap: { name: "Point d’accès", icon: Wifi, prefix: "AP" },
  server: { name: "Serveur", icon: Server, prefix: "SRV" },
  nas: { name: "NAS", icon: HardDrive, prefix: "NAS" },
};
const storeKey = "network-slicing-studio-v2";
const vlanColor = (id: number) => `hsl(${(id * 137.508) % 360} 58% 45%)`;
const makeNode = (
  id: string,
  kind: DeviceKind,
  hostname: string,
  x: number,
  y: number,
  vendor = "cisco",
  profile?: string,
): NetworkNode => ({
  id,
  type: "device",
  position: { x, y },
  data: vendors[vendor].createDevice(kind, hostname, profile),
});
function example(): Topology {
  const r = makeNode("router-1", "router", "R1", 0, 100),
    sw = makeNode("switch-1", "switch", "SW1", 250, 100),
    pc = makeNode("pc-1", "pc", "PC1", 500, 100);
  Object.assign(r.data.ports[0], { address: "192.168.10.1", enabled: true });
  sw.data.vlans = [{ id: 10, name: "USERS" }];
  for (const p of sw.data.ports.slice(0, 2))
    Object.assign(p, { vlan: 10, enabled: true });
  Object.assign(pc.data.ports[0], {
    address: "192.168.10.2",
    gateway: "192.168.10.1",
    enabled: true,
  });
  return {
    nodes: [r, sw, pc],
    edges: [
      {
        id: "link-1",
        source: r.id,
        sourceHandle: r.data.ports[0].name,
        target: sw.id,
        targetHandle: sw.data.ports[0].name,
      },
      {
        id: "link-2",
        source: sw.id,
        sourceHandle: sw.data.ports[1].name,
        target: pc.id,
        targetHandle: pc.data.ports[0].name,
      },
    ],
  };
}
function initialStore(): { store: ProjectStore; unreadable: string | null; raw: string | null } {
  const fallback = matchMedia("(max-width: 700px)").matches ? layoutTopology(example(), "vertical") : example();
  try {
    const raw = localStorage.getItem(storeKey);
    const legacy = localStorage.getItem("network-slicing-studio-v1");
    return {
      ...recoverProjectStore(raw, legacy, fallback), raw,
    };
  } catch {
    return { ...recoverProjectStore(null, null, fallback), raw: null };
  }
}

const nodeTypes = { device: DeviceNode };
const edgeTypes = { portCable: PortCableEdge };
const fitOptions = { padding: "8%" as const, maxZoom: 1.25 };
function DockResize({ side, value, change, label }: { side: "left" | "right" | "bottom"; value: number; change: (size: number) => void; label: string }) {
  const drag = useRef<{ coordinate: number; size: number } | null>(null);
  const vertical = side === "bottom";
  const minimum = vertical ? 140 : 190, maximum = vertical ? 420 : 380;
  const resize = (size: number) => change(Math.max(minimum, Math.min(maximum, size)));
  const direction = side === "left" ? 1 : -1;
  return <div className={`dock-resize dock-resize-${side}`} role="separator" aria-label={label} aria-orientation={vertical ? "horizontal" : "vertical"} aria-valuemin={minimum} aria-valuemax={maximum} aria-valuenow={value} tabIndex={0}
    onPointerDown={event => { drag.current = { coordinate: vertical ? event.clientY : event.clientX, size: value }; event.currentTarget.setPointerCapture(event.pointerId); }}
    onPointerMove={event => { if (drag.current) resize(drag.current.size + ((vertical ? event.clientY : event.clientX) - drag.current.coordinate) * direction); }}
    onLostPointerCapture={() => { drag.current = null; }}
    onKeyDown={event => { const positive = vertical ? "ArrowDown" : "ArrowRight", negative = vertical ? "ArrowUp" : "ArrowLeft"; if (event.key === positive || event.key === negative) { event.preventDefault(); resize(value + (event.key === positive ? 10 : -10) * direction); } }}/>
}
function ScriptOutputPanel({ device, prepare }: { device?: Device; prepare: () => void }) {
  const { language } = useLanguage();
  const tr = (fr: string, en: string) => language === "fr" ? fr : en;
  const preview = useMemo(() => {
    if (!device) return undefined;
    try { return buildDeviceQuickPreview(device); } catch { return undefined; }
  }, [device]);
  const config = preview?.configuration;
  return <div className="ide-script-output">
    {config ? <><div className="script-output-toolbar"><code>{config.filename}</code><span>{tr("Aperçu à vérifier", "Preview for review")}</span><button className="icon-button" title={tr("Télécharger", "Download")} aria-label={tr("Télécharger le script", "Download script")} onClick={()=>download(config.filename,config.text)}><Download size={15}/></button><button className="secondary" onClick={prepare}>{tr("Préparer le projet", "Prepare project")}</button></div><pre>{config.text}</pre></> : <div className="script-output-empty"><p>{device ? tr("Configuration indisponible. Vérifiez les paramètres de l’équipement.", "Configuration unavailable. Check device settings.") : tr("Sélectionnez un équipement pour afficher son script ou son guide.", "Select a device to preview its script or guide.")}</p>{preview?.errors.map(message=><p key={message}>{message}</p>)}<button className="secondary" onClick={prepare}>{tr("Générer les scripts et guides du projet", "Generate project scripts and guides")}</button></div>}
  </div>;
}
function download(filename: string, contents: string | Uint8Array) {
  const blob = new Blob(
    [
      typeof contents === "string"
        ? contents
        : Uint8Array.from(contents).buffer,
    ],
    {
      type: filename.endsWith(".zip")
        ? "application/zip"
        : filename.endsWith(".pdf")
          ? "application/pdf"
          : "text/plain;charset=utf-8",
    },
  );
  const url = URL.createObjectURL(blob),
    link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function safeName(name: string) {
  return name.replace(/[^a-zA-Z0-9._-]/g, "-") || "network-project";
}
function ensureVendors(project: Project) {
  for (const node of [project.topology, ...(project.versions ?? []).map(version => version.snapshot.topology)].flatMap(topology => topology.nodes)) {
    if (!vendors[node.data.vendor]?.deviceKinds.includes(node.data.kind))
      throw new Error(
        `Profil inconnu : ${node.data.vendor}/${node.data.kind}.`,
      );
  }
}
function App() {
  const { t, language } = useLanguage();
  const [initial] = useState(initialStore);
  const lastSaved = useRef(initial.raw);
  const persistedStore = useRef<ProjectStore | null>(null);
  const [savedRevision, setSavedRevision] = useState<ProjectStore | null>(initial.raw !== null ? initial.store : null);
  const [storageConflict, setStorageConflict] = useState(false);
  const [store, setStore] = useState<ProjectStore>(initial.store),
    [error, setError] = useState(""),
    [storageError, setStorageError] = useState(initial.unreadable !== null);
  const storeRef = useRef(initial.store);
  const dirtyDrafts = useRef(new Set<string>());
  const libraryWrites = useRef(0);
  const markDraft = useCallback((id: string, dirty: boolean) => {
    if (dirty) dirtyDrafts.current.add(id);
    else dirtyDrafts.current.delete(id);
  }, []);
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (libraryWrites.current || dirtyDrafts.current.size || storeRef.current !== (persistedStore.current ?? initial.store)) {
        event.preventDefault(); event.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [initial.store]);
  const inputRef = useRef<HTMLInputElement>(null);
  const [mobile, setMobile] = useState(() => matchMedia("(max-width: 700px)").matches);
  const [theme, setTheme] = useState<"light" | "dark">(() => { try { return localStorage.getItem("network-studio-theme") === "light" ? "light" : "dark"; } catch { return "dark"; } });
  useEffect(() => { document.documentElement.dataset.theme = theme; try { localStorage.setItem("network-studio-theme", theme); } catch { /* optional preference */ } }, [theme]);
  const [projectMenuOpen, setProjectMenuOpen] = useState(false);
  const projectMenuAnchor = useRef<HTMLDivElement>(null);
  const [settingsOpen,setSettingsOpen]=useState(false);
  const settingsAnchor=useRef<HTMLDivElement>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  useEffect(() => {
    const shortcut = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== "k") return;
      if (document.querySelector("dialog[open]")) return;
      event.preventDefault();
      setSearchOpen(true);
    };
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, []);
  useEffect(() => {
    const query = matchMedia("(max-width: 700px)");
    const update = () => { setMobile(query.matches); setProjectMenuOpen(false);setSettingsOpen(false); };
    update();
    query.addEventListener("change", update);
    window.addEventListener("resize", update);
    return () => { query.removeEventListener("change", update); window.removeEventListener("resize", update); };
  }, []);
  const [projectDialog, setProjectDialog] = useState<"rename" | "delete" | null>(null);
  const [projectName, setProjectName] = useState("");
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [libraryError, setLibraryError] = useState("");
  const [wizard, setWizard] = useState(false);
  const [quickOpen, setQuickOpen] = useState(false);
  const [cloudOpen, setCloudOpen] = useState(false);
  const [screenshotOpen, setScreenshotOpen] = useState(false);
  const [backupOpen, setBackupOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [netboxOpen, setNetboxOpen] = useState(false);
  const active =
    store.projects.find((p) => p.id === store.activeProjectId) ??
    store.projects[0];
  useEffect(() => {
    if (!cloudConfigured) return;
    let active = true;
    void initializeCloud().then((session) => {
      if (active && session.callback) setCloudOpen(true);
    });
    return () => {
      active = false;
    };
  }, []);
  useEffect(() => {
    if (initial.unreadable !== null || persistedStore.current === store || storeRef.current !== store) return;
    let active = true;
    void withProjectStoreLock(storeKey, () => {
      if (!active || persistedStore.current === store || storeRef.current !== store) return;
      lastSaved.current = writeProjectStore(localStorage, storeKey, lastSaved.current, store);
      persistedStore.current = store;
      setSavedRevision(store);
      setStorageError(false);
      setStorageConflict(false);
    }).catch(error => {
      if (active && storeRef.current === store) {
        setStorageError(true);
        if (error instanceof ProjectStorageConflictError) setStorageConflict(true);
      }
    });
    return () => { active = false; };
  }, [store, initial.unreadable]);
  useEffect(() => {
    const changed = (event: StorageEvent) => {
      if (event.storageArea !== localStorage || (event.key !== storeKey && event.key !== null)) return;
      try {
        if (localStorage.getItem(storeKey) !== lastSaved.current) { setStorageConflict(true); setStorageError(true); }
      } catch { setStorageError(true); }
    };
    window.addEventListener("storage", changed);
    return () => window.removeEventListener("storage", changed);
  }, []);
  function replaceStore(next: ProjectStore) {
    storeRef.current = next;
    setStore(next);
  }
  const draftWarning = language === "fr" ? "Enregistrez ou fermez les onglets de configuration contenant des modifications avant de changer de projet." : "Save or close device tabs with unsaved edits before switching projects.";
  function switchProject(id: string) {
    const current = storeRef.current;
    if (id === current.activeProjectId) return true;
    if (!current.projects.some(project => project.id === id)) return false;
    if (dirtyDrafts.current.size) { setError(draftWarning); setLibraryError(draftWarning); return false; }
    replaceStore({ ...current, activeProjectId: id });
    setError("");
    return true;
  }
  function updateProject(id: string, patch: Partial<Project>) {
    const current = storeRef.current;
    const existing = current.projects.find(project => project.id === id);
    if (!existing || Object.entries(patch).every(([key, value]) => Object.is(existing[key as keyof Project], value))) return;
    replaceStore({ ...current, projects: current.projects.map(project => project.id === id ? { ...project, ...patch } : project) });
  }
  function newProject() {
    const current = storeRef.current;
    void createLocalProject({ id: crypto.randomUUID(), name: `${t("Projet")} ${current.projects.length + 1}`, topology: { nodes: [], edges: [] } });
  }
  function blankProject(): Project {
    return { id: crypto.randomUUID(), name: `${t("Projet")} 1`, topology: { nodes: [], edges: [] } };
  }
  async function changeLibrary(update: (current: ProjectStore) => ProjectStore): Promise<boolean> {
    libraryWrites.current++;
    try {
      return await withProjectStoreLock(storeKey, () => {
        const current = storeRef.current;
        const next = update(current);
        if (next.activeProjectId !== current.activeProjectId && dirtyDrafts.current.size) {
          setError(draftWarning); setLibraryError(draftWarning); return false;
        }
        if (initial.unreadable !== null) throw new Error("Unreadable local store preserved");
        lastSaved.current = writeProjectStore(localStorage, storeKey, lastSaved.current, next);
        persistedStore.current = next;
        setSavedRevision(next);
        replaceStore(next);
        setStorageError(false);
        setStorageConflict(false);
        setLibraryError("");
        return true;
      });
    } catch (error) {
      if (error instanceof ProjectStorageConflictError) {
        setStorageConflict(true); setStorageError(true);
        setLibraryError(language === "fr" ? "Une autre session a modifié les projets. Exportez votre travail avant de recharger." : "Another session changed the projects. Export your work before reloading.");
        return false;
      }
      setLibraryError(language === "fr" ? "Stockage local insuffisant ou indisponible. Exportez vos projets avant de libérer de l’espace." : "Local storage is full or unavailable. Export your projects before freeing space.");
      return false;
    } finally {
      libraryWrites.current--;
    }
  }
  async function createLocalProject(project: Project): Promise<boolean> {
    const success = await changeLibrary(current => addProject(current, project));
    if (!success && !dirtyDrafts.current.size) setError(language === "fr" ? "Impossible d’enregistrer le nouveau projet. Le projet précédent est conservé." : "Could not save the new project. Your previous project is preserved.");
    return success;
  }
  async function importFile(file?: File) {
    if (!file) return;
    try {
      if (file.size > MAX_PROJECT_BYTES)
        throw new Error("Fichier JSON trop volumineux.");
      const project = importProject(await file.text());
      ensureVendors(project);
      if (await createLocalProject(project)) setError("");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      if (inputRef.current) inputRef.current.value = "";
    }
  }
  const projectAvailability: Availability = { cloud: { hidden: !cloudConfigured } };
  async function runProjectAction(id: ProjectActionId) {
    setProjectMenuOpen(false);
    setSearchOpen(false);
    setLibraryError("");
    switch (id) {
      case "new": newProject(); break;
      case "rename": setProjectName(active.name); setProjectDialog("rename"); break;
      case "duplicate":
        if (!await changeLibrary(current => duplicateProject(current, active.id, crypto.randomUUID(), `${active.name} (${language === "fr" ? "copie" : "copy"})`)) && !dirtyDrafts.current.size)
          setError(language === "fr" ? "Impossible de dupliquer : stockage local insuffisant." : "Cannot duplicate: insufficient local storage.");
        break;
      case "manage": setLibraryError(""); setLibraryOpen(true); break;
      case "delete": setLibraryError(""); setProjectDialog("delete"); break;
      case "wizard": setWizard(true); break;
      case "quick": setQuickOpen(true); break;
      case "import": inputRef.current?.click(); break;
      case "screenshot": setScreenshotOpen(true); break;
      case "export": download(`${safeName(active.name)}.json`, exportProject(active)); break;
      case "encrypted-backup": setBackupOpen(true); break;
      case "netbox": setNetboxOpen(true); break;
      case "cloud": if (cloudConfigured) setCloudOpen(true); break;
      case "report": setReportOpen(true); break;
    }
  }
  const projectControls = (
    <div className="project-menu-actions">
      <label className="project-menu-switch" htmlFor="projects">{t("Projet actif")}
        <select id="projects" value={active.id} onChange={(e) => {
          if (!switchProject(e.target.value)) return;
          setProjectMenuOpen(false);
          setSearchOpen(false);
        }}>
          {store.projects.map(p => <option key={p.id} value={p.id}>{p.folder ? `${p.folder} / ` : ""}{p.name}</option>)}
        </select>
      </label>
      <ProjectMenuActions availability={projectAvailability} run={runProjectAction}/>
    </div>
  );
  return (
    <div className={`studio ${mobile ? "studio-mobile" : "studio-desktop"}`}>
      <header className="topbar">
        <div className="brand">
          <div className="brand-mark">
            <Network size={21} strokeWidth={1.7} />
          </div>
          <div>
            <strong>Network Studio</strong>
            <span className="app-version">v{version}</span>
          </div>
        </div>
        <div className="studio-header-actions">
          <div className="project-menu-anchor" ref={projectMenuAnchor}>
            <button className="secondary project-menu-button" aria-label={t("Menu du projet")} aria-expanded={projectMenuOpen} onClick={() => setProjectMenuOpen(open => !open)}>
              <FolderOpen size={18} />{!mobile && <><span>{t("Projet")}</span><ChevronDown size={14}/></>}
            </button>
            {projectMenuOpen && <PopupMenu anchor={projectMenuAnchor} label={t("Menu du projet")} close={() => setProjectMenuOpen(false)} className="project-popup">{projectControls}</PopupMenu>}
          </div>
          <button className="secondary search-action-button" aria-label={language === "fr" ? "Rechercher une action" : "Find an action"} onClick={() => setSearchOpen(true)}>
            <Search size={19}/>{!mobile && <><span>{language === "fr" ? "Recherche" : "Search"}</span><kbd>Ctrl K</kbd></>}
          </button>
          <div className="app-settings-anchor" ref={settingsAnchor}>
            <button className="secondary theme-toggle" aria-label={language==="fr"?"Paramètres de l’application":"Application settings"} title={language==="fr"?"Paramètres":"Settings"} aria-expanded={settingsOpen} onClick={()=>setSettingsOpen(value=>!value)}><Settings2 size={18}/></button>
            {settingsOpen&&<PopupMenu anchor={settingsAnchor} label={language==="fr"?"Paramètres":"Settings"} close={()=>setSettingsOpen(false)} className="app-settings-menu">
              <LanguageSelector/>
              <div className="appearance-settings"><span>{language==="fr"?"Apparence":"Appearance"}</span><div role="group" aria-label={language==="fr"?"Thème":"Theme"}>
                <button type="button" aria-pressed={theme==="light"} onClick={()=>setTheme("light")}><Sun size={16}/>{language==="fr"?"Clair":"Light"}</button>
                <button type="button" aria-pressed={theme==="dark"} onClick={()=>setTheme("dark")}><Moon size={16}/>{language==="fr"?"Sombre":"Dark"}</button>
              </div></div>
            </PopupMenu>}
          </div>
        </div>
        <input
            ref={inputRef}
            type="file"
            accept=".json,application/json"
            hidden
            onChange={(e) => void importFile(e.target.files?.[0])}
          />
      </header>
      {initial.unreadable !== null && <div className="storage-recovery" role="alert"><span>{language === "fr" ? "La sauvegarde locale est illisible. La copie d’origine est conservée ; les modifications de cette session doivent être exportées." : "The local save is unreadable. The original copy is preserved; export changes from this session."}</span><button className="secondary" onClick={() => download("network-studio-recovery.json", initial.unreadable!)}>{language === "fr" ? "Exporter la sauvegarde" : "Export saved data"}</button></div>}
      {storageConflict && initial.unreadable === null && <div className="storage-recovery" role="alert"><span>{language === "fr" ? "Les données locales ont changé dans un autre onglet. Exportez votre travail en cours avant de recharger. La sauvegarde récente est conservée." : "Local data changed in another tab. Export your current work before reloading. The newer save is preserved."}</span></div>}
      {error && (
        <div className="error" role="alert">
          {error}
          <button className="icon-button" onClick={() => setError("")}>
            <X size={15} />
          </button>
        </div>
      )}
      <Workspace
        key={active.id}
        project={active}
        mobile={mobile}
        saveStatus={storageError ? "error" : savedRevision === store ? "saved" : "pending"}
        searchOpen={searchOpen}
        closeSearch={() => setSearchOpen(false)}
        onProjectAction={runProjectAction}
        projectAvailability={projectAvailability}
        onSave={(topology) => updateProject(active.id, { topology })}
        onRename={(name) => updateProject(active.id, { name })}
        onDraftChange={markDraft}
        onCreateProject={(project) => { void createLocalProject({ ...project, topology: layoutTopology(project.topology, mobile ? "vertical" : "horizontal") }); }}
      />
      {libraryOpen && <DeferredPanel><ProjectLibrary store={store} close={() => setLibraryOpen(false)} change={changeLibrary} error={libraryError}
        open={id => { if (switchProject(id)) setLibraryOpen(false); }}
        blank={blankProject} backup={project => download(`${safeName(project.name)}.json`, exportProject(project))} download={download}/></DeferredPanel>}
      {screenshotOpen && <Modal title={language === "fr" ? "Importer un schéma depuis une image" : "Import diagram from an image"} close={() => setScreenshotOpen(false)} wide><DeferredPanel><ScreenshotImport create={async project => { if (!await changeLibrary(current => addProject(current, project))) throw new Error(language === "fr" ? "Impossible d’enregistrer le projet local." : "Could not save the local project."); setScreenshotOpen(false); }}/></DeferredPanel></Modal>}
      {backupOpen && <Modal title={language === "fr" ? "Sauvegarde chiffrée" : "Encrypted backup"} close={() => setBackupOpen(false)} wide><DeferredPanel><EncryptedBackup project={active} download={download} restore={async project => { ensureVendors(project); if (!await changeLibrary(current => addProject(current, { ...project, id: crypto.randomUUID() }))) throw new Error(language === "fr" ? "Impossible d’enregistrer la copie locale." : "Could not save the local copy."); setBackupOpen(false); }}/></DeferredPanel></Modal>}
      {projectDialog === "rename" && <Modal title={language === "fr" ? "Renommer le projet" : "Rename project"} close={() => setProjectDialog(null)}>
        <form className="project-management-form" onSubmit={event => {
          event.preventDefault();
          if (!projectName.trim()) return;
          updateProject(active.id, { name: projectName.trim() });
          setProjectDialog(null);
        }}>
          <label>{language === "fr" ? "Nom du projet" : "Project name"}<input autoFocus value={projectName} onChange={event => setProjectName(event.target.value)} required/></label>
          <button type="submit" className="primary" disabled={!projectName.trim()}>{language === "fr" ? "Enregistrer" : "Save"}</button>
        </form>
      </Modal>}
      {projectDialog === "delete" && <Modal title={language === "fr" ? "Supprimer le projet" : "Delete project"} close={() => setProjectDialog(null)}>
        <div className="project-management-form">
          <p>{language === "fr" ? "Placer le projet local dans la corbeille" : "Move local project to trash"} <strong>{active.name}</strong> ?</p>
          <p>{language === "fr" ? "Vous pourrez le restaurer depuis la bibliothèque de projets." : "You can restore it from the project library."}</p>
          <button className="secondary" onClick={() => download(`${safeName(active.name)}.json`, exportProject(active))}>{language === "fr" ? "Télécharger la sauvegarde" : "Download backup"}</button>
          {libraryError && <p role="alert" className="library-error">{libraryError}</p>}
          <div className="project-management-buttons">
            <button className="secondary" onClick={() => setProjectDialog(null)}>{language === "fr" ? "Annuler" : "Cancel"}</button>
            <button className="danger" onClick={async () => {
              if (await changeLibrary(current => moveProject(current, active.id, "projects", "trash", blankProject()))) {
                setError("");
                setProjectDialog(null);
              }
            }}>{language === "fr" ? "Mettre à la corbeille" : "Move to trash"}</button>
          </div>
        </div>
      </Modal>}
      {quickOpen && (
        <Modal title={t("Configuration rapide")} close={() => setQuickOpen(false)} wide>
          <DeferredPanel><QuickSwitch onCreate={async project => { if (await createLocalProject(project)) setQuickOpen(false); }}/></DeferredPanel>
          {libraryError && <p className="error" role="alert">{libraryError}</p>}
        </Modal>
      )}
      {wizard && (
        <Modal
          title={t("Créer mon réseau avec l’assistant")}
          close={() => setWizard(false)}
          wide
        >
          <DeferredPanel><ProjectWizard
            create={async (project) => {
              const topology = !mobile && sitesOf(project.topology).length > 1
                ? project.topology
                : layoutTopology(project.topology, mobile ? "vertical" : "horizontal");
              if (await createLocalProject({ ...project, topology })) setWizard(false);
            }}
          /></DeferredPanel>
          {libraryError && <p className="error" role="alert">{libraryError}</p>}
        </Modal>
      )}
      {cloudOpen && (
        <DeferredPanel><CloudProjects
          project={active}
          close={() => setCloudOpen(false)}
          onImport={async (project) => {
            ensureVendors(project);
            if (!await createLocalProject(project)) throw new Error(language === "fr" ? "Impossible d’enregistrer la copie locale." : "Could not save the local copy.");
            setCloudOpen(false);
          }}
        /></DeferredPanel>
      )}
      {netboxOpen && (
        <Modal title={t("Échange NetBox")} close={() => setNetboxOpen(false)} wide>
          <DeferredPanel><NetBoxExchange topology={active.topology} onImport={async (topology) => {
            const project = importProject(exportProject({ id: crypto.randomUUID(), name: t("Projet importé NetBox"), topology: layoutTopology(topology) }));
            ensureVendors(project);
            if (!await createLocalProject(project)) throw new Error(language === "fr" ? "Impossible d’enregistrer la copie locale." : "Could not save the local copy.");
            setNetboxOpen(false);
          }}/></DeferredPanel>
        </Modal>
      )}
      {reportOpen && (
        <DeferredPanel><ReportDialog project={active} onSave={(dossier) => updateProject(active.id, { dossier })} close={() => setReportOpen(false)} /></DeferredPanel>
      )}
    </div>
  );
}
function Workspace({
  project,
  mobile,
  saveStatus,
  onSave,
  onRename,
  onCreateProject,
  onDraftChange,
  searchOpen,
  closeSearch,
  onProjectAction,
  projectAvailability,
}: {
  project: Project;
  mobile: boolean;
  saveStatus: "saved" | "pending" | "error";
  onSave: (topology: Topology) => void;
  onRename: (name: string) => void;
  onCreateProject: (project: Project) => void;
  onDraftChange: (id: string, dirty: boolean) => void;
  searchOpen: boolean;
  closeSearch: () => void;
  onProjectAction: (id: ProjectActionId) => void;
  projectAvailability: Availability;
}) {
  const { t, language } = useLanguage();
  const [canvasView, setCanvasView] = useState<CanvasTab>(()=>project.topology.nodes.length>150&&sitesOf(project.topology).length>1?"sites":"physical");
  const pages = useWorkspacePages(canvasView, mobile);
  const { activate: activatePage } = pages;
  const [splitRatio, setSplitRatio] = useState(50);
  const [draggedTab, setDraggedTab] = useState<string|null>(null);
  const physicalVisible = pages.isVisible("physical");
  const [physicalVisited, setPhysicalVisited] = useState(physicalVisible);
  if (physicalVisible && !physicalVisited) setPhysicalVisited(true);
  const splitActive = pages.split;
  const tabBar = useRef<HTMLElement>(null);
  const secondTabBar = useRef<HTMLElement>(null);
  useEffect(() => {
    for(const bar of [tabBar.current,secondTabBar.current]) {
      const current=bar?.querySelector('[aria-current="page"]');
      if(!bar||!current)continue;
      const bounds=current.getBoundingClientRect(), container=bar.getBoundingClientRect();
      if(bounds.right>container.right)bar.scrollLeft+=bounds.right-container.right+30;
      else if(bounds.left<container.left)bar.scrollLeft-=container.left-bounds.left;
    }
  }, [pages.active, pages.pages.length]);
  function dropTab(event:DragEvent, group:EditorGroup, before?:string, direction?:SplitDirection) {
    const id=event.dataTransfer.getData("application/x-network-studio-tab");
    if(!id)return;
    event.preventDefault();event.stopPropagation();
    pages.move(id,group,before,direction);
    if(isCanvasTab(id))setCanvasView(id);
    setDraggedTab(null);
  }
  function selectTab(id:string) {
    activatePage(id);
    if(isCanvasTab(id))setCanvasView(id);
  }
  const [workspacePanel, setWorkspacePanel] = useState<"catalog" | "connect" | null>(null);
  const [kindFilter, setKindFilter] = useState<DeviceKind | "all">("all");
  const [dockView, setDockView] = useState<"catalog" | "outline">(() => project.topology.nodes.length ? "outline" : "catalog");
  const [propertiesOpen, setPropertiesOpen] = useState(false);
  const [checksOpen, setChecksOpen] = useState(false);
  const [outputTab, setOutputTab] = useState<"diagnostics" | "scripts">("diagnostics");
  const [propertyTab, setPropertyTab] = useState<"summary" | "ports">("summary");
  const [quickPort, setQuickPort] = useState<{id:string; name:string} | null>(null);
  const [connectOrigin, setConnectOrigin] = useState<{id:string;name:string}|null>(null);
  const [bulkDeviceId, setBulkDeviceId] = useState<string | null>(null);
  const [canvasNotice, setCanvasNotice] = useState("");
  const [bundleCables, setBundleCables] = useState(() => {
    try { return localStorage.getItem("network-studio-bundle-cables") === "true"; } catch { return false; }
  });
  const [editorMenu, setEditorMenu] = useState<"edit" | "view" | Stage | null>(null);
  const editorMenuAnchor = useRef<HTMLDivElement>(null);
  const [dockWidth, setDockWidth] = useState(()=>{try{const size=Number(localStorage.getItem("network-studio-navigation-width"));return size>=190&&size<=380?size:238;}catch{return 238;}});
  useEffect(()=>{try{localStorage.setItem("network-studio-navigation-width",String(dockWidth));}catch{/* optional preference */}},[dockWidth]);
  const [outlineSearch,setOutlineSearch]=useState("");
  const [collapsedOutlineSites,setCollapsedOutlineSites]=useState<string[]>(()=>project.topology.nodes.length > 150 ? sitesOf(project.topology).slice(1).map(site=>site.id) : []);
  const dockTabRef=useRef<HTMLButtonElement>(null);
  const [topology, setTopology] = useState(project.topology),
    ref = useRef(project.topology),
    [history, setHistory] = useState(() =>
      createHistory(snapshotTopology(project.topology)),
    ),
    historyRef = useRef(history);
  const [multiSelect, setMultiSelect] = useState(false);
  const [cableInspectorIds, setCableInspectorIds] = useState<string[] | null>(null);
  const [cableLabelStore] = useState(createCableLabelStore);
  const [cableRouteStore] = useState(createCableRouteStore);
  useEffect(() => () => cableRouteStore.dispose(), [cableRouteStore]);
  const [focusedCableId, setFocusedCableId] = useState<string | null>(null);
  const [focusedLogicalId,setFocusedLogicalId]=useState<string|null>(null);
  const [editingCableRoute, setEditingCableRoute] = useState(false);
  const [alignmentGuides,setAlignmentGuides]=useState<AlignmentGuide[]>([]);

  const architectureProject=useMemo(()=>({...project,topology:history.present}),[project,history.present]);
  const [zoom, setZoom] = useState(()=>project.topology.nodes.length>150 ? .15 : 1);
  const [camera,setCamera]=useState<{x:number;y:number;zoom:number;width:number;height:number}|null>(null);
  const [selection, setSelection] = useState<string[]>([]);
  const [clipboard, setClipboard] = useState<string[]>([]);
  const [confirmRemove, setConfirmRemove] = useState(false);
  type WorkflowPage = "preparation" | "scripts" | "plan" | "simulation";
  const [workflowPages, setWorkflowPages] = useState<WorkflowPage[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null),
    [vendorFilter, setVendorFilter] = useState("all"),
    [search, setSearch] = useState(""),
    [preparation, setPreparation] = useState<ReturnType<typeof prepareDeployment> | null>(null),
    [preparedRevision, setPreparedRevision] = useState(""),
    [qualificationMode, setQualificationMode] = useState<QualificationMode>("lab"),
    [qualificationEvidence, setQualificationEvidence] = useState<Record<string, TestEvidence>>({}),
    [exportingDossier, setExportingDossier] = useState(false),
    [dossierDownload, setDossierDownload] = useState<{ url: string; filename: string } | null>(null),
    [configs, setConfigs] = useState<Configuration[]>([]),
    [configIndex, setConfigIndex] = useState(0),
    [error, setError] = useState(""),
    [copied, setCopied] = useState(false);
  const revisionRequired = workflowPages.includes("preparation") || workflowPages.includes("scripts");
  const currentRevision = useMemo(() => revisionRequired ? exportProject({ ...project, topology: history.present }) : "", [revisionRequired, project, history.present]);
  const preparationStale = workflowPages.includes("preparation") && preparedRevision !== currentRevision;
  const scriptsStale = workflowPages.includes("scripts") && preparedRevision !== currentRevision;
  const dossierRequest = useRef(0);
  const [cachedPreparation, setCachedPreparation] = useState<{ topology: Topology; result: ReturnType<typeof prepareDeployment> | null } | null>(null);
  function prepareSnapshot(snapshot: Topology) {
    if (cachedPreparation?.topology === snapshot && cachedPreparation.result) return cachedPreparation.result;
    const result = prepareDeployment(snapshot);
    setCachedPreparation({ topology: snapshot, result });
    return result;
  }
  useEffect(() => {
    return () => {
      if (dossierDownload) URL.revokeObjectURL(dossierDownload.url);
    };
  }, [dossierDownload]);
  useEffect(() => () => { dossierRequest.current++; }, []);
  type ToolPanel =
    | "sites"
    | "security"
    | "change"
    | "ipam"
    | "physical"
    | "monitor"
    | "diagrams"
    | "flow-policies"
    | "ipv6"
    | "lab"
    | "materials"
    | "inventory-export"
    | "learning"
    | "acceptance"
    | "agency"
    | "productivity";
  const [toolPanels, setToolPanels] = useState<ToolPanel[]>([]);
  const [documentation, setDocumentation] = useState<{topic?:string}|null>(() => documentationRequestFromHash(location.hash));
  const openDocumentation = useCallback((topic?:string) => {
    setDocumentation(current => topic === undefined && current ? current : {topic});
    activatePage("documentation");
    if (topic !== undefined || !documentationRequestFromHash(location.hash)) replaceDocumentationHash(topic);
  }, [activatePage]);
  const closeDocumentation = useCallback(() => {
    setDocumentation(null);
    if (documentationRequestFromHash(location.hash)) {
      const url = new URL(location.href);
      url.hash = "";
      window.history.replaceState(window.history.state, "", url);
    }
  }, []);
  useEffect(() => {
    const onHashChange = () => {
      const request = documentationRequestFromHash(location.hash);
      if (request) openDocumentation(request.topic);
    };
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, [openDocumentation]);
  const [devicePages, setDevicePages] = useState<{id:string; port?:string; target?:DeviceAction; navigation?:number}[]>([]);
  const [siteFocus,setSiteFocus] = useState<Extract<AuditTarget,{kind:"sites"}>|undefined>();
  const [siteFilter, setSiteFilter] = useState("all");
  const [base, setBase] = useState("192.168.1.0"),
    [prefix, setPrefix] = useState(24),
    [groups, setGroups] = useState("USERS:100, VOICE:50, IOT:20"),
    [plan, setPlan] = useState<PlannedSubnet[]>(project.topology.plan ?? []);
  const [protocol, setProtocol] = useState<"icmp" | "tcp" | "udp">("icmp");
  const [destinationPort, setDestinationPort] = useState(443);
  const [sourcePort, setSourcePort] = useState(49152);
  const probe: FlowProbe = protocol === "icmp" ? { protocol } : { protocol, sourcePort, destinationPort };
  const [source, setSource] = useState(""),
    [target, setTarget] = useState(""),
    [failureEdge, setFailureEdge] = useState(""),
    [baseline, setBaseline] = useState<SimulationResult | null>(null),
    [simulation, setSimulation] = useState<SimulationResult | null>(null);
  const instance = useRef<ReactFlowInstance<NetworkNode, Edge> | null>(null);
  const flowViewport = useRef<HTMLDivElement>(null);
  const pendingOutlineFocus=useRef<string|null>(null);
  const centerOutlineDevice=useCallback(()=>{
    const id=pendingOutlineFocus.current,flow=instance.current,element=flowViewport.current;
    if(!id||!flow?.viewportInitialized||!element)return;
    const node=ref.current.nodes.find(item=>item.id===id);
    if(!node)return;
    const internal=flow.getInternalNode(id),face=deviceFaceLayout(node.data);
    const position=internal?.internals.positionAbsolute??node.position;
    const width=internal?.measured.width??face.width,height=internal?.measured.height??face.height;
    const targetZoom=Math.max(.025,Math.min(1.25,(element.clientWidth-64)/width,(element.clientHeight-64)/height));
    pendingOutlineFocus.current=null;
    void flow.setCenter(position.x+width/2,position.y+height/2,{zoom:targetZoom});
  },[]);
  const dockedCatalog = !mobile;
  useEffect(() => {
    const element=flowViewport.current;
    if(!element||!physicalVisible)return;
    let previousSize = { width: element.clientWidth, height: element.clientHeight };
    const observer=new ResizeObserver(()=>{
      const width=element.clientWidth,height=element.clientHeight;
      const flow = instance.current;
      const viewport = flow?.getViewport();
      const dx = (width-previousSize.width)/2, dy = (height-previousSize.height)/2;
      previousSize = {width,height};
      if(!viewport||!flow)return;
      // Dock changes keep the same world point at the center of the canvas.
      const centered = {...viewport,x:viewport.x+dx,y:viewport.y+dy};
      if(dx||dy)void flow.setViewport(centered);
      setCamera(previous=>previous&&previous.width===width&&previous.height===height&&previous.x===centered.x&&previous.y===centered.y&&previous.zoom===centered.zoom?previous:{...centered,width,height});
    });
    observer.observe(element);
    return ()=>observer.disconnect();
  }, [physicalVisible]);
  const { nodes, edges } = topology;
  const sites = sitesOf(topology);
  const visibleSite = sites.some((site) => site.id === siteFilter)
    ? siteFilter
    : "all";
  const graphIndex = useMemo(() => {
    const byId = new Map(history.present.nodes.map(node => [node.id, node]));
    const siteList = sitesOf(history.present);
    const sitesById = new Map(siteList.map(site => [site.id, site]));
    const siteById = new Map(history.present.nodes.map(node => [node.id, sitesById.get(node.data.siteId ?? "") ?? siteList[0]]));
    const occupied = new Map<string, string[]>();
    for (const edge of history.present.edges) {
      for (const [id, port] of [[edge.source, edge.sourceHandle], [edge.target, edge.targetHandle]] as const) {
        if (!port) continue;
        const ports = occupied.get(id) ?? [];
        ports.push(port);
        occupied.set(id, ports);
      }
    }
    const logicalPorts=new Map<string,string>();
    for(const link of history.present.siteLinks??[])for(const id of [link.source,link.target]){
      const port=byId.get(id)?.data.ports[0]?.name;
      if(port)logicalPorts.set(id,port);
    }
    return { byId, siteById, occupied, logicalPorts, cableGroups: groupPhysicalCables(history.present,bundleCables), portMedia: portMediaPresentation(history.present) };
  }, [history.present,bundleCables]);
  const visible = useCallback((id: string) => visibleSite === "all" || graphIndex.siteById.get(id)?.id === visibleSite, [visibleSite, graphIndex]);
  const focusedCable = useMemo(() => edges.find(edge => edge.id === focusedCableId && visible(edge.source) && visible(edge.target)), [edges, focusedCableId, visible]);
  const activeLogicalId=history.present.siteLinks?.some(link=>`logical-${link.id}`===focusedLogicalId&&visible(link.source)&&visible(link.target))?focusedLogicalId:null;
  const manualRoutes = useMemo(()=>new Map(history.present.cableRoutes?.map(route=>[route.edgeId,route.points])),[history.present.cableRoutes]);
  const visibleConnectionNodes=useMemo(()=>history.present.nodes.filter(node=>visible(node.id)),[history.present.nodes,visible]);
  const visibleCableIds = useMemo(() => edges.filter(edge => visible(edge.source) && visible(edge.target)).map(edge => edge.id), [edges, visible]);
  // Commit obstacle positions when dragging ends. Individual endpoints still follow the pointer.
  const visibleNodes = useMemo(() => nodes.filter(node => visible(node.id)), [nodes, visible]);
  const measuredSizes = useMemo(() => JSON.stringify(visibleNodes.map(node => [node.id, node.measured?.width, node.measured?.height])), [visibleNodes]);
  const obstacleGeometry = useMemo(() => {
    const sizes = new Map((JSON.parse(measuredSizes) as [string, number | null, number | null][]).map(([id, width, height]) => [id, { width, height }]));
    return JSON.stringify(visibleConnectionNodes.map(node => {
      const face = deviceFaceLayout(node.data), size = sizes.get(node.id);
      return { id: node.id, siteId: graphIndex.siteById.get(node.id)?.id, ...node.position, width: size?.width ?? face.width, height: size?.height ?? face.height };
    }));
  }, [visibleConnectionNodes, measuredSizes, graphIndex]);
  const cableObstacles=useMemo<import("./network/cableRoutePlanner").CableObstacle[]>(()=>JSON.parse(obstacleGeometry),[obstacleGeometry]);
  const selected = nodes.find(node => node.id === selectedId && visible(node.id));
  const selectedIds = useMemo(() => selection.filter(id => graphIndex.byId.has(id) && visible(id)), [selection, graphIndex, visible]);
  const render = useCallback((next: Topology) => {
    ref.current = next;
    setTopology(next);
  }, []);
  const save = useCallback((next: Topology) => {
    next = prunePhysical(next);
    const clean = snapshotTopology(next),
      previous = historyRef.current,
      updated = recordHistory(previous, clean);
    historyRef.current = updated;
    render(next);
    if (updated === previous) return;
    setHistory(updated);
    onSave(clean);
    setSimulation(null);
    setBaseline(null);
    setFailureEdge("");
  }, [render,onSave]);
  const setCableWaypoints = useCallback((edgeId:string, points:CableWaypoint[]) => {
    if (!ref.current.edges.some(edge=>edge.id===edgeId) || points.length>32 ||
      points.some(point=>!Number.isFinite(point.x)||!Number.isFinite(point.y)||Math.abs(point.x)>1_000_000||Math.abs(point.y)>1_000_000)) return;
    if(points.some(point=>cableObstacles.some(box=>point.x>box.x&&point.x<box.x+box.width&&point.y>box.y&&point.y<box.y+box.height))){setError(language==="fr"?"Les points de passage doivent rester hors des équipements.":"Place waypoints outside devices.");return;}
    const cableRoutes=(ref.current.cableRoutes??[]).filter(route=>route.edgeId!==edgeId);
    if(points.length) cableRoutes.push({edgeId,points});
    save({...ref.current,cableRoutes});
  }, [save,cableObstacles,language]);
  const moveCableWaypoint = useCallback((index:number,point:CableWaypoint) => {
    if (!focusedCableId) return;
    const points=ref.current.cableRoutes?.find(route=>route.edgeId===focusedCableId)?.points;
    if(points) setCableWaypoints(focusedCableId,points.map((value,i)=>index===i ? point : value));
  }, [focusedCableId,setCableWaypoints]);
  function restore(direction: "undo" | "redo") {
    const updated =
      direction === "undo"
        ? undoHistory(historyRef.current)
        : redoHistory(historyRef.current);
    if (updated === historyRef.current) return;
    historyRef.current = updated;
    setHistory(updated);
    render(updated.present);
    onSave(updated.present);
    setSelectedId(null);
    setSelection([]);
    setFocusedCableId(null); setFocusedLogicalId(null); setEditingCableRoute(false); setAlignmentGuides([]);
    setPlan(updated.present.plan ?? []);
    setSimulation(null);
    setBaseline(null);
    setFailureEdge("");
  }
  function onNodesChange(changes: NodeChangeset<NetworkNode>) {
    const current = ref.current,
      alterations = changes.toArray(),
      applied = changes.applyTo(current.nodes),
      moved = alterations.filter(change=>change.type==="position"),
      moving = moved.length===1 && selectedIds.length<=1 ? applied.find(node=>node.id===moved[0].id) : undefined,
      aligned = moving ? canvasAlignment(moving,applied.filter(node=>visible(node.id)),Math.min(20,8/Math.max(.25,zoom))) : undefined,
      nodes = aligned && moved[0].dragging===false ? applied.map(node=>node.id===aligned.node.id?aligned.node:node) : applied,
      removed = alterations.some(change => change.type === "remove"),
      ids = new Set(nodes.map((n) => n.id)),
      next = {
        ...current,
        nodes,
        edges: removed ? current.edges.filter(
          (e) => ids.has(e.source) && ids.has(e.target),
        ) : current.edges,
        ...(current.siteLinks && removed
          ? {
              siteLinks: current.siteLinks.filter(
                (link) => ids.has(link.source) && ids.has(link.target),
              ),
            }
          : {}),
      };
    if(moved.length)setAlignmentGuides(moved[0].dragging===true?aligned?.guides??[]:[]);
    if (
      alterations.some(
          (c) =>
            c.type === "remove" ||
            c.type === "add" ||
            (c.type === "position" && c.dragging !== true),
        )
    )
      save(next);
    else render(next);
  }
  function onEdgesChange(changes: EdgeChangeset<Edge>) {
    const next = { ...ref.current, edges: changes.applyTo(ref.current.edges) };
    if (changes.toArray().some((c) => c.type === "remove" || c.type === "add"))
      save(next);
    else render(next);
  }
  function addDevice(
    kind: DeviceKind,
    vendor: string,
    position?: { x: number; y: number },
    profile?: string,
  ) {
    setCanvasView("physical");activatePage("physical");
    const current = ref.current;
    let index = 1;
    while (
      current.nodes.some(
        (n) => n.data.hostname === `${kinds[kind].prefix}${index}`,
      )
    )
      index++;
    const bounds = flowViewport.current?.getBoundingClientRect();
    const center = instance.current?.screenToFlowPosition({
      x: bounds ? bounds.left + bounds.width / 2 : window.innerWidth / 2,
      y: bounds ? bounds.top + bounds.height / 2 : window.innerHeight / 2,
    }) ?? { x: 80, y: 100 };
    const node = makeNode(crypto.randomUUID(), kind, `${kinds[kind].prefix}${index}`, 0, 0, vendor, profile);
    const existing = (instance.current?.getNodes() ?? current.nodes).filter(item => visible(item.id));
    node.position = position ? snapCanvasPosition(position) : placeNewCanvasNode(existing, node, center);
    node.data.siteId = visibleSite !== "all" ? visibleSite : sites[0].id;
    save({ ...current, nodes: [...current.nodes, node] });
    setSelectedId(node.id);
    setSelection([node.id]);
    activatePage(null); setQuickPort(null);
    setPropertyTab("summary");
    setError("");
  }
  function drop(event: DragEvent) {
    event.preventDefault();
    try {
      const { kind, vendor, profile } = JSON.parse(
        event.dataTransfer.getData("application/network-device"),
      ) as { kind: DeviceKind; vendor: string; profile?: string };
      if (vendors[vendor]?.deviceKinds.includes(kind))
        addDevice(
          kind,
          vendor,
          instance.current?.screenToFlowPosition({
            x: event.clientX,
            y: event.clientY,
          }),
          profile,
        );
    } catch {
      /* unrelated drag */
    }
  }
  function validConnection(c: Connection | Edge) {
    return canConnectPorts(ref.current, c) && compatibleMedia(ref.current, c.source, c.sourceHandle, c.target, c.targetHandle).length > 0;
  }
  function connect(c: Connection, medium?: Medium, autoTrunk = true) {
    if (!validConnection(c)) return false;
    const current = ref.current;
    const choices = compatibleMedia(current, c.source, c.sourceHandle, c.target, c.targetHandle);
    if (medium && !choices.includes(medium)) return false;
    const support = medium ?? (choices.length === 1 ? choices[0] : undefined);
    const edge: Edge = { ...c, id: crypto.randomUUID() };
    const plan = current.physical ?? emptyPhysical();
    const trunk = autoTrunk ? proposeAutoTrunk(current,c) : undefined;
    save({
      ...current,
      edges: addEdge(edge, current.edges),
      ...(support ? { physical: { ...plan, cables: [...plan.cables, { edgeId: edge.id, medium: support }] } } : {}),
      nodes: current.nodes.map((node) => {
        const handles = [node.id === c.source ? c.sourceHandle : null, node.id === c.target ? c.targetHandle : null].filter(Boolean);
        return handles.length
          ? {
              ...node,
              data: {
                ...node.data,
                ports: (trunk && node.id===c.source ? trunk.sourcePorts : trunk && node.id===c.target ? trunk.targetPorts : node.data.ports).map((p) =>
                  handles.includes(p.name) ? { ...p, enabled: true } : p,
                ),
              },
            }
          : node;
      }),
    });
    const endpointNames = `${current.nodes.find(node=>node.id===c.source)?.data.hostname} ${c.sourceHandle} ↔ ${current.nodes.find(node=>node.id===c.target)?.data.hostname} ${c.targetHandle}`;
    if (trunk) setCanvasNotice(language==="fr" ? `Trunk créé · ${endpointNames} · VLAN ${trunk.vlans.join(", ")}${trunk.omitted.length ? ` · VLAN absents d’un switch : ${trunk.omitted.join(", ")}` : ""}` : `Trunk created · ${endpointNames} · VLAN ${trunk.vlans.join(", ")}${trunk.omitted.length ? ` · VLANs missing on one switch: ${trunk.omitted.join(", ")}` : ""}`);
    else if(c.source===c.target)setCanvasNotice(language==="fr" ? "Raccordement local créé. Vérifiez le risque de boucle L2, les VLAN et STP." : "Local patch created. Check L2 loop risk, VLANs and STP.");
    else setCanvasNotice(language==="fr" ? "Liaison créée." : "Link created.");
    return true;
  }
  function updateDeviceById(id: string, patch: Partial<Device>) {
    const current = ref.current;
    save({
      ...current,
      nodes: current.nodes.map((node) =>
        node.id === id ? { ...node, data: { ...node.data, ...patch } } : node,
      ),
    });
  }
  function closeWorkflow(which: WorkflowPage) {
    setWorkflowPages(current => current.filter(page=>page!==which));
    if (which==="preparation" || which==="scripts") {
      dossierRequest.current++;
      setDossierDownload(null);
      setExportingDossier(false);
    }
  }
  function open(which: WorkflowPage) {
    if (which==="preparation" || which==="scripts") {
      dossierRequest.current++;
      setDossierDownload(null);
      setExportingDossier(false);
      setWorkflowPages(current=>[...current.filter(page=>page!=="preparation"&&page!=="scripts"),which]);
    } else {
      setWorkflowPages(current=>current.includes(which)?current:[...current,which]);
    }
    activatePage("workflow:"+which);
    setError("");
  }
  function reviewDeployment() {
    try {
      const revision = exportProject({ ...project, topology: ref.current });
      if (revision !== preparedRevision) {
        setQualificationEvidence({});
        setQualificationMode("lab");
      }
      setPreparation(prepareSnapshot(historyRef.current.present));
      setPreparedRevision(revision);
      open("preparation");
    } catch (e) {
      setError((e as Error).message);
    }
  }
  function generate() {
    if (!preparation || preparation.findings.some((issue) => issue.severity === "error")) return;
    if (preparedRevision !== exportProject({ ...project, topology: ref.current })) {
      reviewDeployment();
      return;
    }
    if (qualificationMode === "intervention" && interventionBlockers(ref.current, qualificationEvidence).length) return;
    setConfigs(preparation.configurations);
    setConfigIndex(0);
    setCopied(false);
    open("scripts");
  }
  async function zip() {
    const request = ++dossierRequest.current;
    setError("");
    setDossierDownload(null);
    try {
      if (preparedRevision !== exportProject({ ...project, topology: ref.current }))
        throw new Error("Le projet a changé. Vérifiez et générez de nouveau les fichiers.");
      const snapshot = { ...project, topology: snapshotTopology(ref.current) };
      setExportingDossier(true);
      const { createDeploymentDossier } = await import("./network/deploymentDossier");
      const revision = await projectRevision(snapshot);
      const dossier = await createDeploymentDossier(configs, snapshot, {
        mode: qualificationMode,
        revision,
        evidence: qualificationEvidence,
      }, await loadLabEvidence(snapshot, revision));
      if (request !== dossierRequest.current) return;
      const url = URL.createObjectURL(new Blob([Uint8Array.from(dossier).buffer], { type: "application/zip" }));
      setDossierDownload({
        url,
        filename: `${safeName(snapshot.name)}-${qualificationMode === "lab" ? "laboratoire" : "intervention"}.zip`,
      });
    } catch (e) {
      if (request === dossierRequest.current) setError((e as Error).message);
    } finally {
      if (request === dossierRequest.current) setExportingDossier(false);
    }
  }
  function calculate() {
    try {
      const entries = groups.split(",").map((item, i) => {
        const [name, size] = item.trim().split(":");
        return size === undefined
          ? { name: `Groupe ${i + 1}`, hosts: Number(name) }
          : { name: name.trim(), hosts: Number(size.trim()) };
      });
      if (
        entries.some((e) => !e.name) ||
        new Set(entries.map((e) => e.name.toLowerCase())).size !==
          entries.length
      )
        throw new Error("Les noms des groupes doivent être uniques.");
      entries.sort((a, b) => b.hosts - a.hosts);
      setPlan(
        allocateSubnets(
          base,
          prefix,
          entries.map((e) => e.hosts),
        ).map((s, i) => ({ ...s, name: entries[i].name })),
      );
      setError("");
    } catch (e) {
      setPlan([]);
      setError((e as Error).message);
    }
  }
  function applyPlan() {
    save({ ...ref.current, plan });
    closeWorkflow("plan");
  }
  const selectDevice = useCallback((id: string, port?: string, target?: DeviceAction) => {
    setFocusedCableId(null); setFocusedLogicalId(null); setEditingCableRoute(false); setSelectedId(id); setSelection([id]); setWorkspacePanel(current=>current==="catalog"?null:current);
    setQuickPort(null);
    setPropertiesOpen(false);
    setDevicePages(current => current.some(page => page.id === id) ? current.map(page=>page.id===id&&(port||target)?{id,port,target,navigation:(page.navigation??0)+1}:page) : [...current, {id, port, target}]);
    activatePage("device:"+id); setError("");
  }, [activatePage]);
  const editPortQuickly = useCallback((id:string,name:string) => {
    const node=ref.current.nodes.find(item=>item.id===id);
    const port=node?.data.ports.find(item=>item.name===name);
    if(!node || !port || !supportsQuickPort(node.data) || port.mode==="routed"){selectDevice(id,name);return;}
    setFocusedCableId(null);setFocusedLogicalId(null);setEditingCableRoute(false);setSelectedId(id);setSelection([id]);activatePage("physical");setQuickPort({id,name});
    setPropertiesOpen(true);activatePage("properties");
  },[selectDevice,activatePage]);
  function duplicateSelected(ids: string[]) {
    const result = duplicateCanvasSelection(ref.current, ids);
    if (!result.nodeIds.length) return;
    save(result.topology); setSelection(result.nodeIds); setSelectedId(result.nodeIds[0]);
    setError(language === "fr" ? "Copie créée. Vérifiez les adresses IP et les paramètres dupliqués avant de préparer les scripts." : "Copy created. Check duplicate IP addresses and settings before preparing scripts.");
  }
  function focusDevice(id: string) {
    setCanvasView("physical");activatePage("physical");
    const node = ref.current.nodes.find(item => item.id === id); if (!node) return;
    setSiteFilter(siteFor(ref.current, node.data).id); closeSearch(); selectDevice(id);
    setTimeout(() => void instance.current?.fitView({ ...fitOptions, nodes: [{ id }] }), 150);
  }
  const [readAudit] = useState(createTopologyAuditCache);
  const audit = useMemo(() => readAudit(history.present), [history.present, readAudit]);
  const issues = audit.diagnostics;
  const auditFindings = useMemo(() => audit.findings.filter(item => item.severity !== "info"), [audit.findings]);
  const auditCount = auditFindings.length;
  const saveLabel = saveStatus === "error" ? t("Stockage indisponible — exportez votre projet") : saveStatus === "pending" ? (language === "fr" ? "Sauvegarde en cours…" : "Saving…") : t("Sauvegarde locale");
  function followFinding(finding: {target?:AuditTarget}) {
    const target = finding.target;
    if (!target) return;
    if (target.kind === "sites") { setSiteFocus({...target}); showPanel("sites"); return; }
    if (target.kind === "link") {
      if (!ref.current.edges.some(edge => edge.id === target.id)) return;
      setCableInspectorIds([target.id]);
      activatePage("cables");
      return;
    }
    const node = ref.current.nodes.find(item => item.id === target.id);
    if (!node) return;
    setSiteFilter(siteFor(ref.current, node.data).id);
    const port = node.data.ports.find(item => item.name === target.port);
    if (port) { selectDevice(node.id, port.name); return; }
    const actions = deviceActions(node.data);
    if (target.page === "vpn" && !actions.some(action=>action.page === "vpn")) { setSiteFocus({kind:"sites"}); showPanel("sites"); return; }
    const general = actions.find(item => item.section === "general" && item.page === undefined);
    const action = target.page === "firmware" && general ? {...general,page:"firmware"} :
      actions.find(item => item.page === target.page && (target.page || item.section === "general")) ?? general;
    selectDevice(node.id, undefined, action);
  }

  const catalogEntries = useMemo(()=>{
    const normalize=(text:string)=>text.normalize("NFD").replace(/\p{Diacritic}/gu,"").toLowerCase();
    const tokens=normalize(search).trim().split(/\s+/).filter(Boolean);
    return Object.values(vendors).filter(v=>vendorFilter==="all"||v.id===vendorFilter).map(vendor=>({
      vendor, profiles:[...vendor.deviceKinds.map(kind=>({kind,id:undefined as string|undefined,name:t(kinds[kind].name)})),...(vendor.profiles??[])].filter(profile=>(kindFilter==="all"||profile.kind===kindFilter)&&tokens.every(token=>normalize(`${profile.name} ${vendor.name} ${profile.kind} ${t(kinds[profile.kind].name)}`).includes(token)))
    })).filter(entry=>entry.profiles.length);
  },[vendorFilter,kindFilter,search,t]);
  const catalogCount=catalogEntries.reduce((count,entry)=>count+entry.profiles.length,0);
  const endpoints = useMemo(() => nodes.filter(n => !["switch", "ap"].includes(n.data.kind)), [nodes]);
  const compactPorts=zoom<.4;
  const largePhysicalView = visibleConnectionNodes.length > 150;
  const detailCamera = largePhysicalView && !compactPorts ? camera : null;
  const nodeDetails = useMemo(() => {
    const multisite=sitesOf(history.present).length>1;
    return new Map((physicalVisited ? visibleConnectionNodes : []).map(node => {
      const size=deviceFaceLayout(node.data);
      const detailed = {
        ...node.data,
        compactPorts:false,
        compactHandles:false,
        logicalPort:graphIndex.logicalPorts.get(node.id),
        onEditPort: (port: string) => editPortQuickly(node.id, port),
        occupiedPorts: graphIndex.occupied.get(node.id) ?? [],
        portPresentation: graphIndex.portMedia.get(node.id),
        ...(multisite ? { siteLabel: graphIndex.siteById.get(node.id)?.name } : {}),
      };
      return [node.id, {size,detailed,compact:{...detailed,compactPorts:true,compactHandles:largePhysicalView}}];
    }));
  }, [physicalVisited, visibleConnectionNodes, history.present, graphIndex, editPortQuickly, largePhysicalView]);
  const nodePresentation=useMemo(()=>{
    return new Map((physicalVisited ? visibleConnectionNodes : []).map(node=>{
      const details=nodeDetails.get(node.id)!;
      const outside=detailCamera&&(
        (node.position.x+details.size.width)*detailCamera.zoom+detailCamera.x < -100 ||
        node.position.x*detailCamera.zoom+detailCamera.x > detailCamera.width+100 ||
        (node.position.y+details.size.height)*detailCamera.zoom+detailCamera.y < -100 ||
        node.position.y*detailCamera.zoom+detailCamera.y > detailCamera.height+100);
      const presentation=compactPorts||outside?details.compact:details.detailed;
      const focusedPorts=[focusedCable?.source===node.id?focusedCable.sourceHandle:undefined,focusedCable?.target===node.id?focusedCable.targetHandle:undefined].filter(Boolean);
      return [node.id,focusedPorts.length?{...presentation,focusedPorts}:presentation];
    }));
  },[physicalVisited,visibleConnectionNodes,nodeDetails,compactPorts,detailCamera,focusedCable]);
  const displayedNodes = useMemo(() => {
    const selectedSet = new Set(selectedIds);
    return physicalVisited ? visibleNodes.map(node => ({ ...node, selected: selectedSet.has(node.id), data: nodePresentation.get(node.id) ?? node.data })) : [];
  }, [physicalVisited, visibleNodes, selectedIds, nodePresentation]);
  function showPanel(next: ToolPanel) {
    setToolPanels(current => current.includes(next) ? current : [...current,next]);
    activatePage("tool:"+next);
    setError("");
  }
  const pickCable = useCallback((ids:string[],logicalId?:string,edit=false)=>{
    setSelection([]); setSelectedId(null);setQuickPort(null);
    if(logicalId) { setFocusedCableId(null);setEditingCableRoute(false);setCableInspectorIds(null);setFocusedLogicalId(logicalId);return; }
    setFocusedLogicalId(null);
    const available = new Set(ref.current.edges.map(edge => edge.id));
    const candidates=[...new Set(ids)].filter(id=>available.has(id));
    if(candidates.length===1){const id=candidates[0];setCableInspectorIds(null);setFocusedCableId(id);if(edit||id!==focusedCableId)setEditingCableRoute(edit); }
    else if(candidates.length){ setFocusedCableId(null);setEditingCableRoute(false);setCableInspectorIds(candidates); }
  },[focusedCableId]);
  const linkOverview = zoom < 0.55;
  const denseLabels = zoom < 1.25 && (visibleCableIds.length > 20 || (visibleCableIds.length >= 8 && visibleCableIds.length > visibleConnectionNodes.length * 1.5));
  const overviewLabelSize = zoom < 0.23 ? 0 : zoom < 0.35 ? 26 : zoom < 0.55 ? 20 : 12;
  const coloredEdges = useMemo(() => {
    const activePairs = new Set(simulation?.reachable ? simulation.path.slice(1).map((id, i) => JSON.stringify([id, simulation.path[i]].sort())) : []);
    function drawGroup(group: CableGroup, members: CableMember[], focused = false): Edge {
      const representative = members[0];
      const vlans = cableGroupVlans(members);
      const count = members.length;
      const active = activePairs.has(JSON.stringify([group.source, group.target]));
      const medium = group.medium;
      const mediumLabel = medium ? mediumNames[medium][language] : undefined;
      const vlanLabel = vlans.length > 3 ? `${vlans.length} VLAN` : vlans.length ? `VLAN ${vlans.join(", ")}` : undefined;
      const trunk = members.some(member => member.trunk) ? "Trunk" : undefined;
      const countLabel = count > 1 ? `${count} ${language === "fr" ? "liaisons" : "links"}` : undefined;
      const detailLabel = [countLabel, mediumLabel, vlanLabel, trunk].filter(Boolean).join(" · ");
      const compactLabel = [count > 1 ? `×${count}` : undefined, mediumLabel, vlanLabel, trunk].filter(Boolean).join(" · ");
      const selectedMember = focused ? members.find(member=>member.id===focusedCable?.id) : undefined;
      const selectedVlans = selectedMember ? cableGroupVlans([selectedMember]) : [];
      const selectedLabel = [mediumLabel, selectedVlans.length ? `VLAN ${selectedVlans.join(", ")}` : undefined, selectedMember?.trunk ? "Trunk" : undefined].filter(Boolean).join(" · ");
      const label = (focusedCable || activeLogicalId) && !focused ? undefined : linkOverview && !focused ? count > 1 && overviewLabelSize ? `×${count}` : undefined : denseLabels && !focused ? count > 1 ? `×${count}` : undefined : (selectedMember && count > 1 ? selectedLabel || (language === "fr" ? "Liaison" : "Link") : compactLabel) || undefined;
      const printColor = members.every(member => !member.enabled) ? "#aab2bd"
        : medium === "fiber" ? "#e59b36" : medium === "wireless" ? "#a78bfa" : medium === "dac" ? "#5fb8ce" : medium === "copper" ? "#6eace9"
          : vlans.length === 1 ? vlanColor(vlans[0]) : "#7891ad";
      const stroke = focused ? "#e8b56e" : active ? "#219468" : printColor;
      return { id: representative.id, source: group.source, target: group.target,
        sourceHandle: representative.sourceHandle, targetHandle: representative.targetHandle, type: "portCable",
        data: { members, focused, focusedMember:focused?focusedCable?.id:undefined, pickCable, printColor, printText:compactLabel, manual: manualRoutes.get(representative.id), editingRoute: focused && editingCableRoute, moveWaypoint: moveCableWaypoint, commitRoute: (points:CableWaypoint[])=>setCableWaypoints(focused&&focusedCable?focusedCable.id:representative.id,points), routeOffset: group.offset, sourceLane: group.sourceLane, targetLane: group.targetLane }, label,
        ariaLabel: `${graphIndex.byId.get(group.source)?.data.hostname ?? group.source} ↔ ${graphIndex.byId.get(group.target)?.data.hostname ?? group.target} · ${detailLabel || (language === "fr" ? "Liaison" : "Link")}`,
        selectable: false, deletable: false, focusable:false, animated: active,
        className: `${count>1?"cable-bundle ":""}${focused?"cable-focused ":""}cable-interactive`,
        zIndex: 0,
        style: { stroke, strokeWidth: focused || active ? 2.8 : count > 1 ? 2.45 : medium === "fiber" ? 2 : 1.65,
          strokeDasharray: medium === "wireless" ? "2 5" : medium === "fiber" ? "12 3 2 3" : medium === "dac" ? "10 3" : undefined,
          opacity: (focusedCable||activeLogicalId) && !focused ? 0.35 : 1 },
        labelStyle: { fontWeight: count > 1 || focused ? 650 : 500, fontSize: focused ? 12 : overviewLabelSize || 12 },
        labelBgPadding: [5, 3], labelBgBorderRadius: 2,
      };
    }
    if (!physicalVisited) return [];
    return graphIndex.cableGroups.flatMap(group => {
      if (!visible(group.source) || !visible(group.target)) return [];
      const focused = Boolean(focusedCable&&group.members.some(member=>member.id===focusedCable.id));
      return [drawGroup(group, group.members, focused)];
    });
  }, [physicalVisited, graphIndex, visible, simulation, language, linkOverview, overviewLabelSize, denseLabels, focusedCable, activeLogicalId, manualRoutes, editingCableRoute, moveCableWaypoint, setCableWaypoints,pickCable]);
  const logicalEdges: Edge[] = useMemo(() => {
    if (!physicalVisited) return [];
    const groups = new Map<string, { link: NonNullable<Topology["siteLinks"]>[number]; count: number }>();
    for (const link of history.present.siteLinks ?? []) {
      if (!visible(link.source) || !visible(link.target)) continue;
      const key = JSON.stringify([[link.source, link.target].sort(), link.transport]);
      const group = groups.get(key);
      if (group) group.count++;
      else groups.set(key, { link, count: 1 });
    }
    return [...groups.values()].map(({ link, count }) => ({
      id: `logical-${link.id}`, source: link.source, target: link.target,
      sourceHandle: graphIndex.byId.get(link.source)?.data.ports[0]?.name,
      targetHandle: graphIndex.byId.get(link.target)?.data.ports[0]?.name,
      type: "portCable", data: { routeOffset: 32, logical: true, pickCable, printColor:"#977bbd", printText:link.transport.toUpperCase()+(count>1? " · "+count:""), focused:activeLogicalId===`logical-${link.id}` },
      ariaLabel: `${graphIndex.byId.get(link.source)?.data.hostname??link.source} ↔ ${graphIndex.byId.get(link.target)?.data.hostname??link.target} · ${link.transport.toUpperCase()}`,
      className:"cable-interactive", zIndex:0,
      label: focusedCable || (activeLogicalId&&activeLogicalId!==`logical-${link.id}`) || !overviewLabelSize ? undefined : `${link.transport.toUpperCase()}${count > 1 ? ` · ${count}` : ""}${!linkOverview ? (language === "fr" ? " · logique" : " · logical") : ""}`,
      selectable: false, deletable: false, focusable:false, labelStyle: { fontSize: overviewLabelSize || 12 },
      style: { stroke: activeLogicalId===`logical-${link.id}`?"#e8b56e":"#977bbd", strokeDasharray: "8 5", strokeWidth: activeLogicalId===`logical-${link.id}`?3:2.1, opacity: focusedCable||(activeLogicalId&&activeLogicalId!==`logical-${link.id}`)?0.35:1 },
    }));
  }, [physicalVisited, history.present, graphIndex, visible, language, linkOverview, overviewLabelSize, focusedCable,activeLogicalId,pickCable]);
  const displayedEdges = useMemo(() => [...coloredEdges, ...logicalEdges], [coloredEdges, logicalEdges]);
  const focusedLogical=logicalEdges.find(edge=>edge.id===activeLogicalId);
  function printDevices():PrintDevice[] {
    const candidates=ref.current.nodes.filter(node=>visible(node.id));
    const rendered=new Map(Array.from(flowViewport.current?.querySelectorAll<HTMLElement>(".react-flow__node")??[]).map(element=>[element.dataset.id,element]));
    const scale=instance.current?.getZoom()??1;
    const result=candidates.flatMap(node=>{
      const internal=instance.current?.getInternalNode(node.id);
      const width=internal?.measured.width,height=internal?.measured.height;
      if(!internal||!width||!height)return [];
      const position=internal.internals.positionAbsolute;
      const ports=new Map(node.data.ports.map((port,index)=>[port.name,{port,index}]));
      const element=rendered.get(node.id);
      if(!element)return [];
      const rect=element.getBoundingClientRect();
      const sockets=Array.from(element.querySelectorAll<HTMLElement>("[data-print-port]")).flatMap(socket=>{
        const item=ports.get(socket.dataset.printPort??"");
        if(!item)return [];
        const bounds=socket.getBoundingClientRect();
        return [{name:item.port.name,enabled:item.port.enabled,ordinal:item.index+1,x:position.x+(bounds.left-rect.left)/scale,y:position.y+(bounds.top-rect.top)/scale,width:bounds.width/scale,height:bounds.height/scale}];
      });
      return [{id:node.id,hostname:node.data.hostname,model:node.data.model??node.data.vendor,kind:node.data.kind,...position,width,height,sockets}];
    });
    return result.length===candidates.length?result:[];
  }
  function showCableOnCanvas(id: string) {
    const edge = ref.current.edges.find(item => item.id === id);
    if (!edge) return;
    const a=graphIndex.siteById.get(edge.source)?.id,b=graphIndex.siteById.get(edge.target)?.id;
    if (a!==b) setSiteFilter("all"); else if (!visible(edge.source)) setSiteFilter(a??"all");
    setCanvasView("physical");activatePage("physical"); setFocusedLogicalId(null); setEditingCableRoute(false); setCableInspectorIds(null); setSelection([]); setSelectedId(null); setFocusedCableId(id);
    window.setTimeout(() => void instance.current?.fitView({ ...fitOptions, nodes: [{ id: edge.source }, { id: edge.target }] }), 80);
  }
  const siteFrames = useMemo(() => {
    if (visibleSite !== "all" || sitesOf(history.present).length < 2) return [];
    const groups = new Map<string, NetworkNode[]>();
    for (const node of nodes) {
      const site = graphIndex.siteById.get(node.id);
      if (!site || !node.measured?.width || !node.measured?.height) continue;
      const group = groups.get(site.id) ?? [];
      group.push(node);
      groups.set(site.id, group);
    }
    const frames = sitesOf(history.present).flatMap(site => {
      const group = groups.get(site.id);
      if (!group?.length) return [];
      const bounds = getNodesBounds(group);
      return [{ id: site.id, name: site.name, x: bounds.x - 20, y: bounds.y - 20, width: bounds.width + 40, height: bounds.height + 40 }];
    });
    // Interleaved sites are identified by their device labels instead of overlapping frames.
    return frames.filter(frame => !frames.some(other => other.id !== frame.id &&
      frame.x < other.x + other.width && frame.x + frame.width > other.x &&
      frame.y < other.y + other.height && frame.y + frame.height > other.y));
  }, [history.present, nodes, graphIndex, visibleSite]);
  function openDock(view:"catalog"|"outline") {
    setDockView(view);
    if(mobile){setWorkspacePanel("catalog");activatePage("navigation");}
    else requestAnimationFrame(()=>dockTabRef.current?.focus());
  }
  const outlineGroups=useMemo(()=>{
    if(dockView!=="outline")return [];
    const query=outlineSearch.trim().toLocaleLowerCase();
    const groups=new Map<string,NetworkNode[]>();
    for(const node of history.present.nodes){
      const site=graphIndex.siteById.get(node.id);
      if(!site)continue;
      if(query&&!`${node.data.hostname} ${node.data.model??node.data.vendor} ${site.name} ${node.data.management?.address??""} ${node.data.ports.map(port=>port.address).join(" ")}`.toLocaleLowerCase().includes(query))continue;
      const members=groups.get(site.id)??[];members.push(node);groups.set(site.id,members);
    }
    return sitesOf(history.present).flatMap(site=>{const members=groups.get(site.id)??[];return members.length?[{site,members}]:[];});
  },[history.present,graphIndex,dockView,outlineSearch]);
  const catalog = (
    <aside id="studio-navigation" aria-label={language==="fr"?"Panneau de navigation":"Navigation panel"} className={mobile ? "mobile-catalog" : "catalog desktop-catalog"}>
      <div className="dock-header">
        {mobile ? <div className="dock-tabs" role="group" aria-label={language === "fr" ? "Panneau de navigation" : "Navigation panel"}>
          <button ref={dockView==="catalog"?dockTabRef:undefined} type="button" aria-pressed={dockView === "catalog"} onClick={() => setDockView("catalog")}><Layers3 size={15}/>{language === "fr" ? "Catalogue" : "Catalog"}</button>
          <button ref={dockView==="outline"?dockTabRef:undefined} type="button" aria-pressed={dockView === "outline"} onClick={() => setDockView("outline")}><ListTree size={15}/>{language === "fr" ? "Topologie" : "Topology"}</button>
        </div> : <strong className="ide-explorer-title">{dockView === "catalog" ? (language === "fr" ? "Catalogue d’équipements" : "Device catalog") : (language === "fr" ? "Explorateur du projet" : "Project explorer")}</strong>}
      </div>
      {dockView === "outline" ? <div className="topology-outline">
        <div className="outline-search"><Search size={15}/><input aria-label={language==="fr"?"Rechercher dans la topologie":"Search topology"} placeholder={language==="fr"?"Nom, IP ou site":"Name, IP or site"} value={outlineSearch} onChange={event=>{setOutlineSearch(event.target.value);setCollapsedOutlineSites([]);}}/></div>
        {outlineGroups.map(({site,members}) => {
        const collapsed=collapsedOutlineSites.includes(site.id);
        return <section key={site.id}><button className="outline-site" type="button" aria-expanded={!collapsed} onClick={()=>setCollapsedOutlineSites(previous=>previous.includes(site.id)?previous.filter(id=>id!==site.id):[...previous,site.id])}><ChevronDown size={14}/><span>{site.name}</span><small>{members.length}</small></button>
          {!collapsed&&<div className="outline-members">
          {members.map(node => {
            const Icon = kinds[node.data.kind].icon;
            return <button key={node.id} className="outline-device" aria-pressed={selectedIds.includes(node.id)} onClick={() => {
              if (!visible(node.id)||canvasView==="sites") setSiteFilter(site.id);
              pendingOutlineFocus.current=node.id;
              setCanvasView("physical");activatePage("physical");
              if(mobile)setWorkspacePanel(null);
              setFocusedCableId(null);setFocusedLogicalId(null);setEditingCableRoute(false); setSelectedId(node.id); setSelection([node.id]);
              requestAnimationFrame(centerOutlineDevice);
            }} onDoubleClick={() => selectDevice(node.id)}>
              <VendorLogo vendor={node.data.kind === "pc" ? "" : node.data.vendor} fallback={<Icon size={16}/>}/><span><strong>{node.data.hostname}</strong><small>{node.data.model ?? t(kinds[node.data.kind].name)}</small></span>
            </button>;
          })}</div>}
        </section>;
      })}{!outlineGroups.length&&<p className="outline-empty">{language==="fr"?"Aucun équipement trouvé.":"No devices found."}</p>}</div> : <>
      <div className="catalog-filter">
        <div className="search-box"><Search size={15}/><input aria-label={t("Rechercher équipement")} placeholder={mobileText("Modèle, type, constructeur…","Model, type, vendor…")} value={search} onChange={event=>setSearch(event.target.value)}/>{search&&<button type="button" className="icon-button" aria-label={mobileText("Effacer la recherche","Clear search")} onClick={()=>setSearch("")}><X size={14}/></button>}</div>
        <div className="catalog-selectors">
          <label>{t("Constructeur")}<select value={vendorFilter} onChange={event=>setVendorFilter(event.target.value)}><option value="all">{t("Tous")}</option>{Object.values(vendors).map(vendor=><option key={vendor.id} value={vendor.id}>{vendor.name}</option>)}</select></label>
          <label>{mobileText("Type","Type")}<select value={kindFilter} onChange={event=>setKindFilter(event.target.value as DeviceKind|"all")}><option value="all">{t("Tous")}</option>{Object.entries(kinds).map(([id,kind])=><option key={id} value={id}>{t(kind.name)}</option>)}</select></label>
        </div>
        <small className="catalog-count">{catalogCount} {catalogCount===1?mobileText("modèle ou profil","model or profile"):mobileText("modèles et profils","models and profiles")}</small>
      </div>
      {!catalogEntries.length&&<p className="outline-empty">{mobileText("Aucun équipement trouvé.","No matching devices.")}</p>}
      {catalogEntries.map(({vendor,profiles}) => (
        <div key={vendor.id}>
          <div className="vendor-label">
            <VendorLogo vendor={vendor.id}/>{vendor.name}
          </div>
          <div className="catalog-list">
            {profiles.map((profile) => {
                const { kind, id } = profile;
                const Icon = kinds[kind].icon;
                return (
                  <button
                    className="catalog-item"
                    draggable={!mobile}
                    onDragStart={(e) => {
                      e.dataTransfer.setData(
                        "application/network-device",
                        JSON.stringify({
                          kind,
                          vendor: vendor.id,
                          profile: id,
                        }),
                      );
                      e.dataTransfer.effectAllowed = "copy";
                    }}
                    key={id ?? kind}
                    onClick={() => {
                      if (mobile) setWorkspacePanel(null);
                      addDevice(kind, vendor.id, undefined, id);
                    }}
                  >
                    <span className={`device-icon ${kind}`}>
                      <Icon size={21} />
                    </span>
                    <span>
                      {profile.name}
                    </span>
                    <Plus size={14} />
                  </button>
                );
              })}
          </div>
        </div>
      ))}
      <div className="catalog-help">
        <Cable size={17} />
        <p>
          {t("Ajoutez ou glissez un équipement, puis reliez deux ports libres.")}
        </p>
      </div>
      </>}
    </aside>
  );
  const siteSelector = (
    <label className="site-select">
      <span className="sr-only">{t("Vue du site")}</span>
      <select
        aria-label={t("Vue du site")}
        value={visibleSite}
        onChange={(e) => {
          setSiteFilter(e.target.value); setEditingCableRoute(false); setFocusedCableId(null);setFocusedLogicalId(null);
          setSelectedId(null);
          setSelection([]);
          setTimeout(
            () => void instance.current?.fitView(fitOptions),
            50,
          );
        }}
      >
        <option value="all">{t("Tous les sites")}</option>
        {sites.map((site) => (
          <option key={site.id} value={site.id}>
            {site.name}
          </option>
        ))}
      </select>
    </label>
  );
  const historyButtons = (
    <>
      <button
        className="secondary"
        title={t("Annuler")+" (Ctrl+Z)"}
        aria-label={t("Annuler modification")}
        disabled={!history.past.length}
        onClick={() => restore("undo")}
      >
        <Undo2 size={17} />
      </button>
      <button
        className="secondary"
        title={t("Rétablir")+" (Ctrl+Y)"}
        aria-label={t("Rétablir modification")}
        disabled={!history.future.length}
        onClick={() => restore("redo")}
      >
        <Redo2 size={17} />
      </button>
    </>
  );
  const visibleDeviceCount = visibleNodes.length;
  const canStartConnection = useMemo(() => {
    const available = visibleConnectionNodes.map(node => ({ kind: node.data.kind, count: node.data.ports.length - (graphIndex.occupied.get(node.id)?.length ?? 0) }));
    return available.filter(item => item.count > 0).length >= 2 || available.some(item => item.kind === "switch" && item.count >= 2);
  }, [visibleConnectionNodes, graphIndex.occupied]);
  const availability: Availability = {
    ...projectAvailability,
    connect: { disabled: !canStartConnection, reason: { fr: "Deux ports libres sont nécessaires.", en: "Two free ports are required." } },
    device: { disabled: !selected, reason: { fr: "Sélectionnez un équipement.", en: "Select a device." } },
    organize: { disabled: nodes.length === 0, reason: { fr: "Ajoutez un équipement.", en: "Add a device." } },
  };
  // Opening the menu should not synchronously generate every device script.
  // Reuse a completed check while the committed topology is unchanged.
  useEffect(() => {
    if (editorMenu !== "verify" || cachedPreparation?.topology === history.present) return;
    const snapshot = history.present;
    const timer = window.setTimeout(() => {
      try { setCachedPreparation({ topology: snapshot, result: prepareDeployment(snapshot) }); }
      catch { setCachedPreparation({ topology: snapshot, result: null }); }
    }, 40);
    return () => window.clearTimeout(timer);
  }, [editorMenu, history.present, cachedPreparation]);
  const verifySummary = useMemo(() => {
    if (editorMenu !== "verify" || cachedPreparation?.topology !== history.present || !cachedPreparation.result) return;
    const checks = cachedPreparation.result.findings;
    return { errors: checks.filter(item => item.severity === "error").length,
      warnings: checks.filter(item => item.severity === "warning").length };
  }, [editorMenu, history.present, cachedPreparation]);
  function openTool(id: ActionId) {
    if (availability[id]?.disabled || availability[id]?.hidden) return;
    closeSearch();
    setEditorMenu(null);
    setWorkspacePanel(current=>current==="catalog"?null:current);
    setFocusedCableId(null);setFocusedLogicalId(null);setEditingCableRoute(false);
    if (isProjectAction(id)) {
      onProjectAction(id);
    } else if (id === "catalog") {
      openDock("catalog");
    } else if (id === "connect") {
      setConnectOrigin(null);
      setWorkspacePanel(id);
      activatePage("connect");
    } else if (id === "prepare") {
      if (workflowPages.includes("scripts")) activatePage("workflow:scripts");
      else if (workflowPages.includes("preparation") && !preparationStale) activatePage("workflow:preparation");
      else reviewDeployment();
    } else if (id === "organize") {
      save(layoutTopology(ref.current, mobile ? "vertical" : "horizontal"));
      setTimeout(() => void instance.current?.fitView(fitOptions), 50);
    } else if (id === "plan") {
      if (!workflowPages.includes("plan")) setPlan(topology.plan ?? []);
      open("plan");
    } else if (id === "simulation") {
      open("simulation");
    } else if (id === "sites") {
      setSiteFocus(undefined); showPanel("sites");
    } else if (id === "guide") {
      openDocumentation();
    } else if (id === "device") {
      if (selected) selectDevice(selected.id);
    } else {
      showPanel(id);
    }
  }
  const switchView = (view: typeof canvasView) => {
    activatePage(view);
    setEditorMenu(null);
    if (canvasView === view) return;
    setCanvasView(view); setEditingCableRoute(false); setFocusedCableId(null); setFocusedLogicalId(null); setSelection([]); setSelectedId(null); setEditorMenu(null);
  };
  const changeCableGrouping = (grouped: boolean) => {
    setBundleCables(grouped);
    setFocusedCableId(null); setEditingCableRoute(false); setEditorMenu(null);
    try { localStorage.setItem("network-studio-bundle-cables", String(grouped)); } catch { /* Optional display preference. */ }
  };
  function mobileText(fr:string,en:string) { return language==="fr"?fr:en; }
  const selectedDevice = selectedIds.length === 1 ? graphIndex.byId.get(selectedIds[0]) : undefined;
  const bulkDevice = bulkDeviceId ? graphIndex.byId.get(bulkDeviceId) : undefined;
  const backToPorts = () => {setQuickPort(null);setPropertyTab("ports");};
  const closeQuickPort = () => {backToPorts();activatePage("physical");setCanvasView("physical");};
  const openProperties = () => {setPropertiesOpen(true);activatePage("properties");};
  const openBulk = (id:string) => {setQuickPort(null);setBulkDeviceId(id);activatePage("bulk:"+id);};
  const showOutput = (tab: "diagnostics" | "scripts") => { setOutputTab(tab); setChecksOpen(true); activatePage("output"); };
  const documentViews = [
    {key:"physical", icon: Cable, name: mobileText("Physique", "Physical")},
    {key:"logical", icon: FolderNetwork, name: mobileText("Logique", "Logical")},
    {key:"sites", icon: Globe2, name: mobileText("Multisite", "Multisite")},
  ] as const;
  function splitDocument(direction:SplitDirection) {
    const id=pages.active;
    if(!id)return;
    if(splitActive) {pages.orient(direction);return;}
    pages.move(id,"secondary",undefined,direction);
  }
  function renderTabBar(group:EditorGroup) {
    const ids=mobile?[...pages.layout.groups.primary,...pages.layout.groups.secondary]:pages.layout.groups[group];
    return <div className="editor-group-header" data-editor-group={group}>
      <nav ref={group==="primary"?tabBar:secondTabBar} className="ide-document-tabs" aria-label={mobileText("Onglets du projet","Project tabs")+(group==="secondary"?" 2":"")}
        onDragOver={event=>{if(draggedTab)event.preventDefault();}} onDrop={event=>dropTab(event,group)}>
        {ids.map(id=>{
          const view=documentViews.find(item=>item.key===id),page=pages.pages.find(item=>item.id===id);
          const title=view?.name??page?.title??mobileText("Chargement…","Loading…");
          const Icon=id==="documentation"?BookOpen:view?.icon;
          const active=pages.isVisible(id);
          return <div className="ide-page-tab" key={id} data-active={active} draggable={!mobile}
            onDragStart={event=>{event.dataTransfer.setData("application/x-network-studio-tab",id);event.dataTransfer.effectAllowed="move";setDraggedTab(id);}}
            onDragEnd={()=>setDraggedTab(null)} onDragOver={event=>{if(draggedTab){event.preventDefault();event.stopPropagation();}}}
            onDrop={event=>{const bounds=event.currentTarget.getBoundingClientRect();dropTab(event,group,event.clientX>bounds.left+bounds.width/2?ids[ids.indexOf(id)+1]:id);}}>
            <button type="button" aria-current={active?"page":undefined} title={title} onClick={()=>selectTab(id)}>{Icon&&<Icon size={15}/>}<span>{title.split(" — ")[0]}</span></button>
            {page&&<button className="ide-tab-close" type="button" aria-label={mobileText("Fermer","Close")+" "+title} title={mobileText("Fermer l’onglet","Close tab")} onClick={page.close}><X size={14}/></button>}
          </div>;
        })}
      </nav>
      {!mobile&&group==="primary"&&<div className="editor-group-actions"><button className="icon-button" title={mobileText("Diviser côte à côte","Split side by side")} aria-label={mobileText("Diviser côte à côte","Split side by side")} onClick={()=>splitDocument("columns")}><PanelRight size={16}/></button><button className="icon-button" title={mobileText("Diviser haut / bas","Split top / bottom")} aria-label={mobileText("Diviser haut / bas","Split top / bottom")} onClick={()=>splitDocument("rows")}><PanelBottom size={16}/></button>{splitActive&&<button className="icon-button" title={mobileText("Réunir les groupes","Merge editor groups")} aria-label={mobileText("Réunir les groupes","Merge editor groups")} onClick={pages.merge}><X size={16}/></button>}</div>}
    </div>;
  }
  const propertiesContent = <>
    {selectedDevice && quickPort?.id===selectedDevice.id ? <>
      <div className="property-heading"><div className="quick-port-navigation"><button className="secondary" onClick={backToPorts}>{mobileText("Retour aux ports", "Back to ports")}</button>{!(graphIndex.occupied.get(selectedDevice.id)??[]).includes(quickPort.name)&&<button className="secondary" onClick={()=>{setConnectOrigin(quickPort);setQuickPort(null);setPropertiesOpen(false);setWorkspacePanel("connect");activatePage("connect");}}><Cable size={15}/>{mobileText("Relier ce port", "Connect this port")}</button>}</div></div>
      <QuickPortEditor key={`${selectedDevice.id}-${quickPort.name}`} device={selectedDevice.data} portName={quickPort.name} embedded close={closeQuickPort} apply={patch=>{const port=patch.ports?.find(item=>item.name===quickPort.name);updateDeviceById(selectedDevice.id,patch);setCanvasNotice(`${selectedDevice.data.hostname} ${quickPort.name} · ${port?.mode==="trunk"?`Trunk · VLAN ${port.allowedVlans}`:`Access · VLAN ${port?.vlan??"—"}`} · ${port?.enabled?mobileText("Actif","Enabled"):mobileText("Inactif","Disabled")}`);}} openFull={()=>selectDevice(selectedDevice.id,quickPort.name)}/>
    </> : selectedDevice ? <>
      <div className="property-heading"><strong>{selectedDevice.data.hostname}</strong><small>{selectedDevice.data.model ?? vendors[selectedDevice.data.vendor]?.name ?? selectedDevice.data.vendor}</small></div>
      <nav className="property-tabs" aria-label={mobileText("Rubriques de l’inspecteur", "Inspector categories")}><button aria-pressed={propertyTab === "summary"} onClick={() => setPropertyTab("summary")}>{mobileText("Général", "General")}</button><button aria-pressed={propertyTab === "ports"} onClick={() => setPropertyTab("ports")}>{mobileText("Ports", "Ports")} <span>{selectedDevice.data.ports.length}</span></button></nav>
      {propertyTab === "summary" ? <>
      <button className="primary property-action" onClick={() => selectDevice(selectedDevice.id)}><Settings2 size={16}/>{mobileText("Configuration complète", "Full configuration")}</button>
      {canBulkEditPorts(selectedDevice.data)&&<button className="secondary property-action" onClick={()=>openBulk(selectedDevice.id)}><Layers3 size={16}/>{mobileText("Modifier plusieurs ports","Edit multiple ports")}</button>}
      {<button className="secondary property-action" onClick={() => showOutput("scripts")}><Terminal size={15}/>{mobileText("Aperçu du script", "Script preview")}</button>}
      <details className="property-details"><summary>{mobileText("Informations de l’équipement", "Device information")}</summary><dl className="property-list"><dt>{t("Site")}</dt><dd>{siteFor(topology, selectedDevice.data).name}</dd><dt>{mobileText("Type", "Type")}</dt><dd>{t(kinds[selectedDevice.data.kind].name)}</dd><dt>{mobileText("Interfaces", "Interfaces")}</dt><dd>{selectedDevice.data.ports.length}</dd><dt>{mobileText("Gestion", "Management")}</dt><dd>{selectedDevice.data.management?.address || "—"}</dd><dt>{mobileText("Firmware", "Firmware")}</dt><dd>{selectedDevice.data.firmware || "—"}</dd></dl></details>
      </> : <div className="property-ports">{selectedDevice.data.ports.map(port => <button key={port.name} onClick={() => editPortQuickly(selectedDevice.id,port.name)}><span>{port.name}</span><code>{port.mode==="access"?`VLAN ${port.vlan}`:port.mode==="trunk"?"Trunk":port.address||"—"}</code></button>)}</div>}
    </> : focusedCable ? <>
      <div className="property-heading"><strong>{mobileText("Liaison", "Link")}</strong><small>{graphIndex.byId.get(focusedCable.source)?.data.hostname} ↔ {graphIndex.byId.get(focusedCable.target)?.data.hostname}</small></div>
      <dl className="property-list"><dt>{mobileText("Source", "Source")}</dt><dd>{focusedCable.sourceHandle || "—"}</dd><dt>{mobileText("Destination", "Destination")}</dt><dd>{focusedCable.targetHandle || "—"}</dd></dl>
      <button className="primary property-action" onClick={() => {setPropertiesOpen(false);setCableInspectorIds([focusedCable.id]);}}>{mobileText("Inspecter la liaison", "Inspect link")}</button>
      <button className="secondary property-action" aria-pressed={editingCableRoute} onClick={() => {setPropertiesOpen(false);activatePage("physical");setCanvasView("physical");setEditingCableRoute(value => !value);}}>{mobileText("Modifier le trajet", "Edit route")}</button>
      {editingCableRoute && manualRoutes.has(focusedCable.id) && <button className="secondary property-action" onClick={() => setCableWaypoints(focusedCable.id,(manualRoutes.get(focusedCable.id)??[]).slice(0,-1))}>{mobileText("Retirer le dernier point", "Remove last point")}</button>}
      {manualRoutes.has(focusedCable.id) && <button className="secondary property-action" onClick={() => setCableWaypoints(focusedCable.id,[])}>{mobileText("Trajet automatique", "Automatic route")}</button>}
      <button className="secondary property-action" onClick={() => {setPropertiesOpen(false);setFocusedCableId(null);setEditingCableRoute(false);}}>{mobileText("Désélectionner", "Clear selection")}</button>
    </> : <>
      <div className="property-heading"><strong>{project.name}</strong><small>{mobileText("Vue d’ensemble", "Overview")}</small></div>
      <dl className="property-list"><dt>{t("équipements")}</dt><dd>{nodes.length}</dd><dt>{t("liaisons")}</dt><dd>{edges.length}</dd><dt>{t("sous-réseaux")}</dt><dd>{topology.plan?.length ?? 0}</dd><dt>{t("site(s)")}</dt><dd>{sites.length}</dd></dl>
      <p className="property-hint">{mobileText("Sélectionnez un équipement ou une liaison pour afficher ses propriétés.", "Select a device or link to show its properties.")}</p>
    </>}
  </>;
  const workspaceStatus = (
    <div className="workspace-status">
      <div className="project-metrics" aria-label={language === "fr" ? "Inventaire du plan" : "Topology inventory"}>
        <span><b>{visibleSite === "all" ? nodes.length : `${visibleDeviceCount}/${nodes.length}`}</b> {t("équipements")}</span><button type="button" className="metrics-link" title={language === "fr" ? "Inspecter les liaisons visibles" : "Inspect visible links"} aria-label={language === "fr" ? "Afficher les liaisons du plan" : "Show canvas links"} disabled={!visibleCableIds.length} onClick={() => setCableInspectorIds(visibleCableIds)}><b>{visibleSite === "all" ? edges.length : `${visibleCableIds.length}/${edges.length}`}</b> {t("liaisons")}</button><span><b>{topology.plan?.length ?? 0}</b> {t("sous-réseaux")}</span><span><b>{sites.length}</b> {t("site(s)")}</span>
      </div>
      <div className="status-end">{<button className="status-diagnostics" aria-pressed={checksOpen&&outputTab==="diagnostics"&&pages.active==="output"} onClick={()=>showOutput("diagnostics")}><PanelBottom size={14}/>{auditCount} {mobileText("alertes", "alerts")}</button>}{physicalVisible&&<span className="zoom-readout" aria-label={language === "fr" ? "Zoom du plan" : "Canvas zoom"}>{Math.round(zoom * 100)}%</span>}<span className={`saved ${saveStatus === "error" ? "save-error" : saveStatus === "pending" ? "save-pending" : ""}`} role="status" title={saveLabel}><i aria-hidden="true"/><span>{saveStatus === "saved" && mobile ? "Local" : saveLabel}</span></span></div>
    </div>
  );
  const editorMenus = (
    <div ref={editorMenuAnchor} className="ide-menu-anchor">
      <button type="button" aria-expanded={editorMenu === "edit"} onClick={() => setEditorMenu(editorMenu === "edit" ? null : "edit")}>{mobileText("Édition", "Edit")}<ChevronDown size={12}/></button>
      <button type="button" aria-expanded={editorMenu === "view"} onClick={() => setEditorMenu(editorMenu === "view" ? null : "view")}>{mobileText("Affichage", "View")}<ChevronDown size={12}/></button>
      {(["design","verify","prepare"] as const).map(stage=><button key={stage} type="button" aria-expanded={editorMenu===stage} onClick={()=>setEditorMenu(editorMenu===stage?null:stage)}>{stage==="design"?mobileText("Réseau","Network"):stage==="verify"?mobileText("Outils","Tools"):mobileText("Production","Production")}<ChevronDown size={12}/></button>)}
      {editorMenu && <PopupMenu anchor={editorMenuAnchor} label={editorMenu === "edit" ? mobileText("Édition", "Edit") : editorMenu==="view"?mobileText("Affichage", "View"):editorMenu==="design"?mobileText("Réseau","Network"):editorMenu==="verify"?mobileText("Outils","Tools"):mobileText("Production","Production")} close={() => setEditorMenu(null)} className={editorMenu==="edit"||editorMenu==="view"?"ide-editor-menu":"ide-stage-menu"} alignToTrigger>
        {editorMenu === "edit" ? <>
          <button disabled={!history.past.length} onClick={() => {restore("undo");setEditorMenu(null);}}>{t("Annuler")}<kbd>Ctrl Z</kbd></button>
          <button disabled={!history.future.length} onClick={() => {restore("redo");setEditorMenu(null);}}>{t("Rétablir")}<kbd>Ctrl Y</kbd></button>
          <button disabled={!selectedIds.length} onClick={() => {duplicateSelected(selectedIds);setEditorMenu(null);}}>{mobileText("Dupliquer la sélection", "Duplicate selection")}</button>
          <button disabled={!selectedIds.length} onClick={() => {setConfirmRemove(true);setEditorMenu(null);}}>{mobileText("Supprimer la sélection", "Delete selection")}</button>
        </> : editorMenu==="view" ? <>
          <button onClick={() => {openDock(dockView);setEditorMenu(null);}}>{mobileText("Explorateur du projet", "Project explorer")}</button>
          <button onClick={() => {openProperties();setEditorMenu(null);}}>{mobileText("Propriétés", "Properties")}<span>{propertiesOpen ? "✓" : ""}</span></button>
          <button onClick={() => {if(checksOpen && pages.active==="output")setChecksOpen(false);else showOutput("diagnostics");setEditorMenu(null);}}>{mobileText("Diagnostics", "Diagnostics")}<span>{checksOpen ? "✓" : ""}</span></button>
          {!mobile&&<><button onClick={()=>{splitDocument("columns");setEditorMenu(null);}}>{mobileText("Diviser côte à côte","Split side by side")}</button><button onClick={()=>{splitDocument("rows");setEditorMenu(null);}}>{mobileText("Diviser haut / bas","Split top / bottom")}</button>{splitActive&&<><button onClick={()=>{if(pages.active)pages.move(pages.active,pages.layout.focused==="primary"?"secondary":"primary");setEditorMenu(null);}}>{mobileText("Déplacer l’onglet vers l’autre groupe","Move tab to other group")}</button><button onClick={()=>{pages.merge();setEditorMenu(null);}}>{mobileText("Réunir les groupes","Merge editor groups")}</button></>}</>}
          <button onClick={() => switchView("physical")}>{mobileText("Vue physique", "Physical view")}</button>
          <button onClick={() => switchView("logical")}>{mobileText("Vue logique", "Logical view")}</button>
          <button onClick={() => switchView("sites")}>{mobileText("Vue multisite", "Multisite view")}</button>
          <button onClick={() => {openDocumentation();setEditorMenu(null);}}>Documentation</button>
          <button onClick={() => {switchView("physical");changeCableGrouping(!bundleCables);}}>{mobileText("Regrouper les câbles", "Bundle cables")}<span>{bundleCables ? "✓" : ""}</span></button>
        </> : <StageActions key={editorMenu} stage={editorMenu} availability={availability} run={openTool} summary={verifySummary}/>}
      </PopupMenu>}
    </div>
  );
  return (
    <WorkspacePages.Provider value={{...pages,openDocumentation}}>
      <div className={`workspace workspace-popup ide-workspace ${mobile ? "" : "desktop-workspace"} ${dockedCatalog?"single-sidebar-open":""}`} data-sidebar-side="left" style={{"--dock-width": `${dockWidth}px`} as CSSProperties}>
        <div className="ide-menubar">
          {mobile&&<button className="icon-button mobile-navigation-access" aria-label={mobileText("Explorateur et catalogue","Explorer and catalog")} title={mobileText("Explorateur et catalogue","Explorer and catalog")} onClick={()=>openDock(dockView)}><ListTree size={17}/></button>}
          {editorMenus}
          {!mobile&&<div className="ide-document-name"><FolderOpen size={14}/><input aria-label={t("Nom du projet")} title={project.name} value={project.name} onChange={event => onRename(event.target.value.trim() ? event.target.value : project.name)}/></div>}
          {!mobile&&siteSelector}
        </div>
        {dockedCatalog&&<aside className="unified-sidebar" aria-label={mobileText("Explorateur et catalogue","Explorer and catalog")}>
          <div className="sidebar-navigation-header">
            <nav aria-label={mobileText("Navigation","Navigation")}>
              <button ref={dockView==="outline"?dockTabRef:undefined} type="button" aria-pressed={dockView==="outline"} onClick={()=>setDockView("outline")}><ListTree size={15}/>{mobileText("Explorateur","Explorer")}</button>
              <button ref={dockView==="catalog"?dockTabRef:undefined} type="button" aria-pressed={dockView==="catalog"} onClick={()=>setDockView("catalog")}><Server size={15}/>{mobileText("Catalogue","Catalog")}</button>
            </nav>
          </div>
          {catalog}
          <DockResize side="left" value={dockWidth} change={setDockWidth} label={mobileText("Redimensionner le panneau","Resize sidebar")}/>
        </aside>}

        <main className="canvas" onKeyDown={event => {
          if (event.defaultPrevented || document.querySelector("dialog[open]") || (event.target as HTMLElement).closest("input,textarea,select,[contenteditable=true]")) return;
          const key=event.key.toLowerCase(), modifier=event.ctrlKey||event.metaKey;
          if (modifier && (key==="z" || key==="y")) {
            event.preventDefault();
            restore(key==="y"||event.shiftKey?"redo":"undo");
          }
        }}>
          {mobile&&pages.active&&isCanvasTab(pages.active)&&<div className="mobile-project-strip"><input aria-label={t("Nom du projet")} title={project.name} value={project.name} onChange={event=>onRename(event.target.value.trim()?event.target.value:project.name)}/>{siteSelector}</div>}
          <div className="ide-editor-grid" data-direction={splitActive?pages.layout.direction:"single"} style={{"--editor-split":`${splitRatio}%`} as CSSProperties}>
            {renderTabBar("primary")}
            {splitActive&&renderTabBar("secondary")}
          {physicalVisited && <div className="ide-canvas-content editor-document" data-editor-group={pages.group("physical")} onPointerDownCapture={()=>{if(physicalVisible&&pages.active!=="physical"){activatePage("physical");setCanvasView("physical");}}} inert={!physicalVisible} aria-hidden={!physicalVisible} data-hidden={!physicalVisible}>
          <div className="drawing-toolbar" role="toolbar" aria-label={language === "fr" ? "Outils du plan" : "Canvas tools"}>
            {focusedLogical||focusedCable||selectedIds.length>0?<>
            {focusedLogical && <div className="canvas-context-actions cable-selection" role="toolbar" aria-label={language==="fr"?"Liaison logique sélectionnée":"Selected logical link"}><span className="selection-label"><Network size={15}/>{focusedLogical.ariaLabel}</span><button onClick={()=>openTool("sites")}>{language==="fr"?"Détails":"Details"}</button><button aria-label={language==="fr"?"Désélectionner":"Clear selection"} onClick={()=>setFocusedLogicalId(null)}><X size={16}/></button></div>}
            {focusedCable && <div className="canvas-context-actions cable-selection" role="toolbar" aria-label={language === "fr" ? "Liaison sélectionnée" : "Selected link"}>
              <span className="selection-label" title={`${graphIndex.byId.get(focusedCable.source)?.data.hostname} ${focusedCable.sourceHandle??""} ↔ ${graphIndex.byId.get(focusedCable.target)?.data.hostname} ${focusedCable.targetHandle??""}`}><Cable size={15}/>{graphIndex.byId.get(focusedCable.source)?.data.hostname} ↔ {graphIndex.byId.get(focusedCable.target)?.data.hostname}</span>
              <button className="primary" onClick={() => setCableInspectorIds([focusedCable.id])}>{language === "fr" ? "Détails" : "Details"}</button>
              <button aria-pressed={editingCableRoute} onClick={()=>setEditingCableRoute(value=>!value)}>{language==="fr" ? "Trajet" : "Route"}</button>
              {editingCableRoute && manualRoutes.has(focusedCable.id) && <button title={language==="fr"?"Retirer le dernier point":"Remove last point"} aria-label={language==="fr"?"Retirer le dernier point":"Remove last point"} onClick={()=>setCableWaypoints(focusedCable.id,(manualRoutes.get(focusedCable.id)??[]).slice(0,-1))}>− {language==="fr"?"Point":"Point"}</button>}
              {manualRoutes.has(focusedCable.id) && <button onClick={()=>setCableWaypoints(focusedCable.id,[])}>{language==="fr" ? "Automatique" : "Automatic"}</button>}
              <button aria-label={language === "fr" ? "Afficher toutes les liaisons" : "Show all links"} title={language === "fr" ? "Afficher toutes les liaisons" : "Show all links"} onClick={() => {setFocusedCableId(null);setEditingCableRoute(false);}}><X size={16}/></button>
            </div>}
            {selectedIds.length > 0 && <div className="canvas-context-actions" role="toolbar" aria-label={language === "fr" ? "Sélection" : "Selection"}>
              <button aria-label={mobileText("Désélectionner","Clear selection")} title={mobileText("Désélectionner","Clear selection")} onClick={()=>{setSelection([]);setSelectedId(null);}}><X size={16}/></button>
              <span className="selection-label"><MousePointer2 size={15}/>{selectedIds.length === 1 ? nodes.find(node => node.id === selectedIds[0])?.data.hostname : `${selectedIds.length} ${language === "fr" ? "équipements" : "devices"}`}</span>
              {selectedIds.length === 1 && <button className="primary context-configure" onClick={()=>selectDevice(selectedIds[0])}><Settings2 size={16}/>{language === "fr" ? "Configurer" : "Configure"}</button>}
              {selectedIds.length===1&&selectedDevice&&canBulkEditPorts(selectedDevice.data)&&<button title={mobileText("Modifier plusieurs ports","Edit multiple ports")} aria-label={mobileText("Modifier plusieurs ports","Edit multiple ports")} onClick={()=>openBulk(selectedDevice.id)}><Layers3 size={16}/><span>{mobileText("Ports","Ports")}</span></button>}
              {selectedIds.length===1&&<button title={mobileText("Propriétés et ports","Properties and ports")} aria-label={mobileText("Propriétés et ports","Properties and ports")} onClick={()=>{setQuickPort(null);setPropertyTab("ports");openProperties();}}><PanelRight size={16}/></button>}
              {selectedIds.length===1&&<button title={mobileText("Relier","Connect")} aria-label={mobileText("Relier","Connect")} disabled={!canStartConnection} onClick={()=>openTool("connect")}><Cable size={16}/></button>}
              <button title={language === "fr" ? "Dupliquer" : "Duplicate"} aria-label={language === "fr" ? "Dupliquer" : "Duplicate"} onClick={() => duplicateSelected(selectedIds)}><Copy size={17}/></button>
              {selectedIds.length > 1 && <><button title="Align left" aria-label={language === "fr" ? "Aligner à gauche" : "Align left"} onClick={() => save(alignCanvasSelection(ref.current, selectedIds, "left"))}><AlignStartVertical size={17}/></button><button title="Align top" aria-label={language === "fr" ? "Aligner en haut" : "Align top"} onClick={() => save(alignCanvasSelection(ref.current, selectedIds, "top"))}><AlignStartHorizontal size={17}/></button></>}
              {selectedIds.length > 2 && <><button onClick={() => save(distributeCanvasSelection(ref.current, selectedIds, "horizontal"))}>{language === "fr" ? "Espacer H" : "Space H"}</button><button onClick={() => save(distributeCanvasSelection(ref.current, selectedIds, "vertical"))}>{language === "fr" ? "Espacer V" : "Space V"}</button></>}
              <button className="danger" title={language === "fr" ? "Supprimer" : "Delete"} aria-label={language === "fr" ? "Supprimer la sélection" : "Delete selection"} onClick={() => setConfirmRemove(true)}><Trash2 size={17}/></button>
              <button aria-pressed={multiSelect} title={mobileText("Sélection multiple","Multi-select")} aria-label={mobileText("Sélection multiple","Multi-select")} onClick={()=>setMultiSelect(value=>!value)}><MousePointer2 size={16}/></button>
              <div className="workspace-history">{historyButtons}</div>
            </div>}
</>:<>
            <button className="drawing-add" aria-label={language==="fr"?"Équipement":"Device"} title={language==="fr"?"Ajouter un équipement":"Add device"} aria-expanded={mobile ? workspacePanel === "catalog" : dockedCatalog && dockView === "catalog"} onClick={()=>openDock("catalog")}><Plus size={17}/><span>{language === "fr" ? "Équipement" : "Device"}</span></button>
            <button aria-label={language==="fr"?"Relier":"Connect"} title={language==="fr"?"Relier deux ports":"Connect ports"} onClick={() => openTool("connect")} disabled={!canStartConnection}><Cable size={17}/><span>{language === "fr" ? "Relier" : "Connect"}</span></button>
            <span className="toolbar-divider" aria-hidden="true"/>
            <button aria-pressed={multiSelect} title={language === "fr" ? "Sélection multiple" : "Multi-select"} aria-label={language === "fr" ? "Sélection multiple" : "Multi-select"} onClick={() => setMultiSelect(value => !value)}><MousePointer2 size={17}/></button>
            <div className="workspace-history">{historyButtons}</div>
            <button aria-pressed={bundleCables} aria-label={mobileText("Regrouper les câbles", "Bundle cables")} title={mobileText("Regrouper les câbles", "Bundle cables")} onClick={()=>changeCableGrouping(!bundleCables)}><Layers3 size={17}/></button>
            <button aria-label={mobileText("Afficher les propriétés", "Show properties")} title={mobileText("Propriétés", "Properties")} aria-pressed={propertiesOpen&&pages.isVisible("properties")} onClick={openProperties}><PanelRight size={17}/></button>
</>}
          </div>
          <div
            ref={flowViewport}
            className={`flow detail-${zoom < 0.55 ? "overview" : zoom > 1.15 ? "full" : "normal"} ${selectedIds.length||focusedCable||activeLogicalId ? "has-selection" : ""}`}
            tabIndex={0}
            onKeyDown={event => {
              if (event.defaultPrevented || (event.target as HTMLElement).closest("input,textarea,select,button,[contenteditable=true]")) return;
              if (event.key === "Escape") { event.preventDefault(); setSelection([]); setSelectedId(null); setFocusedCableId(null); setFocusedLogicalId(null); setEditingCableRoute(false); }
              if (event.key === "Enter" && selectedIds.length === 1) { event.preventDefault(); selectDevice(selectedIds[0]); }
              if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "a") { event.preventDefault(); setSelection(nodes.filter(node=>visible(node.id)).map(node=>node.id)); setSelectedId(null); setFocusedCableId(null); setFocusedLogicalId(null); setEditingCableRoute(false); }
              if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "c" && selectedIds.length) { event.preventDefault(); setClipboard(selectedIds); }
              if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "v" && clipboard.length) { event.preventDefault(); duplicateSelected(clipboard); }
              if (event.key === "Delete" && selectedIds.length) { event.preventDefault(); setConfirmRemove(true); }
            }}
            onDragOver={(e) => {
              e.preventDefault();
              e.dataTransfer.dropEffect = "copy";
            }}
            onDrop={drop}
          >
            <CableRoutes.Provider value={cableRouteStore}>
            <CableLabels.Provider value={cableLabelStore}>
            <CableObstacles.Provider value={cableObstacles}>
            <ReactFlow<NetworkNode, Edge>
              nodes={displayedNodes}
              edges={displayedEdges}
              nodeTypes={nodeTypes}
              edgeTypes={edgeTypes}
              onNodesChange={onNodesChange}
              onEdgesChange={onEdgesChange}
              onConnect={connect}
              connectOnClick={false}
              isValidConnection={validConnection}
              connectionMode={ConnectionMode.Loose}
              onEdgeClick={(event, edge) => {
                event.stopPropagation();
                const members = edge.data?.members;
                if (Array.isArray(members)) pickCable((members as CableMember[]).map(member=>member.id)); else if(edge.data?.logical)pickCable([],edge.id);
              }}
              onNodeClick={(event, node) => {
                flowViewport.current?.focus({preventScroll:true});
                setFocusedCableId(null); setFocusedLogicalId(null); setEditingCableRoute(false);

                if (selectedId !== node.id) { setQuickPort(null); setPropertyTab("summary"); }
                setSelectedId(node.id);
                setSelection(current => multiSelect || event.shiftKey || event.ctrlKey || event.metaKey ? current.includes(node.id) ? current.filter(id => id !== node.id) : [...current, node.id] : [node.id]);
              }}
              onNodeDoubleClick={(_, node) => selectDevice(node.id)}
              onNodeContextMenu={(event, node) => { event.preventDefault(); setFocusedCableId(null);setFocusedLogicalId(null);setEditingCableRoute(false);setSelectedId(node.id); setSelection([node.id]); }}
              onMoveEnd={(_, viewport) => {setZoom(viewport.zoom);setCamera({...viewport,width:flowViewport.current?.clientWidth??0,height:flowViewport.current?.clientHeight??0});}}
              onPaneClick={event => { flowViewport.current?.focus({preventScroll:true}); if(editingCableRoute && focusedCable && instance.current) { const point=instance.current.screenToFlowPosition({x:event.clientX,y:event.clientY},{snapToGrid:true,snapGrid:[5,5]}); setCableWaypoints(focusedCable.id,[...(manualRoutes.get(focusedCable.id)??[]),point]); return; } setSelectedId(null); setSelection([]); setFocusedCableId(null); setFocusedLogicalId(null); setEditingCableRoute(false); }}
              snapToGrid snapGrid={[20, 20]}
              deleteKeyCode={null}
              onInit={(flow) => {
                instance.current = flow;
                requestAnimationFrame(centerOutlineDevice);
              }}
              defaultEdgeOptions={{ type: "smoothstep" }}
              fitView={!(dockView==="outline"&&selectedId)}
              fitViewOptions={fitOptions}
              minZoom={0.025}
              maxZoom={2}
            >
              <Background id="minor-grid" variant={BackgroundVariant.Dots} className="minor-grid" color="var(--grid-minor)" gap={20} size={1.2} />
              <Background id="major-grid" variant={BackgroundVariant.Dots} color="var(--grid-major)" gap={zoom < 0.25 ? Math.max(400,Math.ceil(60/Math.max(.025,zoom)/100)*100) : 100} size={Math.max(1.6,1.15/Math.max(.025,zoom))} />
              {siteFrames.length > 0 && <ViewportPortal><div className="site-frames" aria-hidden="true">{siteFrames.map(frame => <div key={frame.id} className="site-frame" style={{ left: frame.x, top: frame.y, width: frame.width, height: frame.height }}><span style={{ fontSize: Math.min(520, Math.max(15, 13 / zoom)) }}>{frame.name}</span></div>)}</div></ViewportPortal>}
              {alignmentGuides.length>0&&<ViewportPortal><svg className="alignment-guides" width="1" height="1" overflow="visible" aria-hidden="true">{alignmentGuides.map((guide,i)=><line key={i} x1={guide.axis==="x"?guide.coordinate:guide.from} x2={guide.axis==="x"?guide.coordinate:guide.to} y1={guide.axis==="y"?guide.coordinate:guide.from} y2={guide.axis==="y"?guide.coordinate:guide.to} strokeWidth={1.5/Math.max(.1,zoom)} strokeDasharray={`${5/zoom} ${3/zoom}`}/>)}</svg></ViewportPortal>}
              <CableLabelOverlay onSelect={pickCable} zoom={zoom} moving={nodes.some(node=>node.dragging)}/>
              <Controls fitViewOptions={fitOptions} />
              {!mobile && (visibleDeviceCount > 24 || zoom < 0.4) && <MiniMap pannable zoomable nodeColor="#88989b" style={{ width: 156, height: 106 }} />}
            </ReactFlow>
            </CableObstacles.Provider>
            </CableLabels.Provider>
            </CableRoutes.Provider>
            {editingCableRoute && focusedCable && <div className="route-hint" role="status">{language==="fr" ? "Glissez un segment ou un point. Cliquez sur le plan pour ajouter un point." : "Drag a segment or point. Click the canvas to add a point."}</div>}
            {!visibleDeviceCount && (
              <div className="canvas-empty">
                <Network size={36} strokeWidth={1.5} />
                <p>{nodes.length ? (language === "fr" ? "Ce site ne contient aucun équipement." : "This site has no devices.") : t("Ajoutez vos premiers équipements.")}</p>
                <button className="primary" onClick={() => openTool("catalog")}><Plus size={17}/>{t("Ajouter un équipement")}</button>
              </div>
            )}
          </div>
          {error && !pages.active?.startsWith("workflow:") && (
            <div role="alert" className="error canvas-error">
              {error}
              <button onClick={() => setError("")} aria-label={t("Fermer")}>
                <X size={16} />
              </button>
            </div>
          )}
          {canvasNotice && <div className="canvas-notice" role="status"><span>{canvasNotice}</span><button className="icon-button" aria-label={t("Fermer")} onClick={()=>setCanvasNotice("")}><X size={15}/></button></div>}
          </div>
          }
          {(["logical","sites"] as const).map(view=>pages.isVisible(view)&&<div key={view} className="editor-document architecture-document" data-editor-group={pages.group(view)} onPointerDownCapture={()=>{if(pages.active!==view)selectTab(view);}}><DeferredPanel><ArchitectureView project={architectureProject} mode={view} site={view==="sites"||visibleSite==="all"?undefined:visibleSite} language={language} onDevice={selectDevice} onSite={id=>{setSiteFilter(id);switchView("physical");}} onLinks={setCableInspectorIds} onLogical={()=>openTool("sites")} onArrange={(positions:DiagramPosition[])=>{const kind=view==="sites"?"multisite":"routing";const site=view==="logical"&&visibleSite!=="all"?visibleSite:undefined;const previous=(ref.current.diagramPositions??[]).filter(position=>position.view!==kind||position.site!==site);save({...ref.current,diagramPositions:[...previous,...positions]});}}/></DeferredPanel></div>)}
          {splitActive && <div className="ide-document-divider" role="separator" aria-label={mobileText("Redimensionner les éditeurs","Resize editors")} aria-orientation={pages.layout.direction==="columns"?"vertical":"horizontal"} aria-valuemin={25} aria-valuemax={75} aria-valuenow={splitRatio} tabIndex={0}
            onPointerDown={event=>event.currentTarget.setPointerCapture(event.pointerId)}
            onPointerMove={event=>{if(!event.currentTarget.hasPointerCapture(event.pointerId))return;const bounds=event.currentTarget.parentElement!.getBoundingClientRect();const ratio=pages.layout.direction==="columns"?(event.clientX-bounds.left)/bounds.width:(event.clientY-bounds.top)/bounds.height;setSplitRatio(Math.max(25,Math.min(75,Math.round(ratio*100))));}}
            onKeyDown={event=>{const keys=pages.layout.direction==="columns"?["ArrowLeft","ArrowRight"]:["ArrowUp","ArrowDown"];if(keys.includes(event.key)){event.preventDefault();setSplitRatio(value=>Math.max(25,Math.min(75,value+(event.key===keys[1]?5:-5))));}}}/>}
          <div className="ide-page-host editor-portal-host" ref={pages.setHost}/>
          {draggedTab&&!mobile&&<div className="editor-drop-zones">
            {splitActive&&<div className="editor-drop-primary" onDragOver={event=>event.preventDefault()} onDrop={event=>dropTab(event,"primary")}>{mobileText("Groupe 1","Group 1")}</div>}
            <div className="editor-drop-right" onDragOver={event=>event.preventDefault()} onDrop={event=>dropTab(event,"secondary",undefined,"columns")}>{mobileText("Diviser à droite","Split right")}</div>
            <div className="editor-drop-bottom" onDragOver={event=>event.preventDefault()} onDrop={event=>dropTab(event,"secondary",undefined,"rows")}>{mobileText("Diviser en dessous","Split below")}</div>
          </div>}
          </div>
          {mobile && workspaceStatus}
        </main>
        {!mobile && workspaceStatus}
      </div>
      {checksOpen && <PageScope id="output"><Modal wide title={mobileText("Sortie du projet","Project output")} close={()=>setChecksOpen(false)}><section className="ide-diagnostics output-document" aria-label={mobileText("Sortie du projet","Project output")}>
            <header><nav className="ide-output-tabs" aria-label={mobileText("Sortie", "Output")}><button aria-pressed={outputTab==="diagnostics"} onClick={()=>setOutputTab("diagnostics")}><AlertTriangle size={15}/>{mobileText("Diagnostics", "Diagnostics")} <b>{auditCount}</b></button><button aria-pressed={outputTab==="scripts"} onClick={()=>setOutputTab("scripts")}><Terminal size={15}/>{mobileText("Scripts", "Scripts")}</button></nav><button className="icon-button" aria-label={mobileText("Fermer le panneau de sortie", "Close output panel")} onClick={() => setChecksOpen(false)}><X size={15}/></button></header>
            {outputTab === "diagnostics" ? <><div className="diagnostic-rows">{auditFindings.length ? auditFindings.map((item,index) => {const content=<><span className={`diagnostic-severity ${item.severity}`}>{item.severity === "critical" ? mobileText("Erreur", "Error") : mobileText("Alerte", "Warning")}</span><strong>{item.title}{item.device?` · ${item.device}`:""}</strong><span>{item.explanation}</span></>;return item.target?<button type="button" className="diagnostic-action" key={index} onClick={()=>followFinding(item)} title={mobileText("Ouvrir le réglage concerné","Open affected setting")}>{content}</button>:<div key={index}>{content}</div>;}) : <p>{mobileText("Aucune alerte détectée.", "No alerts detected.")}</p>}</div>
            <button className="diagnostic-details" onClick={() => openTool("security")}>{mobileText("Ouvrir l’audit de sécurité", "Open security audit")}</button></> : <ScriptOutputPanel device={selectedDevice?.data} prepare={()=>openTool("prepare")}/>}
          </section></Modal></PageScope>}
      {mobile && workspacePanel === "catalog" && (
        <PageScope id="navigation"><Modal title={language==="fr"?"Navigation":"Navigation"} close={() => setWorkspacePanel(null)} wide>{catalog}</Modal></PageScope>
      )}
      {propertiesOpen && <PageScope id="properties"><Modal title={quickPort&&selectedDevice?selectedDevice.data.hostname+" · "+quickPort.name:selectedDevice?mobileText("Propriétés","Properties")+" · "+selectedDevice.data.hostname:mobileText("Propriétés","Properties")} close={()=>{setPropertiesOpen(false);setQuickPort(null);}} wide><div className="properties-document">{propertiesContent}</div></Modal></PageScope>}
      {searchOpen && <CommandPalette availability={availability} run={openTool} close={closeSearch} devices={nodes.map(node => ({ id: node.id, name: node.data.hostname, description: `${node.data.model ?? node.data.vendor} · ${siteFor(topology, node.data).name}`, keywords: [node.data.vendor, node.data.management?.address, ...node.data.ports.map(port => port.address)].join(" ") }))} openDevice={focusDevice}/>}
      {cableInspectorIds && <PageScope id="cables"><DeferredPanel><CableInspector key={cableInspectorIds.join("\0")} topology={history.present} edgeIds={cableInspectorIds} focusedId={focusedCable?.id} close={() => setCableInspectorIds(null)} focus={showCableOnCanvas} editPort={(id,port)=>selectDevice(id,port)}/></DeferredPanel></PageScope>}
      {workspacePanel === "connect" && (
        <PageScope id="connect"><Modal title={language === "fr" ? "Relier deux ports" : "Connect two ports"} close={() => setWorkspacePanel(null)} wide>
          <ConnectionPicker key={connectOrigin?connectOrigin.id+":"+connectOrigin.name:"manual"} initialSource={connectOrigin?.id ?? (selectedIds.length === 1 ? selectedIds[0] : undefined)} initialSourceHandle={connectOrigin?.name} nodes={visibleConnectionNodes} edges={history.present.edges} physical={history.present.physical} onConnect={(connection, medium, autoTrunk) => {
            if(connect(connection, medium, autoTrunk)){setWorkspacePanel(null);return true;}
            return false;
          }} />
        </Modal></PageScope>
      )}
      {confirmRemove && <Modal title={language === "fr" ? "Supprimer les équipements" : "Delete devices"} close={() => setConfirmRemove(false)}><div className="project-management-form"><p>{selectedIds.length} {language === "fr" ? "équipements sélectionnés. Les liaisons associées seront supprimées. Cette opération peut être annulée." : "selected devices. Their links will be removed. This operation can be undone."}</p><button className="danger" onClick={() => { save(removeCanvasSelection(ref.current, selectedIds)); setSelection([]); setSelectedId(null); setConfirmRemove(false); }}>{language === "fr" ? "Confirmer" : "Confirm"}</button></div></Modal>}
      {bulkDevice && <PageScope id={"bulk:"+bulkDevice.id}><Modal title={`${mobileText("Modifier plusieurs ports", "Edit multiple ports")} · ${bulkDevice.data.hostname}`} close={()=>setBulkDeviceId(null)} wide><BulkPortEditor device={bulkDevice.data} lang={language} connectedPorts={graphIndex.occupied.get(bulkDevice.id)??[]} onApply={ports=>{const count=ports.filter((port,i)=>port!==bulkDevice.data.ports[i]).length;updateDeviceById(bulkDevice.id,{ports});setBulkDeviceId(null);setCanvasNotice(mobileText(`${count} ports modifiés.`,`${count} ports updated.`));}}/></Modal></PageScope>}
      {devicePages.map(page => <PageScope key={page.id} id={"device:"+page.id}><DeferredPanel><DeviceEditorDialog topology={history.present} id={page.id} initialPort={page.port} initialSection={page.target?.section} initialPage={page.target?.page} navigation={page.navigation} onDirtyChange={onDraftChange} focus={()=>activatePage("device:"+page.id)} close={()=>setDevicePages(current=>current.filter(item=>item.id!==page.id))} save={save}/></DeferredPanel></PageScope>)}
      {documentation && <PageScope id="documentation"><Modal wide title="Documentation" close={closeDocumentation}><DeferredPanel><Documentation request={documentation}/></DeferredPanel></Modal></PageScope>}
      {toolPanels.map(panel => {
        const closePanel = () => setToolPanels(current=>current.filter(item=>item!==panel));
        return <PageScope key={panel} id={"tool:"+panel}>
      {panel === "sites" && (
        <Modal title={t("Gestion multisite")} close={closePanel} wide>
          <DeferredPanel><SiteManager topology={history.present} change={save} focusTarget={siteFocus}/></DeferredPanel>
        </Modal>
      )}
      {panel === "agency" && <Modal title={language === "fr" ? "Recette des agences" : "Agency acceptance"} close={closePanel} wide><DeferredPanel><AgencyAcceptance topology={history.present} change={save} download={download} openDevice={selectDevice} open={openTool}/></DeferredPanel></Modal>}
      {panel === "acceptance" && <Modal title={language === "fr" ? "Plan de recette et dépendances" : "Acceptance plan and dependencies"} close={closePanel} wide><DeferredPanel><AcceptancePanel topology={history.present} change={save} download={download}/></DeferredPanel></Modal>}
      {panel === "productivity" && <Modal title={language === "fr" ? "Modèles et modifications groupées" : "Templates and batch changes"} close={closePanel} wide><DeferredPanel><ProductivityPanel topology={history.present} change={save} create={onCreateProject}/></DeferredPanel></Modal>}
      {panel === "ipam" && (
        <Modal
          title={t("IPAM — inventaire des adresses IPv4")}
          close={closePanel}
          wide
        >
          <DeferredPanel><IpamInventoryPanel topology={history.present} /></DeferredPanel>
        </Modal>
      )}
      {panel === "physical" && (
        <Modal
          title={t("Infrastructure physique")}
          close={closePanel}
          wide
        >
          <DeferredPanel><PhysicalRackPanel topology={history.present} change={save} /></DeferredPanel>
        </Modal>
      )}
      {panel === "monitor" && (
        <Modal title={t("Supervision réseau")} close={closePanel} wide>
          <DeferredPanel><MonitorPanel nodes={topology.nodes} onDependenciesChange={(id, upstreamIds) => updateDeviceById(id, { monitorUpstreamIds: upstreamIds })} /></DeferredPanel>
        </Modal>
      )}
      {(panel === "security" || panel === "change") && (
        <Modal
          title={t(panel === "change" ? "Modifier un réseau existant" : "Centre de sécurité et vérifications")}
          close={closePanel}
          wide
        >
          <DeferredPanel><SecurityCenter
            initialTab={panel === "change" ? "verify" : "audit"}
            topology={history.present}
            audit={audit.findings}
            initialSite={visibleSite}
            onFinding={followFinding}
            onUpdate={updateDeviceById}
            change={save}
            download={download}
          /></DeferredPanel>
        </Modal>
      )}
      {panel === "diagrams" && (
        <Modal title={t("Schémas réseau L1 / L2 / L3")} close={closePanel} wide>
          <DeferredPanel><DiagramExport project={{ ...project, topology }} initialView={canvasView==="logical"?"routing":canvasView==="sites"?"multisite":"physical"} initialSite={visibleSite==="all"?undefined:visibleSite} canvasSource={canvasView==="physical"?{getDevices:printDevices,subscribe:cableLabelStore.subscribe,snapshot:cableLabelStore.snapshot}:undefined}/></DeferredPanel>
        </Modal>
      )}
      {panel === "flow-policies" && (
        <Modal title={t("Matrice des flux")} close={closePanel} wide>
          <DeferredPanel><FlowPolicyPanel topology={history.present} update={updateDeviceById} download={download}/></DeferredPanel>
        </Modal>
      )}
      {panel === "ipv6" && (
        <Modal title={t("Planification IPv6")} close={closePanel} wide>
          <DeferredPanel><Ipv6Planner topology={history.present} onChange={save}/></DeferredPanel>
        </Modal>
      )}
      {panel === "lab" && (
        <Modal title={t("Laboratoires et validation externe")} close={closePanel} wide>
          <DeferredPanel><LabExchange project={{ ...project, topology }}/></DeferredPanel>
        </Modal>
      )}
      {panel === "inventory-export" && (
        <Modal title={t("Inventaire et exports CSV")} close={closePanel} wide>
          <DeferredPanel><InventoryExport topology={history.present}/></DeferredPanel>
        </Modal>
      )}
      {panel === "materials" && (
        <Modal title={t("Nomenclature et budget")} close={closePanel} wide>
          <DeferredPanel><MaterialBudget topology={history.present}/></DeferredPanel>
        </Modal>
      )}
      {panel === "learning" && (
        <Modal title={t("Exercices pratiques")} close={closePanel} wide>
          <DeferredPanel><LearningLabs project={{ ...project, topology }} onCreate={(exercise) => {
                    onCreateProject(exercise);
          }}/></DeferredPanel>
        </Modal>
      )}
        </PageScope>;
      })}
      {workflowPages.map(dialog => (
        <PageScope id={"workflow:"+dialog} key={dialog}><Modal key={dialog} wide title={t({
          preparation: "Préparer la mise en service",
          scripts: "Scripts et guides réseau",
          plan: "Plan d’adressage VLSM",
          simulation: "Simulation de connectivité",
        }[dialog])} close={() => closeWorkflow(dialog)}>
            {dialog === "preparation" && preparation && (
              <DeferredPanel><DeploymentPreparation
                preparation={preparation}
                topology={topology}
                mode={qualificationMode}
                project={{ ...project, topology }}
                evidence={qualificationEvidence}
                onEvidenceImport={setQualificationEvidence}
                onMode={setQualificationMode}
                onEvidence={(id, value) => setQualificationEvidence((current) => ({ ...current, [id]: value }))}
                onClose={() => closeWorkflow(dialog)}
                onGenerate={generate}
                onFinding={followFinding}
                stale={preparationStale}
                onRefresh={reviewDeployment}
              /></DeferredPanel>
            )}
            {dialog === "scripts" && (
              <>
                {scriptsStale && <p className="error" role="alert">{language==="fr"?"Le projet a changé. Relancez les contrôles avant d’utiliser ces scripts.":"The project changed. Run the checks again before using these scripts."}</p>}
                <div className="script-workbench-header">
                  <label>{language === "fr" ? "Fichier de configuration" : "Configuration file"}
                    <select value={configIndex} onChange={(event) => { setConfigIndex(Number(event.target.value)); setCopied(false); }}>
                      {configs.map((config, index) => <option key={config.filename} value={index}>{config.filename}</option>)}
                    </select>
                  </label>
                  <span className="script-mode">{qualificationMode === "lab" ? (language === "fr" ? "Laboratoire" : "Lab") : (language === "fr" ? "Intervention" : "Commissioning")}</span>
                </div>
                {configs[configIndex]?.text !== preparation?.configurations[configIndex]?.text && (
                  <p className="error" role="status">Fichier modifié manuellement. Testez et revalidez ce contenu avant application.</p>
                )}
                <textarea
                  className="script-editor"
                  aria-label={language === "fr" ? "Configuration générée" : "Generated configuration"}
                  readOnly={qualificationMode === "intervention" || exportingDossier || scriptsStale}
                  value={configs[configIndex]?.text ?? ""}
                  onChange={(e) => {
                    setDossierDownload(null);
                    setCopied(false);
                    setConfigs((current) =>
                      current.map((c, i) =>
                        i === configIndex ? { ...c, text: e.target.value } : c,
                      ),
                    );
                  }}
                />
                {configs[configIndex]?.instructions && (
                  <details key={configs[configIndex].filename} className="script-instructions">
                    <summary>{language === "fr" ? "Instructions de mise en service" : "Commissioning instructions"}</summary>
                    <p>{configs[configIndex].instructions}</p>
                  </details>
                )}
                {configs[configIndex]?.attachments?.map(attachment => <details className="settings-card" key={attachment.filename}><summary>{language === "fr" ? "Candidat à qualifier" : "Candidate to qualify"} · {attachment.filename}</summary><textarea className="script-editor" aria-label={attachment.filename} readOnly value={attachment.text}/><button className="secondary" disabled={scriptsStale} onClick={() => download(attachment.filename, attachment.text)}>{language === "fr" ? "Télécharger" : "Download"}</button></details>)}
                <div className="modal-actions script-actions">
                  <button className="secondary" onClick={reviewDeployment}>{t("Retour aux contrôles")}</button>
                  <button
                    className="secondary"
                    disabled={scriptsStale}
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(
                          configs[configIndex].text,
                        );
                        setCopied(true);
                      } catch {
                        setError("Copie impossible dans ce navigateur.");
                      }
                    }}
                  >
                    {t(copied ? "Copié" : "Copier")}
                  </button>
                  <button
                    className="secondary"
                    disabled={scriptsStale}
                    onClick={() =>
                      download(
                        configs[configIndex].filename,
                        configs[configIndex].text,
                      )
                    }
                  >
                    <Download size={16} />
                    {language === "fr" ? "Fichier" : "File"}
                  </button>
                  {dossierDownload && !scriptsStale ? (
                    <a className="primary report-download" href={dossierDownload.url} download={dossierDownload.filename}>
                      <Download size={16} /> {t("Télécharger le ZIP")}
                    </a>
                  ) : (
                    <button className="primary" onClick={zip} disabled={scriptsStale || exportingDossier || !configs.length}>
                      <Download size={16} />
                      {t(exportingDossier ? "Préparation du dossier…" : qualificationMode === "lab" ? "Préparer le ZIP laboratoire" : "Préparer le ZIP intervention")}
                    </button>
                  )}
                </div>
              </>
            )}
            {dialog === "plan" && (
              <>
                <div className="vlsm-form">
                  <label>
                    Adresse réseau
                    <input
                      value={base}
                      onChange={(e) => setBase(e.target.value)}
                    />
                  </label>
                  <label>
                    CIDR
                    <SettingsNumber
                      min={0}
                      max={32}
                      value={prefix}
                      onChange={(e) => setPrefix(Number(e.target.value))}
                    />
                  </label>
                  <label>
                    Groupes (nom:hôtes)
                    <input
                      value={groups}
                      onChange={(e) => setGroups(e.target.value)}
                    />
                  </label>
                </div>
                <button className="primary" onClick={calculate}>
                  Calculer
                </button>
                {plan.length > 0 && (
                  <>
                    <div className="table-wrap">
                      <table>
                        <thead>
                          <tr>
                            <th>Groupe</th>
                            <th>Hôtes</th>
                            <th>Réseau</th>
                            <th>Premier hôte</th>
                            <th>Dernier hôte</th>
                            <th>Broadcast</th>
                          </tr>
                        </thead>
                        <tbody>
                          {plan.map((s) => (
                            <tr key={s.network}>
                              <td>{s.name}</td>
                              <td>{s.hosts}</td>
                              <td>
                                {s.network}/{s.prefix}
                              </td>
                              <td>{s.first}</td>
                              <td>{s.last}</td>
                              <td>{s.broadcast}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    <div className="modal-actions">
                      <button
                        className="secondary"
                        onClick={() =>
                          download(
                            "plan-adressage.csv",
                            [
                              "Groupe,Hôtes,Réseau,Premier,Dernier,Broadcast",
                              ...plan.map((s) =>
                                [
                                  s.name,
                                  s.hosts,
                                  `${s.network}/${s.prefix}`,
                                  s.first,
                                  s.last,
                                  s.broadcast,
                                ]
                                  .map(escapeCsvCell)
                                  .join(","),
                              ),
                            ].join("\n"),
                          )
                        }
                      >
                        CSV
                      </button>
                      <button className="primary" onClick={applyPlan}>
                        Enregistrer le plan
                      </button>
                    </div>
                  </>
                )}
              </>
            )}
            {dialog === "simulation" && (
              <>
                <div className="simulation-form">
                  <label>
                    Source
                    <select
                      value={source}
                      onChange={(e) => {
                        setSource(e.target.value);
                        setSimulation(null);
                        setBaseline(null);
                      }}
                    >
                      <option value="">Sélectionner</option>
                      {endpoints.map((n) => (
                        <option key={n.id} value={n.id}>
                          {n.data.hostname}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Destination
                    <select
                      value={target}
                      onChange={(e) => {
                        setTarget(e.target.value);
                        setSimulation(null);
                        setBaseline(null);
                      }}
                    >
                      <option value="">Sélectionner</option>
                      {endpoints.map((n) => (
                        <option key={n.id} value={n.id}>
                          {n.data.hostname}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>{language === "fr" ? "Protocole" : "Protocol"}<select value={protocol} onChange={event => { setProtocol(event.target.value as typeof protocol); setSimulation(null); setBaseline(null); }}><option value="icmp">ICMP (ping)</option><option value="tcp">TCP</option><option value="udp">UDP</option></select></label>
                  <label>{language === "fr" ? "Service à vérifier" : "Service to check"}<select value="" onChange={event => { const [transport, port] = event.target.value.split(":"); if (!port) return; setProtocol(transport as "tcp" | "udp"); setSourcePort(49152); setDestinationPort(Number(port)); setSimulation(null); setBaseline(null); }}><option value="">{language === "fr" ? "Choisir un service" : "Choose a service"}</option><option value="udp:53">DNS (UDP 53)</option><option value="tcp:53">DNS (TCP 53)</option><option value="udp:123">NTP (UDP 123)</option><option value="udp:1812">RADIUS (UDP 1812)</option><option value="udp:1813">RADIUS Accounting (UDP 1813)</option><option value="udp:161">SNMP (UDP 161)</option><option value="tcp:443">HTTPS (TCP 443)</option></select></label>
                  {protocol !== "icmp" && <><label>{language === "fr" ? "Port source" : "Source port"}<SettingsNumber min={1} max={65535} value={sourcePort} onChange={event => { setSourcePort(Number(event.target.value)); setSimulation(null); setBaseline(null); }}/></label><label>{language === "fr" ? "Port destination" : "Destination port"}<SettingsNumber min={1} max={65535} value={destinationPort} onChange={event => { setDestinationPort(Number(event.target.value)); setSimulation(null); setBaseline(null); }}/></label></>}
                  <label>
                    Scénario de panne
                    <select
                      value={failureEdge}
                      onChange={(e) => {
                        setFailureEdge(e.target.value);
                        setSimulation(null);
                        setBaseline(null);
                      }}
                    >
                      <option value="">Réseau normal</option>
                      {edges.map((edge) => (
                        <option key={edge.id} value={edge.id}>
                          {nodes.find((n) => n.id === edge.source)?.data
                            .hostname ?? edge.source}{" "}
                          ({edge.sourceHandle}) ↔{" "}
                          {nodes.find((n) => n.id === edge.target)?.data
                            .hostname ?? edge.target}{" "}
                          ({edge.targetHandle})
                        </option>
                      ))}
                    </select>
                  </label>
                  <button
                    className="primary"
                    onClick={() => {
                      if (
                        failureEdge &&
                        edges.some((edge) => edge.id === failureEdge)
                      ) {
                        const result = simulateLinkFailure(
                          topology,
                          source,
                          target,
                          failureEdge,
                          probe,
                        );
                        setBaseline(result.before);
                        setSimulation(result.after);
                      } else {
                        setBaseline(null);
                        setSimulation(simulateFlow(topology, source, target, probe));
                      }
                    }}
                  >
                    {language === "fr" ? "Tester le flux" : "Test flow"}
                  </button>
                </div>
                <p className="muted">{language === "fr" ? "Test logique de routage et de filtrage. Ne vérifie pas l’écoute du service ni l’établissement d’une session TCP." : "Logical routing and filtering check. Does not check service availability or TCP session establishment."}</p>
                {simulation && (
                  <div
                    className={
                      simulation.status === "unknown"
                        ? "guide-note"
                        : simulation.reachable
                          ? "success-result"
                          : "error"
                    }
                  >
                    <strong>
                      {simulation.status === "unknown"
                        ? "Résultat indéterminé"
                        : simulation.reachable
                          ? "Connectivité possible"
                          : "Connectivité bloquée dans le modèle"}
                    </strong>
                    {baseline && (
                      <p>
                        Avant la panne :{" "}
                        {baseline.status === "unknown"
                          ? "indéterminé"
                          : baseline.reachable
                            ? "connectivité possible"
                            : "bloquée"}
                        . Après retrait logique de la liaison :
                      </p>
                    )}
                    <p>{simulation.message}</p>
                    <p>
                      {simulation.path
                        .map(
                          (id) =>
                            nodes.find((n) => n.id === id)?.data.hostname ?? id,
                        )
                        .join(" → ")}
                    </p>
                    {simulation.returnPath && <p>{language === "fr" ? "Trajet retour" : "Return path"} · {simulation.returnPath.map(id => nodes.find(n => n.id === id)?.data.hostname ?? id).join(" → ")}</p>}
                    {Boolean(simulation.decisions?.length) && <details><summary>{language === "fr" ? "Décisions de routage" : "Routing decisions"}</summary><ul className="diagnostics">{simulation.decisions?.map((decision, index) => <li key={index}>{decision.device} · {decision.method === "connected" ? (language === "fr" ? "Réseau connecté" : "Connected network") : decision.method === "gateway" ? (language === "fr" ? "Passerelle" : "Gateway") : decision.method === "static" ? (language === "fr" ? "Route statique" : "Static route") : decision.method} → {decision.nextHop}</li>)}</ul></details>}
                    {simulation.reachable && !baseline && (
                      <button
                        className="secondary"
                        onClick={() => closeWorkflow("simulation")}
                      >
                        Afficher le chemin
                      </button>
                    )}
                  </div>
                )}
                <h3 className="section-title">Diagnostic</h3>
                {!issues.length ? (
                  <p className="muted">
                    Aucune anomalie de structure détectée.
                  </p>
                ) : (
                  <ul className="diagnostics">
                    {issues.map((i, index) => (
                      <li className={i.severity} key={index}>
                        {i.message}
                      </li>
                    ))}
                  </ul>
                )}
                <h3 className="section-title">Baux DHCP simulés</h3>
                {listDhcpLeases(topology).map((lease, i) => (
                  <p key={i}>
                    {lease.hostname} —{" "}
                    {lease.address
                      ? `${lease.address}/${lease.prefix} · ${lease.gateway}`
                      : "Aucun bail disponible"}
                  </p>
                ))}
                <p className="muted">
                  {language === "fr" ? "Simulation IPv4 : VLAN, VRF Lite, DHCP, routage statique, OSPF, eBGP direct multirouteur, NAT source ICMP/TCP/UDP pour un flux, VRRP et LACP logiques. VPN et SD-WAN logiques avec paramètres explicites. VIP, négociation IKE, SLA et convergence nécessitent des essais séparés." : "IPv4 simulation: VLANs, VRF Lite, DHCP, static routing, OSPF, multi-router direct eBGP, single-flow ICMP/TCP/UDP source NAT, logical VRRP and LACP. Logical VPN and SD-WAN with explicit settings. VIP, IKE negotiation, SLA and convergence require separate tests."}
                </p>
              </>
            )}
            {error && (
              <p className="error" role="alert">
                {error}
              </p>
            )}
        </Modal></PageScope>
      ))}
    </WorkspacePages.Provider>
  );
}
export default App;
