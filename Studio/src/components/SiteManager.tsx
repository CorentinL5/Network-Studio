import { useMemo, useState } from "react";
import { Plus, Cable, MapPin, X } from "lucide-react";
import { sitesOf, siteFor } from "../network/audit";
import { type Topology, type Site, type SiteLink } from "../network/projects";
import { duplicateSite } from "../network/siteDuplication";
import { useLanguage } from "../i18n/Language";
import { FortigateVpnPair } from "./FortigateVpnPair";
export function SiteManager({
  topology,
  change,
}: {
  topology: Topology;
  change: (next: Topology) => void;
}) {
  const { language } = useLanguage();
  const tr = (fr: string, en: string) => language === "fr" ? fr : en;
  const [copySource, setCopySource] = useState("");
  const [copyName, setCopyName] = useState("");
  const [copyNetwork, setCopyNetwork] = useState("");
  const [copyWarnings, setCopyWarnings] = useState<string[]>([]);
  const sites = sitesOf(topology),
    links = topology.siteLinks ?? [],
    gateways = topology.nodes.filter((n) =>
      ["router", "firewall"].includes(n.data.kind),
    ),
    [source, setSource] = useState(""),
    [target, setTarget] = useState(""),
    [transport, setTransport] = useState<SiteLink["transport"]>("vpn"),
    [error, setError] = useState("");
  const counts = useMemo(() => {
    const result = new Map<string, number>();
    for (const node of topology.nodes) {
      const id = siteFor(topology, node.data).id;
      result.set(id, (result.get(id) ?? 0) + 1);
    }
    return result;
  }, [topology]);
  function updateSite(id: string, patch: Partial<Site>) {
    const next = sites.map(site => site.id === id ? { ...site, ...patch } : site);
    change({ ...topology, sites: next, siteLinks: links });
  }
  function addSite() {
    let index = sites.length + 1;
    while (sites.some((s) => s.id === `site-${index}`)) index++;
    change({
      ...topology,
      sites: [
        ...sites,
        {
          id: `site-${index}`,
          name: `Site ${index}`,
          network: `10.${index}.0.0`,
          prefix: 16,
        },
      ],
      siteLinks: links,
    });
  }
  function addLink() {
    const a = gateways.find((n) => n.id === source),
      b = gateways.find((n) => n.id === target);
    if (
      !a ||
      !b ||
      siteFor(topology, a.data).id === siteFor(topology, b.data).id
    ) {
      setError(
        tr("Choisissez deux passerelles appartenant à des sites différents.", "Choose two gateways in different sites."),
      );
      return;
    }
    if (
      links.some(
        (l) =>
          (l.source === a.id && l.target === b.id) ||
          (l.source === b.id && l.target === a.id),
      )
    ) {
      setError(tr("Une liaison logique existe déjà.", "A logical link already exists."));
      return;
    }
    change({
      ...topology,
      sites,
      siteLinks: [
        ...links,
        { id: crypto.randomUUID(), source: a.id, target: b.id, transport },
      ],
    });
    setError("");
  }
  return (
    <div className="site-manager">
      <details className="site-help"><summary>{tr("À propos des sites", "About sites")}</summary>
        <p className="muted">{tr("Chaque agence ou bâtiment possède sa plage d’adresses. Les liens WAN, Internet et VPN logiques complètent le câblage physique.", "Each branch or building has its own address range. Logical WAN, Internet and VPN links complement physical wiring.")}</p>
      </details>
      <div className="site-cards">
        {sites.map(s => (
          <article className="site-row" key={s.id}>
            <div className="site-row-heading"><MapPin size={16}/><span>{counts.get(s.id) ?? 0} {tr("équipements", "devices")}</span></div>
            <label>{tr("Nom du site", "Site name")}
              <input value={s.name} maxLength={120} onChange={event => {
                const name = event.target.value;
                if (name.trim() && name !== s.name) updateSite(s.id, { name });
              }}/>
            </label>
            <label>{tr("Réseau prévu", "Planned network")}
              <input value={s.network} placeholder="10.2.0.0" maxLength={120} onChange={event => {
                const network = event.target.value;
                if (network !== s.network) updateSite(s.id, { network });
              }}/>
            </label>
            <label>CIDR
              <input type="number" min={0} max={32} value={s.prefix} onChange={event => {
                const prefix = event.target.valueAsNumber;
                if (!Number.isInteger(prefix) || prefix < 0 || prefix > 32) return;
                if (prefix !== s.prefix) updateSite(s.id, { prefix });
              }}/>
            </label>
          </article>
        ))}
      </div>
      <button className="secondary" onClick={addSite}>
        <Plus size={16} />
        {tr("Ajouter un site", "Add site")}
      </button>
      <details className="settings-card"><summary>{tr("Dupliquer un site", "Duplicate a site")}</summary><p className="muted">{tr("Copie les équipements, liaisons internes, baies et paramètres. Les IPv4 locales sont transposées dans la nouvelle plage de même taille. Reconfigurez les interfaces WAN, vérifiez l’IPv6 et recréez les VPN.", "Copies devices, internal links, racks and settings. Local IPv4 values are translated into the new range of the same size. Reconfigure WAN interfaces, check IPv6 and recreate VPNs.")}</p><div className="settings-grid"><label>{tr("Site d’origine", "Source site")}<select value={copySource} onChange={event => setCopySource(event.target.value)}><option value="">{tr("Choisir", "Choose")}</option>{sites.filter(site => site.network).map(site => <option key={site.id} value={site.id}>{site.name} · {site.network}/{site.prefix}</option>)}</select></label><label>{tr("Nom du nouveau site", "New site name")}<input value={copyName} maxLength={120} onChange={event => setCopyName(event.target.value)}/></label><label>{tr("Nouvelle plage IPv4 (réseau)", "New IPv4 range (network)")}<input placeholder="10.20.0.0" value={copyNetwork} onChange={event => setCopyNetwork(event.target.value)}/></label></div><button className="primary" disabled={!copySource || !copyName.trim() || !copyNetwork} onClick={() => { try { const result = duplicateSite(topology, copySource, copyName, copyNetwork); change(result.topology); setCopyWarnings(result.warnings); setError(""); setCopyName(""); setCopyNetwork(""); } catch (e) { setError((e as Error).message); } }}>{tr("Créer la copie", "Create copy")}</button>{copyWarnings.map((warning, index) => <p className="muted" key={index}>{warning}</p>)}</details>
      <h3 className="section-title">{tr("Liaisons intersites", "Intersite links")} </h3>
      {links.map((l) => (
        <div className="site-link" key={l.id}>
          <Cable size={17} />
          <span>
            {topology.nodes.find((n) => n.id === l.source)?.data.hostname} ↔{" "}
            {topology.nodes.find((n) => n.id === l.target)?.data.hostname} ·{" "}
            {l.transport.toUpperCase()}
          </span>
          <button
            className="icon-button"
            aria-label={tr("Supprimer liaison intersite", "Remove intersite link")}
            onClick={() =>
              change({
                ...topology,
                sites,
                siteLinks: links.filter((x) => x.id !== l.id),
              })
            }
          >
            <X size={16} />
          </button>
        </div>
      ))}
      <div className="settings-grid">
        <label>
          {tr("Passerelle source", "Source gateway")}
          <select value={source} onChange={(e) => { setSource(e.target.value); setError(""); if (e.target.value === target) setTarget(""); }}>
            <option value="">{tr("Sélectionner", "Select")} </option>
            {gateways.map((n) => (
              <option key={n.id} value={n.id}>
                {n.data.hostname} ({siteFor(topology, n.data).name})
              </option>
            ))}
          </select>
        </label>
        <label>
          {tr("Passerelle distante", "Remote gateway")}
          <select value={target} onChange={(e) => { setTarget(e.target.value); setError(""); }}>
            <option value="">{tr("Sélectionner", "Select")} </option>
            {gateways.map((n) => (
              <option key={n.id} value={n.id}>
                {n.data.hostname} ({siteFor(topology, n.data).name})
              </option>
            ))}
          </select>
        </label>
        <label>
          {tr("Type de liaison", "Link type")}
          <select
            value={transport}
            onChange={(e) =>
              setTransport(e.target.value as SiteLink["transport"])
            }
          >
            <option value="vpn">{tr("VPN site à site", "Site-to-site VPN")} </option>
            <option value="wan">{tr("WAN privé", "Private WAN")} </option>
            <option value="internet">Internet</option>
          </select>
        </label>
      </div>
      <button className="primary" disabled={!source || !target || source === target} onClick={addLink}>
        <Cable size={16} />
        {tr("Relier les sites", "Connect sites")}
      </button>
      <FortigateVpnPair topology={topology} change={change}/>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
