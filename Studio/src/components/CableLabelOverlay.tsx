import { useContext, useMemo, useSyncExternalStore } from "react";
import { ViewportPortal } from "@xyflow/react";
import { CableLabels, CableObstacles } from "./CableRouteContext";
import { placeCableLabels, type CableLabelEntry } from "../network/cableLabelLayout";

const empty: CableLabelEntry[] = [];
const noSubscribe = () => () => {};
const noSnapshot = () => empty;

export function CableLabelOverlay({ onSelect }: { onSelect: (ids: string[]) => void }) {
  const registry = useContext(CableLabels), obstacles = useContext(CableObstacles);
  const labels = useSyncExternalStore(registry?.subscribe ?? noSubscribe, registry?.snapshot ?? noSnapshot);
  const placed = useMemo(() => placeCableLabels(labels, obstacles), [labels, obstacles]);
  return <ViewportPortal><div className="cable-label-layer">
    <svg className="cable-label-leaders" width="1" height="1" aria-hidden="true" overflow="visible">
      {placed.flatMap(label => label.anchor ? <line key={label.id} x1={label.anchor.x} y1={label.anchor.y} x2={label.x} y2={label.y} stroke={label.color} strokeWidth="1"/> : [])}
    </svg>
    {placed.map(label => {
      const style = { left: label.x - label.width / 2, top: label.y - label.height / 2, width: label.width, height: label.height, fontSize: label.fontSize };
      const className = `cable-label-badge${label.priority >= 3 ? " cable-label-emphasis" : ""}`;
      return label.members.length ? <button type="button" className={`${className} nodrag nopan`} key={label.id} style={style} onClick={event => { event.stopPropagation(); onSelect(label.members); }} title={label.text}>{label.text}</button>
        : <span className={className} key={label.id} style={style}>{label.text}</span>;
    })}
  </div></ViewportPortal>;
}
