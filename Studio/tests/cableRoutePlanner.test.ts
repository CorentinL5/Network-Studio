import { test } from "node:test";
import assert from "node:assert/strict";
import { bundleJunctionX, cableCrossing, visualCableCrossing, planCableRoutes, markCableCrossings, sameCableRequest, type PlannedCable, type CableObstacle, type CableRouteRequest } from "../src/network/cableRoutePlanner.ts";
import { CABLE_GAP_RADIUS, splitCableSegments } from "../src/network/cableLabelLayout.ts";
import { cableCorridorCandidates, cableLaneCandidates, manualPortCable, routePortCable, type Point } from "../src/network/portCableRoute.ts";

function request(id:string,a:CableObstacle,b:CableObstacle,start:Point,end:Point):CableRouteRequest {
  return {id,source:a.id,target:b.id,a,b,start,end,sourceSide:"top",targetSide:"top",offset:18,branches:[],logical:false,priority:1};
}
const parts=(points:Point[])=>points.slice(1).map((p,i)=>[points[i],p] as [Point,Point]);

test("indexed corridor checks preserve the same paths around nearby obstacles",()=>{
  const a={x:-420,y:-80,width:100,height:50},b={x:100,y:-80,width:100,height:50};
  const blockers=[{x:-180,y:-150,width:80,height:130},{x:-260,y:10,width:60,height:50}];
  const distant=Array.from({length:24},(_,i)=>({x:3000+i*300,y:3000,width:100,height:50}));
  const start={x:-370,y:-80},end={x:150,y:-80};
  const expected=cableCorridorCandidates(start,end,a,b,"top","top",18,blockers);
  assert.ok(expected.length>0);
  assert.deepEqual(cableCorridorCandidates(start,end,a,b,"top","top",18,[...blockers,...distant]),expected);
});

test("a same-switch patch remains a valid routed cable",()=>{
  const sw={id:"switch",x:100,y:100,width:240,height:100};
  const patch={...request("patch",sw,sw,{x:150,y:192},{x:290,y:192}),sourceSide:"bottom" as const,targetSide:"bottom" as const};
  const route=planCableRoutes([patch],[sw]).get("patch")!;
  assert.equal(route.conflict,undefined);
  assert.deepEqual(route.points[0],patch.start);
  assert.deepEqual(route.points.at(-1),patch.end);
  assert.ok(route.points.some(point=>point.y>sw.y+sw.height));
  assert.deepEqual(route,planCableRoutes([patch],[sw]).get("patch"));
});

test("zoom measurement jitter does not change a routing request, but real moves do",()=>{
  const a={id:"a",x:0,y:0,width:190,height:100},b={id:"b",x:300,y:0,width:190,height:100};
  const original=request("wire",a,b,{x:50,y:-10},{x:350,y:-10});
  original.branches=[[{x:20,y:0},{x:20,y:-10}]];
  const jitter={...original,start:{x:50.4,y:-10.2},branches:[[{x:20.1,y:0},{x:20.1,y:-10}]] as [Point,Point][]};
  assert.ok(sameCableRequest(original,jitter));
  assert.equal(sameCableRequest(original,{...original,a:{...a,x:20}}),false);
  assert.equal(sameCableRequest(original,{...original,branches:[]}),false);
  assert.equal(sameCableRequest(original,{...original,manual:[{x:150,y:-100}]}),false);
});

test("only interior crossings receive gaps, preserving bends and branch ends",()=>{
  const horizontal:[Point,Point]=[{x:0,y:20},{x:40,y:20}];
  const vertical:[Point,Point]=[{x:40,y:0},{x:40,y:20}];
  assert.equal(cableCrossing(horizontal,vertical),undefined);
  assert.equal(visualCableCrossing(horizontal,vertical),undefined);
  assert.deepEqual(visualCableCrossing(horizontal,[{x:20,y:0},{x:20,y:40}]),{x:20,y:20});
  assert.equal(visualCableCrossing(horizontal,[{x:20,y:20},{x:50,y:20}]),undefined);
  const clipped=splitCableSegments([horizontal,vertical],[{x:40,y:20}]);
  assert.deepEqual(clipped,[
    [{x:0,y:20},{x:40-CABLE_GAP_RADIUS,y:20}],
    [{x:40,y:0},{x:40,y:20-CABLE_GAP_RADIUS}],
  ]);
  assert.equal(visualCableCrossing(horizontal,[{x:60,y:0},{x:60,y:20}]),undefined);
  const clippedUnion=splitCableSegments([horizontal],[{x:20,y:20},{x:22,y:20}]);
  assert.deepEqual(clippedUnion.map(segment=>segment.map(point=>({...point,x:Math.round(point.x*1000)/1000}))),[
    [{x:0,y:20},{x:20-CABLE_GAP_RADIUS,y:20}],
    [{x:22+CABLE_GAP_RADIUS,y:20},{x:40,y:20}],
  ]);
});

test("a cable turning onto a bundle bus stays continuous at the junction",()=>{
  const a={id:"a",x:0,y:0,width:20,height:20},b={id:"b",x:100,y:100,width:20,height:20};
  const bundle=request("bundle",a,b,{x:50,y:40},{x:110,y:90});
  bundle.branches=[[{x:30,y:40},{x:80,y:40}],[{x:50,y:20},{x:50,y:40}]];
  const wire=request("wire",a,b,{x:10,y:20},{x:110,y:90});
  const routes=new Map<string,PlannedCable>([
    [bundle.id,{points:[bundle.start,bundle.end],gaps:[]}],
    [wire.id,{points:[wire.start,{x:20,y:20},{x:20,y:40},{x:70,y:40},{x:70,y:90},wire.end],gaps:[]}],
  ]);
  markCableCrossings([bundle,wire],routes);
  assert.deepEqual(routes.get(wire.id)?.gaps,[]);
});

test("a socket exit can leave the bundle bus on a separate lane",()=>{
  const chassis={id:"switch",x:250,y:108,width:110,height:100};
  const remote={id:"remote",x:560,y:248,width:70,height:60};
  const left={id:"left",x:60,y:120,width:70,height:80};
  const bundle={...request("bundle",chassis,left,{x:305,y:228},{x:95,y:228}),sourceSide:"bottom" as const,targetSide:"bottom" as const};
  bundle.branches=[[{x:278,y:208},{x:278,y:228}],[{x:332,y:208},{x:332,y:228}],[{x:278,y:228},{x:332,y:228}]];
  const wire={...request("wire",chassis,remote,{x:305,y:208},{x:595,y:248}),sourceSide:"bottom" as const};
  const routes=planCableRoutes([bundle,wire],[chassis,remote,left]);
  const points=routes.get("wire")!.points;
  assert.deepEqual(points[0],wire.start);
  assert.deepEqual(points.at(-1),wire.end);
  for(const [a,b] of parts(points)) {
    const shared=a.y===228&&b.y===228&&Math.min(Math.max(a.x,b.x),332)>Math.max(Math.min(a.x,b.x),278);
    assert.equal(shared,false,"the wire must not run along the bundle bus");
  }
});

test("bundle junction stays clear of the unrelated middle socket in the editor",()=>{
  const router={id:"router",x:0,y:100,width:190,height:116};
  const sw={id:"switch",x:250,y:100,width:246,height:116};
  const pc={id:"pc",x:500,y:100,width:190,height:157};
  const firewall={id:"firewall",x:140,y:300,width:190,height:131};
  const x=bundleJunctionX(278,332,[278,305,332]);
  assert.notEqual(x,305);
  assert.ok([278,305,332].every(socket=>Math.abs(socket-x)>=12));
  const bundle={...request("bundle",router,sw,{x:95,y:228},{x,y:228}),sourceSide:"bottom" as const,targetSide:"bottom" as const,priority:0,offset:12};
  bundle.branches=[[{x:55,y:208},{x:55,y:228}],[{x:135,y:208},{x:135,y:228}],[{x:55,y:228},{x:135,y:228}],
    [{x:278,y:208},{x:278,y:228}],[{x:332,y:208},{x:332,y:228}],[{x:278,y:228},{x:332,y:228}]];
  const wire={...request("wire",pc,sw,{x:595,y:248},{x:305,y:208}),sourceSide:"bottom" as const,targetSide:"bottom" as const};
  const routes=planCableRoutes([bundle,wire],[router,sw,pc,firewall]);
  const trunk=routes.get("bundle")!.points, single=routes.get("wire")!.points;
  assert.deepEqual(trunk.at(-1),bundle.end);
  assert.equal(trunk.at(-2)!.x,x);
  assert.ok(trunk.at(-2)!.y>=236);
  for(const [a,b] of parts(single)) {
    assert.equal(a.y===228&&b.y===228&&Math.min(Math.max(a.x,b.x),332)>Math.max(Math.min(a.x,b.x),278),false);
    assert.equal(a.x===x&&b.x===x&&Math.min(Math.max(a.y,b.y),Math.max(trunk.at(-2)!.y,228))>Math.max(Math.min(a.y,b.y),228),false);
  }
});

test("individual cables on the editor switch use separate interior lanes",()=>{
  const router={id:"router",x:0,y:100,width:190,height:116};
  const sw={id:"switch",x:250,y:100,width:246,height:116};
  const pc={id:"pc",x:500,y:100,width:190,height:157};
  const fw={id:"firewall",x:140,y:300,width:190,height:131};
  const wires=[
    {...request("one",router,sw,{x:135,y:208},{x:332,y:208}),offset:18},
    {...request("two",router,sw,{x:55,y:208},{x:278,y:208}),offset:27},
    {...request("three",pc,sw,{x:595,y:248},{x:305,y:208}),offset:18},
  ].map(wire=>({...wire,sourceSide:"bottom" as const,targetSide:"bottom" as const}));
  const routes=planCableRoutes(wires,[router,sw,pc,fw]);
  for(let i=0;i<wires.length;i++)for(let j=i+1;j<wires.length;j++) {
    for(const [a,b] of parts(routes.get(wires[i].id)!.points))for(const [c,d] of parts(routes.get(wires[j].id)!.points)) {
      const horizontal=a.y===b.y&&c.y===d.y&&a.y===c.y;
      const vertical=a.x===b.x&&c.x===d.x&&a.x===c.x;
      const axis=horizontal?"x":"y";
      const overlap=Math.min(Math.max(a[axis],b[axis]),Math.max(c[axis],d[axis]))-Math.max(Math.min(a[axis],b[axis]),Math.min(c[axis],d[axis]));
      assert.ok(!(horizontal||vertical)||overlap<=0,"individual cables must not share a lane");
    }
  }
});

test("a cable keeps its own branch junctions continuous",()=>{
  const a={id:"a",x:0,y:0,width:100,height:50},b={id:"b",x:300,y:0,width:100,height:50};
  const link=request("wire",a,b,{x:50,y:-10},{x:350,y:-10});
  link.branches=[[{x:20,y:-10},{x:80,y:-10}],[{x:50,y:0},{x:50,y:-10}]];
  assert.deepEqual(planCableRoutes([link],[a,b]).get("wire")?.gaps,[]);
});

test("precomputed diagram routes retain crossing gaps without full optimization",()=>{
  const a={id:"a",x:0,y:0,width:20,height:20},b={id:"b",x:100,y:100,width:20,height:20};
  const first=request("first",a,b,{x:10,y:50},{x:110,y:50});
  const second=request("second",a,b,{x:50,y:10},{x:50,y:90});
  const routes=new Map<string,PlannedCable>([[first.id,{points:[first.start,first.end],gaps:[]}],[second.id,{points:[second.start,second.end],gaps:[]}]]);
  markCableCrossings([first,second],routes);
  assert.deepEqual(routes.get(first.id)?.gaps,[]);
  assert.deepEqual(routes.get(second.id)?.gaps,[{x:50,y:50}]);
});

test("adjacent lanes preserve socket exits and avoid obstacles",()=>{
  const a={x:0,y:0,width:100,height:50},b={x:300,y:0,width:100,height:50};
  const points=[{x:50,y:50},{x:50,y:90},{x:350,y:90},{x:350,y:50}];
  const blocker={x:130,y:104,width:100,height:30};
  const lanes=cableLaneCandidates(points,a,b,"bottom","bottom",[blocker]);
  assert.ok(lanes.length>0);
  assert.deepEqual(lanes,cableLaneCandidates(points,a,b,"bottom","bottom",[blocker,{x:900,y:900,width:100,height:100}]),
    "distant chassis do not affect adjacent lanes");
  for(const lane of lanes) {
    assert.deepEqual(lane[0],points[0]);
    assert.deepEqual(lane.at(-1),points.at(-1));
    for(const [p,q] of parts(lane))assert.ok(p.x===q.x||p.y===q.y);
    assert.ok(lane[1].y<=96);
  }
});

test("manual routes retain locked waypoints during collective planning",()=>{
  const a={id:"a",x:0,y:0,width:100,height:50},b={id:"b",x:300,y:0,width:100,height:50};
  const link=request("wire",a,b,{x:50,y:-10},{x:350,y:-10});
  link.manual=[{x:150,y:-100}];
  assert.deepEqual(planCableRoutes([link],[a,b]).get("wire")?.points,
    manualPortCable(link.start,link.end,a,b,"top","top",link.manual));
});
function crossings(routes:Point[][]) {
  let total=0;
  routes.forEach((route,i)=>routes.slice(0,i).forEach(other=>parts(route).forEach(a=>parts(other).forEach(b=>{ if(cableCrossing(a,b)) total++; }))));
  return total;
}

function overlappingLength(routes:Point[][]) {
  let total=0;
  routes.forEach((route,i)=>routes.slice(0,i).forEach(other=>parts(route).forEach(([a,b])=>parts(other).forEach(([c,d])=>{
    if(a.y===b.y&&c.y===d.y&&a.y===c.y)total+=Math.max(0,Math.min(Math.max(a.x,b.x),Math.max(c.x,d.x))-Math.max(Math.min(a.x,b.x),Math.min(c.x,d.x)));
    if(a.x===b.x&&c.x===d.x&&a.x===c.x)total+=Math.max(0,Math.min(Math.max(a.y,b.y),Math.max(c.y,d.y))-Math.max(Math.min(a.y,b.y),Math.min(c.y,d.y)));
  }))));
  return total;
}
test("collective routing separates the parallel corridors of 48-port equipment",()=>{
  const a={id:"a",x:0,y:0,width:650,height:130}, b={id:"b",x:850,y:0,width:650,height:130};
  const requests=Array.from({length:6},(_,i)=>request(String(i),a,b,{x:40+i*27,y:20},{x:900+i*27,y:20}));
  const planned=planCableRoutes(requests,[a,b]);
  assert.equal(planned.size,6);
  const corridors=[...planned.values()].map(route=>parts(route.points).filter(([a,b])=>a.y===b.y).sort((a,b)=>Math.abs(b[0].x-b[1].x)-Math.abs(a[0].x-a[1].x))[0][0].y);
  assert.ok(new Set(corridors).size>=5);
  assert.deepEqual(planned,planCableRoutes([...requests].reverse(),[a,b]));
});

test("collective routing reduces crossings on a dense intersite plan and preserves every endpoint",()=>{
  const boxes=Array.from({length:100},(_,i)=>({id:String(i),siteId:String(Math.floor(i/20)),
    x:(i%10)*280,y:Math.floor(i/10)*190,width:170,height:84}));
  const requests=Array.from({length:400},(_,i)=>{
    const a=boxes[i%100],b=boxes[(i%100+11+Math.floor(i/100)*13)%100];
    return request(String(i),a,b,{x:a.x+35+Math.floor(i/100)*22,y:a.y+12},{x:b.x+35+Math.floor(i/100)*22,y:b.y+12});
  });
  const baseline=requests.map(r=>routePortCable(r.start,r.end,r.a,r.b,r.sourceSide,r.targetSide,r.offset,boxes)!).filter(Boolean);
  const begin=performance.now();
  const result=planCableRoutes(requests,boxes);
  console.log("400-route planning time:",Math.round(performance.now()-begin),"ms");
  assert.equal(result.size,400);
  const planned=[...result.values()].map(r=>r.points);
  const before=crossings(baseline), after=crossings(planned);
  console.log("Crossings before:",before,"after:",after);
  assert.ok(after<before*0.9, "collective planning must improve crossing count by at least 10%");
  assert.ok(after <= 10554, "dense reference must preserve the 0.8.38 crossing count");
  const overlapBefore=overlappingLength(baseline),overlapAfter=overlappingLength(planned);
  console.log("Shared line length before:",overlapBefore,"after:",overlapAfter);
  assert.ok(overlapAfter<overlapBefore,"collective planning must reduce superimposed cable segments");
  assert.ok(overlapAfter <= 1025778, "dense reference must preserve the 0.8.38 overlap bound");
  assert.ok([...result.values()].some(route=>route.gaps.length>0), "unavoidable crossings need visible gaps");
  for (const r of requests) {
    const route=result.get(r.id)!;
    assert.deepEqual(route.points[0],r.start);
    assert.deepEqual(route.points.at(-1),r.end);
    for(const [p,q] of parts(route.points)) {
      assert.ok(p.x===q.x||p.y===q.y);
      for(const o of boxes.filter(o=>o.id!==r.source&&o.id!==r.target)) {
        const hit=p.x===q.x ? p.x>o.x&&p.x<o.x+o.width&&Math.max(p.y,q.y)>o.y&&Math.min(p.y,q.y)<o.y+o.height :
          p.y>o.y&&p.y<o.y+o.height&&Math.max(p.x,q.x)>o.x&&Math.min(p.x,q.x)<o.x+o.width;
        assert.equal(hit,false);
      }
    }
  }
});

test("moving an intermediate chassis recomputes routes and avoids the new obstacle",()=>{
  const a={id:"a",x:0,y:0,width:150,height:90}, b={id:"b",x:600,y:0,width:150,height:90};
  const obstacle={id:"c",x:260,y:100,width:160,height:80};
  const link=request("wire",a,b,{x:40,y:8},{x:640,y:8});
  const first=planCableRoutes([link],[a,b,obstacle]).get(link.id)!;
  const moved={...obstacle,y:-65};
  const second=planCableRoutes([link],[a,b,moved]).get(link.id)!;
  assert.notDeepEqual(first.points,second.points);
  for(const [p,q] of parts(second.points)) {
    const hit=p.x===q.x ? p.x>moved.x&&p.x<moved.x+moved.width&&Math.max(p.y,q.y)>moved.y&&Math.min(p.y,q.y)<moved.y+moved.height :
      p.y>moved.y&&p.y<moved.y+moved.height&&Math.max(p.x,q.x)>moved.x&&Math.min(p.x,q.x)<moved.x+moved.width;
    assert.equal(hit,false);
  }
});

test("inter-site routing ignores distant sites and retains locked routes", () => {
  const a={id:"a",siteId:"north",x:0,y:0,width:190,height:100};
  const b={id:"b",siteId:"south",x:600,y:300,width:190,height:100};
  const blocker={id:"blocker",siteId:"middle",x:300,y:100,width:190,height:100};
  const far=Array.from({length:80},(_,i)=>({
    id:`far-${i}`,siteId:`remote-${i}`,x:10000+i*300,y:10000,width:190,height:100,
  }));
  const automatic=request("auto",a,b,{x:50,y:-10},{x:650,y:290});
  const manual={...request("manual",a,b,{x:100,y:-10},{x:700,y:290}),manual:[{x:250,y:-80}]};
  const expected=planCableRoutes([automatic,manual],[a,b,blocker]);
  assert.deepEqual(planCableRoutes([manual,automatic],[...far,blocker,b,a]),expected);
  assert.deepEqual(expected.get("manual")?.points,
    manualPortCable(manual.start,manual.end,a,b,"top","top",manual.manual,[blocker]));
});
