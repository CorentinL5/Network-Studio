import type { Bounds, Point } from "./portCableRoute.ts";

export type CableSegment = [Point, Point];
export const CABLE_GAP_RADIUS = 4.5;

/** Split a socket bus at the selected socket and trunk junction. */
export function splitCableBus(bus:CableSegment,socket:Point,junction:Point):{selected:CableSegment[];remaining:CableSegment[]} {
  const y=bus[0].y;
  const left=Math.min(bus[0].x,bus[1].x),right=Math.max(bus[0].x,bus[1].x);
  const start=Math.max(left,Math.min(right,socket.x));
  const end=Math.max(left,Math.min(right,junction.x));
  const low=Math.min(start,end),high=Math.max(start,end);
  const segment=(a:number,b:number):CableSegment=>[{x:a,y},{x:b,y}];
  return {
    selected:high>low?[segment(low,high)]:[],
    remaining:[...(low>left?[segment(left,low)]:[]),...(right>high?[segment(high,right)]:[])],
  };
}

/** Clip straight cable segments against the same circular gaps used on canvas.
 * This also handles gaps at corners and at the ends of a branch. */
export function splitCableSegments(segments: CableSegment[], gaps: Point[] = [], radius = CABLE_GAP_RADIUS): CableSegment[] {
  if (!gaps.length || radius <= 0) return segments;
  const result: CableSegment[] = [];
  for (const [a,b] of segments) {
    const dx=b.x-a.x, dy=b.y-a.y, squared=dx*dx+dy*dy;
    if (!squared) continue;
    const cuts: [number,number][] = [];
    for (const gap of gaps) {
      const t=((gap.x-a.x)*dx+(gap.y-a.y)*dy)/squared;
      const px=a.x+t*dx-gap.x, py=a.y+t*dy-gap.y;
      const remaining=radius*radius-px*px-py*py;
      if (remaining <= 0) continue;
      const half=Math.sqrt(remaining/squared);
      const low=Math.max(0,t-half), high=Math.min(1,t+half);
      if (high>low) cuts.push([low,high]);
    }
    cuts.sort((u,v)=>u[0]-v[0]);
    const point=(t:number):Point=>({x:a.x+t*dx,y:a.y+t*dy});
    let cursor=0;
    for (const [low,high] of cuts) {
      if (low>cursor) result.push([point(cursor),point(low)]);
      cursor=Math.max(cursor,high);
    }
    if (cursor<1) result.push([point(cursor),b]);
  }
  return result;
}
export type CablePickSegment = { segment:CableSegment; members?:string[]; trunk?:boolean };
export interface CableLabelEntry {
  id: string;
  text: string;
  members: string[];
  priority: number;
  fontSize: number;
  color: string;
  preferred: Point;
  segments: CableSegment[];
  route: CableSegment[];
  pickSegments?: CablePickSegment[];
  gaps?: Point[];
  logical?: boolean;
  pending?: boolean;
  conflict?: boolean;
  printText?: string;
  printColor?: string;
  reservedSize?: { width: number; height: number };
}
export interface CableLabelPlacement extends CableLabelEntry {
  x: number; y: number; width: number; height: number;
  anchor?: Point;
}
type Rect = { left: number; top: number; right: number; bottom: number };
const intersects = (a: Rect, b: Rect) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
const rectFor = (x: number, y: number, width: number, height: number, padding = 0): Rect => ({ left: x - width / 2 - padding, top: y - height / 2 - padding, right: x + width / 2 + padding, bottom: y + height / 2 + padding });

// A small spatial grid keeps placement local even on maps with hundreds of cables.
function spatialIndex<T extends Rect>() {
  const cells = new Map<string, T[]>(), long: T[] = [];
  const range = (rect: Rect) => ({ l: Math.floor(rect.left / 160), r: Math.floor(rect.right / 160), t: Math.floor(rect.top / 160), b: Math.floor(rect.bottom / 160) });
  const keys = ({ l,r,t,b }: ReturnType<typeof range>) => {
    const values: string[] = [];
    for (let x=l; x<=r; x++) for (let y=t; y<=b; y++) values.push(`${x},${y}`);
    return values;
  };
  return {
    add(item: T) {
      const area = range(item);
      if ((area.r-area.l+1)*(area.b-area.t+1)>256) { long.push(item); return; }
      for (const key of keys(area)) { const list = cells.get(key) ?? []; list.push(item); cells.set(key, list); }
    },
    collides(rect: Rect, exclude?: (item:T)=>boolean) {
      const seen = new Set<T>();
      for (const list of [long, ...keys(range(rect)).map(key=>cells.get(key) ?? [])]) {
        for (const item of list) {
          if (seen.has(item)) continue;
          seen.add(item);
          if (!exclude?.(item) && intersects(rect,item)) return true;
        }
      }
      return false;
    },
  };
}

export function placeCableLabels(entries: CableLabelEntry[], obstacles: Bounds[]): CableLabelPlacement[] {
  if(!entries.some(entry=>entry.text))return [];
  const occupied = spatialIndex<Rect>();
  for (const box of obstacles) occupied.add({ left: box.x-3, top: box.y-3, right: box.x+box.width+3, bottom: box.y+box.height+3 });
  const strokes = spatialIndex<Rect & { id: string }>();
  for (const edge of entries) for (const [a,b] of edge.segments) {
    strokes.add({ id: edge.id, left: Math.min(a.x,b.x)-2, right: Math.max(a.x,b.x)+2, top: Math.min(a.y,b.y)-2, bottom: Math.max(a.y,b.y)+2 });
  }
  const placements: CableLabelPlacement[] = [];
  const ordered = entries.filter(entry => entry.text).sort((a,b)=>b.priority-a.priority || a.id.localeCompare(b.id));
  for (const entry of ordered) {
    const width = Math.max(entry.reservedSize?.width ?? 0, Math.ceil(entry.text.length * entry.fontSize * 0.66 + 10));
    const height = Math.max(entry.reservedSize?.height ?? 0, Math.ceil(entry.fontSize * 1.35 + 5));
    const sorted = entry.route.filter(([a,b])=>a.x!==b.x||a.y!==b.y).sort(([a,b],[c,d]) => {
      const al = Math.hypot(a.x-b.x,a.y-b.y), bl = Math.hypot(c.x-d.x,c.y-d.y);
      return (b.y===a.y ? -15 : 0) - (d.y===c.y ? -15 : 0) + bl-al;
    }).slice(0,6);
    const anchors = [{ point: entry.preferred, horizontal: true }, ...sorted.flatMap(([a,b])=>[.5,.25,.75,.125,.875].map(t=>({point:{x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t},horizontal:a.y===b.y})))];
    let placed: CableLabelPlacement | undefined;
    for (const anchor of anchors) {
      // Keep badges clear of every cable, including their own route.
      const distance = anchor.horizontal ? height/2+7 : width/2+7;
      for (const displacement of [0, -distance, distance, -distance-10, distance+10, -distance-20, distance+20]) {
        const x = anchor.point.x + (anchor.horizontal ? 0 : displacement);
        const y = anchor.point.y + (anchor.horizontal ? displacement : 0);
        const rect = rectFor(x,y,width,height,3);
        if (occupied.collides(rect) || strokes.collides(rect)) continue;
        placed = { ...entry,x,y,width,height,...(displacement ? { anchor: anchor.point } : {}) };
        occupied.add(rect);
        break;
      }
      if (placed) break;
    }
    if (placed) placements.push(placed);
  }
  return placements;
}

/** Reserve the same label anchors for all zoom levels and focus states. The
 * current presentation can shorten or hide a badge without moving it. */
export function createCanvasCableLabelLayout() {
  let previousGeometry = "";
  let previousObstacles: Bounds[] | undefined;
  let anchors: Pick<CableLabelPlacement, "id" | "x" | "y" | "anchor">[] = [];

  return (entries: CableLabelEntry[], obstacles: Bounds[]): CableLabelPlacement[] => {
    if (!entries.some(entry => entry.text)) return [];
    const byId = new Map(entries.map(entry => [entry.id, entry]));
    const canonical = entries.map(entry => {
      const text = (entry.printText ?? entry.text) + (entry.logical && entry.printText ? " · logical" : "");
      const overviewText = entry.logical ? text : entry.members.length > 1 ? `×${entry.members.length}` : "";
      const reservedSize = overviewText ? { width: Math.ceil(overviewText.length * 26 * .66 + 10), height: Math.ceil(26 * 1.35 + 5) } : undefined;
      return { ...entry, text, fontSize: 12, priority: entry.members.length > 1 ? 3 : entry.logical ? 2 : 1, reservedSize };
    }).sort((a, b) => a.id.localeCompare(b.id));
    // The geometry and canonical label footprint alone determine placement.
    // Zoom, selected cable, hit targets and colors change only the presentation.
    const geometry = JSON.stringify(canonical.map(({ id, text, priority, preferred, route, segments, reservedSize }) =>
      [id, text, priority, preferred, route, segments, reservedSize]));
    if (geometry !== previousGeometry || obstacles !== previousObstacles) {
      anchors = placeCableLabels(canonical, obstacles).map(({ id, x, y, anchor }) => ({ id, x, y, anchor }));
      previousGeometry = geometry;
      previousObstacles = obstacles;
    }
    return anchors.flatMap(({ id, x, y, anchor }) => {
      const entry = byId.get(id)!;
      if (!entry.text) return [];
      const width = Math.ceil(entry.text.length * entry.fontSize * .66 + 10);
      const height = Math.ceil(entry.fontSize * 1.35 + 5);
      return [{ ...entry, x, y, width, height, anchor }];
    });
  };
}

export function placeCanvasCableLabels(entries: CableLabelEntry[], obstacles: Bounds[]): CableLabelPlacement[] {
  return createCanvasCableLabelLayout()(entries, obstacles);
}

export type CablePick = { members:string[]; logicalId?:string };

function distanceToSegment(point:Point,[a,b]:CableSegment) {
  const dx=b.x-a.x,dy=b.y-a.y,length=dx*dx+dy*dy;
  const t=length?Math.max(0,Math.min(1,((point.x-a.x)*dx+(point.y-a.y)*dy)/length)):0;
  return Math.hypot(point.x-a.x-dx*t,point.y-a.y-dy*t);
}

/** Use the nearest actual cable instead of SVG painting order. In ambiguous
 * overlaps keep all physical candidates available in the link inspector. */
export function pickCableAtPoint(entries:CableLabelEntry[],point:Point,zoom:number):CablePick|undefined {
  const scale=Math.max(.025,zoom),tolerance=9/scale;
  const candidates:{entry:CableLabelEntry;members:string[];distance:number;branch:boolean}[]=[];
  for(const entry of entries) {
    for(const part of entry.pickSegments??[]) {
      const originalDistance=distanceToSegment(point,part.segment);
      if(originalDistance>tolerance)continue;
      // The hit target must follow the visible cable, including gaps on
      // branches. Otherwise an invisible crossing can capture the click.
      const visible=splitCableSegments([part.segment],entry.gaps);
      const distance=visible.reduce((nearest,segment)=>Math.min(nearest,distanceToSegment(point,segment)),Infinity);
      if(distance>originalDistance+0.01)continue;
      if(distance>tolerance)continue;
      const branch=scale>=.6&&Boolean(part.members?.length);
      candidates.push({entry,members:branch?part.members!:entry.members,distance,branch});
    }
  }
  candidates.sort((a,b)=>a.distance-b.distance||Number(b.branch)-Number(a.branch)||b.entry.priority-a.entry.priority||a.entry.id.localeCompare(b.entry.id));
  const nearest=candidates[0];
  if(!nearest)return undefined;
  if(nearest.entry.logical)return {members:[],logicalId:nearest.entry.id};
  // A branch takes precedence over its own bus at the socket junction.
  const equallyNear=candidates.filter(candidate=>!candidate.entry.logical&&candidate.distance-nearest.distance<=.75/scale&&
    (candidate.entry.id!==nearest.entry.id||candidate.branch===nearest.branch));
  return {members:[...new Set(equallyNear.flatMap(candidate=>candidate.members))]};
}
