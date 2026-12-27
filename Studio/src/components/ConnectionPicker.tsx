import { canConnectPorts, freeConnectionPorts } from "../network/canvasOperations";
import { useState } from "react";
import type { Medium, PhysicalPlan } from "../network/physical";
import { compatibleMedia, mediumNames } from "../network/connectionMedia";
import type { Connection, Edge } from "@xyflow/react";
import type { NetworkNode } from "../network/projects";
import { useLanguage } from "../i18n/Language";

export function ConnectionPicker({ nodes, edges, onConnect, initialSource, physical }: {
  initialSource?: string;
  nodes: NetworkNode[];
  edges: Edge[];
  physical?: PhysicalPlan;
  onConnect: (connection: Connection, medium?: Medium) => void;
}) {
  const { t, language } = useLanguage();
  const [medium, setMedium] = useState<Medium | "">("");
  const [source, setSource] = useState(() => initialSource && freeConnectionPorts({ nodes, edges }, initialSource).length ? initialSource : "");
  const [sourceHandle, setSourceHandle] = useState("");
  const [target, setTarget] = useState("");
  const [targetHandle, setTargetHandle] = useState("");
  function freePorts(id: string) {
    return freeConnectionPorts({ nodes, edges }, id);
  }
  const sources = nodes.filter(node => freePorts(node.id).length > 0);
  const ready = canConnectPorts({ nodes, edges }, { source, sourceHandle, target, targetHandle });
  const choices = compatibleMedia({ nodes, edges, physical }, source, sourceHandle, target, targetHandle);
  const selectedMedium = medium && choices.includes(medium) ? medium : choices.length === 1 ? choices[0] : "";
  return <div className="connection-picker">
    <p>{t("Choisissez les deux équipements et un port libre sur chacun.")}</p>
    <label>{t("Équipement A")}
      <select value={source} onChange={event => {
        setSource(event.target.value); setSourceHandle("");
        if (event.target.value === target) { setTarget(""); setTargetHandle(""); }
      }}>
        <option value="">{t("Choisir")}</option>
        {sources.map(node => <option key={node.id} value={node.id}>{node.data.hostname}</option>)}
      </select>
    </label>
    <label>{t("Port A")}
      <select value={sourceHandle} disabled={!source} onChange={event => setSourceHandle(event.target.value)}>
        <option value="">{t("Choisir")}</option>
        {freePorts(source).map(port => <option key={port.name}>{port.name}</option>)}
      </select>
    </label>
    <label>{t("Équipement B")}
      <select value={target} onChange={event => { setTarget(event.target.value); setTargetHandle(""); }}>
        <option value="">{t("Choisir")}</option>
        {sources.filter(node => node.id !== source).map(node => <option key={node.id} value={node.id}>{node.data.hostname}</option>)}
      </select>
    </label>
    <label>{t("Port B")}
      <select value={targetHandle} disabled={!target} onChange={event => setTargetHandle(event.target.value)}>
        <option value="">{t("Choisir")}</option>
        {freePorts(target).map(port => <option key={port.name}>{port.name}</option>)}
      </select>
    </label>
    <label>{language === "fr" ? "Support de liaison" : "Link medium"}
      <select value={selectedMedium} onChange={event => setMedium(event.target.value as Medium | "")}>
        <option value="">{language === "fr" ? "Non renseigné" : "Unspecified"}</option>
        {choices.map(item => <option key={item} value={item}>{mediumNames[item][language]}</option>)}
      </select>
    </label>
    {ready && !choices.length && <p role="alert">{language === "fr" ? "Supports déclarés incompatibles." : "Declared media are incompatible."}</p>}
    {sources.length < 2 && <p className="muted">{t("Deux équipements avec des ports libres sont nécessaires.")}</p>}
    <button className="primary" disabled={!ready || !choices.length} onClick={() => onConnect({ source, sourceHandle, target, targetHandle }, selectedMedium || undefined)}>{t("Créer la liaison")}</button>
  </div>;
}
