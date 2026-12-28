import { canConnectPorts, freeConnectionPorts } from "../network/canvasOperations";
import { useState } from "react";
import type { Medium, PhysicalPlan } from "../network/physical";
import { compatibleMedia, mediumNames } from "../network/connectionMedia";
import type { Connection, Edge } from "@xyflow/react";
import type { NetworkNode } from "../network/projects";
import { useLanguage } from "../i18n/Language";
import { proposeAutoTrunk } from "../network/autoTrunk";

export function ConnectionPicker({ nodes, edges, onConnect, initialSource, initialSourceHandle, physical }: {
  initialSource?: string;
  initialSourceHandle?: string;
  nodes: NetworkNode[];
  edges: Edge[];
  physical?: PhysicalPlan;
  onConnect: (connection: Connection, medium?: Medium, autoTrunk?: boolean) => void;
}) {
  const { t, language } = useLanguage();
  const [medium, setMedium] = useState<Medium | "">("");
  const [source, setSource] = useState(() => initialSource && freeConnectionPorts({ nodes, edges }, initialSource).length ? initialSource : "");
  const [sourceHandle, setSourceHandle] = useState(()=>initialSource&&initialSourceHandle&&freeConnectionPorts({nodes,edges},initialSource).some(port=>port.name===initialSourceHandle)?initialSourceHandle:"");
  const [target, setTarget] = useState(()=>nodes.length===1&&initialSource&&nodes[0].data.kind==="switch"&&freeConnectionPorts({nodes,edges},initialSource).length>1?initialSource:"");
  const [targetHandle, setTargetHandle] = useState("");
  const [autoTrunk, setAutoTrunk] = useState(true);
  function freePorts(id: string) {
    return freeConnectionPorts({ nodes, edges }, id);
  }
  const sources = nodes.filter(node => freePorts(node.id).length > 0);
  const canPatchSwitch = (id: string) => nodes.some(node => node.id === id && node.data.kind === "switch") && freePorts(id).length > 1;
  const ready = canConnectPorts({ nodes, edges }, { source, sourceHandle, target, targetHandle });
  const trunk = ready ? proposeAutoTrunk({nodes,edges,physical},{source,sourceHandle,target,targetHandle}) : undefined;
  const choices = compatibleMedia({ nodes, edges, physical }, source, sourceHandle, target, targetHandle);
  const selectedMedium = medium && choices.includes(medium) ? medium : choices.length === 1 ? choices[0] : "";
  return <div className="connection-picker">
    <p>{language === "fr" ? "Choisissez deux ports libres, sur le même switch ou deux équipements." : "Choose two free ports, on one switch or two devices."}</p>
    <label>{t("Équipement A")}
      <select value={source} onChange={event => {
        setSource(event.target.value); setSourceHandle("");
        setTarget(""); setTargetHandle("");
      }}>
        <option value="">{t("Choisir")}</option>
        {sources.map(node => <option key={node.id} value={node.id}>{node.data.hostname}</option>)}
      </select>
    </label>
    <label>{t("Port A")}
      <select value={sourceHandle} disabled={!source} onChange={event => {setSourceHandle(event.target.value);if(source===target&&event.target.value===targetHandle)setTargetHandle("");}}>
        <option value="">{t("Choisir")}</option>
        {freePorts(source).map(port => <option key={port.name}>{port.name}</option>)}
      </select>
    </label>
    <label>{t("Équipement B")}
      <select value={target} onChange={event => { setTarget(event.target.value); setTargetHandle(""); }}>
        <option value="">{t("Choisir")}</option>
        {sources.filter(node => node.id !== source || canPatchSwitch(node.id)).map(node => <option key={node.id} value={node.id}>{node.data.hostname}{node.id===source ? (language === "fr" ? " (même switch)" : " (same switch)") : ""}</option>)}
      </select>
    </label>
    <label>{t("Port B")}
      <select value={targetHandle} disabled={!target} onChange={event => setTargetHandle(event.target.value)}>
        <option value="">{t("Choisir")}</option>
        {freePorts(target).filter(port=>source!==target||port.name!==sourceHandle).map(port => <option key={port.name}>{port.name}</option>)}
      </select>
    </label>
    <label>{language === "fr" ? "Support de liaison" : "Link medium"}
      <select value={selectedMedium} onChange={event => setMedium(event.target.value as Medium | "")}>
        <option value="">{language === "fr" ? "Non renseigné" : "Unspecified"}</option>
        {choices.map(item => <option key={item} value={item}>{mediumNames[item][language]}</option>)}
      </select>
    </label>
    {trunk && <section className="automatic-trunk-option"><label className="check"><input type="checkbox" checked={autoTrunk} onChange={event=>setAutoTrunk(event.target.checked)}/>{language === "fr" ? "Configurer les deux ports en trunk" : "Configure both ports as a trunk"}</label><p>{language === "fr" ? "VLAN communs transportés" : "Shared VLANs carried"} · {trunk.vlans.join(", ")}</p>{trunk.omitted.length>0&&<p className="muted">{language === "fr" ? "VLAN absents d’un des switches" : "VLANs missing on one switch"} · {trunk.omitted.join(", ")}</p>}</section>}
    {ready && !choices.length && <p role="alert">{language === "fr" ? "Supports déclarés incompatibles." : "Declared media are incompatible."}</p>}
    {source && source===target && <p className="guide-note">{language === "fr" ? "Raccordement local au switch. Vérifiez le risque de boucle L2, les VLAN et STP avant de déployer." : "Local switch patch. Check the L2 loop risk, VLANs and STP before deployment."}</p>}
    {sources.length < 2 && !sources.some(node=>canPatchSwitch(node.id)) && <p className="muted">{language === "fr" ? "Deux ports libres sont nécessaires." : "Two free ports are required."}</p>}
    <button className="primary" disabled={!ready || !choices.length} onClick={() => onConnect({ source, sourceHandle, target, targetHandle }, selectedMedium || undefined, Boolean(trunk&&autoTrunk))}>{t("Créer la liaison")}</button>
  </div>;
}
