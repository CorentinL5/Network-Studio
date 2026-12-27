import { createContext } from "react";
import { planCableRoutes, type CableObstacle, type CableRouteRequest, type PlannedCable } from "../network/cableRoutePlanner";
import type { CableLabelEntry } from "../network/cableLabelLayout";

export const CableObstacles = createContext<CableObstacle[]>([]);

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


export function createCableRouteStore() {
  const requests = new Map<string,{key:string; request:CableRouteRequest}>();
  const listeners = new Set<()=>void>();
  let obstacles: CableObstacle[] = [];
  let snapshot = new Map<string, { key:string; route:PlannedCable }>();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let worker: Worker | undefined;
  function cancel() {
    if (timer !== undefined) clearTimeout(timer);
    timer=undefined;
    worker?.terminate();
    worker=undefined;
  }
  function schedule() {
    cancel();
    timer = setTimeout(()=>{
      timer=undefined;
      const entries=[...requests.values()];
      const input={requests:entries.map(item=>item.request),obstacles};
      const keys=new Map(entries.map(({request,key})=>[request.id,key]));
      const publish=(planned:Map<string,PlannedCable>)=>{
        snapshot=new Map([...planned].map(([id,route])=>[id,{key:keys.get(id)!,route}]));
        listeners.forEach(listener=>listener());
      };
      // Routing a dense plan must not block pan, zoom or editing.
      try {
        const job=new Worker(new URL("../network/cableRouteWorker.ts",import.meta.url),{type:"module"});
        worker=job;
        job.onmessage=(event:MessageEvent<Map<string,PlannedCable>>)=>{
          if (worker!==job) return;
          job.terminate(); worker=undefined; publish(event.data);
        };
        job.onerror=()=>{
          if (worker!==job) return;
          job.terminate(); worker=undefined;
          if (entries.length<=60) publish(planCableRoutes(input.requests,input.obstacles));
        };
        job.postMessage(input);
      } catch {
        if (entries.length<=60) publish(planCableRoutes(input.requests,input.obstacles));
      }
    },70);
  }
  return {
    set(request: CableRouteRequest, key: string, nextObstacles: CableObstacle[]) {
      const changed=obstacles!==nextObstacles || requests.get(request.id)?.key!==key;
      obstacles=nextObstacles;
      if (!changed) return;
      requests.set(request.id,{key,request}); schedule();
    },
    remove(id:string) { if (requests.delete(id)) schedule(); },
    subscribe(listener:()=>void) { listeners.add(listener); return ()=>{listeners.delete(listener);}; },
    get: (id:string)=>snapshot.get(id),
    dispose() { cancel(); requests.clear(); snapshot.clear(); },
  };
}
export const CableRoutes = createContext<ReturnType<typeof createCableRouteStore> | null>(null);
