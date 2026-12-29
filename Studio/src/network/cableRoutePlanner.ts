import { routePortCable, cableCorridorCandidates, cableLaneCandidates, manualPortCable, manualRouteConflict, type Bounds, type Point, type SocketDirection } from "./portCableRoute.ts";
import type { CableSegment } from "./cableLabelLayout.ts";

export type CableObstacle = Bounds & { id: string; siteId?: string };
export interface CableRouteRequest {
  id: string;
  source: string;
  target: string;
  start: Point;
  end: Point;
  a: Bounds;
  b: Bounds;
  sourceSide: SocketDirection;
  targetSide: SocketDirection;
  offset: number;
  branches: CableSegment[];
  logical: boolean;
  manual?: Point[];
  priority: number;
}
export interface PlannedCable {
  points: Point[];
  gaps: Point[];
  conflict?: boolean;
}

/** Attach a bundle between sockets, clear of every socket on the chassis.
 * The midpoint of the bundle can coincide with an unrelated port. */
export function bundleJunctionX(minX:number,maxX:number,socketXs:number[]):number {
  const center=(minX+maxX)/2;
  const sockets=[...new Set([minX,...socketXs.filter(x=>x>minX&&x<maxX),maxX])].sort((a,b)=>a-b);
  const gaps=sockets.slice(1).map((right,index)=>({x:(sockets[index]+right)/2,clearance:(right-sockets[index])/2}));
  gaps.sort((a,b)=>b.clearance-a.clearance||Math.abs(a.x-center)-Math.abs(b.x-center)||a.x-b.x);
  return gaps[0]?.x??center;
}

/** React Flow measures socket offsets in screen space. Sub-pixel changes
 * during zoom are not edits to the underlying drawing. */
export function sameCableRequest(a:CableRouteRequest,b:CableRouteRequest):boolean {
  const near=(p:Point,q:Point)=>Math.abs(p.x-q.x)<=1&&Math.abs(p.y-q.y)<=1;
  const sameBounds=(p:Bounds,q:Bounds)=>p.x===q.x&&p.y===q.y&&p.width===q.width&&p.height===q.height;
  return a.id===b.id&&a.source===b.source&&a.target===b.target&&a.sourceSide===b.sourceSide&&a.targetSide===b.targetSide&&a.offset===b.offset&&a.logical===b.logical&&a.priority===b.priority&&
    sameBounds(a.a,b.a)&&sameBounds(a.b,b.b)&&near(a.start,b.start)&&near(a.end,b.end)&&
    a.branches.length===b.branches.length&&a.branches.every(([p,q],index)=>near(p,b.branches[index][0])&&near(q,b.branches[index][1]))&&
    (a.manual?.length??0)===(b.manual?.length??0)&&(a.manual??[]).every((point,index)=>point.x===b.manual![index].x&&point.y===b.manual![index].y);
}

/** Preserve every connection even when no valid corridor exists. Mark it for correction. */
export function unresolvedCable(request: CableRouteRequest): PlannedCable {
  const {start,end,a,b,sourceSide,targetSide,manual}=request;
  return {points:manualPortCable(start,end,a,b,sourceSide,targetSide,manual??[]),gaps:[],conflict:true};
}

const segments = (points: Point[]): CableSegment[] => points.slice(1).map((point, index) => [points[index], point]);
const horizontal = ([a, b]: CableSegment) => a.y === b.y;
const length = ([a, b]: CableSegment) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
const between = (value: number, a: number, b: number, margin = 0) => value > Math.min(a,b) + margin && value < Math.max(a,b) - margin;

/** Only perpendicular interior intersections count as crossings. Shared endpoints are not crossings. */
export function cableCrossing(first: CableSegment, second: CableSegment, margin = 0): Point | undefined {
  if (horizontal(first) === horizontal(second)) return undefined;
  const [h,v] = horizontal(first) ? [first,second] : [second,first];
  const x = v[0].x, y = h[0].y;
  return between(x,h[0].x,h[1].x,margin) && between(y,v[0].y,v[1].y,margin) ? { x,y } : undefined;
}

/** Only cut a gap at a true crossing with room for the rounded corners.
 * Socket branches and bends must remain continuous. */
export function visualCableCrossing(first: CableSegment, second: CableSegment): Point | undefined {
  if (!length(first) || !length(second)) return undefined;
  return cableCrossing(first,second,9);
}

/** Classify perpendicular segments without allocating a crossing point while
 * scoring thousands of candidate corridors. */
function crossingCost(first:CableSegment, second:CableSegment) {
  const firstHorizontal=first[0].y===first[1].y;
  if(firstHorizontal===(second[0].y===second[1].y))return 0;
  const h=firstHorizontal?first:second, v=firstHorizontal?second:first;
  const x=v[0].x,y=h[0].y;
  if(between(x,h[0].x,h[1].x)&&between(y,v[0].y,v[1].y))return 3200;
  if(h[0].x===h[1].x||v[0].y===v[1].y)return 0;
  if(x>=Math.min(h[0].x,h[1].x)-3&&x<=Math.max(h[0].x,h[1].x)+3&&
    y>=Math.min(v[0].y,v[1].y)-3&&y<=Math.max(v[0].y,v[1].y)+3)return 120;
  return 0;
}

function parallelPenalty(first: CableSegment, second: CableSegment) {
  if (horizontal(first) !== horizontal(second)) return 0;
  const h = horizontal(first);
  const a = h ? "x" : "y", b = h ? "y" : "x";
  const distance = Math.abs(first[0][b] - second[0][b]);
  if (distance >= 10) return 0;
  const overlap = Math.min(Math.max(first[0][a],first[1][a]),Math.max(second[0][a],second[1][a])) -
    Math.max(Math.min(first[0][a],first[1][a]),Math.min(second[0][a],second[1][a]));
  if (overlap <= 0) return 0;
  return distance < 3 ? overlap * 5 : overlap * (10-distance)*0.18;
}

/** A trunk must leave its horizontal socket bus vertically before turning. */
function clearsBundleBus(points:Point[],request:CableRouteRequest) {
  const onBus=(point:Point)=>request.branches.some(([a,b])=>a.y===b.y&&point.y===a.y&&point.x>=Math.min(a.x,b.x)&&point.x<=Math.max(a.x,b.x));
  const leaves=(path:Point[],side:SocketDirection)=>{
    if(!onBus(path[0]))return true;
    const [start,next]=path;
    return Boolean(next&&start.x===next.x&&(side==="top"?start.y-next.y:next.y-start.y)>=8);
  };
  return leaves(points,request.sourceSide)&&leaves([...points].reverse(),request.targetSide);
}

function siteBounds(obstacles: CableObstacle[]) {
  const sites = new Map<string, Bounds>();
  for (const obstacle of obstacles) {
    if (!obstacle.siteId) continue;
    const existing = sites.get(obstacle.siteId);
    if (!existing) { sites.set(obstacle.siteId, {...obstacle}); continue; }
    const x = Math.min(existing.x,obstacle.x), y = Math.min(existing.y,obstacle.y);
    sites.set(obstacle.siteId,{x,y,width:Math.max(existing.x+existing.width,obstacle.x+obstacle.width)-x,
      height:Math.max(existing.y+existing.height,obstacle.y+obstacle.height)-y});
  }
  return sites;
}

/** Include the socket buses, the largest corridor offset, the optional 24-unit
 * exit shift and the expanded obstacle clearance. */
function corridorObstacles(obstacles: CableObstacle[], a: Bounds, b: Bounds, start: Point, end: Point, offset: number) {
  const padding = Math.max(84, offset) + 24 + 8;
  const left = Math.min(a.x, b.x, start.x, end.x) - padding;
  const top = Math.min(a.y, b.y, start.y, end.y) - padding;
  const right = Math.max(a.x + a.width, b.x + b.width, start.x, end.x) + padding;
  const bottom = Math.max(a.y + a.height, b.y + b.height, start.y, end.y) + padding;
  return obstacles.filter(box => box.x < right && box.x + box.width > left && box.y < bottom && box.y + box.height > top);
}

function distanceInside(segment: CableSegment, box: Bounds) {
  const [a,b] = segment;
  const h = horizontal(segment);
  const axis = h ? "x" : "y", cross = h ? "y" : "x";
  const span = h ? box.width : box.height, depth = h ? box.height : box.width;
  if (!between(a[cross],box[cross],box[cross]+depth)) return 0;
  return Math.max(0,Math.min(Math.max(a[axis],b[axis]),box[axis]+span)-Math.max(Math.min(a[axis],b[axis]),box[axis]));
}

type SegmentGrid = {left:number;right:number;top:number;bottom:number;keys:string[]};
type ReservedSegment = { id: string; segment: CableSegment; branch?:boolean; visit?: number; bounds?: SegmentGrid };
function cableOccupancy() {
  const size=240;
  const cells=new Map<string,Set<ReservedSegment>>();
  const cached=new WeakMap<CableSegment,SegmentGrid>();
  function grid(segment:CableSegment):SegmentGrid {
    const previous=cached.get(segment);
    if(previous)return previous;
    const [a,b]=segment;
    const result:string[]=[];
    const bounds={left:Math.min(a.x,b.x),right:Math.max(a.x,b.x),top:Math.min(a.y,b.y),bottom:Math.max(a.y,b.y),keys:result};
    const left=Math.floor((bounds.left-10)/size),right=Math.floor((bounds.right+10)/size);
    const top=Math.floor((bounds.top-10)/size),bottom=Math.floor((bounds.bottom+10)/size);
    if((right-left+1)*(bottom-top+1)<=256)
      for(let x=left;x<=right;x++)for(let y=top;y<=bottom;y++)result.push(x+","+y);
    cached.set(segment,bounds);
    return bounds;
  }
  const all=new Set<ReservedSegment>(), wide=new Set<ReservedSegment>();
  let visit=0;
  return {
    add(item:ReservedSegment) {
      all.add(item);
      const positions=(item.bounds??=grid(item.segment)).keys;
      if(!positions.length) {wide.add(item); return;}
      for(const key of positions) {
        const cell=cells.get(key)??new Set<ReservedSegment>();
        cell.add(item); cells.set(key,cell);
      }
    },
    remove(item:ReservedSegment) {
      all.delete(item); wide.delete(item);
      for(const key of grid(item.segment).keys) cells.get(key)?.delete(item);
    },
    nearby(segment:CableSegment) {
      const bounds=grid(segment), positions=bounds.keys;
      if(!positions.length) return all;
      const result:ReservedSegment[]=[];
      const current=++visit;
      const collect=(entry:ReservedSegment)=>{
        if(entry.visit===current)return;
        entry.visit=current;
        const other=entry.bounds!;
        if(other.right<bounds.left-10||other.left>bounds.right+10||other.bottom<bounds.top-10||other.top>bounds.bottom+10)return;
        result.push(entry);
      };
      for(const entry of wide)collect(entry);
      for(const key of positions) {
        const cell=cells.get(key);
        if(cell)for(const entry of cell)collect(entry);
      }
      return result;
    },
  };
}
/** Plan in a stable order, reserving branch buses before routing trunks.
 * Long overlaps cost more than detours; crossings are allowed when the topology requires them. */
export function planCableRoutes(requests: CableRouteRequest[], obstacles: CableObstacle[]): Map<string, PlannedCable> {
  const byId = new Map(obstacles.map(o=>[o.id,o]));
  const socketsByRequest=new Map(requests.map(request=>{
    const near=(point:Point,box:Bounds,side:SocketDirection)=>Math.abs(point.y-(side==="top"?box.y:box.y+box.height))<=10;
    return [request.id,[
      near(request.start,request.a,request.sourceSide)?request.source:undefined,
      near(request.end,request.b,request.targetSide)?request.target:undefined,
    ] as const];
  }));
  function sharesSocketDevice(first:string,second:string) {
    const a=socketsByRequest.get(first)!,b=socketsByRequest.get(second)!;
    return Boolean(a[0]&&(a[0]===b[0]||a[0]===b[1])||a[1]&&(a[1]===b[0]||a[1]===b[1]));
  }
  const sites = siteBounds(obstacles);
  const reserved=cableOccupancy();
  requests.forEach(r=>r.branches.forEach(segment=>reserved.add({id:r.id,segment,branch:true})));
  const routes = new Map<string, PlannedCable>();
  const ordered = [...requests].sort((a,b)=>Number(Boolean(b.manual?.length))-Number(Boolean(a.manual?.length)) || a.priority-b.priority || Number(a.logical)-Number(b.logical) ||
    Math.abs(b.start.x-b.end.x)+Math.abs(b.start.y-b.end.y)-Math.abs(a.start.x-a.end.x)-Math.abs(a.start.y-a.end.y) ||
    a.id.localeCompare(b.id));
  const alternatives = new Map<string,{points:Point[]; parts:CableSegment[]; base:number}[]>();
  const assignments = new Map<string,ReservedSegment[]>();
  function assign(id:string) {
    const candidates=alternatives.get(id)??[];
    if(!candidates.length)return;
    for(const item of assignments.get(id)??[]) reserved.remove(item);
    let best: Point[] | undefined, bestScore = Infinity;
    for (const candidate of candidates) {
      if(candidate.base>=bestScore)break;
      let score=candidate.base;
      // All remaining costs are nonnegative. A candidate that already costs
      // more cannot win, even after checking its other segments.
      if(score>=bestScore)continue;
      for (const segment of candidate.parts) {
        for (const occupied of reserved.nearby(segment)) {
          if (occupied.id===id) continue;
          const parallel=parallelPenalty(segment,occupied.segment);
          score += parallel;
          // Even a short shared line hides the identity of both cables.
          const axis=horizontal(segment)?"y":"x";
          if(parallel>0&&Math.abs(segment[0][axis]-occupied.segment[0][axis])<1) {
            const sharedDevice=sharesSocketDevice(id,occupied.id);
            score+=occupied.branch?100000:sharedDevice?6000:250;
          }
          score += crossingCost(segment,occupied.segment);
          if(score>=bestScore)break;
        }
        if (score >= bestScore) break;
      }
      if (score < bestScore) { best = candidate.points; bestScore = score; }
    }
    if (!best) return;
    reserve(id,best);
  }
  function reserve(id:string,points:Point[],conflict=false) {
    routes.set(id,{points,gaps:[],...(conflict?{conflict:true}:{})});
    const assigned=segments(points).map(segment=>({id,segment}));
    assignments.set(id,assigned);
    assigned.forEach(item=>reserved.add(item));
  }

  function congestion(id:string,parts:CableSegment[]) {
    let crossings=0,overlap=0;
    for(const segment of parts) {
      for(const occupied of reserved.nearby(segment)) {
        if(occupied.id===id)continue;
        if(cableCrossing(segment,occupied.segment))crossings++;
        if(horizontal(segment)!==horizontal(occupied.segment))continue;
        const axis=horizontal(segment)?"y":"x";
        if(Math.abs(segment[0][axis]-occupied.segment[0][axis])<1)overlap+=parallelPenalty(segment,occupied.segment)/5;
      }
    }
    return {crossings,overlap};
  }
  for (const request of ordered) {
    const {id,source,target,start,end,a,b,sourceSide,targetSide,offset} = request;
    const other = obstacles.filter(o=>o.id!==source && o.id!==target);
    const sourceSite = byId.get(source)?.siteId, targetSite = byId.get(target)?.siteId;
    const intersite = sourceSite && targetSite && sourceSite !== targetSite;
    const unrelated = intersite ? [...sites].filter(([key])=>key!==sourceSite&&key!==targetSite).map(([,box])=>box) : [];
    // A distant third site must not determine the outer corridor for this
    // cable. Its bounds still contribute to the route cost below.
    const siteCorridors = intersite ? [sites.get(sourceSite),sites.get(targetSite)].filter((box): box is Bounds => !!box) : [];
    const direct = request.manual?.length ? manualPortCable(start,end,a,b,sourceSide,targetSide,request.manual,other) : routePortCable(start,end,a,b,sourceSide,targetSide,offset,other);
    // Site detours can extend beyond the endpoint chassis. Bound obstacle
    // queries by the complete candidate envelope, including those site edges.
    const envelope = [a,b,...siteCorridors];
    const left = Math.min(...envelope.map(box=>box.x));
    const top = Math.min(...envelope.map(box=>box.y));
    const bounds = {
      x:left, y:top,
      width:Math.max(...envelope.map(box=>box.x+box.width))-left,
      height:Math.max(...envelope.map(box=>box.y+box.height))-top,
    };
    const localObstacles = corridorObstacles(other, bounds, bounds, start, end, offset);
    const candidates = request.manual?.length && direct ? [direct] : [...(direct ? [direct] : []),...cableCorridorCandidates(start,end,a,b,sourceSide,targetSide,offset,localObstacles,siteCorridors)];
    const directLength=direct ? segments(direct).reduce((sum,segment)=>sum+length(segment),0) : Infinity;
    const eligible=candidates.filter(points=>request.manual?.length||clearsBundleBus(points,request));
    const maxLength=directLength+Math.max(300,directLength*0.5);
    alternatives.set(id,eligible.map(points=>{
      const parts=segments(points);
      const base=parts.reduce((sum,segment)=>sum+length(segment)+unrelated.reduce((cost,box)=>cost+distanceInside(segment,box)*2,0),0)+parts.length*22;
      return {points,parts,base};
    }).filter(candidate=>candidate.parts.reduce((sum,segment)=>sum+length(segment),0)<=maxLength).sort((a,b)=>a.base-b.base));
    assign(id);
    if(!routes.has(id))reserve(id,unresolvedCable(request).points,true);
  }
  // Improve early decisions once all other paths are known. Reversing the
  // order gives crowded local links a chance to move before the long trunks.
  for(const request of [...ordered].reverse()) assign(request.id);
  // Improve congested routes without introducing new crossings or overlaps.
  // Adjacent lanes are generated only for routes that actually overlap.
  for(const request of ordered) {
    if(request.manual?.length)continue;
    const current=routes.get(request.id);
    if(!current||current.conflict)continue;
    const before=congestion(request.id,segments(current.points));
    if(before.overlap<12&&before.crossings===0)continue;
    let best:{points:Point[];base:number;overlap:number;crossings:number}|undefined;
    const lanePoints=before.overlap>=12||before.crossings>0 ? cableLaneCandidates(current.points,request.a,request.b,request.sourceSide,request.targetSide,obstacles) : [];
    const currentLength=segments(current.points).reduce((sum,segment)=>sum+length(segment),0);
    const lanes=lanePoints.map(points=>{
      const parts=segments(points);
      return {points,parts,base:parts.reduce((sum,segment)=>sum+length(segment),0)+parts.length*22};
    }).filter(candidate=>candidate.parts.reduce((sum,segment)=>sum+length(segment),0)<=currentLength+Math.max(120,currentLength*.2));
    for(const candidate of [...(alternatives.get(request.id)??[]),...lanes]) {
      const stats=congestion(request.id,candidate.parts);
      if(stats.crossings>before.crossings||stats.overlap>before.overlap)continue;
      if(stats.crossings===before.crossings&&stats.overlap>before.overlap-8)continue;
      if(!best||stats.crossings<best.crossings||(stats.crossings===best.crossings&&(stats.overlap<best.overlap||(stats.overlap===best.overlap&&candidate.base<best.base))))best={...candidate,...stats};
    }
    if(!best)continue;
    for(const item of assignments.get(request.id)??[])reserved.remove(item);
    reserve(request.id,best.points);
  }
  // Refine only the most congested automatic cables. The fixed budget keeps
  // large plans responsive and the stable ID tie-break keeps routes reproducible.
  const crowded = ordered.filter(request => !request.manual?.length && !routes.get(request.id)?.conflict)
    .map(request => {
      const points = routes.get(request.id)!.points;
      const stats = congestion(request.id, segments(points));
      return { request, ...stats };
    })
    .filter(item => item.crossings > 0 || item.overlap >= 12)
    .sort((a, b) => b.crossings - a.crossings || b.overlap - a.overlap || a.request.id.localeCompare(b.request.id))
    .slice(0, 128);
  for (const { request } of crowded) {
    const current = routes.get(request.id)!;
    const before = congestion(request.id, segments(current.points));
    const distance = (points: Point[]) => segments(points).reduce((sum, segment) => sum + length(segment), 0);
    const limit = distance(current.points) + 120;
    let best = current.points;
    let bestStats = before;
    // Search adjacent lanes of the current route and of a successful shift.
    for (let pass = 0; pass < 2; pass++) {
      const candidates = cableLaneCandidates(best, request.a, request.b, request.sourceSide, request.targetSide, obstacles);
      let improved = false;
      for (const points of candidates) {
        if (distance(points) > limit || !clearsBundleBus(points, request)) continue;
        const stats = congestion(request.id, segments(points));
        if (stats.crossings > bestStats.crossings || stats.overlap > bestStats.overlap) continue;
        if (stats.crossings === bestStats.crossings && stats.overlap > bestStats.overlap - 8) continue;
        best = points;
        bestStats = stats;
        improved = true;
      }
      if (!improved) break;
    }
    if (best === current.points) continue;
    for (const item of assignments.get(request.id) ?? []) reserved.remove(item);
    reserve(request.id, best);
  }
  for(const request of ordered) {
    const {id}=request;
    const route=routes.get(id);
    if(!route) continue;
    if(request.manual?.length&&manualRouteConflict(route.points,request.a,request.b,obstacles.filter(box=>box.id!==request.source&&box.id!==request.target)))route.conflict=true;
  }
  markCableCrossings(ordered,routes);
  return routes;
}

/** Mark crossings independently of the routing strategy. Later cables receive
 * gaps while their own connected branches remain intact. */
export function markCableCrossings(requests:CableRouteRequest[],routes:Map<string,PlannedCable>) {
  const painted=cableOccupancy();
  const distanceToSegment=(point:Point,[a,b]:CableSegment)=>{
    const dx=b.x-a.x,dy=b.y-a.y,squared=dx*dx+dy*dy;
    const t=squared?Math.max(0,Math.min(1,((point.x-a.x)*dx+(point.y-a.y)*dy)/squared)):0;
    return Math.hypot(point.x-a.x-t*dx,point.y-a.y-t*dy);
  };
  for(const request of requests) {
    const {id}=request;
    const route=routes.get(id);
    if(!route) continue;
    route.gaps=[];
    const parts=[...segments(route.points),...request.branches];
    for(const segment of parts) {
      for(const occupied of painted.nearby(segment)) {
        if(occupied.id===id) continue;
        const crossing=visualCableCrossing(segment,occupied.segment);
        // A mask applies to the whole cable. Never cut a nearby socket branch
        // or a second section of the same cable at a shared junction.
        if(!crossing||parts.some(part=>part!==segment&&distanceToSegment(crossing,part)<6))continue;
        if(!route.gaps.some(p=>Math.hypot(p.x-crossing.x,p.y-crossing.y)<12)) route.gaps.push(crossing);
      }
    }
    parts.forEach(segment=>painted.add({id,segment}));
  }
}
