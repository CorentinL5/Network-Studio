import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { ImagePlus, Plus, Trash2 } from "lucide-react";
import { useLanguage } from "../i18n/Language";
import type { DeviceKind } from "../network/model";
import type { Project } from "../network/projects";
import { vendors } from "../vendors";
import { readScreenshot } from "../network/screenshotOcr";
import { buildScreenshotTopology, type ScreenshotDraft, type ScreenshotDevice } from "../network/screenshotTopology";
import "./ScreenshotImport.css";

const kinds: DeviceKind[] = ["switch", "router", "firewall", "pc", "ap", "server", "nas"];
const kindLabels: Record<DeviceKind, string> = {
  switch: "Commutateur", router: "Routeur", firewall: "Pare-feu", pc: "Poste client",
  ap: "Borne Wi-Fi", server: "Serveur", nas: "Stockage",
};
const englishKinds: Record<DeviceKind, string> = {
  switch: "Switch", router: "Router", firewall: "Firewall", pc: "Client",
  ap: "Wi-Fi access point", server: "Server", nas: "Storage",
};
const newId = () => crypto.randomUUID();

export function ScreenshotImport({ create }: { create: (project: Project) => Promise<void> }) {
  const { language } = useLanguage();
  const tr = (fr: string, en: string) => language === "fr" ? fr : en;
  const [draft, setDraft] = useState<ScreenshotDraft | null>(null);
  const [preview, setPreview] = useState("");
  const [name, setName] = useState("");
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [source, setSource] = useState("");
  const [target, setTarget] = useState("");
  const sequence = useRef(0);
  const controller = useRef<AbortController | null>(null);
  const previewRef = useRef("");
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => () => {
    sequence.current++;
    controller.current?.abort();
    if (previewRef.current) URL.revokeObjectURL(previewRef.current);
  }, []);

  async function load(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    const run = ++sequence.current;
    controller.current?.abort();
    controller.current = null;
    setError("");
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type) || file.size > 12 * 1024 * 1024) {
      setProgress(null);
      setError(tr("Choisissez une image PNG, JPEG ou WebP de 12 Mo maximum.", "Choose a PNG, JPEG or WebP image up to 12 MB."));
      return;
    }
    const current = new AbortController();
    controller.current = current;
    setProgress(0);
    setDraft(null);
    setSource("");
    setTarget("");
    if (previewRef.current) URL.revokeObjectURL(previewRef.current);
    previewRef.current = "";
    setPreview("");
    try {
      const result = await readScreenshot(file, p => {
        if (sequence.current === run) setProgress(Math.max(0, Math.min(100, Math.round(p))));
      }, current.signal);
      if (sequence.current !== run) {
        URL.revokeObjectURL(result.previewUrl);
        return;
      }
      previewRef.current = result.previewUrl;
      setPreview(result.previewUrl);
      setDraft(result.draft);
      setName(file.name.replace(/\.[^.]+$/, "") || tr("Réseau importé", "Imported network"));
    } catch (e) {
      if (sequence.current === run) setError(e instanceof Error ? e.message : tr("Impossible de lire cette image.", "Unable to read this image."));
    } finally {
      if (sequence.current === run) {
        controller.current = null;
        setProgress(null);
      }
    }
  }

  function cancel() {
    sequence.current++;
    controller.current?.abort();
    controller.current = null;
    setProgress(null);
  }
  function updateDevice(id: string, change: Partial<ScreenshotDevice>) {
    setDraft(d => d && ({ ...d, devices: d.devices.map(n => n.id === id ? { ...n, ...change } : n) }));
  }
  function removeDevice(id: string) {
    setDraft(d => d && ({ ...d, devices: d.devices.filter(n => n.id !== id), links: d.links.filter(l => l.source !== id && l.target !== id) }));
    if (source === id) setSource("");
    if (target === id) setTarget("");
  }
  function addDevice() {
    setDraft(d => d && ({ ...d, devices: [...d.devices, {
      id: newId(), name: "SW" + (d.devices.length + 1), kind: "switch", vendor: "cisco",
      x: d.width * (0.4 + (d.devices.length % 4) * 0.06),
      y: d.height * (0.4 + (d.devices.length % 3) * 0.08), confidence: 1,
    }] }));
  }
  function addLink() {
    if (!draft || !source || !target || source === target || draft.links.some(l =>
      (l.source === source && l.target === target) || (l.source === target && l.target === source))) return;
    setDraft({ ...draft, links: [...draft.links, { source, target, confidence: 1 }] });
    setSource("");
    setTarget("");
  }
  async function submit() {
    if (!draft || !draft.devices.length || !name.trim()) return;
    try {
      const reviewed = { ...draft, links: draft.links.map(link => ({ ...link, confidence: 1 })) };
      const topology = buildScreenshotTopology(reviewed);
      if (topology.edges.length !== reviewed.links.length) {
        setError(tr("Certains liens ne disposent pas de ports libres compatibles. Retirez ces liens ou changez le type des équipements.", "Some links have no available compatible ports. Remove those links or change the device types."));
        return;
      }
      await create({ id: newId(), name: name.trim(), topology });
    } catch (e) {
      setError(e instanceof Error ? e.message : tr("La création du projet a échoué.", "Project creation failed."));
    }
  }
  const deviceName = (id: string) => draft?.devices.find(d => d.id === id)?.name || id;
  const duplicateLink = draft?.links.some(l => (l.source === source && l.target === target) || (l.source === target && l.target === source));

  return <section className="screenshot-import">
    <p>{tr("Importez une capture de draw.io, Packet Tracer ou Excalidraw. La reconnaissance se fait sur votre appareil. Vérifiez les éléments détectés avant de créer le projet.", "Import a draw.io, Packet Tracer or Excalidraw screenshot. Analysis runs on your device. Review detected items before creating the project.")}</p>
    <input ref={fileInput} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={load} />
    <div className="shot-actions">
      <button type="button" onClick={() => fileInput.current?.click()}><ImagePlus size={17} /> {tr("Choisir une image", "Choose image")}</button>
      {progress !== null && <button type="button" onClick={cancel}>{tr("Annuler l’analyse", "Cancel analysis")}</button>}
    </div>
    {progress !== null && <div role="status" className="shot-progress"><progress max={100} value={progress} /> {progress} %</div>}
    {error && <p className="shot-error" role="alert">{error}</p>}
    {draft && <>
      <label>{tr("Nom du nouveau projet", "New project name")}<input value={name} maxLength={100} onChange={e => setName(e.target.value)} /></label>
      <div className="shot-preview" style={{ aspectRatio: `${draft.width} / ${draft.height}`, width: `min(100%, ${45 * draft.width / draft.height}vh)` }}>
        <img src={preview} alt={tr("Capture originale", "Original screenshot")} />
        <svg viewBox={`0 0 ${draft.width} ${draft.height}`} aria-label={tr("Éléments détectés", "Detected elements")}>
          {draft.links.map((l, i) => {
            const a = draft.devices.find(d => d.id === l.source);
            const b = draft.devices.find(d => d.id === l.target);
            return a && b ? <line key={i} x1={a.x} y1={a.y} x2={b.x} y2={b.y} /> : null;
          })}
          {draft.devices.map((d, i) => <g key={d.id}>
            <circle cx={d.x} cy={d.y} r={Math.max(draft.width, draft.height) * 0.018} />
            <text x={d.x} y={d.y} fontSize={Math.max(draft.width, draft.height) * 0.019}>{i + 1}</text>
          </g>)}
        </svg>
      </div>
      <p className="shot-note">{tr("Vérifiez les noms, types et liaisons. Les constructeurs, modèles et ports proposés sont à confirmer. Aucune adresse IP n’est déduite.", "Review detected names, types and links. Confirm the suggested vendors, models and ports. No IP addresses are inferred.")}</p>
      {draft.source==="drawio"&&<p className="shot-note" role="status">{tr("Schéma draw.io intégré détecté. Les objets et connexions sont lus depuis le fichier source.","Embedded draw.io diagram detected. Objects and connections are read from the source file.")}</p>}
      {!draft.devices.length&&<p className="shot-note" role="status">{tr("Aucun équipement reconnu. Essayez l’export PNG d’origine de draw.io avec les données du diagramme incluses, ou ajoutez les équipements ci-dessous.","No devices recognized. Try the original draw.io PNG export with embedded diagram data, or add devices below.")}</p>}
      <div className="shot-heading"><h3>{tr("Équipements", "Devices")} ({draft.devices.length})</h3>
        <button type="button" onClick={addDevice}><Plus size={16} /> {tr("Ajouter", "Add")}</button></div>
      <div className="shot-devices">{draft.devices.map((d, i) => <div className="shot-device" key={d.id}>
        <span className="shot-index" title={tr("Confiance", "Confidence") + " " + Math.round(d.confidence * 100) + "%"}>{i + 1}</span>
        <label>{tr("Nom", "Name")}<input value={d.name} maxLength={60} onChange={e => updateDevice(d.id, { name: e.target.value })} /></label>
        <label>{tr("Type", "Type")}<select value={d.kind} onChange={e => {
          const kind = e.target.value as DeviceKind;
          const compatible = Object.values(vendors).filter(v => v.deviceKinds.includes(kind));
          const vendor = compatible.some(v => v.id === d.vendor) ? d.vendor : compatible.find(v => v.id === "cisco")?.id ?? compatible[0]?.id ?? d.vendor;
          updateDevice(d.id, { kind, vendor });
        }}>
          {kinds.map(k => <option key={k} value={k}>{language === "fr" ? kindLabels[k] : englishKinds[k]}</option>)}
        </select></label>
        <label>{tr("Constructeur", "Vendor")}<select value={d.vendor} onChange={e => updateDevice(d.id, { vendor: e.target.value })}>
          {Object.values(vendors).filter(v => v.deviceKinds.includes(d.kind)).map(v => <option key={v.id} value={v.id}>{v.name}</option>)}
        </select></label>
        <button type="button" className="shot-remove" aria-label={tr("Supprimer cet équipement", "Remove this device")} onClick={() => removeDevice(d.id)}><Trash2 size={16} /></button>
      </div>)}</div>
      <div className="shot-heading"><h3>{tr("Liaisons", "Links")} ({draft.links.length})</h3></div>
      <div className="shot-links">{draft.links.map((l, i) => <div className="shot-link" key={i}>
        <span>{deviceName(l.source)} ↔ {deviceName(l.target)} <small>({Math.round(l.confidence * 100)} %)</small></span>
        <button type="button" className="shot-remove" aria-label={tr("Supprimer cette liaison", "Remove this link")}
          onClick={() => setDraft(d => d && ({ ...d, links: d.links.filter((_, n) => n !== i) }))}><Trash2 size={16} /></button>
      </div>)}</div>
      <div className="shot-add-link">
        <select aria-label={tr("Départ", "From")} value={source} onChange={e => setSource(e.target.value)}>
          <option value="">{tr("Départ", "From")}</option>{draft.devices.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
        </select>
        <select aria-label={tr("Arrivée", "To")} value={target} onChange={e => setTarget(e.target.value)}>
          <option value="">{tr("Arrivée", "To")}</option>{draft.devices.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
        </select>
        <button type="button" disabled={!source || !target || source === target || duplicateLink} onClick={addLink}><Plus size={16} /> {tr("Relier", "Connect")}</button>
      </div>
      <div className="shot-footer"><button type="button" className="primary" disabled={!name.trim() || !draft.devices.length} onClick={submit}>{tr("Créer le projet", "Create project")}</button></div>
    </>}
  </section>;
}
