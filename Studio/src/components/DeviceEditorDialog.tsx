import { useEffect, useMemo, useState } from "react";
import { useLanguage } from "../i18n/Language";
import type { Topology } from "../network/projects";
import { inspectDeviceDraft, mergeDeviceDraft } from "../network/deviceDraft";
import { sitesOf, siteFor } from "../network/audit";
import { resizeTopologyDevice, setDeclaredPortMedia } from "../network/portResize";
import { removeCanvasSelection } from "../network/canvasOperations";
import { Modal } from "./Modal";
import { DeviceEditor } from "./DeviceEditor";
import type { DeviceSection } from "./DeviceSettings";

export function DeviceEditorDialog({ topology, id, initialPort, initialSection, initialPage, navigation, onDirtyChange, focus, close, save }: {
  topology: Topology; id: string; initialPort?: string; initialSection?: Exclude<DeviceSection,"all">; initialPage?: string; navigation?: number; onDirtyChange?: (id: string, dirty: boolean) => void; focus?: () => void; close: () => void; save: (topology: Topology) => void;
}) {
  const { language } = useLanguage();
  const t = (fr: string, en: string) => language === "fr" ? fr : en;
  const [original, setOriginal] = useState(topology);
  const [draft, setDraft] = useState(original);
  const [confirm, setConfirm] = useState<"discard" | "delete" | null>(null);
  const inspection = useMemo(()=>inspectDeviceDraft(original,draft,topology,id),[original,draft,topology,id]);
  const { dirty, conflict, draftNode:node, currentNode } = inspection;
  // The committed snapshot is immutable. Clean documents follow it, while
  // modified documents retain the original revision for conflict detection.
  if (!dirty && currentNode && original !== topology) {
    setOriginal(topology);
    setDraft(topology);
  }
  const otherAddresses=useMemo(()=>original.nodes.filter(item=>item.id!==id).flatMap(item=>[item.data.management?.address??"",...item.data.ports.flatMap(port=>[port.address,...(port.subinterfaces??[]).map(sub=>sub.address)])]),[original.nodes,id]);
  const connectedPorts=useMemo(()=>draft.edges.flatMap(edge=>[...(edge.source===id&&edge.sourceHandle?[edge.sourceHandle]:[]),...(edge.target===id&&edge.targetHandle?[edge.targetHandle]:[])]),[draft.edges,id]);
  useEffect(() => {
    onDirtyChange?.(id, dirty);
    return () => onDirtyChange?.(id, false);
  }, [id, dirty, onDirtyChange]);
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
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
    const next = mergeDeviceDraft(original,draft,topology,id);
    if (!next) return;
    save(next);
    setOriginal(next);
    setDraft(next);
  }
  return <Modal title={`${node.data.hostname}${dirty?" *":""}`} close={requestClose} wide>
    <div className="device-document" onKeyDown={event=>{if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==="s"){event.preventDefault();event.stopPropagation();commitDraft();}}}>
    <DeviceEditor key={`${id}-${initialPort??""}-${initialSection??""}-${initialPage??""}-${navigation??0}`} device={node.data} originalDevice={topology.nodes.find(item => item.id === id)?.data} initialPort={initialPort} initialSection={initialSection} initialPage={initialPage} sites={sitesOf(draft)} siteId={siteFor(draft, node.data).id}
      plan={draft.plan ?? []} occupied={[...otherAddresses,node.data.management?.address??"",...node.data.ports.flatMap(port=>[port.address,...(port.subinterfaces??[]).map(sub=>sub.address)])]}
      connectedPorts={connectedPorts}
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
