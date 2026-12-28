import { test } from "node:test";
import assert from "node:assert/strict";
import { roundedPortCable, routePortCable, cableCorridorCandidates } from "../src/network/portCableRoute.ts";

test("distinct sockets on one chassis route outside all four side combinations",()=>{
  const chassis={x:100,y:100,width:240,height:100};
  for(const sourceSide of ["top","bottom"] as const)for(const targetSide of ["top","bottom"] as const) {
    const source={x:150,y:sourceSide==="top"?108:192};
    const target={x:290,y:targetSide==="top"?108:192};
    const route=routePortCable(source,target,chassis,chassis,sourceSide,targetSide,18,[chassis]);
    assert.ok(route);
    assert.deepEqual(route[0],source);
    assert.deepEqual(route.at(-1),target);
    assert.ok(cableCorridorCandidates(source,target,chassis,chassis,sourceSide,targetSide,18,[chassis]).length);
    for(let i=1;i<route.length;i++) {
      const a=route[i-1],b=route[i];
      assert.ok(a.x===b.x||a.y===b.y);
      if(i===1||i===route.length-1)continue;
      const inside=a.x===b.x?a.x>100&&a.x<340&&Math.max(a.y,b.y)>100&&Math.min(a.y,b.y)<200:
        a.y>100&&a.y<200&&Math.max(a.x,b.x)>100&&Math.min(a.x,b.x)<340;
      assert.equal(inside,false);
    }
  }
  assert.equal(routePortCable({x:150,y:192},{x:150,y:192},chassis,chassis,"bottom","bottom"),undefined);
});

test("opposing socket rows route through the gap outside a wide switch", () => {
  const a = { x: 0, y: 0, width: 610, height: 110 };
  const b = { x: 690, y: 0, width: 190, height: 130 };
  const source = { x: 82, y: 20 }, target = { x: 780, y: 120 };
  const points = routePortCable(source, target, a, b, "top", "bottom")!;
  assert.deepEqual(points[0], source);
  assert.deepEqual(points.at(-1), target);
  assert.ok(points[2].x >= a.x + a.width && points[2].x <= b.x);
  assert.ok(points[1].y < a.y && points[4].y > b.y + b.height);
  const route = roundedPortCable(points);
  assert.ok(route.path.startsWith("M 82 20"));
  assert.ok(route.path.endsWith("L 780 120"));
  assert.ok(route.path.includes(" Q "));
});
test("stacked equipment routes facing sockets through the gap and same-facing sockets around the side", () => {
  const a = { x: 0, y: 0, width: 300, height: 100 }, b = { x: 10, y: 200, width: 300, height: 100 };
  const source = { x: 100, y: 90 }, target = { x: 150, y: 220 };
  const facing = routePortCable(source, target, a, b, "bottom", "top")!;
  assert.equal(facing[1].y, 150);
  const same = routePortCable({ x: 100, y: 20 }, target, a, b, "top", "top")!;
  assert.ok(same[2].x < a.x || same[2].x > b.x + b.width);
  assert.equal(routePortCable(source, target, a, a, "bottom", "top"), undefined);
});

test("cables detour around unrelated chassis without entering either endpoint", () => {
  const a = { x: 0, y: 0, width: 160, height: 80 };
  const b = { x: 480, y: 0, width: 160, height: 80 };
  const obstacle = { x: 240, y: -70, width: 140, height: 180 };
  const points = routePortCable({ x: 80, y: 10 }, { x: 560, y: 10 }, a, b, "top", "top", 28, [a, b, obstacle]);
  assert.ok(points);
  assert.deepEqual(points, routePortCable({ x: 80, y: 10 }, { x: 560, y: 10 }, a, b, "top", "top", 28, [a, b, obstacle]));
  for (let i = 1; i < points.length; i++) {
    const p = points[i - 1], q = points[i];
    assert.ok(p.x === q.x || p.y === q.y);
    const hit = p.x === q.x
      ? p.x > obstacle.x && p.x < obstacle.x + obstacle.width && Math.max(p.y, q.y) > obstacle.y && Math.min(p.y, q.y) < obstacle.y + obstacle.height
      : p.y > obstacle.y && p.y < obstacle.y + obstacle.height && Math.max(p.x, q.x) > obstacle.x && Math.min(p.x, q.x) < obstacle.x + obstacle.width;
    assert.equal(hit, false);
  }
});

test("many multisite routes remain deterministic and bounded", () => {
  const boxes = Array.from({ length: 120 }, (_, i) => ({
    x: (i % 12) * 260, y: Math.floor(i / 12) * 180, width: 160, height: 70
  }));
  let routed = 0;
  for (let i = 0; i < 360; i++) {
    const a = boxes[i % boxes.length], b = boxes[(i * 7 + 13) % boxes.length];
    if (a === b) continue;
    const route = routePortCable({ x: a.x + 40, y: a.y + 10 }, { x: b.x + 40, y: b.y + 10 }, a, b, "top", "top", 28, boxes);
    if (route) routed++;
  }
  assert.equal(routed, 360);
});
