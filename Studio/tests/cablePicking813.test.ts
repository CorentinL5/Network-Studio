import { test } from "node:test";
import assert from "node:assert/strict";
import { pickCableAtPoint, type CableLabelEntry, type CablePickSegment } from "../src/network/cableLabelLayout.ts";

function cable(id:string,members:string[],pickSegments:CablePickSegment[],extra:Partial<CableLabelEntry>={}):CableLabelEntry {
  return {id,members,pickSegments,text:"",priority:1,fontSize:12,color:"#789",preferred:{x:0,y:0},segments:[],route:[],...extra};
}

test("selection chooses the closest visible cable independently of SVG order",()=>{
  const a=cable("a",["a"],[{segment:[{x:0,y:10},{x:200,y:10}],trunk:true}]);
  const b=cable("b",["b"],[{segment:[{x:0,y:16},{x:200,y:16}],trunk:true}]);
  assert.deepEqual(pickCableAtPoint([b,a],{x:100,y:11},1),{members:["a"]});
  assert.deepEqual(pickCableAtPoint([a,b],{x:100,y:15},1),{members:["b"]});
  assert.equal(pickCableAtPoint([a,b],{x:100,y:80},1),undefined);
});

test("bundle branch selects its cable, bus and zoomed-out views select the bundle",()=>{
  const bundle=cable("bundle",["a","b"],[
    {segment:[{x:10,y:0},{x:10,y:40}],members:["a"]},
    {segment:[{x:30,y:0},{x:30,y:40}],members:["b"]},
    {segment:[{x:10,y:40},{x:30,y:40}]},
    {segment:[{x:20,y:40},{x:20,y:100}],trunk:true},
  ]);
  assert.deepEqual(pickCableAtPoint([bundle],{x:10,y:20},1),{members:["a"]});
  assert.deepEqual(pickCableAtPoint([bundle],{x:30,y:20},1),{members:["b"]});
  assert.deepEqual(pickCableAtPoint([bundle],{x:10,y:20},.4),{members:["a","b"]});
  assert.deepEqual(pickCableAtPoint([bundle],{x:20,y:75},1),{members:["a","b"]});
});

test("overlapping paths expose both candidates and a crossing gap selects the continuous path",()=>{
  const a=cable("a",["a"],[{segment:[{x:0,y:10},{x:200,y:10}],trunk:true}]);
  const b=cable("b",["b"],[{segment:[{x:20,y:10},{x:180,y:10}],trunk:true}]);
  assert.deepEqual(pickCableAtPoint([a,b],{x:100,y:10},1),{members:["a","b"]});
  const crossed=cable("c",["c"],[{segment:[{x:100,y:0},{x:100,y:100}],trunk:true}],{gaps:[{x:100,y:10}]});
  assert.deepEqual(pickCableAtPoint([crossed,a],{x:100,y:10},1),{members:["a"]});
});

test("logical paths can be selected without a physical interface",()=>{
  const vpn=cable("logical-vpn",[],[{segment:[{x:0,y:20},{x:200,y:20}],trunk:true}],{logical:true});
  assert.deepEqual(pickCableAtPoint([vpn],{x:100,y:20},1),{members:[],logicalId:"logical-vpn"});
});

test("a gap on a bundle branch cannot capture a click",()=>{
  const bundle=cable("bundle",["a","b"],[{segment:[{x:100,y:0},{x:100,y:100}],members:["a"]}],{gaps:[{x:100,y:50}]});
  assert.equal(pickCableAtPoint([bundle],{x:100,y:50},1),undefined);
  assert.deepEqual(pickCableAtPoint([bundle],{x:100,y:30},1),{members:["a"]});
});
