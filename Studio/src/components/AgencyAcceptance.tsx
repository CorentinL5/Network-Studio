import { useState } from "react";
import { useLanguage } from "../i18n/Language";
import { siteFor, sitesOf } from "../network/audit";
import { agencyTasks, agencyStates, agencyCsv, agencyJournalCsv, agencyGuide, latestAgencyEntry, type AgencyState } from "../network/agencyAcceptance";
import { agencyProbeTargets, agencyProbeScript } from "../network/agencyProbes";
import type { Topology } from "../network/projects";
import type { ActionId } from "../network/workspaceActions";
import "./AgencyAcceptance.css";

const groups = { network: ["Réseau", "Network"], forti: ["Pare-feu et WAN", "Firewall and WAN"], security: ["Sécurité", "Security"], monitor: ["Supervision", "Monitoring"], wifi: ["Wi-Fi", "Wi-Fi"], delivery: ["Recette et dossier", "Acceptance and handover"] };
const labels = { planned: ["À faire", "To do"], prepared: ["Préparé", "Prepared"], passed: ["Réussi (déclaré)", "Passed (declared)"], failed: ["Échec", "Failed"] };
const methods = { studio: ["Fonctions Studio", "Studio features"], hybrid: ["Studio + matériel", "Studio + hardware"], external: ["Procédure externe", "External procedure"] };
export function AgencyAcceptance({ topology, change, download, open, openDevice }: { topology: Topology; change: (next: Topology) => void; download: (name: string, content: string) => void; open: (id: ActionId) => void; openDevice: (id: string) => void }) {
  const { language } = useLanguage();
  const lang = language === "fr" ? 0 : 1;
  const tr = (fr: string, en: string) => lang ? en : fr;
  const sites = sitesOf(topology);
  const [site, setSite] = useState(sites[0].id);
  const [group, setGroup] = useState("network");
  const [chosen, setChosen] = useState(1);
  const [deviceId, setDeviceId] = useState("");
  const [state, setState] = useState<AgencyState>("prepared");
  const [note, setNote] = useState("");
  const [probes, setProbes] = useState<Record<string, "icmp" | "http" | "https">>({});
  const [error, setError] = useState("");
  const entries = topology.agencyEntries ?? [];
  const latest = (id: number) => latestAgencyEntry(entries, site, id);
  const count = agencyTasks.filter(task => latest(task.id)?.state === "passed").length;
  const task = agencyTasks.find(task => task.id === chosen)!;
  const records = entries.filter(entry => entry.site === site && entry.task === chosen).slice().reverse();
  const targets = agencyProbeTargets(topology, site);
  const devices = topology.nodes.filter(node => siteFor(topology, node.data).id === site && node.data.kind !== "pc" && (task.group === "forti" ? node.data.kind === "firewall" : task.group === "wifi" ? ["ap", "server", "switch"].includes(node.data.kind) : true));
  const choose = (id: number) => { setChosen(id); setDeviceId(""); setState("prepared"); setNote(""); setError(""); };
  function record() {
    if (!note.trim()) { setError(tr("Indiquez le travail effectué ou la référence de la preuve.", "Enter the work performed or evidence reference.")); return; }
    if (entries.length >= 2000) { setError(tr("Limite du journal atteinte.", "Journal limit reached.")); return; }
    change({ ...topology, agencyEntries: [...entries, { site, task: chosen, state, note: note.trim(), date: new Date().toISOString() }] });
    setNote(""); setError("");
  }
  return <div className="agency-acceptance">
    <div className="agency-head"><label>{tr("Agence / site", "Agency / site")}<select value={site} onChange={event => { setSite(event.target.value); setProbes({}); choose(chosen); }}>{sites.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label><div><strong>{count} / {agencyTasks.length}</strong><span>{tr("recettes déclarées réussies", "checks declared passed")}</span><progress max={agencyTasks.length} value={count}/></div></div>
    <p className="muted">{tr("Parcours des 37 tâches AG. Les résultats sont déclarés par le technicien après essai. Les fonctions externes nécessitent le matériel ou les outils du laboratoire.", "37-task agency workflow. Results are declared by the technician after testing. External procedures require lab tools or hardware.")}</p>
    <div className="agency-body"><nav aria-label={tr("Tâches agence", "Agency tasks")}><label>{tr("Domaine", "Domain")}<select value={group} onChange={event => { setGroup(event.target.value); choose(agencyTasks.find(item => item.group === event.target.value)!.id); }}>{Object.entries(groups).map(([id, title]) => <option key={id} value={id}>{title[lang]}</option>)}</select></label><label className="agency-mobile-task">{tr("Tâche", "Task")}<select value={chosen} onChange={event => choose(Number(event.target.value))}>{agencyTasks.filter(item => item.group === group).map(item => <option key={item.id} value={item.id}>{item.id}. {item.title[lang]} · {labels[latest(item.id)?.state ?? "planned"][lang]}</option>)}</select></label>{agencyTasks.filter(item => item.group === group).map(item => <button key={item.id} className={chosen === item.id ? "chosen" : ""} onClick={() => choose(item.id)} aria-pressed={chosen === item.id}><span>{item.id}. {item.title[lang]}</span><small>{labels[latest(item.id)?.state ?? "planned"][lang]}</small></button>)}</nav>
    <section className="settings-card agency-detail"><header><small>{methods[task.method][lang]}</small><h3>{task.id}. {task.title[lang]}</h3></header><p>{task.procedure[lang]}</p><h4>{tr("Preuve attendue", "Expected evidence")}</h4><p>{task.proof[lang]}</p>{task.action !== "agency" && task.action !== "device" && <button className="secondary" onClick={() => open(task.action)}>{tr("Ouvrir l’outil associé", "Open related tool")}</button>}{task.action === "device" && <><label>{tr("Équipement à configurer", "Device to configure")}<select value={deviceId} onChange={event => setDeviceId(event.target.value)}><option value="">{tr("Choisir", "Choose")}</option>{devices.map(node => <option key={node.id} value={node.id}>{node.data.hostname} · {node.data.model ?? node.data.vendor}</option>)}</select></label><button className="secondary" disabled={!devices.some(node => node.id === deviceId)} onClick={() => openDevice(deviceId)}>{tr("Configurer l’équipement", "Configure device")}</button></>}
    {chosen === 21 && <section className="agency-probes"><h4>{tr("Sondes ponctuelles Linux", "One-shot Linux probes")}</h4><p className="muted">{tr("Sélectionner les IP et le protocole. Exécuter le fichier depuis le réseau autorisé. HTTPS vérifie le certificat ; HTTP interroge la racine sur le port standard.", "Select IPs and protocol. Run the file from the authorized network. HTTPS validates certificates; HTTP requests the root path on the standard port.")}</p>{targets.length ? targets.map(target => <label key={target.id} className="probe-row"><span>{target.name} · {target.address}</span><select aria-label={target.name + " " + target.address} value={probes[target.id] ?? ""} onChange={event => { const next = {...probes}; if (event.target.value) next[target.id] = event.target.value as "icmp" | "http" | "https"; else delete next[target.id]; setProbes(next); }}><option value="">{tr("Ignorer", "Skip")}</option><option value="icmp">ICMP</option><option value="http">HTTP</option><option value="https">HTTPS</option></select></label>) : <p>{tr("Aucune IP déclarée pour ce site.", "No declared IP in this site.")}</p>}<button className="secondary" disabled={!Object.keys(probes).length || Object.keys(probes).length > 100} onClick={() => download("agency-probes.py", agencyProbeScript(topology, site, probes))}>{tr("Télécharger les sondes Python", "Download Python probes")}</button><p><code>python3 agency-probes.py &gt; probes.csv</code></p></section>}
    <h4>{tr("Journal d’intervention", "Intervention journal")}</h4><label>{tr("Résultat", "Result")}<select value={state} onChange={event => setState(event.target.value as AgencyState)}>{agencyStates.map(value => <option key={value} value={value}>{labels[value][lang]}</option>)}</select></label><label>{tr("Travail, opérateur et référence de preuve (sans secret)", "Work, operator and evidence reference (no secrets)")}<textarea value={note} maxLength={1000} rows={3} onChange={event => setNote(event.target.value)}/></label><button className="primary" disabled={!note.trim()} onClick={record}>{tr("Enregistrer l’intervention", "Record intervention")}</button>{error && <p role="alert" className="error">{error}</p>}{records.map((entry, index) => <article className="agency-record" key={entry.date + index}><strong>{labels[entry.state][lang]} · {new Date(entry.date).toLocaleString(language)}</strong><p>{entry.note}</p></article>)}</section></div>
    <div className="modal-actions"><button className="secondary" onClick={() => download("RECETTE-AGENCES.csv", agencyCsv(topology, language))}>{tr("Exporter les recettes CSV", "Export acceptance CSV")}</button><button className="secondary" onClick={() => download("JOURNAL-AGENCES.csv", agencyJournalCsv(topology))}>{tr("Exporter le journal", "Export journal")}</button><button className="secondary" onClick={() => download("GUIDE-AGENCES.md", agencyGuide(language))}>{tr("Exporter le guide", "Export guide")}</button></div>
  </div>;
}
