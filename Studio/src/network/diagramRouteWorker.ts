import { diagramPaths, type Diagram } from "./diagrams";

self.onmessage=(event:MessageEvent<Diagram>)=>{
  self.postMessage(diagramPaths(event.data,true));
};
