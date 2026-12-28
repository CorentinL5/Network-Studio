import { createContext } from "react";
import { planCableRoutes, sameCableRequest, unresolvedCable, type CableObstacle, type CableRouteRequest, type PlannedCable } from "../network/cableRoutePlanner";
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
  const listeners = new Map<string,Set<()=>void>>();
  let obstacles: CableObstacle[] = [];
  let publishedObstacles: CableObstacle[] | undefined;
  let snapshot = new Map<string, { key:string; request:CableRouteRequest; route:PlannedCable }>();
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
      const byId=new Map(entries.map(entry=>[entry.request.id,entry]));
      const publish=(planned:Map<string,PlannedCable>)=>{
        const previous=snapshot,next=new Map<string,{key:string;request:CableRouteRequest;route:PlannedCable}>();
        const geometryChanged=publishedObstacles!==input.obstacles;
        const samePoints=(a:PlannedCable["points"],b:PlannedCable["points"])=>a.length===b.length&&a.every((point,i)=>point.x===b[i].x&&point.y===b[i].y);
        for(const [id,route] of planned){
          const entry=byId.get(id)!;const old=previous.get(id);
          next.set(id,old?.key===entry.key&&old.route.conflict===route.conflict&&samePoints(old.route.points,route.points)&&samePoints(old.route.gaps,route.gaps)?old:{...entry,route});
        }
        snapshot=next;
        publishedObstacles=input.obstacles;
        for(const id of new Set([...previous.keys(),...next.keys()]))if(geometryChanged||previous.get(id)!==next.get(id))listeners.get(id)?.forEach(listener=>listener());
      };
      const recover=()=>publish(entries.length<=60?planCableRoutes(input.requests,input.obstacles):new Map(input.requests.map(request=>[request.id,unresolvedCable(request)])));
      // Small diagrams finish locally before starting a worker would complete.
      if (entries.length <= 24 && input.obstacles.length <= 60) { recover(); return; }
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
          recover();
        };
        job.postMessage(input);
      } catch {
        recover();
      }
    },70);
  }
  return {
    set(request: CableRouteRequest, key: string, nextObstacles: CableObstacle[]) {
      const previous=requests.get(request.id);
      const changed=obstacles!==nextObstacles || !previous || (previous.key!==key&&!sameCableRequest(previous.request,request));
      obstacles=nextObstacles;
      if (!changed) return;
      requests.set(request.id,{key,request}); schedule();
    },
    remove(id:string) { if (requests.delete(id)) schedule(); },
    subscribe(id:string,listener:()=>void) { const group=listeners.get(id)??new Set<()=>void>();group.add(listener);listeners.set(id,group);return ()=>{group.delete(listener);if(!group.size)listeners.delete(id);}; },
    get: (id:string,geometry:CableObstacle[])=>publishedObstacles===geometry?snapshot.get(id):undefined,
    dispose() { cancel(); requests.clear(); snapshot.clear(); publishedObstacles=undefined; },
  };
}
export const CableRoutes = createContext<ReturnType<typeof createCableRouteStore> | null>(null);
