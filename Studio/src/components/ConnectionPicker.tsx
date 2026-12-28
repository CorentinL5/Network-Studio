import { canConnectPorts, freeConnectionPortsIndex } from "../network/canvasOperations";
import { useMemo, useState } from "react";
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
  onConnect: (connection: Connection, medium?: Medium, autoTrunk?: boolean) => boolean;
}) {
  const { t, language } = useLanguage();
  const free = useMemo(()=>freeConnectionPortsIndex({nodes,edges}),[nodes,edges]);
  const freePorts = (id: string) => free.get(id)??[];
  const sources = nodes.filter(node=>freePorts(node.id).length>0);
  const canPatchSwitch = (id: string) => nodes.some(node => node.id === id && node.data.kind === "switch") && freePorts(id).length > 1;
  const [medium,setMedium]=useState<Medium|"">("");
  const [source,setSource]=useState(()=>initialSource&&freePorts(initialSource).length?initialSource:"");
  const [sourceHandle,setSourceHandle]=useState(()=>initialSource&&initialSourceHandle&&freePorts(initialSource).some(port=>port.name===initialSourceHandle)?initialSourceHandle:initialSource&&freePorts(initialSource).length===1?freePorts(initialSource)[0].name:"");
  const [target,setTarget]=useState(()=>nodes.length===1&&initialSource&&canPatchSwitch(initialSource)?initialSource:"");
  const [targetHandle,setTargetHandle]=useState("");
  const [autoTrunk,setAutoTrunk]=useState(true);
  const [submitError,setSubmitError]=useState(false);
  const sourcePorts=freePorts(source);
  const targetPorts=freePorts(target).filter(port=>source!==target||port.name!==sourceHandle);
  const stale=Boolean((source&&!sources.some(node=>node.id===source))||(sourceHandle&&!sourcePorts.some(port=>port.name===sourceHandle))||(target&&(!sources.some(node=>node.id===target)||(source===target&&!canPatchSwitch(target))))||(targetHandle&&!targetPorts.some(port=>port.name===targetHandle)));
  const ready = canConnectPorts({ nodes, edges }, { source, sourceHandle, target, targetHandle });
  const trunk=useMemo(()=>ready?proposeAutoTrunk({nodes,edges,physical},{source,sourceHandle,target,targetHandle}):undefined,[ready,nodes,edges,physical,source,sourceHandle,target,targetHandle]);
  const choices = compatibleMedia({ nodes, edges, physical }, source, sourceHandle, target, targetHandle);
  const selectedMedium = medium && choices.includes(medium) ? medium : choices.length === 1 ? choices[0] : "";
  return <div className="connection-picker">
    <p>{language === "fr" ? "Choisissez deux ports libres, sur le même switch ou deux équipements." : "Choose two free ports, on one switch or two devices."}</p>
    <label>{t("Équipement A")}
      <select value={sources.some(node=>node.id===source)?source:""} onChange={event => {
        const id=event.target.value;setSource(id);setSourceHandle(freePorts(id).length===1?freePorts(id)[0].name:"");setSubmitError(false);setMedium("");
        setTarget(""); setTargetHandle("");
      }}>
        <option value="">{t("Choisir")}</option>
        {sources.map(node => <option key={node.id} value={node.id}>{node.data.hostname}</option>)}
      </select>
    </label>
    <label>{t("Port A")}
      <select value={sourcePorts.some(port=>port.name===sourceHandle)?sourceHandle:""} disabled={!sourcePorts.length} onChange={event => {setSourceHandle(event.target.value);setSubmitError(false);setMedium("");if(source===target&&event.target.value===targetHandle)setTargetHandle("");}}>
        <option value="">{t("Choisir")}</option>
        {sourcePorts.map(port => <option key={port.name}>{port.name}</option>)}
      </select>
    </label>
    <label>{t("Équipement B")}
      <select value={sources.some(node=>node.id===target)&&(target!==source||canPatchSwitch(target))?target:""} onChange={event => { const id=event.target.value;setTarget(id);const options=freePorts(id).filter(port=>id!==source||port.name!==sourceHandle);setTargetHandle(options.length===1?options[0].name:"");setSubmitError(false);setMedium(""); }}>
        <option value="">{t("Choisir")}</option>
        {sources.filter(node => node.id !== source || canPatchSwitch(node.id)).map(node => <option key={node.id} value={node.id}>{node.data.hostname}{node.id===source ? (language === "fr" ? " (même switch)" : " (same switch)") : ""}</option>)}
      </select>
    </label>
    <label>{t("Port B")}
      <select value={targetPorts.some(port=>port.name===targetHandle)?targetHandle:""} disabled={!targetPorts.length} onChange={event => {setTargetHandle(event.target.value);setSubmitError(false);setMedium("");}}>
        <option value="">{t("Choisir")}</option>
        {targetPorts.map(port => <option key={port.name}>{port.name}</option>)}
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
    {(stale||submitError)&&<p role="alert" className="connection-feedback">{language==="fr"?"Les ports disponibles ont changé. Vérifiez les deux extrémités avant de relier.":"Available ports have changed. Check both endpoints before connecting."}</p>}
    <button className="primary" disabled={!ready || !choices.length||stale} onClick={() => setSubmitError(!onConnect({ source, sourceHandle, target, targetHandle }, selectedMedium || undefined, Boolean(trunk&&autoTrunk)))}>{t("Créer la liaison")}</button>
  </div>;
}
