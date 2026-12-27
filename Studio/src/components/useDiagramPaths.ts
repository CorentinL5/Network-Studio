import { useEffect, useMemo, useState } from "react";
import { diagramPaths, type Diagram, type DiagramPath } from "../network/diagrams";

const emptyPaths:DiagramPath[]=[];

/** Large plans run off the UI thread. Results from an older drawing are ignored. */
export function useDiagramPaths(diagram:Diagram|undefined) {
  const deferred=Boolean(diagram&&diagram.links.length>60);
  const immediate=useMemo(()=>diagram&&!deferred?diagramPaths(diagram):emptyPaths,[diagram,deferred]);
  const [result,setResult]=useState<{diagram:Diagram;paths:DiagramPath[];failed?:boolean}>();
  useEffect(()=>{
    if(!diagram||!deferred)return;
    let active=true;
    let worker:Worker|undefined;
    const fallback=()=>{
      if(!active)return;
      worker?.terminate();
      worker=undefined;
      try { setResult({diagram,paths:diagramPaths(diagram,false)}); }
      catch { setResult({diagram,paths:emptyPaths,failed:true}); }
    };
    try {
      worker=new Worker(new URL("../network/diagramRouteWorker.ts",import.meta.url),{type:"module"});
      worker.onmessage=(event:MessageEvent<DiagramPath[]>)=>{
        if(!active)return;
        worker?.terminate();
        worker=undefined;
        setResult({diagram,paths:event.data});
      };
      worker.onerror=fallback;
      worker.postMessage(diagram);
    } catch { fallback(); }
    return ()=>{active=false;worker?.terminate();};
  },[diagram,deferred]);
  const current=result?.diagram===diagram?result:undefined;
  return {paths:deferred?current?.paths??emptyPaths:immediate,pending:deferred&&!current,failed:deferred&&Boolean(current?.failed)};
}
