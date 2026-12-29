import { useContext, useMemo, useSyncExternalStore } from "react";
import { Panel, ViewportPortal, useReactFlow } from "@xyflow/react";
import { CableLabels, CableObstacles } from "./CableRouteContext";
import { createCanvasCableLabelLayout, pickCableAtPoint, type CableLabelEntry } from "../network/cableLabelLayout";
import { useLanguage } from "../i18n/Language";

const empty: CableLabelEntry[] = [];
const noSubscribe = () => () => {};
const noSnapshot = () => empty;

export function CableLabelOverlay({ onSelect,zoom,moving=false }: { onSelect: (ids: string[], logicalId?:string) => void; zoom:number; moving?:boolean }) {
  const registry = useContext(CableLabels), obstacles = useContext(CableObstacles);
  const flow=useReactFlow();
  const { language } = useLanguage();
  const labels = useSyncExternalStore(registry?.subscribe ?? noSubscribe, registry?.snapshot ?? noSnapshot);
  const layout = useMemo(() => createCanvasCableLabelLayout(), []);
  const placed = useMemo(() => moving ? [] : layout(labels, obstacles), [labels, obstacles, moving, layout]);
  if(moving)return null;
  return <>{labels.some(label => label.pending) && <Panel position="top-right" className="cable-route-status" role="status">{language === "fr" ? "Calcul des liaisons…" : "Routing cables…"}</Panel>}<ViewportPortal><div className="cable-label-layer">
    <svg className="cable-branch-hits" width="1" height="1" aria-hidden="true" overflow="visible">
      {labels.flatMap(label=>(label.pickSegments??[]).flatMap((part,index)=>{
        if(zoom<.6||!part.members?.length)return [];
        const [socket,bus]=part.segment,length=Math.hypot(bus.x-socket.x,bus.y-socket.y);
        if(length<=12)return [];
        const trim=12/length;
        const start={x:socket.x+(bus.x-socket.x)*trim,y:socket.y+(bus.y-socket.y)*trim};
        return <path key={label.id+"-"+index} d={`M ${start.x} ${start.y} L ${bus.x} ${bus.y}`} className="cable-branch-hit nodrag nopan" fill="none" stroke="transparent" strokeWidth={12} vectorEffect="non-scaling-stroke" pointerEvents="stroke" onClick={event=>{
          event.stopPropagation();const point=flow.screenToFlowPosition({x:event.clientX,y:event.clientY});
          const picked=pickCableAtPoint(labels,point,flow.getZoom());
          if(picked)onSelect(picked.members,picked.logicalId);
        }}/>;
      }))}
    </svg>
    <svg className="cable-label-leaders" width="1" height="1" aria-hidden="true" overflow="visible">
      {placed.flatMap(label => label.anchor ? <line key={label.id} x1={label.anchor.x} y1={label.anchor.y} x2={label.x} y2={label.y} stroke={label.color} strokeWidth="1"/> : [])}
    </svg>
    {placed.map(label => {
      const style = { left: label.x - label.width / 2, top: label.y - label.height / 2, width: label.width, height: label.height, fontSize: label.fontSize };
      const className = `cable-label-badge${label.priority >= 3 ? " cable-label-emphasis" : ""}`;
      return label.members.length || label.logical ? <button type="button" className={`${className} nodrag nopan`} key={label.id} style={style} onClick={event => { event.stopPropagation(); onSelect(label.members,label.logical?label.id:undefined); }} title={label.text}>{label.text}</button>
        : <span className={className} key={label.id} style={style}>{label.text}</span>;
    })}
  </div></ViewportPortal></>;
}
