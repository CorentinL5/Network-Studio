import { test } from "node:test";
import assert from "node:assert/strict";
import { cableCrossing, visualCableCrossing, planCableRoutes, markCableCrossings, sameCableRequest, type PlannedCable, type CableObstacle, type CableRouteRequest } from "../src/network/cableRoutePlanner.ts";
import { CABLE_GAP_RADIUS, splitCableSegments } from "../src/network/cableLabelLayout.ts";
import { cableLaneCandidates, manualPortCable, routePortCable, type Point } from "../src/network/portCableRoute.ts";

function request(id:string,a:CableObstacle,b:CableObstacle,start:Point,end:Point):CableRouteRequest {
  return {id,source:a.id,target:b.id,a,b,start,end,sourceSide:"top",targetSide:"top",offset:18,branches:[],logical:false,priority:1};
}
const parts=(points:Point[])=>points.slice(1).map((p,i)=>[points[i],p] as [Point,Point]);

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

test("unrelated cables at a bend receive a visible gap, including branch ends",()=>{
  const horizontal:[Point,Point]=[{x:0,y:20},{x:40,y:20}];
  const vertical:[Point,Point]=[{x:40,y:0},{x:40,y:20}];
  assert.equal(cableCrossing(horizontal,vertical),undefined);
  assert.deepEqual(visualCableCrossing(horizontal,vertical),{x:40,y:20});
  const clipped=splitCableSegments([horizontal,vertical],[{x:40,y:20}]);
  assert.deepEqual(clipped,[
    [{x:0,y:20},{x:40-CABLE_GAP_RADIUS,y:20}],
    [{x:40,y:0},{x:40,y:20-CABLE_GAP_RADIUS}],
  ]);
  assert.equal(visualCableCrossing(horizontal,[{x:60,y:0},{x:60,y:20}]),undefined);
  assert.deepEqual(splitCableSegments([horizontal],[{x:20,y:20},{x:22,y:20}]),[
    [{x:0,y:20},{x:20-CABLE_GAP_RADIUS,y:20}],
    [{x:22+CABLE_GAP_RADIUS,y:20},{x:40,y:20}],
  ]);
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
  const overlapBefore=overlappingLength(baseline),overlapAfter=overlappingLength(planned);
  console.log("Shared line length before:",overlapBefore,"after:",overlapAfter);
  assert.ok(overlapAfter<overlapBefore,"collective planning must reduce superimposed cable segments");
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
