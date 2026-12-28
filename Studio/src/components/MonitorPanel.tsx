import { useEffect, useState } from "react";
import { cloudClient } from "../network/cloud";
import { CollectorGuide } from "./CollectorGuide";
import { useLanguage } from "../i18n/Language";
import type { NetworkNode } from "../network/projects";
import { correlateDependencies, forbiddenUpstreams } from "../network/monitorDependencies";
import {
  formatRate,
  MAX_MONITOR_BYTES,
  monitoringStatus,
  readMonitorReport,
  type MonitorReport,
} from "../network/monitoring";

const labels = {
  up: "Accessible",
  down: "Inaccessible",
  partial: "Observations partielles",
  stale: "Données anciennes",
  unknown: "Inconnu",
};
export function MonitorDashboard({ reports, nodes = [] }: { reports: MonitorReport[]; nodes?: NetworkNode[] }) {
  const { language } = useLanguage();
  const tr = (fr:string,en:string)=>language === "fr" ? fr : en;
  const [selected, setSelected] = useState("");
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 15_000);
    return () => clearInterval(timer);
  }, []);
  const sorted = [...reports].sort(
    (a, b) => Date.parse(a.collectedAt) - Date.parse(b.collectedAt),
  );
  const latest = sorted.at(-1);
  if (!latest) return <p className="muted">Aucune mesure disponible.</p>;
  const correlations = correlateDependencies(nodes, latest, now);
  const nameOf = (id: string) => nodes.find(node => node.id === id)?.data.hostname ?? id;
  const target =
    latest.targets.find((item) => item.name === selected) ?? latest.targets[0];
  const history = sorted
    .flatMap((report) => {
      const item = report.targets.find((t) => t.name === target?.name);
      if (!item) return [];
      const total = (direction: "inBps" | "outBps") =>
        item.ports.length && item.ports.every((p) => p[direction] !== undefined)
          ? item.ports.reduce((sum, p) => sum + p[direction]!, 0)
          : undefined;
      return [
        {
          time: report.collectedAt,
          inBps: total("inBps"),
          outBps: total("outBps"),
        },
      ];
    })
    .slice(-30);
  const max = Math.max(
    1,
    ...history.flatMap((item) => [item.inBps ?? 0, item.outBps ?? 0]),
  );
  return (
    <section className="monitor-dashboard">
      <p className="muted">
        Dernière mesure {new Date(latest.collectedAt).toLocaleString("fr-FR")} ·
        intervalle {latest.intervalSeconds} s.
      </p>
      <div className="audit-summary">
        <div>
          <strong>
            {
              latest.targets.filter(
                (t) => monitoringStatus(latest, t, now) === "up",
              ).length
            }
          </strong>{" "}
          Accessibles
        </div>
        <div>
          <strong>
            {
              latest.targets.filter(
                (t) => monitoringStatus(latest, t, now) === "down",
              ).length
            }
          </strong>{" "}
          Inaccessibles
        </div>
        <div>
          <strong>
            {
              latest.targets.filter(
                (t) =>
                  monitoringStatus(latest, t, now) === "stale" ||
                  t.status === "partial",
              ).length
            }
          </strong>{" "}
          À vérifier
        </div>
      </div>
      {latest.targets.some(item => item.alert) && <section>
        <h3>Alertes déclarées</h3>
        <ul>{latest.targets.filter(item => item.alert).map(item =>
          <li key={item.name}>{item.name} · {labels[monitoringStatus(latest, item, now)]}</li>
        )}</ul>
      </section>}
      {correlations.length > 0 && <section className="guide-note">
        <strong>{tr("Dépendances à vérifier","Dependencies to investigate")}</strong>
        <p>{tr("Les équipements ci-dessous et leurs dépendances sont inaccessibles dans la même mesure. La cause reste à confirmer.","These devices and their upstream dependencies are unavailable in the same report. Verify the cause.")}</p>
        <ul>{correlations.map(item => <li key={item.deviceId}>
          {nameOf(item.deviceId)} · {tr("amont","upstream")} : {item.upstreamIds.map(nameOf).join(", ")}
        </li>)}</ul>
      </section>}
      <label>
        Équipement
        <select
          value={target?.name ?? ""}
          onChange={(event) => setSelected(event.target.value)}
        >
          {latest.targets.map((item) => (
            <option key={item.name} value={item.name}>
              {item.name} · {labels[monitoringStatus(latest, item, now)]}
            </option>
          ))}
        </select>
      </label>
      {target && (
        <>
          <h3>{target.name}</h3>
          <p>
            {labels[monitoringStatus(latest, target, now)]} ·{" "}
            {target.consecutiveFailures} échec(s) consécutif(s){" "}
            {target.address ? `· ${target.address}` : ""}
          </p>
          {target.alert && (
            <p className="error" role="status">
              Alerte déclarée par l'agent après plusieurs échecs. Vérifiez le
              réseau de gestion.
            </p>
          )}
          {target.uptimeTicks !== undefined && (
            <p>
              Temps de fonctionnement déclaré :{" "}
              {Math.floor(target.uptimeTicks / 100 / 3600)} h{" "}
              {Math.floor(target.uptimeTicks / 100 / 60) % 60} min.
            </p>
          )}
          <h3>Trafic cumulé des interfaces supervisées</h3>
          <div
            className="monitor-chart"
            aria-label="Historique des débits entrants et sortants"
          >
            {history.map((item) => (
              <div
                key={item.time}
                className="monitor-bar-group"
                title={`${new Date(item.time).toLocaleTimeString()} · ${formatRate(item.inBps)} / ${formatRate(item.outBps)}`}
              >
                <span
                  className="monitor-bar in"
                  style={{
                    height:
                      item.inBps === undefined
                        ? "0%"
                        : `${Math.max(3, (item.inBps / max) * 100)}%`,
                  }}
                />
                <span
                  className="monitor-bar out"
                  style={{
                    height:
                      item.outBps === undefined
                        ? "0%"
                        : `${Math.max(3, (item.outBps / max) * 100)}%`,
                  }}
                />
              </div>
            ))}
          </div>
          <p className="muted">
            Bleu : entrant · vert : sortant. Les mesures absentes restent
            inconnues.
          </p>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Index SNMP</th>
                  <th>État</th>
                  <th>Entrant</th>
                  <th>Sortant</th>
                  <th>Capacité</th>
                  <th>Erreurs entrées / sorties</th>
                </tr>
              </thead>
              <tbody>
                {target.ports.map((port) => (
                  <tr key={port.index}>
                    <td>{port.index}</td>
                    <td>
                      {labels[port.status]}
                      {port.counterReset ? " · compteur réinitialisé" : ""}
                    </td>
                    <td>{formatRate(port.inBps)}</td>
                    <td>{formatRate(port.outBps)}</td>
                    <td>{formatRate(port.speedBps)}</td>
                    <td>
                      {port.inErrors ?? "—"} / {port.outErrors ?? "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}

export function MonitorPanel({ nodes = [], onDependenciesChange }: {
  nodes?: NetworkNode[];
  onDependenciesChange?: (deviceId: string, upstreamIds: string[]) => void;
}) {
  const { language } = useLanguage();
  const tr = (fr:string,en:string)=>language === "fr" ? fr : en;
  const [reports, setReports] = useState<MonitorReport[]>([]),
    [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [deviceId, setDeviceId] = useState("");
  const [upstreamId, setUpstreamId] = useState("");
  const device = nodes.find(node => node.id === deviceId);
  const upstream = device?.data.monitorUpstreamIds ?? [];
  const forbidden = device ? forbiddenUpstreams(nodes, device.id) : new Set<string>();
  return (
    <section>
      <CollectorGuide />
      <div className="guide-note">
        <strong>Supervision locale SNMPv3</strong>
        <p>
          Importez les instantanés JSON produits par le collecteur Go V5. Vous
          pouvez charger plusieurs fichiers pour consulter l'historique et les
          alertes. Les rapports restent en mémoire.
        </p>
      </div>
      <label>
        Instantanés de supervision
        <input
          type="file"
          multiple
          accept=".json,application/json"
          disabled={busy}
          onChange={async (event) => {
            const files = Array.from(event.target.files ?? []);
            event.target.value = "";
            if (!files.length) return;
            setBusy(true);
            setError("");
            try {
              if (
                files.length > 60 ||
                files.reduce((sum, f) => sum + f.size, 0) > 12 * 1024 * 1024
              )
                throw new Error("Sélection limitée à 60 rapports et 12 Mio.");
              const parsed: MonitorReport[] = [];
              for (const file of files) {
                if (file.size > MAX_MONITOR_BYTES)
                  throw new Error("Rapport trop volumineux.");
                parsed.push(readMonitorReport(await file.text()));
              }
              setReports([
                ...new Map(
                  parsed.map((report) => [report.collectedAt, report]),
                ).values(),
              ]);
            } catch (e) {
              setError((e as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        />
      </label>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {onDependenciesChange && nodes.length > 0 && <details>
        <summary>{tr("Dépendances de supervision","Monitoring dependencies")}</summary>
        <p className="muted">{tr("Déclarez les équipements amont. Les noms ou adresses de gestion doivent correspondre aux cibles du rapport.","Declare upstream devices. Names or management addresses must match report targets.")}</p>
        <label>{tr("Équipement","Device")}
          <select value={deviceId} onChange={event => {setDeviceId(event.target.value);setUpstreamId("");}}>
            <option value="">{tr("Choisir un équipement","Choose a device")}</option>
            {nodes.map(node => <option key={node.id} value={node.id}>{node.data.hostname}</option>)}
          </select>
        </label>
        {device && <>
          <div className="settings-grid"><label>{tr("Équipement amont", "Upstream device")}<select value={upstreamId} onChange={event=>setUpstreamId(event.target.value)}>
            <option value="">{tr("Choisir", "Choose")}</option>
            {nodes.filter(node=>node.id!==device.id&&!upstream.includes(node.id)&&!forbidden.has(node.id)).map(node=><option key={node.id} value={node.id}>{node.data.hostname}</option>)}
          </select></label><button className="secondary" disabled={!upstreamId||forbidden.has(upstreamId)||upstream.includes(upstreamId)||upstream.length>=256} onClick={()=>{onDependenciesChange(device.id,[...upstream,upstreamId]);setUpstreamId("");}}>{tr("Ajouter", "Add")}</button></div>
          {upstream.map(id=><div key={id} className="card-title"><span>{nodes.find(node=>node.id===id)?.data.hostname??id}</span><button className="secondary" onClick={()=>onDependenciesChange(device.id,upstream.filter(value=>value!==id))}>{tr("Retirer", "Remove")}</button></div>)}
        </>}
      </details>}
      <MonitorDashboard reports={reports} nodes={nodes} />
      {reports.length > 0 && (
        <button className="secondary" onClick={() => setReports([])}>
          Effacer les mesures
        </button>
      )}
    </section>
  );
}

export function CloudMonitorPanel({ projectId, nodes = [] }: { projectId: string; nodes?: NetworkNode[] }) {
  const [agents, setAgents] = useState<
      { agentId: string; collectedAt: string }[]
    >([]),
    [agentId, setAgentId] = useState(""),
    [reports, setReports] = useState<MonitorReport[]>([]),
    [error, setError] = useState("");
  useEffect(() => {
    let active = true,
      running = false;
    async function refresh() {
      if (running) return;
      running = true;
      try {
        const client = cloudClient();
        const list = await client.monitorAgents(projectId);
        if (!active) return;
        setAgents(list);
        const id = list.some((item) => item.agentId === agentId)
          ? agentId
          : list[0]?.agentId;
        if (!id) {
          setReports([]);
          setError("");
          return;
        }
        if (id !== agentId) {
          setAgentId(id);
          return;
        }
        const history = await client.monitorHistory(projectId, id);
        if (active) {
          setReports(history);
          setError("");
        }
      } catch (e) {
        if (active) {
          setReports([]);
          setError((e as Error).message);
        }
      } finally {
        running = false;
      }
    }
    void refresh();
    const timer = setInterval(() => void refresh(), 60_000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [projectId, agentId]);
  return (
    <section>
      <h3>Supervision distante</h3>
      <p className="muted">
        Métriques remontées par les agents autorisés. Actualisation chaque
        minute.
      </p>
      <label>
        Agent
        <select
          value={agentId}
          onChange={(event) => {
            setReports([]);
            setAgentId(event.target.value);
          }}
        >
          {agents.map((agent) => (
            <option key={agent.agentId} value={agent.agentId}>
              {agent.agentId}
            </option>
          ))}
        </select>
      </label>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <MonitorDashboard reports={reports} nodes={nodes} />
    </section>
  );
}
