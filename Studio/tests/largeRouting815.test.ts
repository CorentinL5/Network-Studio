import { test } from "node:test";
import assert from "node:assert/strict";
import { planCableRoutes, type CableRouteRequest, type CableObstacle } from "../src/network/cableRoutePlanner.ts";

test("large multisite plans keep all 1,500 cables anchored and orthogonal", () => {
  const nodes:CableObstacle[]=Array.from({length:500},(_,i)=>({
    id:String(i),siteId:String(Math.floor(i/100)),x:(i%25)*240,y:Math.floor(i/25)*180,width:150,height:90,
  }));
  const requests:CableRouteRequest[]=[];
  for(let i=0;i<nodes.length;i++)for(const step of [1,25,26]) {
    const a=nodes[i],b=nodes[(i+step)%nodes.length];
    requests.push({
      id:i+"-"+step,source:a.id,target:b.id,a,b,start:{x:a.x+45,y:a.y+90},end:{x:b.x+65,y:b.y+90},
      sourceSide:"bottom",targetSide:"bottom",offset:28,branches:[],logical:false,priority:1,
    });
  }
  const routes=planCableRoutes(requests,nodes);
  assert.equal(routes.size,requests.length);
  for(const request of requests) {
    const route=routes.get(request.id)!;
    assert.deepEqual(route.points[0],request.start);
    assert.deepEqual(route.points.at(-1),request.end);
    assert.ok(route.points.slice(1).every((point,i)=>point.x===route.points[i].x||point.y===route.points[i].y));
    assert.ok(route.gaps.every(point=>Number.isFinite(point.x)&&Number.isFinite(point.y)));
  }
});
