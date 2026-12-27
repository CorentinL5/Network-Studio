import { PDFDocument, StandardFonts, rgb, type PDFFont } from "pdf-lib";
import { diagramDocumentTitle, diagramPaths, type Diagram } from "./diagrams.ts";
import { diagramSymbolPaths, type DiagramSymbolKind } from "./diagramSymbols.ts";
import { visiblePrintSegments } from "./canvasPrint.ts";

const ink = rgb(0.14, 0.17, 0.18);
const blue = rgb(0.66, 0.27, 0.16);
const muted = rgb(0.33, 0.43, 0.55);
const border = rgb(0.78, 0.83, 0.89);
export type PaperOrientation = "auto" | "portrait" | "landscape";
function paperSize(paper:"A4"|"A3",orientation:PaperOrientation,width:number,height:number):[number,number] {
  const [long,short]=paper==="A3"?[1190.55,841.89]:[841.89,595.28];
  return orientation==="portrait"||(orientation==="auto"&&height>width*1.15)?[short,long]:[long,short];
}

function printable(value: string, font: PDFFont) {
  return [...value].map((char) => {
    try { font.encodeText(char); return char; } catch { return "?"; }
  }).join("");
}
function fit(value: string, size: number, width: number, font: PDFFont) {
  let result = printable(value, font);
  if (font.widthOfTextAtSize(result, size) <= width) return result;
  while (result && font.widthOfTextAtSize(result + "…", size) > width)
    result = result.slice(0, -1);
  return result + "…";
}

/** Vector diagram and paginated link register, with landscape paper dimensions. */
export async function diagramPdf(diagram: Diagram, paper: "A4" | "A3" = "A4", language:"fr"|"en"="en", orientation:PaperOrientation="landscape") {
  const document = await PDFDocument.create();
  const bold = await document.embedFont(StandardFonts.HelveticaBold);
  const regular = await document.embedFont(StandardFonts.Helvetica);
  const [width,height]=paperSize(paper,orientation,diagram.width,diagram.graphHeight);
  const margin = 30;
  const architectural=diagram.view==="routing"||diagram.view==="multisite";
  const tr=(fr:string,en:string)=>language==="fr"?fr:en;
  const title=diagramDocumentTitle(diagram,language);
  document.setTitle(printable(title, bold));
  const page = document.addPage([width, height]);
  page.drawText(fit(title, 20, width - margin * 2, bold), { x: margin, y: height - 38, font: bold, size: 20, color: ink });
  const scale = Math.min((width - margin * 2) / diagram.width, (height - 110) / (diagram.graphHeight - 80));
  const x = (value: number) => margin + value * scale;
  const y = (value: number) => height - 60 - (value - 80) * scale;
  const hex=(value:string)=>rgb(parseInt(value.slice(1,3),16)/255,parseInt(value.slice(3,5),16)/255,parseInt(value.slice(5,7),16)/255);
  function drawSymbol(kind:DiagramSymbolKind,px:number,py:number,size:number){
    for(const shape of diagramSymbolPaths(kind)) page.drawSvgPath(shape.d,{x:x(px),y:y(py),scale:size*scale/48,
      ...(shape.fill&&shape.fill!=="none"?{color:hex(shape.fill)}:{}),
      ...(shape.stroke&&shape.stroke!=="none"?{borderColor:hex(shape.stroke),borderWidth:shape.strokeWidth??1.5}:{})});
  }
  for (const group of diagram.groups) {
    page.drawRectangle({ x: x(group.x), y: y(group.y + group.height), width: group.width * scale, height: group.height * scale, borderColor: border, borderWidth: 0.7 });
    page.drawText(fit(group.name, 15 * scale, (group.width-28) * scale, bold), { x: x(group.x + 14), y: y(group.y + 24), size: 15 * scale, font: bold, color: ink });
    if(group.summary)page.drawText(fit(group.summary,10*scale,(group.width-28)*scale,regular),{x:x(group.x+14),y:y(group.y+40),size:10*scale,font:regular,color:muted});
  }
  const paths=diagramPaths(diagram);
  for (const route of paths) {
    const strokes=visiblePrintSegments({id:"",segments:route.points.slice(1).map((point,index)=>[route.points[index],point]),gaps:route.gaps??[],color:"",logical:false,members:[]});
    for(const [a,b] of strokes){
      page.drawLine({start:{x:x(a.x),y:y(a.y)},end:{x:x(b.x),y:y(b.y)},thickness:Math.max(0.5,2*scale),
        color:route.conflict?blue:route.links[0].logical?rgb(0.5,0.35,0.7):muted,...(route.links[0].logical||route.conflict?{dashArray:[4,3]}:{})});
    }
  }
  for (const node of diagram.nodes) {
    page.drawRectangle({ x: x(node.x), y: y(node.y + 108), width: 250 * scale, height: 108 * scale, color: rgb(1,1,1), borderColor: border, borderWidth: 0.8 });
    if(architectural){
      drawSymbol(node.boundary?(node.externalTransport==="physical"?"site":"wan"):diagram.view==="multisite"?"site":node.kind,node.x+10,node.y+9,40);
      page.drawText(fit(node.hostname,16*scale,180*scale,bold),{x:x(node.x+58),y:y(node.y+25),size:16*scale,font:bold,color:ink});
      page.drawText(fit(node.model,11*scale,180*scale,regular),{x:x(node.x+58),y:y(node.y+42),size:11*scale,font:regular,color:muted});
      page.drawLine({start:{x:x(node.x+10),y:y(node.y+57)},end:{x:x(node.x+240),y:y(node.y+57)},color:border,thickness:.5});
      page.drawText(fit(node.detail,12*scale,226*scale,regular),{x:x(node.x+12),y:y(node.y+75),size:12*scale,font:regular,color:ink});
      page.drawText(fit([...(node.zones??[]),...(node.summaryLines??[])].join(" · "),10*scale,226*scale,regular),{x:x(node.x+12),y:y(node.y+91),size:10*scale,font:regular,color:muted});
      continue;
    }
    page.drawText(fit(node.hostname, 18 * scale, 222 * scale, bold), { x: x(node.x + 12), y: y(node.y + 26), font: bold, size: 18 * scale, color: ink });
    page.drawText(fit(node.model, 12 * scale, 222 * scale, regular), { x: x(node.x + 12), y: y(node.y + 48), font: regular, size: 12 * scale, color: muted });
    page.drawText(fit(node.detail, 12 * scale, 222 * scale, regular), { x: x(node.x + 12), y: y(node.y + 76), font: regular, size: 12 * scale, color: blue });
    if(node.zones?.length)page.drawText(fit(node.zones.join(" · "),10*scale,222*scale,regular),{x:x(node.x+12),y:y(node.y+96),font:regular,size:10*scale,color:node.zones.includes("DMZ")?blue:muted});
  }
  for (const route of paths) {
    if(!route.label)continue;
    const cx=x(route.label.x),cy=y(route.label.y),size=10*scale,cloud=architectural&&route.links[0].logical&&!!route.links[0].transport;
    if(route.anchor)page.drawLine({start:{x:x(route.anchor.x),y:y(route.anchor.y)},end:{x:cx,y:cy},color:muted,thickness:0.5});
    const label=printable(route.text,bold),w=(Math.max(26,route.text.length*7+10)+(cloud?24:0))*scale;
    page.drawRectangle({x:cx-w/2,y:cy-size/2-2,width:w,height:size+4,color:rgb(1,1,1),borderColor:muted,borderWidth:0.5});
    if(cloud)drawSymbol("wan",route.label.x-w/scale/2+3,route.label.y-10,20);
    page.drawText(label,{x:cx+(cloud?10*scale:0)-bold.widthOfTextAtSize(label,size)/2,y:cy-size/3,font:bold,size,color:ink});
  }
  for(const route of paths)for(const {x:px,y:py,lines,anchor} of route.annotations??[]){
    const w=Math.max(36,...lines.map(line=>line.length*6.3+16)),h=lines.length*14+12;
    if(anchor)page.drawLine({start:{x:x(anchor.x),y:y(anchor.y)},end:{x:x(px+w/2),y:y(py+h/2)},color:muted,thickness:.5});
    page.drawRectangle({x:x(px),y:y(py+h),width:w*scale,height:h*scale,color:rgb(1,1,1),borderColor:border,borderWidth:.5});
    lines.forEach((line,index)=>page.drawText(printable(line,index===0?bold:regular),{x:x(px+8),y:y(py+15+index*14),font:index===0?bold:regular,size:11*scale,color:ink}));
  }
  page.drawText(tr("Network Studio · Plan réseau · Voir le registre des liaisons","Network Studio · Network diagram · See link register"), { x: margin, y: 25, size: 9, font: regular, color: muted });
  if (diagram.links.length) {
    let list = document.addPage([width, height]), cursor = height - 48;
    function header() {
      list.drawText(tr("Registre des liaisons","Link register"), { x: margin, y: cursor, size: 16, font: bold, color: blue });
      cursor -= 30;
    }
    header();
    for (const link of diagram.links) {
      // Split long labels on their measured width rather than silently truncating cable details.
      let remaining = printable(`#${link.number}  ${link.detail}`, regular);
      while (remaining.length) {
        if (cursor < margin + 18) { list = document.addPage([width, height]); cursor = height - 48; header(); }
        let count = remaining.length;
        while (count > 1 && regular.widthOfTextAtSize(remaining.slice(0, count), 11) > width - 2 * margin) count--;
        list.drawText(remaining.slice(0, count), { x: margin, y: cursor, font: regular, size: 11, color: ink });
        remaining = remaining.slice(count);
        cursor -= 17;
      }
    }
  }
  return document.save();
}

export async function canvasPrintPdf(plan:import("./canvasPrint.ts").CanvasPrintPlan,paper:"A4"|"A3"="A4",orientation:PaperOrientation="landscape") {
  const {visiblePrintSegments,canvasPrintSitePlans}=await import("./canvasPrint.ts");
  const document=await PDFDocument.create(),font=await document.embedFont(StandardFonts.Helvetica),bold=await document.embedFont(StandardFonts.HelveticaBold);
  const [width,height]=paperSize(paper,orientation,plan.width,plan.height);
  const tr=(fr:string,en:string)=>plan.language==="fr"?fr:en;
  const color=(value:string)=>rgb(parseInt(value.slice(1,3),16)/255,parseInt(value.slice(3,5),16)/255,parseInt(value.slice(5,7),16)/255);
  document.setTitle(printable(plan.title,bold));
  const sheets=canvasPrintSitePlans(plan);
  for(const [index,sheet] of [plan,...sheets].entries()){
    const page=document.addPage([width,height]);
    page.drawText(fit(sheet.title,18,width-56,bold),{x:28,y:height-33,size:18,font:bold,color:ink});
    const summary=`${index?tr("Plan du site","Site plan"):tr("Plan physique","Physical plan")}  |  ${sheet.devices.length} ${tr("équipements","devices")}  |  ${sheet.cables.reduce((sum,cable)=>sum+Math.max(1,cable.members.length),0)} ${tr("liaisons","links")}`;
    page.drawText(summary,{x:28,y:height-50,size:10,font,color:muted});
    page.drawLine({start:{x:28,y:height-58},end:{x:width-28,y:height-58},color:border,thickness:.8});
    const scale=Math.min((width-48)/sheet.width,(height-100)/sheet.height);
    const x=(value:number)=>(width-sheet.width*scale)/2+value*scale,y=(value:number)=>height-60-value*scale;
    const label=(value:string,px:number,py:number,size:number,strong=false)=>page.drawText(printable(value,strong?bold:font),{x:x(px),y:y(py),size:size*scale,font:strong?bold:font,color:ink});
    for(const cable of sheet.cables)for(const [a,b] of visiblePrintSegments(cable))page.drawLine({start:{x:x(a.x),y:y(a.y)},end:{x:x(b.x),y:y(b.y)},thickness:Math.max(.35,2*scale),color:color(cable.color),...(cable.logical||cable.conflict?{dashArray:[4,3]}:{})});
    for(const device of sheet.devices){
      const top=device.y+40,h=Math.max(12,device.y+device.height-top-4);
      page.drawRectangle({x:x(device.x+4),y:y(top+h),width:Math.max(1,device.width-8)*scale,height:h*scale,color:rgb(.93,.95,.97),borderColor:border,borderWidth:.6});
      label(device.hostname,device.x+7,device.y+16,14,true);label(device.model,device.x+7,device.y+32,11);
      for(const socket of device.sockets){page.drawRectangle({x:x(socket.x),y:y(socket.y+socket.height),width:socket.width*scale,height:socket.height*scale,color:rgb(.15,.21,.27),borderColor:muted,borderWidth:.25});label(String(socket.ordinal??socket.name),socket.x+2,socket.y-3,8);}
    }
    for(const cable of sheet.cables)if(cable.label){const {x:px,y:py,text}=cable.label,w=text.length*6.6+10;page.drawRectangle({x:x(px-w/2),y:y(py+9),width:w*scale,height:18*scale,color:rgb(1,1,1),borderColor:border,borderWidth:.4});label(text,px-font.widthOfTextAtSize(printable(text,font),11)/2,py+4,11);}
    const conflicts=sheet.cables.filter(cable=>cable.conflict).length;
    const foot=conflicts?`${conflicts} ${tr("trajets à corriger (trait orange discontinu)","routes need review (dashed orange stroke)")}`:index?tr("Liaisons intersites : voir le plan général.","Intersite links: see overview."):tr("Les interruptions de trait signalent les croisements.","Stroke gaps indicate crossings.");
    page.drawText(foot,{x:28,y:24,size:9,font,color:conflicts?blue:muted});
    page.drawText(String(index+1),{x:width-38,y:24,size:9,font,color:muted});
  }
  const members=plan.cables.flatMap(cable=>cable.members.map(member=>({member,conflict:cable.conflict})));
  if(members.length>12||plan.cables.some(cable=>cable.conflict)){
    let page=document.addPage([width,height]),cursor=height-64;
    function header(){page.drawText(tr("Registre des liaisons","Link register"),{x:28,y:height-34,size:17,font:bold,color:ink});cursor=height-64;}
    header();
    for(const [index,{member,conflict}] of members.entries()){
      if(cursor<40){page=document.addPage([width,height]);header();}
      const row=`${index+1}. ${member}${conflict?` · ${tr("Trajet à corriger","Route needs review")}`:""}`;
      page.drawText(fit(row,10,width-56,font),{x:28,y:cursor,size:10,font,color:conflict?blue:ink});
      cursor-=19;
    }
  }
  return document.save();
}
