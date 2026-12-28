import { useMemo, useState } from "react";
import { Modal } from "./Modal";
import { useLanguage } from "../i18n/Language";
import { mediumNames } from "../network/connectionMedia";
import type { Topology } from "../network/projects";
import type { Port } from "../network/model";
import "./CableInspector.css";

type Props = {
  topology: Topology;
  edgeIds: string[];
  close: () => void;
  focusedId?: string;
  focus: (id: string) => void;
  editPort: (id:string, port:string) => void;
};

export function CableInspector({ topology, edgeIds, close, focusedId, focus, editPort }: Props) {
  const { language } = useLanguage();
  const tr = (fr: string, en: string) => language === "fr" ? fr : en;
  const [selectedId, setSelectedId] = useState(focusedId);
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(() => Math.max(0, Math.floor(edgeIds.indexOf(focusedId ?? "") / 40)));
  const rows = useMemo(() => {
    const nodes = new Map(topology.nodes.map(node => [node.id, node]));
    const media = new Map(topology.physical?.cables.map(cable => [cable.edgeId, cable.medium]));
    const edges = new Map(topology.edges.map(edge => [edge.id, edge]));
    const endpoint = (id: string, handle: string | null | undefined) => {
      const node = nodes.get(id);
      const port = node?.data.ports.find(item => item.name === handle);
      return { id, host: node?.data.hostname || id, name: handle || "", port };
    };
    return [...new Set(edgeIds)].flatMap(id => {
      const edge = edges.get(id);
      if (!edge) return [];
      return [{ id, a: endpoint(edge.source, edge.sourceHandle), b: endpoint(edge.target, edge.targetHandle), medium: media.get(id) }];
    });
  }, [topology, edgeIds]);
  const terms = query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
  const filtered = rows.filter(row => {
    const haystack = [
    row.a.host, row.a.name, row.b.host, row.b.name,
    row.medium ? mediumNames[row.medium][language] : "",
    `VLAN ${row.a.port?.vlan ?? ""}`, `VLAN ${row.b.port?.vlan ?? ""}`, row.a.port?.allowedVlans, row.b.port?.allowedVlans,
    row.a.port?.mode, row.b.port?.mode,
    ].join(" ").toLocaleLowerCase();
    return terms.every(term => haystack.includes(term));
  });
  const pageSize = 40;
  const lastPage = Math.max(0, Math.ceil(filtered.length / pageSize) - 1);
  const currentPage = Math.min(page, lastPage);
  const visible = filtered.slice(currentPage * pageSize, (currentPage + 1) * pageSize);
  const selected = visible.find(row => row.id === selectedId) ?? visible[0];
  const endpointDetails = (endpoint: { id:string; host: string; name: string; port?: Port }) => {
    const port = endpoint.port;
    const mode = port?.mode === "access" ? tr("Accès", "Access") :
      port?.mode === "trunk" ? "Trunk" : port?.mode === "routed" ? tr("Routé", "Routed") : tr("Inconnu", "Unknown");
    return <section className="cable-endpoint">
      <strong>{endpoint.host}</strong>
      <code>{endpoint.name || tr("Interface inconnue", "Unknown interface")}</code>
      <dl>
        <dt>{tr("État administratif", "Administrative state")}</dt>
        <dd>{port ? port.enabled ? tr("Activé", "Enabled") : tr("Désactivé", "Disabled") : tr("Inconnu", "Unknown")}</dd>
        <dt>{tr("Mode", "Mode")}</dt><dd>{mode}</dd>
        {port?.mode === "access" && <><dt>VLAN</dt><dd>{port.vlan}</dd></>}
        {port?.mode === "trunk" && <><dt>{tr("VLAN autorisés", "Allowed VLANs")}</dt><dd>{port.allowedVlans || tr("Tous", "All")}</dd>
          {port.nativeVlan != null && <><dt>VLAN {tr("natif", "native")}</dt><dd>{port.nativeVlan}</dd></>}</>}
        {port?.mode === "routed" && port.address && <><dt>IPv4</dt><dd>{port.address}/{port.prefix}</dd></>}
      </dl>
      {port && <button className="secondary" type="button" onClick={()=>editPort(endpoint.id,endpoint.name)}>{tr("Modifier ce port", "Edit this port")}</button>}
    </section>;
  };
  return <Modal title={tr("Liaisons réseau", "Network links")} close={close} wide>
    <div className="cable-inspector">
      {rows.length > 8 && <label className="cable-search">
        {tr("Rechercher un câble", "Search links")}
        <input type="search" value={query} onChange={event => { setQuery(event.target.value); setPage(0); }}
          placeholder={tr("Équipement, interface, support ou VLAN", "Device, interface, medium or VLAN")} />
      </label>}
      <p className="cable-count" role="status">{filtered.length} / {rows.length} {tr("liaisons", "links")}</p>
      <div className="cable-list" aria-label={tr("Liste des liaisons", "Link list")}>
        {visible.map(row => <button type="button" className="cable-row" key={row.id}
          aria-pressed={selected?.id === row.id} onClick={() => setSelectedId(row.id)}>
          <span>{row.a.host} <code>{row.a.name || "?"}</code></span>
          <span className="cable-arrow" aria-hidden="true">↔</span>
          <span>{row.b.host} <code>{row.b.name || "?"}</code></span>
          <small>{row.medium ? mediumNames[row.medium][language] : tr("Support inconnu", "Unknown medium")}</small>
        </button>)}
        {!visible.length && <p>{tr("Aucune liaison à afficher.", "No links to display.")}</p>}
      </div>
      {lastPage > 0 && <nav className="cable-pages" aria-label={tr("Pages des liaisons", "Link pages")}>
        <button type="button" disabled={!currentPage} onClick={() => { setPage(currentPage - 1); setSelectedId(undefined); }}>{tr("Précédent", "Previous")}</button>
        <span>{currentPage + 1} / {lastPage + 1}</span>
        <button type="button" disabled={currentPage === lastPage} onClick={() => { setPage(currentPage + 1); setSelectedId(undefined); }}>{tr("Suivant", "Next")}</button>
      </nav>}
      {selected && <div className="cable-details">
        <h3>{tr("Détails de la liaison", "Link details")}</h3>
        <p>{selected.medium ? mediumNames[selected.medium][language] : tr("Support inconnu", "Unknown medium")}</p>
        <div className="cable-endpoints">{endpointDetails(selected.a)}{endpointDetails(selected.b)}</div>
        <button type="button" className="cable-focus" onClick={() => focus(selected.id)}>
          {tr("Afficher ce câble sur le plan", "Show this link on the canvas")}
        </button>
      </div>}
    </div>
  </Modal>;
}
