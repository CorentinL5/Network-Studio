import { useEffect } from "react";
import { Handle, Position, useUpdateNodeInternals, type NodeProps } from "@xyflow/react";
import { useLanguage } from "../i18n/Language";
import { vendors } from "../vendors";
import type { NetworkNode } from "../network/projects";
import type { Medium } from "../network/physical";
import { mediumNames } from "../network/connectionMedia";
import { PortConnector } from "./PortConnector";

const kindNames = {
  switch: "Switch L2", router: "Routeur", pc: "Poste client", firewall: "Pare-feu",
  ap: "Point d’accès", server: "Serveur", nas: "NAS",
};
const vlanColor = (id: number) => `hsl(${(id * 137.508) % 360} 58% 45%)`;

export function DeviceNode({ id, data, selected }: NodeProps<NetworkNode>) {
  const { t, language } = useLanguage();
  const updateNodeInternals = useUpdateNodeInternals();
  const portNames = JSON.stringify(data.ports.map((port) => port.name));
  useEffect(() => {
    updateNodeInternals(id);
  }, [id, portNames, updateNodeInternals]);
  const grouped = data.ports.length > 10;
  const rowSize = grouped ? 12 : Math.max(1, data.ports.length);
  const indexedPorts = data.ports.map((port, index) => ({ port, number: index + 1 }));
  const catalyst = data.model === "Catalyst C9200L-24T-4G" && indexedPorts.length === 28 &&
    indexedPorts.slice(24).every(({ port }, index) => port.name === `GigabitEthernet1/1/${index + 1}`);
  const rows = catalyst ? [
    [...indexedPorts.slice(0, 12), ...indexedPorts.slice(24, 26)],
    [...indexedPorts.slice(12, 24), ...indexedPorts.slice(26, 28)],
  ] : Array.from({ length: Math.ceil(indexedPorts.length / rowSize) }, (_, index) =>
    indexedPorts.slice(index * rowSize, (index + 1) * rowSize));
  return (
    <div className={`device-node port-card device-${data.kind} ${grouped ? "port-card-grouped" : ""} ${catalyst ? "port-card-catalyst" : ""} ${selected ? "selected" : ""}`}>
      <div className="device-title">
        <div>
          <strong>{data.hostname}</strong>
          <small>{t(kindNames[data.kind])} · {data.model ?? vendors[data.vendor]?.name ?? data.vendor}</small>
          {typeof data.siteLabel === "string" && <small className="device-site-label">{data.siteLabel}</small>}
        </div>
      </div>
      <div className={`device-chassis ${data.kind}`}>
        <ChassisFace kind={data.kind} brand={data.kind === "pc" ? "CLIENT" : (vendors[data.vendor]?.name.split(" ")[0] ?? data.vendor)}
          enabled={data.ports.some(port => port.enabled)} portCount={data.ports.length} />
        <div className="ports port-card-rows">
        {rows.map((row, rowIndex) => (
          <div className="port-card-row" key={rowIndex}>
            {row.map(({ port: p, number }) => {
              const medium = (data.portPresentation as Map<string, Medium> | undefined)?.get(p.name);
              const sfpCage = data.model === "Catalyst C9200L-24T-4G" && /^GigabitEthernet1\/1\/[1-4]$/.test(p.name);
              const unknownLabel = language === "fr" ? "Support non renseigné" : "Medium unspecified";
              const mediumLabel = medium ? mediumNames[medium][language] : sfpCage ? `SFP · ${unknownLabel}` : unknownLabel;
              const description = `${p.name} · ${mediumLabel} · ${p.mode === "access" ? `VLAN ${p.vlan}` : p.mode === "trunk" ? `Trunk ${p.allowedVlans}` : p.address || t("Routé")}`;
              return (
                <div className={`port-slot medium-${medium ?? (sfpCage ? "sfp" : "unknown")}`} key={p.name} title={description}>
                  <button type="button" className={`port-number nodrag nopan ${p.enabled ? "enabled" : "disabled"} ${Array.isArray(data.occupiedPorts) && data.occupiedPorts.includes(p.name) ? "wired" : ""}`} aria-label={description} onClick={event => { event.stopPropagation(); if (typeof data.onEditPort === "function") data.onEditPort(p.name); }}><span className="port-index">{number}</span><PortConnector medium={medium ?? (sfpCage ? "sfp" : "copper")}/></button>
                  <Handle type="source" id={p.name} position={Position.Bottom} title={description}
                    style={{ background: !p.enabled ? "#9a9fa8" : p.mode === "access" ? vlanColor(p.vlan) : p.mode === "trunk" ? "#8056b3" : "#229568" }} />
                </div>
              );
            })}
          </div>
        ))}
        </div>
      </div>
    </div>
  );
}

function ChassisFace({ kind, brand, enabled, portCount }: {
  kind: NetworkNode["data"]["kind"];
  brand: string;
  enabled: boolean;
  portCount: number;
}) {
  const status = enabled ? "#5ac690" : "#77828e";
  if (kind === "ap") {
    return (
      <div className="chassis-face chassis-face-ap" aria-hidden="true">
        <svg viewBox="0 0 180 62" className="face-art">
          <ellipse cx="90" cy="48" rx="43" ry="9" fill="#77818a" />
          <path d="M47 40c0-16 19-28 43-28s43 12 43 28v5c-3 10-22 15-43 15s-40-5-43-15z" fill="#c5ccd0" stroke="#828c95" />
          <path d="M47 40c0-16 19-28 43-28s43 12 43 28c-6 10-23 15-43 15s-37-5-43-15z" fill="#e2e6e8" stroke="#a2acb4" />
          <path d="M58 34c5-9 17-15 32-16" fill="none" stroke="#f8fafb" strokeWidth="2" strokeLinecap="round" />
          <ellipse cx="90" cy="42" rx="3" ry="2" fill={status} />
          <path d="M51 46c7 6 22 10 39 10s32-4 39-10" fill="none" stroke="#929da6" />
        </svg>
        <span className="face-brand">{brand}</span>
      </div>
    );
  }
  if (kind === "pc") {
    return (
      <div className="chassis-face chassis-face-pc" aria-hidden="true">
        <svg viewBox="0 0 180 40" className="face-art">
          <rect x="53" y="1" width="74" height="30" rx="2" fill="#141b24" stroke="#75818c" />
          <rect x="58" y="5" width="64" height="21" fill="#394957" />
          <path d="M90 31v4m-13 2h26" stroke="#71808b" strokeWidth="2.5" strokeLinecap="round" />
        </svg>
        <span className="face-brand">{brand}</span>
      </div>
    );
  }
  return (
    <div className={`chassis-face chassis-face-${kind}`} aria-hidden="true">
      <svg viewBox="0 0 180 38" className="face-art" preserveAspectRatio="none">
        {kind === "server" || kind === "nas" ? (
          <g fill="#17212b" stroke="#677481">
            {[0, 1, 2, 3].map(i => <g key={i}>
              <rect x={32 + i * 27} y="7" width="23" height="24" rx="1" />
              <path d={`M${36 + i * 27} 12h15m-15 4h15m-15 4h15`} stroke="#586674" />
              <circle cx={50 + i * 27} cy="26" r="1.4" fill="#6d7f8e" stroke="none" />
            </g>)}
          </g>
        ) : kind === "firewall" ? (
          <g fill="#727c83">
            {Array.from({ length: 30 }, (_, i) => <circle key={i} cx={100 + (i % 10) * 6} cy={12 + Math.floor(i / 10) * 6} r="1.6"/>)}
          </g>
        ) : kind === "router" ? (
          <g stroke="#72808c" strokeWidth="1.3">
            {Array.from({ length: 8 }, (_, i) => <path key={i} d={`M${86 + i * 8} 11l-4 15`} />)}
          </g>
        ) : (
          <g stroke="#657380" strokeWidth="1">
            {Array.from({ length: 13 }, (_, i) => <path key={i} d={`M${82 + i * 6} 12v12`} />)}
          </g>
        )}
        <circle cx="18" cy="26" r="2" fill={status} />
        {kind === "router" || kind === "firewall" ? <g>
          <rect x="27" y="22" width="11" height="6" fill="#111922" stroke="#72808c" />
          <path d="M29 24h7" stroke="#9aa5ae" />
        </g> : null}
      </svg>
      <span className="face-brand">{brand}</span>
      <span className="face-port-count">{portCount} P</span>
    </div>
  );
}
