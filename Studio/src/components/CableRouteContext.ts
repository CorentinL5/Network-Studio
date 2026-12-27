import { createContext } from "react";
import type { Bounds } from "../network/portCableRoute";
import type { CableLabelEntry } from "../network/cableLabelLayout";

export const CableObstacles = createContext<Array<Bounds & { id: string }>>([]);

export function createCableLabelStore() {
  const entries = new Map<string, CableLabelEntry>(), listeners = new Set<() => void>();
  let snapshot: CableLabelEntry[] = [], frame: number | undefined;
  function update() {
    if (frame !== undefined) return;
    frame = requestAnimationFrame(() => {
      frame = undefined;
      snapshot = [...entries.values()];
      listeners.forEach(listener => listener());
    });
  }
  return {
    set(entry: CableLabelEntry) { entries.set(entry.id, entry); update(); },
    remove(id: string) { if (entries.delete(id)) update(); },
    subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    snapshot: () => snapshot,
  };
}
export const CableLabels = createContext<ReturnType<typeof createCableLabelStore> | null>(null);
