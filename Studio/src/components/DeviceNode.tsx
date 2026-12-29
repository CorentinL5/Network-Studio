import { memo, useEffect, type CSSProperties } from "react";
import { Handle, Position, useUpdateNodeInternals, type NodeProps } from "@xyflow/react";
import { useLanguage } from "../i18n/Language";
import { vendors } from "../vendors";
import type { NetworkNode } from "../network/projects";
import type { Medium } from "../network/physical";
import { mediumNames } from "../network/connectionMedia";
import { PortConnector } from "./PortConnector";
import { deviceFaceLayout } from "../network/portFaceLayout";
import { VendorLogo } from "./VendorLogo";

const kindNames = {
  switch: "Switch L2", router: "Routeur", pc: "Poste client", firewall: "Pare-feu",
  ap: "Point d’accès", server: "Serveur", nas: "NAS",
};
const vlanColor = (id: number) => `hsl(${(id * 137.508) % 360} 58% 45%)`;

export const DeviceNode = memo(function DeviceNode({ id, data, selected }: NodeProps<NetworkNode>) {
  const updateNodeInternals = useUpdateNodeInternals();
  const compactHandles=Boolean(data.compactHandles);
  const portNames = JSON.stringify(data.ports.map(port => port.name));
  const handleKey=compactHandles?JSON.stringify([data.occupiedPorts,data.logicalPort]):portNames;
  useEffect(() => {
    updateNodeInternals(id);
  }, [id, portNames, handleKey, compactHandles, data.kind, data.model, updateNodeInternals]);
  return <DeviceFace data={data} selected={selected}/>;
});

/** The editor uses the same faceplate without React Flow handles. */
export const DeviceFace = memo(function DeviceFace({data, selected = false, preview = false}: {data: NetworkNode["data"]; selected?: boolean; preview?: boolean}) {
  const { t, language } = useLanguage();
  const compactPorts=Boolean(data.compactPorts);
  const compactHandles=Boolean(data.compactHandles);
  const occupied=new Set(Array.isArray(data.occupiedPorts)?data.occupiedPorts:[]);
  const layout = deviceFaceLayout(data);
  const { rows, columns, width, sidePanel } = layout;
  return (
    <div className={`device-node port-card device-${data.kind} ${columns > 10 ? "port-card-grouped" : ""} ${selected ? "selected" : ""}`} style={{ width, minWidth: width }}>
      <div className="device-title">
        <div>
          <strong>{data.hostname}</strong>
          <small>{t(kindNames[data.kind])} · {data.model ?? vendors[data.vendor]?.name ?? data.vendor}</small>
          {typeof data.siteLabel === "string" && <small className="device-site-label">{data.siteLabel}</small>}
        </div>
      </div>
      <div className={`device-chassis ${data.kind} ${sidePanel ? "dense-panel" : ""}`}>
        <ChassisFace kind={data.kind} vendor={data.kind === "pc" ? "" : data.vendor} brand={data.kind === "pc" ? "CLIENT" : (vendors[data.vendor]?.name.split(" ")[0] ?? data.vendor)}
          enabled={data.ports.some(port => port.enabled)} portCount={data.ports.length} compact={sidePanel} />
        <div className="ports port-card-rows">
        {rows.map((row, rowIndex) => (
          <div className={`port-card-row ${rows.length > 1 && rowIndex < rows.length / 2 ? "port-row-top" : ""}`} key={rowIndex} style={{ gridTemplateColumns: `repeat(${columns}, minmax(24px, 1fr))` }}>
            {row.map(({ port: p, number, column, uplink, bankStart }) => {
              const medium = (data.portPresentation as Map<string, Medium> | undefined)?.get(p.name);
              const sfpCage = uplink;
              const unknownLabel = language === "fr" ? "Support non renseigné" : "Medium unspecified";
              const mediumLabel = medium ? mediumNames[medium][language] : sfpCage ? `SFP · ${unknownLabel}` : unknownLabel;
              const vdom = data.vdoms?.find(scope=>scope.interfaces.includes(p.name));
              const description = `${p.name} · ${mediumLabel} · ${p.mode === "access" ? `VLAN ${p.vlan}` : p.mode === "trunk" ? `Trunk ${p.allowedVlans}` : p.address || t("Routé")}${vdom?` · VDOM ${vdom.name}`:""}`;
              const portColor=!p.enabled?"#89949e":p.mode==="access"?vlanColor(p.vlan):p.mode==="trunk"?"#8056b3":"#229568";
              const borderColor=p.enabled&&occupied.has(p.name)?portColor:"#788792";
              const socketClass=`port-socket ${Array.isArray(data.focusedPorts)&&data.focusedPorts.includes(p.name)?"focused":""} ${p.enabled?"enabled":"disabled"} ${occupied.has(p.name)?"wired":""}`;
              const required=occupied.has(p.name)||data.logicalPort===p.name;
              return (
                <div data-port-number={compactPorts && !preview ? number : undefined} className={`port-slot medium-${medium ?? (sfpCage ? "sfp" : "unknown")} ${bankStart ? "bank-start" : ""} ${p.enabled&&p.mode!=="routed"&&(p.mode==="trunk"||p.vlan!==1)?"vlan-marked":""}`} key={p.name} title={description} style={{ gridColumn: column,"--port-color":portColor } as CSSProperties}>
                  {compactPorts && !preview ? null : preview ? <span className="port-number" aria-hidden="true">{number}</span> : <button type="button" className="port-number nodrag nopan" aria-label={description} title={description}
                    onClick={event => { event.stopPropagation(); if (typeof data.onEditPort === "function") data.onEditPort(p.name); }}>{number}</button>}
                  {preview ? <span className={socketClass} style={{borderColor}}><PortConnector medium={medium ?? (sfpCage ? "sfp" : "copper")}/></span> : compactHandles&&!required ? <span className={socketClass} data-print-port={p.name} aria-hidden="true" style={{borderColor}}/> : <Handle data-print-port={p.name} type="source" id={p.name} position={rows.length > 1 && rowIndex < rows.length / 2 ? Position.Top : Position.Bottom}
                    title={description} aria-label={`${language === "fr" ? "Relier" : "Connect"} ${description}`}
                    onClick={event => {event.stopPropagation();if(typeof data.onEditPort==="function")data.onEditPort(p.name);}}
                    className={socketClass} style={{borderColor}}>
                    {!compactPorts && <PortConnector medium={medium ?? (sfpCage ? "sfp" : "copper")}/>}
                  </Handle>}
                </div>
              );
            })}
          </div>
        ))}
        </div>
      </div>
    </div>
  );
});

const ChassisFace = memo(function ChassisFace({ kind, vendor, brand, enabled, portCount, compact }: {
  kind: NetworkNode["data"]["kind"];
  vendor: string;
  brand: string;
  enabled: boolean;
  portCount: number;
  compact: boolean;
}) {
  const status = enabled ? "#5ac690" : "#77828e";
  if (compact) return (
    <div className="chassis-side-panel" aria-hidden="true">
      <span className="side-brand"><VendorLogo vendor={vendor} fallback={brand}/></span>
      <span className="side-count">{portCount} P</span>
      <span className="side-status" style={{ background: status }}/>
      <span className="side-vents"/>
    </div>
  );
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
        <span className="face-brand"><VendorLogo vendor={vendor} fallback={brand}/></span>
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
        <span className="face-brand"><VendorLogo vendor={vendor} fallback={brand}/></span>
      </div>
    );
  }
  return (
    <div className={`chassis-face chassis-face-${kind}`} aria-hidden="true">
      <svg viewBox="0 0 180 30" className="face-art" preserveAspectRatio="none">
        {kind === "server" || kind === "nas" ? (
          <g fill="#17212b" stroke="#677481">
            {[0, 1, 2, 3].map(i => <g key={i}>
              <rect x={43 + i * 25} y="5" width="21" height="20" rx="1" />
              <path d={`M${47 + i * 25} 10h13m-13 4h13m-13 4h13`} stroke="#586674" />
              <circle cx={60 + i * 25} cy="22" r="1.2" fill="#6d7f8e" stroke="none" />
            </g>)}
          </g>
        ) : kind === "firewall" ? (
          <g fill="#727c83" opacity=".8">
            {Array.from({ length: 24 }, (_, i) => <circle key={i} cx={52 + (i % 12) * 6} cy={10 + Math.floor(i / 12) * 7} r="1.45"/>)}
          </g>
        ) : kind === "router" ? (
          <g stroke="#72808c" strokeWidth="1.3">
            <path d={Array.from({ length: 9 }, (_, i) => `M${53 + i * 8} 7l-4 15`).join(" ")}/>
          </g>
        ) : (
          <g stroke="#657380" strokeWidth="1.2">
            <path d={Array.from({ length: 14 }, (_, i) => `M${50 + i * 5} 8v14`).join(" ")}/>
          </g>
        )}
        <circle cx="10" cy="22" r="2" fill={status} />
        {kind === "router" || kind === "firewall" ? <g>
          <rect x="20" y="18" width="13" height="7" rx=".7" fill="#111922" stroke="#72808c" />
          <path d="M23 20h7" stroke="#9aa5ae" />
        </g> : null}
      </svg>
      <span className="face-brand"><VendorLogo vendor={vendor} fallback={brand}/></span>
      <span className="face-port-count">{portCount} P</span>
    </div>
  );
});
