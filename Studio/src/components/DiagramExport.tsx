import { useLanguage } from "../i18n/Language";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { Download } from "lucide-react";
import { buildDiagram, diagramPng, diagramSvg, diagramTitles, rasterizeDiagramSvg, type DiagramView } from "../network/diagrams";
import { sitesOf } from "../network/audit";
import type { Project } from "../network/projects";
import {buildCanvasPrint,canvasPrintSvg,type PrintDevice} from "../network/canvasPrint";
import type {CableLabelEntry} from "../network/cableLabelLayout";
const emptyEntries:CableLabelEntry[]=[];
const noSnapshot=()=>emptyEntries;
const noSubscribe=()=>()=>{};

export function DiagramExport({project,initialView="physical",initialSite,canvasSource}:{project:Project;initialView?:DiagramView;initialSite?:string;canvasSource?:{getDevices:()=>PrintDevice[];subscribe:(listener:()=>void)=>()=>void;snapshot:()=>CableLabelEntry[]}}) {
  const { t,language } = useLanguage();
  const [view, setView] = useState<DiagramView|"drawn">(canvasSource?"drawn":initialView);
  const [site, setSite] = useState(initialSite??"");
  const [paper, setPaper] = useState<"A4" | "A3">("A4");
  const [asset, setAsset] = useState<{ url: string; filename: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const entries=useSyncExternalStore(canvasSource?.subscribe??noSubscribe,canvasSource?.snapshot??noSnapshot);
  const diagram=useMemo(()=>view==="drawn"?undefined:buildDiagram(project,view,site||undefined),[project,view,site]);
  const canvas=useMemo(()=>view==="drawn"&&canvasSource?buildCanvasPrint(project,canvasSource.getDevices(),entries,language):undefined,[project,view,canvasSource,entries,language]);
  const filename = `${project.name.replace(/[^a-zA-Z0-9._-]/g, "-") || "network"}-${view}`;
  const svg=useMemo(()=>canvas?canvasPrintSvg(canvas):diagram?diagramSvg(diagram):"",[canvas,diagram]);
  const svgUrl=svg?"data:image/svg+xml;charset=utf-8,"+encodeURIComponent(svg):"";
  useEffect(() => () => { if (asset) URL.revokeObjectURL(asset.url); }, [asset]);
  async function prepare(format: "png" | "pdf") {
    setBusy(true);
    setError("");
    setAsset(null);
    try {
      if(!canvas&&!diagram)throw new Error(language==="fr"?"Le plan est en cours de calcul.":"The canvas is still being calculated.");
      const pdf=()=>import("../network/diagramPdf");
      const file=format==="png"?canvas?await rasterizeDiagramSvg(svg,canvas.width,canvas.height):await diagramPng(diagram!):new Blob([Uint8Array.from(canvas?await (await pdf()).canvasPrintPdf(canvas,paper):await (await pdf()).diagramPdf(diagram!,paper)).buffer],{type:"application/pdf"});
      setAsset({ url: URL.createObjectURL(file), filename: `${filename}.${format}` });
    } catch (e) {
      setError((e as Error).message);
    } finally { setBusy(false); }
  }
  return (
    <div className="diagram-export">
      <div className="settings-grid">
        <label>{t("Vue")}
          <select value={view} disabled={busy} onChange={(e) => { setView(e.target.value as DiagramView|"drawn"); setAsset(null); }}>
            {canvasSource&&<option value="drawn">{language==="fr"?"Plan dessiné":"Drawn canvas"}</option>}
            {Object.entries(diagramTitles).map(([key]) => <option key={key} value={key}>{t(({ physical: "Physique / L1", switching: "Commutation / L2", routing: "Routage / L3", multisite: "Multisite / WAN" })[key as DiagramView])}</option>)}
          </select>
        </label>
        <label>{t("Site")}
          <select value={site} disabled={busy || view==="multisite" || view==="drawn"} onChange={(e) => { setSite(e.target.value); setAsset(null); }}>
            <option value="">{t("Tous les sites")}</option>
            {sitesOf(project.topology).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
        </label>
        <label>{t("PDF paysage")}
          <select value={paper} disabled={busy} onChange={(e) => { setPaper(e.target.value as "A4" | "A3"); setAsset(null); }}>
            <option>A4</option><option>A3</option>
          </select>
        </label>
      </div>
      <p className="muted">{canvas?language==="fr"?`${canvas.devices.length} équipements · plan physique et trajets visibles.`:`${canvas.devices.length} devices · physical canvas and visible routes.`:diagram?`${diagram.nodes.length} ${t(view==="multisite"?"site(s)":"équipements")} · ${diagram.links.length} ${t("liaisons")}`:language==="fr"?"Le plan visible est en cours de calcul.":"The visible canvas is still being calculated."}</p>
      {svgUrl && <div className="diagram-preview"><img src={svgUrl} alt={canvas?.title??diagram?.title??project.name} /></div>}
      <div className="modal-actions">
        {svgUrl && <a className="secondary report-download" href={svgUrl} download={`${filename}.svg`}><Download size={16}/> SVG</a>}
        <button className="secondary" disabled={busy||!svg} onClick={() => void prepare("png")}>{t("Préparer PNG")}</button>
        <button className="secondary" disabled={busy||!svg} onClick={() => void prepare("pdf")}>{t("Préparer PDF")}</button>
        {asset && <a className="primary report-download" href={asset.url} download={asset.filename}><Download size={16}/> {t("Télécharger")} {asset.filename.split(".").pop()?.toUpperCase()}</a>}
      </div>
      {error && <p className="error" role="alert">{error}</p>}
    </div>
  );
}
