import { test } from "node:test";
import assert from "node:assert/strict";
import { roundedPortCable, routePortCable } from "../src/network/portCableRoute.ts";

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
