import { useMemo, useState } from "react";
import type { Language } from "../i18n/Language";
import type { Device, Port } from "../network/model";
import { canBulkEditPorts, previewBulkPorts, protectedBulkPorts, type BulkPortChange } from "../network/bulkPorts";
import { parsePortSelection, QuickSwitchError } from "../network/quickSwitch";
import "./bulk-port-editor.css";

export function BulkPortEditor({ device, lang, connectedPorts, onApply }: {
  device: Device; lang: Language; connectedPorts: string[]; onApply: (ports: Port[]) => void;
}) {
  const t = (fr: string, en: string) => lang === "fr" ? fr : en;
  const [selection, setSelection] = useState("");
  const portNames=device.ports.map(port=>port.name).join("\0");
  const [selectionLayout,setSelectionLayout]=useState(portNames);
  const layoutChanged=selectionLayout!==portNames;
  const [mode, setMode] = useState<"" | "access" | "trunk">("access");
  const [vlans, setVlans] = useState("");
  const [enabled, setEnabled] = useState<"" | "yes" | "no">("");
  const protectedPorts = useMemo(() => protectedBulkPorts(device), [device]);
  const selected = useMemo(() => {
    if (!selection.trim()) return new Set<number>();
    try { return new Set(parsePortSelection(selection, device.ports.length)); }
    catch { return new Set<number>(); }
  }, [selection, device.ports.length]);
  const preview = useMemo(() => {
    const t = (fr: string, en: string) => lang === "fr" ? fr : en;
    if (!selection.trim()||layoutChanged) return {};
    try {
      const change: BulkPortChange = { selection };
      if (mode) {
        if(!vlans.trim())return {error:t("Choisissez au moins un VLAN.","Select at least one VLAN.")};
        const values = vlans.split(",").map(value => value.trim());
        if (values.some(value => !/^\d{1,4}$/.test(value)))
          throw new Error(t("Saisissez des numéros de VLAN séparés par des virgules.", "Enter comma-separated VLAN numbers."));
        if (mode === "access" && values.length !== 1)
          throw new Error(t("Un port access utilise un seul VLAN.", "An access port uses one VLAN."));
        change.mode = mode;
        if (mode === "access") change.accessVlan = Number(values[0]);
        else change.trunkVlans = values.map(Number);
      }
      if (enabled) change.enabled = enabled === "yes";
      return { result: previewBulkPorts(device, change) };
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : String(reason);
      const messages: Record<string, string> = {
        "Unsupported switch.": t("Switch non pris en charge.", message),
        "Choose at least one change.": t("Choisissez au moins une modification.", message),
        "Choose VLANs for the selected mode.": t("Choisissez les VLAN du mode sélectionné.", message),
        "Select distinct, defined VLANs.": t("Choisissez des VLAN définis et distincts.", message),
      };
      const error = reason instanceof QuickSwitchError ? (lang === "fr" ? reason.french : reason.message) :
        message.startsWith("Protected port: ") ? t("Port protégé : ", "Protected port: ") + message.slice(16) :
        message.startsWith("Check PortFast or native VLAN on ") ? t("Vérifiez PortFast ou le VLAN natif sur ", "Check PortFast or native VLAN on ") + message.slice(33) : messages[message] ?? message;
      return { error };
    }
  }, [device, selection, mode, vlans, enabled, lang, layoutChanged]);
  if (!canBulkEditPorts(device)) return null;

  const setIndexes = (indexes: number[]) => {setSelectionLayout(portNames);setSelection([...new Set(indexes)].sort((a,b) => a-b).map(index => index+1).join(","));};
  const toggle = (index: number) => {
    const next = new Set(layoutChanged?[]:selected);
    if (next.has(index)) next.delete(index); else next.add(index);
    setIndexes([...next]);
  };
  const editable = device.ports.flatMap((port, index) => protectedPorts.has(port.name) ? [] : [index]);
  const connectedSet=new Set(connectedPorts);
  const connected = preview.result?.changed.filter(name => connectedSet.has(name)) ?? [];
  return <section className="bulk-port-editor bulk-port-workspace">
    {layoutChanged&&<div className="form-conflict" role="alert"><p>{t("La disposition des ports a changé. Sélectionnez de nouveau les interfaces.","Port layout changed. Select the interfaces again.")}</p><button type="button" className="secondary" onClick={()=>setIndexes([])}>{t("Réinitialiser la sélection","Reset selection")}</button></div>}
    <div className="bulk-port-heading"><strong>{t("Ports à modifier", "Ports to edit")}</strong><span>{layoutChanged?0:selected.size} {t("sélectionnés", "selected")}</span></div>
    <div className="bulk-port-tools">
      <button type="button" onClick={() => setIndexes(editable)}>{t("Tous", "All")}</button>
      <button type="button" onClick={() => setIndexes(editable.filter(index => !connectedPorts.includes(device.ports[index].name)))}>{t("Libres", "Free")}</button>
      <button type="button" onClick={() => setIndexes([])}>{t("Effacer", "Clear")}</button>
    </div>
    <div className="bulk-port-grid" aria-label={t("Sélection des ports", "Port selection")}>
      {device.ports.map((port, index) => <button key={port.name} type="button" disabled={protectedPorts.has(port.name)}
        aria-pressed={!layoutChanged&&selected.has(index)} aria-label={`${index+1} · ${port.name}`} title={`${port.name}${protectedPorts.has(port.name) ? t(" · protégé", " · protected") : connectedPorts.includes(port.name) ? t(" · relié", " · connected") : ""}`}
        className={connectedPorts.includes(port.name) ? "connected" : ""} onClick={() => toggle(index)}>{index+1}</button>)}
    </div>
    <small className="bulk-port-legend">{t("Bordure colorée · port relié", "Colored border · connected port")}</small>
    <label className="bulk-port-field">{t("Plage de ports", "Port range")}
      <input value={selection} placeholder="1-4,6" onChange={event => {setSelectionLayout(portNames);setSelection(event.target.value);}} />
    </label>
    <div className="bulk-port-fields">
      <label className="bulk-port-field">{t("Mode", "Mode")}
        <select value={mode} onChange={event => {
          const next = event.target.value as typeof mode;
          setMode(next);
          if (next === "access" && !/^\d{1,4}$/.test(vlans)) setVlans("");
        }}>
          <option value="">{t("Conserver", "Keep current")}</option><option value="access">Access</option><option value="trunk">Trunk</option>
        </select>
      </label>
      {mode && <label className="bulk-port-field">{mode === "access" ? "VLAN" : t("VLAN autorisés", "Allowed VLANs")}
        {mode === "access" ? <select value={vlans} onChange={event => setVlans(event.target.value)}>
          {!/[\d]/.test(vlans) && <option value={vlans}>{t("Choisir", "Choose")}</option>}
          {[...new Set([1,...device.vlans.map(v => v.id)])].sort((a,b) => a-b).map(id => <option key={id} value={id}>VLAN {id}</option>)}
        </select> : <input value={vlans} placeholder="1,10,20" onChange={event => setVlans(event.target.value)} />}
      </label>}
    </div>
    <details className="bulk-port-extra"><summary>{t("État administratif", "Administrative state")}</summary>
      <select aria-label={t("État administratif", "Administrative state")} value={enabled} onChange={event => setEnabled(event.target.value as typeof enabled)}>
        <option value="">{t("Conserver", "Keep current")}</option><option value="yes">{t("Activer", "Enable")}</option><option value="no">{t("Désactiver", "Disable")}</option>
      </select>
    </details>
    {preview.error && <p role="alert">{preview.error}</p>}
    {preview.result && <div className="bulk-port-preview" aria-live="polite">
      <strong>{preview.result.changed.length} {t("ports modifiés", "ports changed")}</strong>
      {!!connected.length && <p role="alert">{t("Ports reliés affectés", "Affected connected ports")} · {connected.join(", ")}</p>}
      {!!preview.result.changed.length && <details><summary>{t("Voir les changements", "View changes")}</summary>
        <ul>{preview.result.changed.map(name => {
          const before = device.ports.find(port => port.name === name)!;
          const after = preview.result!.ports.find(port => port.name === name)!;
          const describe = (port: Port) => `${port.mode} · ${port.mode === "trunk" ? port.allowedVlans : port.vlan} · ${port.enabled ? t("actif", "enabled") : t("inactif", "disabled")}`;
          return <li key={name}>{name} · {describe(before)} → {describe(after)}</li>;
        })}</ul>
      </details>}
    </div>}
    <button type="button" className="bulk-port-apply" disabled={!preview.result?.changed.length} onClick={() => {
      if (preview.result?.changed.length) { onApply(preview.result.ports); setSelection(""); }
    }}>{t("Appliquer", "Apply")}</button>
  </section>;
}
