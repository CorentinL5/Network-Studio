import { PDFDocument, StandardFonts, rgb, type PDFFont } from "pdf-lib";
import { diagramPaths, type Diagram } from "./diagrams.ts";

const ink = rgb(0.14, 0.17, 0.18);
const blue = rgb(0.66, 0.27, 0.16);
const muted = rgb(0.33, 0.43, 0.55);
const border = rgb(0.78, 0.83, 0.89);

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
export async function diagramPdf(diagram: Diagram, paper: "A4" | "A3" = "A4") {
  const document = await PDFDocument.create();
  const bold = await document.embedFont(StandardFonts.HelveticaBold);
  const regular = await document.embedFont(StandardFonts.Helvetica);
  const [width, height] = paper === "A3" ? [1190.55, 841.89] : [841.89, 595.28];
  const margin = 30;
  document.setTitle(printable(diagram.title, bold));
  const page = document.addPage([width, height]);
  page.drawText(fit(diagram.title, 20, width - margin * 2, bold), { x: margin, y: height - 38, font: bold, size: 20, color: ink });
  const scale = Math.min((width - margin * 2) / diagram.width, (height - 110) / (diagram.graphHeight - 80));
  const x = (value: number) => margin + value * scale;
  const y = (value: number) => height - 60 - (value - 80) * scale;
  for (const group of diagram.groups) {
    page.drawRectangle({ x: x(group.x), y: y(group.y + group.height), width: group.width * scale, height: group.height * scale, borderColor: border, borderWidth: 0.7 });
    page.drawText(fit(group.name, 14 * scale, group.width * scale - 12, bold), { x: x(group.x + 12), y: y(group.y + 24), size: 14 * scale, font: bold, color: blue });
  }
  const paths=diagramPaths(diagram);
  for (const route of paths) {
    for(let i=1;i<route.points.length;i++){
      const a=route.points[i-1],b=route.points[i];
      page.drawLine({start:{x:x(a.x),y:y(a.y)},end:{x:x(b.x),y:y(b.y)},thickness:Math.max(0.5,2*scale),
        color:route.links[0].logical?rgb(0.5,0.35,0.7):muted,...(route.links[0].logical?{dashArray:[4,3]}:{})});
    }
  }
  for (const node of diagram.nodes) {
    page.drawRectangle({ x: x(node.x), y: y(node.y + 108), width: 250 * scale, height: 108 * scale, color: rgb(1,1,1), borderColor: border, borderWidth: 0.8 });
    page.drawText(fit(node.hostname, 18 * scale, 222 * scale, bold), { x: x(node.x + 12), y: y(node.y + 26), font: bold, size: 18 * scale, color: ink });
    page.drawText(fit(node.model, 12 * scale, 222 * scale, regular), { x: x(node.x + 12), y: y(node.y + 48), font: regular, size: 12 * scale, color: muted });
    page.drawText(fit(node.detail, 12 * scale, 222 * scale, regular), { x: x(node.x + 12), y: y(node.y + 76), font: regular, size: 12 * scale, color: blue });
    if(node.zones?.length)page.drawText(fit(node.zones.join(" · "),10*scale,222*scale,regular),{x:x(node.x+12),y:y(node.y+96),font:regular,size:10*scale,color:node.zones.includes("DMZ")?blue:muted});
  }
  for (const route of paths) {
    if(!route.label)continue;
    const cx=x(route.label.x),cy=y(route.label.y),size=Math.max(5,10*scale);
    if(route.anchor)page.drawLine({start:{x:x(route.anchor.x),y:y(route.anchor.y)},end:{x:cx,y:cy},color:muted,thickness:0.5});
    const label=printable(route.text,bold),w=bold.widthOfTextAtSize(label,size)+8;
    page.drawRectangle({x:cx-w/2,y:cy-size/2-2,width:w,height:size+4,color:rgb(1,1,1),borderColor:muted,borderWidth:0.5});
    page.drawText(label,{x:cx-bold.widthOfTextAtSize(label,size)/2,y:cy-size/3,font:bold,size,color:ink});
  }
  page.drawText("Network Studio · Design topology · See numbered links in register", { x: margin, y: 25, size: 9, font: regular, color: muted });
  if (diagram.links.length) {
    let list = document.addPage([width, height]), cursor = height - 48;
    function header() {
      list.drawText("Link register", { x: margin, y: cursor, size: 16, font: bold, color: blue });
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

export async function canvasPrintPdf(plan:import("./canvasPrint.ts").CanvasPrintPlan,paper:"A4"|"A3"="A4") {
  const {visiblePrintSegments}=await import("./canvasPrint.ts");
  const document=await PDFDocument.create(),font=await document.embedFont(StandardFonts.Helvetica),bold=await document.embedFont(StandardFonts.HelveticaBold);
  const [width,height]=paper==="A3"?[1190.55,841.89]:[841.89,595.28];
  const page=document.addPage([width,height]),scale=Math.min((width-40)/plan.width,(height-40)/plan.height);
  const x=(value:number)=>20+value*scale,y=(value:number)=>height-20-value*scale;
  const color=(value:string)=>rgb(parseInt(value.slice(1,3),16)/255,parseInt(value.slice(3,5),16)/255,parseInt(value.slice(5,7),16)/255);
  const label=(value:string,px:number,py:number,size:number,strong=false)=>page.drawText(printable(value,strong?bold:font),{x:x(px),y:y(py),size:size*scale,font:strong?bold:font,color:ink});
  label(plan.title,20,30,22,true);
  for(const cable of plan.cables)for(const [a,b] of visiblePrintSegments(cable))page.drawLine({start:{x:x(a.x),y:y(a.y)},end:{x:x(b.x),y:y(b.y)},thickness:Math.max(.45,2*scale),color:color(cable.color),...(cable.logical?{dashArray:[4,3]}:{})});
  for(const device of plan.devices){
    const top=device.y+40;
    const h=Math.max(12,device.y+device.height-top-4);
    page.drawRectangle({x:x(device.x+4),y:y(top+h),width:Math.max(1,device.width-8)*scale,height:h*scale,color:rgb(.93,.95,.97),borderColor:border,borderWidth:.6});
    label(device.hostname,device.x+7,device.y+16,14,true);label(device.model,device.x+7,device.y+32,11);
    for(const socket of device.sockets){page.drawRectangle({x:x(socket.x),y:y(socket.y+socket.height),width:socket.width*scale,height:socket.height*scale,color:rgb(.15,.21,.27),borderColor:muted,borderWidth:.25});label(String(socket.ordinal??socket.name),socket.x+2,socket.y-3,8);}
  }
  for(const cable of plan.cables)if(cable.label){const {x:px,y:py,text}=cable.label,w=text.length*6.6+10;page.drawRectangle({x:x(px-w/2),y:y(py+9),width:w*scale,height:18*scale,color:rgb(1,1,1),borderColor:border,borderWidth:.4});label(text,px-font.widthOfTextAtSize(printable(text,font),11)/2,py+4,11);}
  return document.save();
}
