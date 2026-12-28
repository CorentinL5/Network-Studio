import { SettingsNumber } from "./SettingsTabs";
import { useState } from "react";
import { collectorGuide } from "../network/collectorGuide";
import { useLanguage } from "../i18n/Language";

export function CollectorGuide() {
  const { language } = useLanguage();
  const tr = (fr:string,en:string)=>language === "fr" ? fr : en;
  const [bind, setBind] = useState("");
  const [flowPort, setFlowPort] = useState(2055);
  const [syslogPort, setSyslogPort] = useState(1514);
  const [senders, setSenders] = useState("");
  const [error, setError] = useState("");
  function download() {
    try {
      const guide = collectorGuide({ bind, flowPort, syslogPort, senders });
      const url = URL.createObjectURL(new Blob([guide], { type: "text/markdown;charset=utf-8" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = "network-studio-collector-guide.md";
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setError("");
    } catch (e) {
      setError((e as Error).message);
    }
  }
  return <details>
    <summary>{tr("Préparer un collecteur NetFlow et une entrée Graylog","Prepare a NetFlow collector and Graylog input")}</summary>
    <p className="muted">{tr("Exportez un guide Debian et Graylog pour le laboratoire.","Export a Debian and Graylog lab guide.")}</p>
    <label>{tr("IPv4 locale du collecteur","Local collector IPv4")}
      <input value={bind} placeholder="192.0.2.10" onChange={event => setBind(event.target.value.trim())}/>
    </label>
    <label>{tr("Port UDP NetFlow","NetFlow UDP port")}
      <SettingsNumber min={1024} max={65535} value={flowPort}
        onChange={event => setFlowPort(Number(event.target.value))}/>
    </label>
    <label>{tr("Port UDP Syslog","Syslog UDP port")}
      <SettingsNumber min={1024} max={65535} value={syslogPort}
        onChange={event => setSyslogPort(Number(event.target.value))}/>
    </label>
    <label>{tr("IPv4 des sources, séparées par une virgule ou une ligne","Source IPv4 addresses, comma or line separated")}
      <textarea value={senders} onChange={event => setSenders(event.target.value)}/>
    </label>
    {error && <p className="error" role="alert">{error}</p>}
    <button className="secondary" onClick={download}>{tr("Télécharger le guide","Download guide")}</button>
  </details>;
}
