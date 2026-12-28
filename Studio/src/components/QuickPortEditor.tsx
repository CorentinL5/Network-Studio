import { useState } from "react";
import { Modal } from "./Modal";
import { useLanguage } from "../i18n/Language";
import type { Device } from "../network/model";
import { quickPortSettingsPatch, supportsNativeVlan, supportsQuickPort, type QuickVlanError } from "../network/quickPortVlan";
import "./quick-port-editor.css";

export function QuickPortEditor({ device, portName, close, apply, openFull, embedded = false }: {
  device: Device;
  portName: string;
  close: () => void;
  apply: (patch: Partial<Device>) => void;
  openFull: () => void;
  embedded?: boolean;
}) {
  const { language } = useLanguage();
  const tr = (fr: string, en: string) => language === "fr" ? fr : en;
  const port = device.ports.find(item => item.name === portName);
  const [baseline,setBaseline]=useState(()=>JSON.stringify(port));
  const changedExternally=baseline!==JSON.stringify(port);
  const vlans = [{ id: 1, name: "Default" }, ...device.vlans.filter(vlan => vlan.id !== 1)];
  const [mode, setMode] = useState<"access" | "trunk">(port?.mode === "trunk" ? "trunk" : "access");
  const [selected, setSelected] = useState(String(port?.vlan ?? 1));
  const [allowed, setAllowed] = useState<number[]>(() => port?.mode === "trunk"
    ? port.allowedVlans.split(",").map(value => Number(value.trim())).filter(value => Number.isInteger(value)&&value>=1&&value<=4094)
    : vlans.map(vlan => vlan.id));
  const [native, setNative] = useState(port?.nativeVlan ?? 1);
  const [enabled, setEnabled] = useState(port?.enabled ?? true);
  const [newId, setNewId] = useState("");
  const [newName, setNewName] = useState("");
  const [error, setError] = useState<QuickVlanError | null>(null);
  const initialTrunkValid=port?.mode!=="trunk"||port.allowedVlans.split(",").every(value=>/^\d{1,4}$/.test(value.trim())&&Number(value)>=1&&Number(value)<=4094);
  const trunkVlans=[...vlans,...allowed.filter(id=>!vlans.some(vlan=>vlan.id===id)).map(id=>({id,name:tr("Non déclaré","Undeclared")}))];
  const accessVlans = port && !vlans.some(vlan => vlan.id === port.vlan)
    ? [...vlans, { id: port.vlan, name: tr("Non déclaré", "Undeclared") }] : vlans;
  const messages: Record<QuickVlanError, string> = {
    port: tr("Ce port ne peut pas être modifié ici.", "This port cannot be edited here."),
    mode: tr("Utilisez la configuration complète pour ce mode de port.", "Use the full editor for this port mode."),
    id: tr("Saisissez un identifiant entre 2 et 4094.", "Enter an ID from 2 to 4094."),
    name: tr("Le nom doit commencer par une lettre et contenir 1 à 32 lettres, chiffres, tirets ou underscores.", "The name must start with a letter and contain 1 to 32 letters, digits, hyphens or underscores."),
    duplicate: tr("Cet identifiant ou ce nom existe déjà.", "This ID or name already exists."),
    missing: tr("Choisissez un VLAN déclaré.", "Select a declared VLAN."),
    trunk: tr("Vérifiez les VLAN autorisés et ceux utilisés par les SSID.", "Check the allowed VLANs and those used by SSIDs."),
    native: tr("Le VLAN natif doit être autorisé sur le trunk.", "The native VLAN must be allowed on the trunk."),
    protected: tr("Ce port a des paramètres liés au routage ou à une agrégation. Utilisez la configuration complète.", "This port has routing or aggregation settings. Use the full editor."),
    portfast: tr("Désactivez PortFast dans la configuration complète avant de passer en trunk.", "Disable PortFast in the full editor before switching to trunk."),
  };
  function reloadPort(){
    setBaseline(JSON.stringify(port));setMode(port?.mode==="trunk"?"trunk":"access");setSelected(String(port?.vlan??1));setAllowed(port?.mode==="trunk"?port.allowedVlans.split(",").map(value=>Number(value.trim())).filter(value=>Number.isInteger(value)&&value>=1&&value<=4094):vlans.map(vlan=>vlan.id));setNative(port?.nativeVlan??1);setEnabled(port?.enabled??true);setNewId("");setNewName("");setError(null);
  }
  function submit() {
    if(changedExternally||!initialTrunkValid)return;
    const result = quickPortSettingsPatch(device, portName, {
      mode, enabled, nativeVlan: native, trunkVlans: allowed,
      access: selected === "new" ? { kind: "new", id: newId, name: newName } : { kind: "existing", id: Number(selected) },
    });
    if ("error" in result) { setError(result.error); return; }
    apply(result.patch);
    close();
  }
  const editable = supportsQuickPort(device) && !!port && port.mode !== "routed";
  const content = <div className="quick-port-editor">
    {changedExternally&&<div className="form-conflict" role="alert"><p>{tr("Ce port a été modifié dans un autre onglet. Rechargez ses réglages avant d’appliquer.","This port changed in another tab. Reload its settings before applying.")}</p><button className="secondary" type="button" onClick={reloadPort}>{tr("Recharger","Reload")}</button></div>}
    {!initialTrunkValid&&<p role="alert">{tr("La liste VLAN actuelle nécessite la configuration complète pour éviter de perdre des valeurs.","The current VLAN list requires the full configuration editor to avoid losing values.")}</p>}
    {editable ? <>
      <label>{tr("Mode du port", "Port mode")}
        <select value={mode} onChange={event => {
          setMode(event.target.value as "access" | "trunk");
          setError(null);
        }}>
          <option value="access">Access</option><option value="trunk">Trunk</option>
        </select>
      </label>
      {mode === "access" ? <>
        <label>{tr("VLAN du port", "Port VLAN")}
          <select value={selected} onChange={event => { setSelected(event.target.value); setError(null); }}>
            {accessVlans.map(vlan => <option key={vlan.id} value={vlan.id}>{vlan.id} · {vlan.name}</option>)}
            <option value="new">{tr("Créer un VLAN…", "Create a VLAN…")}</option>
          </select>
        </label>
        {selected === "new" && <div className="quick-port-new">
          <label>{tr("Identifiant VLAN", "VLAN ID")}<input type="number" min={2} max={4094} value={newId} onChange={event => { setNewId(event.target.value); setError(null); }}/></label>
          <label>{tr("Nom du VLAN", "VLAN name")}<input value={newName} maxLength={32} onChange={event => { setNewName(event.target.value); setError(null); }}/></label>
        </div>}
      </> : <>
        <fieldset className="quick-port-vlans">
          <legend>{tr("VLAN autorisés", "Allowed VLANs")}</legend>
          <button type="button" className="secondary" onClick={() => { setAllowed(vlans.map(vlan => vlan.id)); setError(null); }}>{tr("Tout sélectionner", "Select all")}</button>
          <div className="quick-port-vlan-list">{trunkVlans.map(vlan => <label key={vlan.id} className="check">
            <input type="checkbox" checked={allowed.includes(vlan.id)} onChange={event => {
              setAllowed(event.target.checked ? [...allowed, vlan.id] : allowed.filter(id => id !== vlan.id));
              setError(null);
            }}/>{vlan.id} · {vlan.name}
          </label>)}</div>
        </fieldset>
        {supportsNativeVlan(device) && <label>{tr("VLAN natif", "Native VLAN")}
          <select value={native} onChange={event => { setNative(Number(event.target.value)); setError(null); }}>
            {vlans.map(vlan => <option key={vlan.id} value={vlan.id}>{vlan.id} · {vlan.name}</option>)}
          </select>
        </label>}
      </>}
      <label className="check"><input type="checkbox" checked={enabled} onChange={event => { setEnabled(event.target.checked); setError(null); }}/>
        {tr("Port activé", "Port enabled")}</label>
    </> : <p>{tr("Ouvrez la configuration complète pour modifier ce port.", "Open the full editor to change this port.")}</p>}
    {error && <p role="alert">{messages[error]}</p>}
    <div className="quick-port-actions">
      <button type="button" className="secondary" onClick={openFull}>{tr("Configuration complète", "Full configuration")}</button>
      {editable && <button type="button" className="primary" disabled={changedExternally||!initialTrunkValid} onClick={submit}>{tr("Appliquer", "Apply")}</button>}
    </div>
  </div>;
  return embedded ? content : <Modal title={`${device.hostname} · ${portName}`} close={close}>{content}</Modal>;
}
