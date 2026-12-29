export type Point = { x: number; y: number };
export type Bounds = Point & { width: number; height: number };
export type SocketDirection = "top" | "bottom";

/** Route the cable outside the two connected chassis. Other canvas objects remain freely movable. */
function directPortCable(source: Point, target: Point, a: Bounds, b: Bounds, sourceSide: SocketDirection, targetSide: SocketDirection, offset = 28): Point[] | undefined {
  const aRight = a.x + a.width, bRight = b.x + b.width;
  const aBottom = a.y + a.height, bBottom = b.y + b.height;
  const sourceExit = sourceSide === "top" ? Math.min(source.y, a.y) - offset : Math.max(source.y, aBottom) + offset;
  const targetExit = targetSide === "top" ? Math.min(target.y, b.y) - offset : Math.max(target.y, bBottom) + offset;
  const left = aRight <= b.x ? aRight : bRight <= a.x ? bRight : undefined;
  const right = aRight <= b.x ? b.x : bRight <= a.x ? a.x : undefined;
  if (left !== undefined && right !== undefined) {
    if (sourceSide === targetSide) {
      const y = sourceSide === "top" ? Math.min(sourceExit, targetExit) : Math.max(sourceExit, targetExit);
      return [source, { x: source.x, y }, { x: target.x, y }, target];
    }
    const center = (left + right) / 2;
    const shift = Math.min(Math.max(0, (right - left) / 2 - 8), Math.max(0, offset - 28) / 3);
    const x = center + shift;
    return [source, { x: source.x, y: sourceExit }, { x, y: sourceExit }, { x, y: targetExit }, { x: target.x, y: targetExit }, target];
  }
  const upper = aBottom <= b.y ? aBottom : bBottom <= a.y ? bBottom : undefined;
  const lower = aBottom <= b.y ? b.y : bBottom <= a.y ? a.y : undefined;
  if (upper === undefined || lower === undefined) return undefined;
  const middleY = (upper + lower) / 2;
  const sourceFacesTarget = aBottom <= b.y ? sourceSide === "bottom" : sourceSide === "top";
  const targetFacesSource = aBottom <= b.y ? targetSide === "top" : targetSide === "bottom";
  if (sourceFacesTarget && targetFacesSource) {
    return [source, { x: source.x, y: middleY }, { x: target.x, y: middleY }, target];
  }
  const leftSide = Math.min(a.x, b.x) - offset;
  const rightSide = Math.max(aRight, bRight) + offset;
  const x = Math.abs(source.x - leftSide) + Math.abs(target.x - leftSide) <= Math.abs(source.x - rightSide) + Math.abs(target.x - rightSide) ? leftSide : rightSide;
  const sy = sourceFacesTarget ? middleY : sourceExit;
  const ty = targetFacesSource ? middleY : targetExit;
  return [source, { x: source.x, y: sy }, { x, y: sy }, { x, y: ty }, { x: target.x, y: ty }, target];
}

function sameBounds(a: Bounds, b: Bounds) {
  return a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;
}

function expand(b: Bounds, gap: number): Bounds {
  return { x: b.x - gap, y: b.y - gap, width: b.width + gap * 2, height: b.height + gap * 2 };
}

/** Test the open interior. A cable may run along the outside of an obstacle. */
function crosses(p: Point, q: Point, b: Bounds) {
  if (p.x === q.x) return p.x > b.x && p.x < b.x + b.width &&
    Math.max(p.y, q.y) > b.y && Math.min(p.y, q.y) < b.y + b.height;
  if (p.y === q.y) return p.y > b.y && p.y < b.y + b.height &&
    Math.max(p.x, q.x) > b.x && Math.min(p.x, q.x) < b.x + b.width;
  return true;
}

function clearRoute(points: Point[], a: Bounds, b: Bounds, obstacles: Bounds[],
  hitsObstacle = (p: Point, q: Point) => obstacles.some(o => crosses(p, q, o))) {
  for (let i = 1; i < points.length; i++) {
    const p = points[i - 1], q = points[i];
    if (sameBounds(a,b)) {
      if (i !== 1 && i !== points.length - 1 && crosses(p,q,a)) return false;
    } else {
      if (i !== 1 && crosses(p, q, a)) return false;
      if (i !== points.length - 1 && crosses(p, q, b)) return false;
    }
    if (hitsObstacle(p, q)) return false;
  }
  return true;
}

/** Index expanded chassis for repeated candidate checks. Very long segments
 * fall back to a full scan to keep the number of grid cells bounded. */
function obstacleIntersectionCheck(obstacles: Bounds[]) {
  if (obstacles.length < 24) return (p: Point, q: Point) => obstacles.some(o => crosses(p, q, o));
  const size = 240;
  const cells = new Map<string, Bounds[]>();
  const wide: Bounds[] = [];
  for (const obstacle of obstacles) {
    const left = Math.floor(obstacle.x / size), right = Math.floor((obstacle.x + obstacle.width) / size);
    const top = Math.floor(obstacle.y / size), bottom = Math.floor((obstacle.y + obstacle.height) / size);
    if ((right - left + 1) * (bottom - top + 1) > 64) { wide.push(obstacle); continue; }
    for (let x = left; x <= right; x++) for (let y = top; y <= bottom; y++) {
      const key = `${x},${y}`;
      const cell = cells.get(key) ?? [];
      cell.push(obstacle);
      cells.set(key, cell);
    }
  }
  return (p: Point, q: Point) => {
    if (p.x !== q.x && p.y !== q.y) return true;
    const left = Math.floor(Math.min(p.x, q.x) / size), right = Math.floor(Math.max(p.x, q.x) / size);
    const top = Math.floor(Math.min(p.y, q.y) / size), bottom = Math.floor(Math.max(p.y, q.y) / size);
    if ((right - left + 1) * (bottom - top + 1) > 64) return obstacles.some(o => crosses(p, q, o));
    if (wide.some(o => crosses(p, q, o))) return true;
    for (let x = left; x <= right; x++) for (let y = top; y <= bottom; y++) {
      if (cells.get(`${x},${y}`)?.some(o => crosses(p, q, o))) return true;
    }
    return false;
  };
}

/** Connect two distinct sockets on one chassis through an exterior corridor. */
function sameChassisRoutes(source:Point,target:Point,box:Bounds,sourceSide:SocketDirection,targetSide:SocketDirection,offset:number,obstacles:Bounds[]) {
  if(source.x===target.x&&source.y===target.y)return [];
  const onChassis=(point:Point)=>point.x>=box.x-2&&point.x<=box.x+box.width+2&&point.y>=box.y-2&&point.y<=box.y+box.height+2;
  if(!onChassis(source)||!onChassis(target))return [];
  const routes:Point[][]=[];
  for(const gap of [...new Set([Math.max(8,offset),12,24,36,48,60,84])]) {
    const exit=(point:Point,side:SocketDirection):Point=>({x:point.x,y:side==="top"?Math.min(point.y,box.y)-gap:Math.max(point.y,box.y+box.height)+gap});
    const start=exit(source,sourceSide),end=exit(target,targetSide);
    const corridors=sourceSide===targetSide?[ [source,start,end,target] ] :
      [box.x-gap,box.x+box.width+gap].map(x=>[source,start,{x,y:start.y},{x,y:end.y},end,target]);
    for(const points of corridors)if(clearRoute(points,box,box,obstacles))routes.push(compact(points));
  }
  return routes.sort((a,b)=>routeLength(a)-routeLength(b)||a.length-b.length);
}

function routeLength(points:Point[]) {
  return points.slice(1).reduce((sum,point,index)=>sum+Math.abs(point.x-points[index].x)+Math.abs(point.y-points[index].y),0);
}

function compact(points: Point[]) {
  const result: Point[] = [];
  for (const p of points) {
    const last = result.at(-1), prev = result.at(-2);
    if (last && last.x === p.x && last.y === p.y) continue;
    if (prev && last && ((prev.x === last.x && last.x === p.x &&
      (last.y - prev.y) * (p.y - last.y) >= 0) ||
      (prev.y === last.y && last.y === p.y && (last.x - prev.x) * (p.x - last.x) >= 0))) result.pop();
    result.push(p);
  }
  return result;
}

/** Reject doubled-back segments and self-intersections. They produce visible
 * loops even when every individual segment clears the equipment. */
function simpleRoute(points:Point[]) {
  for(let i=1;i<points.length;i++) {
    const a=points[i-1],b=points[i];
    if(i>1) {
      const prev=points[i-2];
      if((prev.x===a.x&&a.x===b.x&&(a.y-prev.y)*(b.y-a.y)<0)||
        (prev.y===a.y&&a.y===b.y&&(a.x-prev.x)*(b.x-a.x)<0))return false;
    }
    for(let j=1;j<i-1;j++) {
      const c=points[j-1],d=points[j];
      const overlap=(u:number,v:number,w:number,z:number)=>Math.max(Math.min(u,v),Math.min(w,z))<=Math.min(Math.max(u,v),Math.max(w,z));
      if(overlap(a.x,b.x,c.x,d.x)&&overlap(a.y,b.y,c.y,d.y))return false;
    }
  }
  return true;
}

/** Route orthogonal cables. Obstacles are chassis bounds in canvas coordinates.
 * The bounded search returns undefined if no safe path is found. */
export function routePortCable(source: Point, target: Point, a: Bounds, b: Bounds,
  sourceSide: SocketDirection, targetSide: SocketDirection, offset = 28, obstacles: Bounds[] = []): Point[] | undefined {
  const other = obstacles.filter(o => !sameBounds(o, a) && !sameBounds(o, b)).map(o => expand(o, 8));
  if (sameBounds(a, b)) return sameChassisRoutes(source,target,a,sourceSide,targetSide,offset,other)[0];
  const direct = directPortCable(source, target, a, b, sourceSide, targetSide, offset);
  if (direct && clearRoute(direct, a, b, other)) return direct;

  // Escape vertically from the selected socket row before searching outside chassis.
  const exit = (p: Point, box: Bounds, side: SocketDirection, distance: number): Point => ({
    x: p.x, y: side === "top" ? Math.min(p.y, box.y) - distance : Math.max(p.y, box.y + box.height) + distance
  });
  let start: Point | undefined, end: Point | undefined;
  for (const distance of [Math.max(1, offset), 8, 1]) {
    const s = exit(source, a, sourceSide, distance), t = exit(target, b, targetSide, distance);
    if (!other.some(o => crosses(source, s, o) || crosses(t, target, o)) &&
      !crosses(source, s, b) && !crosses(t, target, a)) { start = s; end = t; break; }
  }
  if (!start || !end) return undefined;
  const blockers = [a, b, ...other];
  const free = (p: Point, q: Point) => !blockers.some(o => crosses(p, q, o));
  const candidates = [
    [start, { x: start.x, y: end.y }, end],
    [start, { x: end.x, y: start.y }, end],
  ];
  const finish = (middle: Point[]) => {
    const points = [source, ...middle, target];
    return clearRoute(points, a, b, other) ? compact(points) : undefined;
  };
  for (const candidate of candidates) {
    if (candidate.slice(1).every((p, i) => free(candidate[i], p))) {
      const result = finish(candidate);
      if (result) return result;
    }
  }

  // Limit the visibility grid to nearby obstacles. All obstacles still guard every segment.
  const distanceToLine = (o: Bounds) => {
    const dx = Math.max(0, Math.min(start!.x, end!.x) - (o.x + o.width), o.x - Math.max(start!.x, end!.x));
    const dy = Math.max(0, Math.min(start!.y, end!.y) - (o.y + o.height), o.y - Math.max(start!.y, end!.y));
    return dx + dy;
  };
  const nearby = [...blockers].sort((u, v) => distanceToLine(u) - distanceToLine(v)).slice(0, 14);
  const xs = [...new Set([start.x, end.x, ...nearby.flatMap(o => [o.x - 1, o.x + o.width + 1])])].sort((u, v) => u - v);
  const ys = [...new Set([start.y, end.y, ...nearby.flatMap(o => [o.y - 1, o.y + o.height + 1])])].sort((u, v) => u - v);
  type Step = { x: number; y: number; cost: number; score: number; previous?: Step };
  const sx = xs.indexOf(start.x), sy = ys.indexOf(start.y), ex = xs.indexOf(end.x), ey = ys.indexOf(end.y);
  const queue: Step[] = [{ x: sx, y: sy, cost: 0, score: 0 }];
  const best = new Map<string, number>();
  const heuristic = (x: number, y: number) => Math.abs(xs[x] - end!.x) + Math.abs(ys[y] - end!.y);
  for (let count = 0; queue.length && count < 320; count++) {
    queue.sort((u, v) => v.score - u.score);
    const step = queue.pop()!;
    const key = `${step.x},${step.y}`;
    if ((best.get(key) ?? Infinity) <= step.cost) continue;
    best.set(key, step.cost);
    if (step.x === ex && step.y === ey) {
      const middle: Point[] = [];
      for (let s: Step | undefined = step; s; s = s.previous) middle.push({ x: xs[s.x], y: ys[s.y] });
      return finish(middle.reverse());
    }
    for (const [x, y] of [[step.x - 1, step.y], [step.x + 1, step.y], [step.x, step.y - 1], [step.x, step.y + 1]]) {
      if (x < 0 || y < 0 || x >= xs.length || y >= ys.length) continue;
      const p = { x: xs[step.x], y: ys[step.y] }, q = { x: xs[x], y: ys[y] };
      if (!free(p, q)) continue;
      const cost = step.cost + Math.abs(p.x - q.x) + Math.abs(p.y - q.y);
      if ((best.get(`${x},${y}`) ?? Infinity) <= cost) continue;
      queue.push({ x, y, cost, score: cost + heuristic(x, y), previous: step });
    }
  }
  return undefined;
}

export function roundedPortCable(points: Point[], radius = 6) {
  const route = points.filter((point, index) => !index || point.x !== points[index - 1].x || point.y !== points[index - 1].y);
  let path = `M ${route[0].x} ${route[0].y}`;
  let longest = 0;
  let longestHorizontal = 0;
  let label = route[0];
  let horizontalLabel = route[0];
  for (let i = 1; i < route.length; i++) {
    const previous = route[i - 1], current = route[i], next = route[i + 1];
    const length = Math.hypot(current.x - previous.x, current.y - previous.y);
    const midpoint = { x: (previous.x + current.x) / 2, y: (previous.y + current.y) / 2 };
    if (length > longest) { longest = length; label = midpoint; }
    if (previous.y === current.y && length > longestHorizontal) { longestHorizontal = length; horizontalLabel = midpoint; }
    if (!next || (previous.x === current.x && current.x === next.x) || (previous.y === current.y && current.y === next.y)) {
      path += ` L ${current.x} ${current.y}`;
      continue;
    }
    const nextLength = Math.hypot(next.x - current.x, next.y - current.y);
    const bend = Math.min(radius, length / 2, nextLength / 2);
    const before = { x: current.x + (previous.x - current.x) / length * bend, y: current.y + (previous.y - current.y) / length * bend };
    const after = { x: current.x + (next.x - current.x) / nextLength * bend, y: current.y + (next.y - current.y) / nextLength * bend };
    path += ` L ${before.x} ${before.y} Q ${current.x} ${current.y} ${after.x} ${after.y}`;
  }
  if (longestHorizontal >= 44) label = horizontalLabel;
  return { path, labelX: label.x, labelY: label.y };
}

/** Candidate corridors around both endpoint chassis and site blocks. All segments
 * are checked against unrelated devices before they enter the collective planner. */
export function cableCorridorCandidates(source: Point, target: Point, a: Bounds, b: Bounds,
  sourceSide: SocketDirection, targetSide: SocketDirection, offset: number, obstacles: Bounds[], siteCorridors: Bounds[] = []): Point[][] {
  const other = obstacles.filter(o => !sameBounds(o,a) && !sameBounds(o,b)).map(o=>expand(o,8));
  if (sameBounds(a,b)) return sameChassisRoutes(source,target,a,sourceSide,targetSide,offset,other);
  const hitsObstacle = obstacleIntersectionCheck(other);
  const candidates: Point[][] = [];
  const seen = new Set<string>();
  const attempted = new Set<string>();
  const add = (points: Point[]) => {
    // Several offsets produce the same path. Avoid checking its obstacles twice.
    const rawKey = JSON.stringify(points);
    if (attempted.has(rawKey)) return;
    attempted.add(rawKey);
    if (!clearRoute(points,a,b,other,hitsObstacle)) return;
    const compacted = compact(points);
    if(!simpleRoute(compacted))return;
    const key = JSON.stringify(compacted);
    if (!seen.has(key)) { seen.add(key); candidates.push(compacted); }
  };
  const top = Math.min(a.y,b.y), bottom = Math.max(a.y+a.height,b.y+b.height);
  const left = Math.min(a.x,b.x), right = Math.max(a.x+a.width,b.x+b.width);
  const exits = (p: Point, box: Bounds, side: SocketDirection, gap: number): Point => ({
    x:p.x, y:side==="top" ? Math.min(p.y,box.y)-gap : Math.max(p.y,box.y+box.height)+gap,
  });
  const distances = [...new Set([offset,12,24,36,48,60,84])];
  for (const distance of distances) {
    const direct = directPortCable(source,target,a,b,sourceSide,targetSide,distance);
    if (direct) add(direct);
    const start = exits(source,a,sourceSide,distance), end = exits(target,b,targetSide,distance);
    for (const x of [left-distance,right+distance,(a.x+a.width+b.x)/2,(b.x+b.width+a.x)/2,(start.x+end.x)/2]) {
      add([source,start,{x,y:start.y},{x,y:end.y},end,target]);
    }
    for (const y of [top-distance,bottom+distance,(a.y+a.height+b.y)/2,(b.y+b.height+a.y)/2,(start.y+end.y)/2]) {
      // Horizontal corridors must be entered from outside both chassis.
      add([source,start,{x:start.x,y},{x:end.x,y},end,target]);
    }
    if (siteCorridors.length) {
      const corridorTop = Math.min(...siteCorridors.map(box=>box.y))-distance;
      const corridorBottom = Math.max(...siteCorridors.map(box=>box.y+box.height))+distance;
      for (const y of [corridorTop,corridorBottom]) for (const x of [left-distance,right+distance]) {
        add([source,start,{x,y:start.y},{x,y},{x:end.x,y},end,target]);
      }
    }
  }
  // Follow the closest obstacle boundaries as well as the endpoint bounds.
  // This avoids sending a short cable around an entire site when one chassis
  // blocks the direct corridor.
  const lineLeft=Math.min(source.x,target.x),lineRight=Math.max(source.x,target.x);
  const lineTop=Math.min(source.y,target.y),lineBottom=Math.max(source.y,target.y);
  const distanceToLine=(box:Bounds)=>Math.max(0,lineLeft-box.x-box.width,box.x-lineRight)+
    Math.max(0,lineTop-box.y-box.height,box.y-lineBottom);
  const nearby=other.map(box=>({box,distance:distanceToLine(box)}))
    .filter(item=>item.distance<=Math.min(240,Math.abs(source.x-target.x)+Math.abs(source.y-target.y)))
    .sort((u,v)=>u.distance-v.distance||u.box.x-v.box.x||u.box.y-v.box.y).slice(0,4);
  const start=exits(source,a,sourceSide,Math.max(12,offset)),end=exits(target,b,targetSide,Math.max(12,offset));
  for(const {box} of nearby) {
    for(const x of [box.x-2,box.x+box.width+2])
      add([source,start,{x,y:start.y},{x,y:end.y},end,target]);
    for(const y of [box.y-2,box.y+box.height+2])
      add([source,start,{x:start.x,y},{x:end.x,y},end,target]);
  }
  // Endpoint exits can share a bus with a different cable even when the
  // interior lanes are clear. Offer independent exit depths so the collective
  // planner can move that first or last horizontal section off the bus.
  const shortRoutes = candidates.map(points => ({ points, distance: routeLength(points) }))
    .sort((first, second) => first.distance - second.distance || first.points.length - second.points.length).slice(0, 8);
  for (const { points: original } of shortRoutes) {
    if (original.length < 4) continue;
    for (const atSource of [true, false]) {
      const points = atSource ? original : [...original].reverse();
      const box = atSource ? a : b;
      const side = atSource ? sourceSide : targetSide;
      if (points[0].x !== points[1].x || points[1].y !== points[2].y) continue;
      for (const delta of [-12, 12, 24]) {
        const y = points[1].y + delta;
        if (side === "top" ? y > Math.min(points[0].y, box.y) - 8 : y < Math.max(points[0].y, box.y + box.height) + 8) continue;
        const shifted = points.map(point => ({ ...point }));
        shifted[1].y = y;
        shifted[2].y = y;
        add(atSource ? shifted : shifted.reverse());
      }
    }
  }
  return candidates;
}

/** Shift an interior straight section into an adjacent lane. Socket positions
 * stay fixed. Only orthogonal, obstacle-free routes are returned. */
export function cableLaneCandidates(points: Point[], a: Bounds, b: Bounds,
  sourceSide: SocketDirection, targetSide: SocketDirection, obstacles: Bounds[]): Point[][] {
  // Every candidate stays within 24 units of the original path. Ignore
  // chassis outside that envelope before expanding obstacle bounds.
  const left=Math.min(...points.map(p=>p.x))-32, right=Math.max(...points.map(p=>p.x))+32;
  const top=Math.min(...points.map(p=>p.y))-32, bottom=Math.max(...points.map(p=>p.y))+32;
  const other=obstacles.filter(box=>!sameBounds(box,a)&&!sameBounds(box,b)&&
    box.x<right&&box.x+box.width>left&&box.y<bottom&&box.y+box.height>top).map(box=>expand(box,8));
  const sections=points.slice(1,-2).map((p,index)=>({
    index:index+1, length:Math.hypot(points[index+2].x-p.x,points[index+2].y-p.y),
  })).sort((u,v)=>v.length-u.length||u.index-v.index).slice(0,2);
  const result:Point[][]=[];
  for(const {index,length} of sections) {
    if(length<24)continue;
    const p=points[index], q=points[index+1], horizontal=p.y===q.y;
    if(!horizontal&&p.x!==q.x)continue;
    const prev=points[index-1], next=points[index+2];
    if(horizontal ? prev.x!==p.x||next.x!==q.x : prev.y!==p.y||next.y!==q.y)continue;
    for(const delta of [-12,12,-24,24]) {
      const shifted=points.map(point=>({...point}));
      if(horizontal){shifted[index].y+=delta;shifted[index+1].y+=delta;}
      else {shifted[index].x+=delta;shifted[index+1].x+=delta;}
      const first=shifted[1], last=shifted.at(-2)!;
      if(sourceSide==="top" ? first.y>a.y : first.y<a.y+a.height)continue;
      if(targetSide==="top" ? last.y>b.y : last.y<b.y+b.height)continue;
      if(!clearRoute(shifted,a,b,other))continue;
      const candidate = compact(shifted);
      if (simpleRoute(candidate)) result.push(candidate);
    }
  }
  return result;
}

/** Preserve the user's canvas waypoints while keeping the route orthogonal and
 * the first and last segments attached to the socket rows. */
export function manualPortCable(source: Point, target: Point, a: Bounds, b: Bounds,
  sourceSide: SocketDirection, targetSide: SocketDirection, waypoints: Point[], obstacles:Bounds[]=[]): Point[] {
  const exit=(p:Point,box:Bounds,side:SocketDirection):Point=>({
    x:p.x, y:side==="top" ? Math.min(p.y,box.y)-12 : Math.max(p.y,box.y+box.height)+12,
  });
  const start=exit(source,a,sourceSide), end=exit(target,b,targetSide);
  const blockers=[a,b,...obstacles.filter(box=>!sameBounds(box,a)&&!sameBounds(box,b)).map(box=>expand(box,6))];
  const free=(p:Point,q:Point)=>!blockers.some(box=>crosses(p,q,box));
  const points=[source,start];
  for(const waypoint of [...waypoints,end]) {
    const previous=points.at(-1)!;
    const elbows=[{x:waypoint.x,y:previous.y},{x:previous.x,y:waypoint.y}];
    const candidates:Point[][]=previous.x===waypoint.x||previous.y===waypoint.y?[[]]:elbows.map(point=>[point]);
    const clear=(middle:Point[])=>[...middle,waypoint].every((q,i)=>free(i?middle[i-1]:previous,q));
    // Preserve each locked waypoint while searching for a nearby free corridor.
    if(!candidates.some(clear)) {
      const nearby=blockers.filter(box=>box.x<=Math.max(previous.x,waypoint.x)+100&&box.x+box.width>=Math.min(previous.x,waypoint.x)-100&&
        box.y<=Math.max(previous.y,waypoint.y)+100&&box.y+box.height>=Math.min(previous.y,waypoint.y)-100).slice(0,20);
      for(const box of nearby) {
        for(const x of [box.x-2,box.x+box.width+2])candidates.push([{x,y:previous.y},{x,y:waypoint.y}]);
        for(const y of [box.y-2,box.y+box.height+2])candidates.push([{x:previous.x,y},{x:waypoint.x,y}]);
      }
    }
    const distance=(middle:Point[])=>[...middle,waypoint].reduce((sum,q,i)=>{const p=i?middle[i-1]:previous;return sum+Math.abs(q.x-p.x)+Math.abs(q.y-p.y);},0);
    const safe=candidates.filter(clear).sort((a,b)=>distance(a)-distance(b));
    points.push(...(safe[0]??candidates[0]),waypoint);
  }
  points.push(target);
  return compact(points);
}

export function manualRouteConflict(points:Point[],a:Bounds,b:Bounds,obstacles:Bounds[]) {
  return !clearRoute(points,a,b,obstacles.filter(box=>!sameBounds(box,a)&&!sameBounds(box,b)));
}
