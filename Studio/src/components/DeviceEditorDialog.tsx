import { useMemo, useState } from "react";
import { useLanguage } from "../i18n/Language";
import type { Topology } from "../network/projects";
import { snapshotTopology } from "../network/projects";
import { sitesOf, siteFor } from "../network/audit";
import { resizeTopologyDevice, setDeclaredPortMedia } from "../network/portResize";
import { prunePhysical } from "../network/physical";
import { removeCanvasSelection } from "../network/canvasOperations";
import { Modal } from "./Modal";
import { DeviceEditor } from "./DeviceEditor";
import type { DeviceSection } from "./DeviceSettings";

export function DeviceEditorDialog({ topology, id, initialPort, initialSection, initialPage, focus, close, save }: {
  topology: Topology; id: string; initialPort?: string; initialSection?: Exclude<DeviceSection,"all">; initialPage?: string; focus?: () => void; close: () => void; save: (topology: Topology) => void;
}) {
  const { language } = useLanguage();
  const t = (fr: string, en: string) => language === "fr" ? fr : en;
  const [original, setOriginal] = useState(() => snapshotTopology(topology));
  const [draft, setDraft] = useState(original);
  const [confirm, setConfirm] = useState<"discard" | "delete" | null>(null);
  const currentSnapshot = useMemo(()=>snapshotTopology(topology),[topology]);
  const node = draft.nodes.find(item => item.id === id);
  // Large plans retain the original untouched nodes by reference. Compare only
  // altered records and collections when the user types into the draft.
  const dirty = draft.nodes.length !== original.nodes.length || draft.nodes.some((item,index)=>item!==original.nodes[index]&&JSON.stringify(item)!==JSON.stringify(original.nodes[index])) ||
    [...new Set([...Object.keys(draft),...Object.keys(original)])].some(key=>{
      if(key==="nodes")return false;
      const field=key as keyof Topology;
      return draft[field]!==original[field]&&JSON.stringify(draft[field])!==JSON.stringify(original[field]);
    });
  const originalNode = original.nodes.find(item => item.id === id);
  const currentNode = currentSnapshot.nodes.find(item => item.id === id);
  const linkedEdges = (value: Topology) => value.edges.filter(edge=>edge.source===id||edge.target===id);
  const linksChanged = JSON.stringify(linkedEdges(currentSnapshot)) !== JSON.stringify(linkedEdges(original));
  const dataConflict = !currentNode || JSON.stringify(currentNode.data) !== JSON.stringify(originalNode?.data) || linksChanged;
  const structuralChange = [...new Set([...Object.keys(draft), ...Object.keys(original)])].some(key => {
    if (key === "nodes") return false;
    const field = key as keyof Topology;
    return JSON.stringify(draft[field]) !== JSON.stringify(original[field]);
  }) || draft.nodes.length !== original.nodes.length;
  const structuralConflict = structuralChange && JSON.stringify(currentSnapshot) !== JSON.stringify(original);
  const conflict = dataConflict || structuralConflict;
  // Adopt a newer project snapshot only while this document is clean.
  // Keep the baseline of a modified document for conflict detection.
  if (!dirty && currentNode && original !== currentSnapshot) {
    setOriginal(currentSnapshot);
    setDraft(currentSnapshot);
  }
  if(!node)return null;
  const validName = /^[a-zA-Z][a-zA-Z0-9-]{0,62}$/.test(node.data.hostname);
  const duplicateName = topology.nodes.some(item=>item.id!==id&&item.data.hostname.toLowerCase()===node.data.hostname.toLowerCase());
  const conflictMessage = conflict ? t("Le réseau a changé depuis l’ouverture. Fermez puis rouvrez cet onglet pour utiliser la configuration actuelle.", "The network changed since this tab opened. Close and reopen it to use the current configuration.") : "";
  const nameError = conflictMessage || (!validName
    ? t("Le nom doit commencer par une lettre et contenir au maximum 63 lettres, chiffres ou tirets.", "The name must start with a letter and contain up to 63 letters, digits or hyphens.")
    : duplicateName ? t("Ce nom est déjà utilisé par un autre équipement.", "Another device already uses this name.") : "");
  function requestClose() { if (dirty) { focus?.(); setConfirm("discard"); } else close(); }
  function commitDraft() {
    if (!dirty || nameError || !node) return;
    const next = structuralChange ? draft : { ...topology, nodes: topology.nodes.map(item => item.id === id ? { ...item, data: node.data } : item) };
    const saved = snapshotTopology(prunePhysical(next));
    save(saved);
    setOriginal(saved);
    setDraft(saved);
  }
  return <Modal title={`${node.data.hostname}${dirty?" *":""}`} close={requestClose} wide>
    <div className="device-document" onKeyDown={event=>{if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==="s"){event.preventDefault();event.stopPropagation();commitDraft();}}}>
    <DeviceEditor key={`${id}-${initialPort??""}-${initialSection??""}-${initialPage??""}`} device={node.data} originalDevice={topology.nodes.find(item => item.id === id)?.data} initialPort={initialPort} initialSection={initialSection} initialPage={initialPage} sites={sitesOf(draft)} siteId={siteFor(draft, node.data).id}
      plan={draft.plan ?? []} occupied={draft.nodes.flatMap(item => [item.data.management?.address ?? "", ...item.data.ports.flatMap(port => [port.address, ...(port.subinterfaces ?? []).map(sub => sub.address)])])}
      connectedPorts={draft.edges.flatMap(edge => [...(edge.source === id && edge.sourceHandle ? [edge.sourceHandle] : []), ...(edge.target === id && edge.targetHandle ? [edge.targetHandle] : [])])}
      change={patch => setDraft(current => ({ ...current, nodes: current.nodes.map(item => item.id === id ? { ...item, data: { ...item.data, ...patch } } : item) }))}
      onResize={(count, uplinks, type) => setDraft(resizeTopologyDevice(draft, id, count, uplinks, type))}
      mediaProfiles={(draft.physical?.ports ?? []).filter(profile => profile.nodeId === id)}
      onMedia={(port, media) => setDraft(setDeclaredPortMedia(draft, id, port, media))}
      onRemove={() => setConfirm("delete")}/>
    <div className="device-save-bar">
      {confirm ? <><span role="alert">{confirm === "delete" ? t("Supprimer cet équipement et ses liaisons ?", "Delete this device and its links?") : t("Abandonner les modifications ?", "Discard changes?")}</span><button className="secondary" onClick={() => setConfirm(null)}>{t("Continuer l’édition", "Keep editing")}</button><button className="danger" onClick={() => { if (confirm === "delete") save(removeCanvasSelection(topology, [id])); close(); }}>{t("Confirmer", "Confirm")}</button></> : <><span className={dirty ? "save-status changed" : "save-status"} role={nameError ? "alert" : "status"}>{nameError || (dirty ? t("Modifications non enregistrées", "Unsaved changes") : t("Configuration enregistrée", "Saved configuration"))}</span><button className="secondary" onClick={requestClose}>{dirty?t("Annuler", "Cancel"):t("Fermer","Close")}</button><button className="primary" disabled={!dirty || !!nameError} title={t("Enregistrer (Ctrl+S)","Save (Ctrl+S)")} onClick={commitDraft}>{t("Enregistrer", "Save")}</button></>}
    </div>
    </div>
  </Modal>;
}
