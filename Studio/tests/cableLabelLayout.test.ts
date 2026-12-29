import { test } from "node:test";
import assert from "node:assert/strict";
import { createCanvasCableLabelLayout, placeCableLabels, placeCanvasCableLabels, splitCableBus, type CableLabelEntry, type CableSegment } from "../src/network/cableLabelLayout.ts";

function entry(id: string, text: string, y: number, priority = 1): CableLabelEntry {
  const path: CableSegment[] = [[{x:0,y},{x:240,y}]];
  return { id,text,priority,fontSize:12,color:"#7891ad",members:[id],preferred:{x:120,y},segments:path,route:path };
}
test("adjacent parallel cable labels never overlap each other or foreign strokes", () => {
  const items = [entry("single","VLAN 1",0),entry("bundle","×6 · VLAN 1",5,3),entry("another","VLAN 20",12)];
  const placed = placeCableLabels(items, []);
  assert.ok(placed.some(item=>item.id==="bundle"));
  assert.equal(placed.length,3);
  for (const [i,a] of placed.entries()) for (const b of placed.slice(i+1)) {
    assert.ok(a.x+a.width/2<=b.x-b.width/2 || b.x+b.width/2<=a.x-a.width/2 || a.y+a.height/2<=b.y-b.height/2 || b.y+b.height/2<=a.y-a.height/2);
  }
  for (const label of placed) for (const item of items.filter(item=>item.id!==label.id)) {
    const y = item.segments[0][0].y;
    assert.ok(label.y-label.height/2>y || label.y+label.height/2<y || label.x+label.width/2<0 || label.x-label.width/2>240);
  }
});
test("blocked positions are omitted, prioritized bundle labels remain clickable", () => {
  const placed = placeCableLabels([entry("one","VLAN 1",0),entry("two","×8 · VLAN 1",0,3)], [{x:-500,y:-500,width:1000,height:1000}]);
  assert.equal(placed.length,0);
  const recovered = placeCableLabels([entry("one","VLAN 1",0), entry("two","×8 · VLAN 1",0,3)], []);
  assert.equal(recovered[0].id,"two");
  assert.deepEqual(recovered[0].members,["two"]);
});

test("canvas labels retain their anchor when zoom or selection changes their presentation",()=>{
  const entries=[{...entry("single","VLAN 1",0),printText:"VLAN 1"},{...entry("bundle","×6 · VLAN 20",7),members:["a","b"],printText:"×6 · VLAN 20"}];
  const before=placeCanvasCableLabels(entries,[]).find(label=>label.id==="bundle")!;
  const after=placeCanvasCableLabels([{...entries[0],text:""},{...entries[1],text:"×6",fontSize:26,priority:4}],[]).find(label=>label.id==="bundle")!;
  assert.deepEqual({x:after.x,y:after.y,anchor:after.anchor},{x:before.x,y:before.y,anchor:before.anchor});
  for (const y of [0,7]) assert.ok(after.y-after.height/2>y || after.y+after.height/2<y);
});

test("a bundle badge stays clear of its own trunk", () => {
  const [label] = placeCableLabels([entry("bundle", "×6 · VLAN 1", 0, 3)], []);
  assert.ok(label);
  assert.ok(label.y - label.height / 2 > 0 || label.y + label.height / 2 < 0);
  assert.deepEqual(label.anchor, { x: 120, y: 0 });
});

test("only the selected socket-to-trunk section of a reversed bus is highlighted", () => {
  const bus:CableSegment=[{x:332,y:228},{x:278,y:228}];
  const split=splitCableBus(bus,{x:332,y:208},{x:291.5,y:228});
  assert.deepEqual(split.selected,[[{x:291.5,y:228},{x:332,y:228}]]);
  assert.deepEqual(split.remaining,[[{x:278,y:228},{x:291.5,y:228}]]);
  assert.deepEqual(splitCableBus(bus,{x:278,y:208},{x:278,y:228}).selected,[]);
});

test("cached canvas anchors follow geometry changes and ignore presentation changes", () => {
  const layout = createCanvasCableLabelLayout();
  const obstacles = [];
  const initial = [{ ...entry("a", "VLAN 1", 0), printText: "VLAN 1" }, { ...entry("b", "VLAN 20", 80), printText: "VLAN 20" }];
  const first = layout(initial, obstacles);
  const updated = [{ ...initial[1], text: "", priority: 1 }, { ...initial[0], fontSize: 20, color: "#abc", priority: 4 }];
  const second = layout(updated, obstacles);
  assert.deepEqual(second, placeCanvasCableLabels(updated, obstacles));
  assert.equal(second[0].x, first.find(label => label.id === "a")!.x);
  assert.equal(second[0].y, first.find(label => label.id === "a")!.y);
  const moved = [{ ...entry("a", "VLAN 1", 400), printText: "VLAN 1" }, initial[1]];
  assert.deepEqual(layout(moved, obstacles), placeCanvasCableLabels(moved, obstacles));
  const blocked = [{ x: -1000, y: -1000, width: 2000, height: 2000 }];
  assert.deepEqual(layout(moved, blocked), []);
});
