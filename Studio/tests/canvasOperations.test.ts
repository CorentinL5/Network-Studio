import { test } from "node:test";
import assert from "node:assert/strict";
import { canConnectPorts, alignCanvasSelection, distributeCanvasSelection, duplicateCanvasSelection, removeCanvasSelection, snapCanvasPosition, placeNewCanvasNode } from "../src/network/canvasOperations.ts";
import { deviceFaceLayout } from "../src/network/portFaceLayout.ts";
import { emptyPhysical } from "../src/network/physical.ts";
import { readTopology, type Topology } from "../src/network/projects.ts";
import { diagnose } from "../src/network/simulation.ts";
import { proposeAutoTrunk } from "../src/network/autoTrunk.ts";
import { vendors } from "../src/vendors/index.ts";

function fixture(): Topology {
  const nodes = [0, 1, 2, 3].map((n) => ({
    id: "n" + n, type: "device" as const, position: { x: n * 100, y: n * 30 },
    data: vendors.cisco.createDevice("switch", "SW" + n),
  }));
  const edges = [0, 1, 2].map(n => ({
    id: "e" + n, source: "n" + n, target: "n" + (n + 1),
    sourceHandle: nodes[n].data.ports[0].name, targetHandle: nodes[n + 1].data.ports[1].name,
  }));
  return {
    nodes, edges, siteLinks: [{ id: "logical", source: "n0", target: "n1", transport: "vpn" }],
    physical: {
      ...emptyPhysical(),
      racks: [{ id: "rack", name: "R", sizeU: 24 }],
      placements: [{ nodeId: "n0", rackId: "rack", bottomU: 1, heightU: 1 }],
      ports: [{ nodeId: "n0", port: nodes[0].data.ports[0].name, media: ["copper"] }],
      cables: [{ edgeId: "e0", medium: "copper" }, { edgeId: "e1", medium: "fiber" }],
      power: [{ nodeId: "n0", watts: 30 }],
    },
  };
}

test("duplicate copies internal physical links and metadata without rack placement or logical links", () => {
  const original = fixture();
  const snapshot = structuredClone(original);
  original.nodes[3].data.hostname = "sw0-copy";
  let n = 0;
  const { topology, nodeIds } = duplicateCanvasSelection(original, ["n0", "n1"], () => "new" + n++);
  assert.deepEqual(nodeIds, ["new0", "new1"]);
  assert.equal(topology.nodes[4].data.hostname, "SW0-copy-2");
  assert.deepEqual(topology.nodes[4].position, { x: 40, y: 40 });
  assert.equal(topology.edges.length, 4);
  assert.equal(topology.edges[3].source, "new0");
  assert.equal(topology.edges[3].target, "new1");
  assert.equal(topology.physical?.placements.length, 1);
  assert.equal(topology.physical?.ports[1].nodeId, "new0");
  assert.equal(topology.physical?.power[1].nodeId, "new0");
  assert.equal(topology.physical?.cables[2].edgeId, "new2");
  assert.equal(topology.siteLinks?.length, 1);
  assert.deepEqual(original.nodes[0], snapshot.nodes[0]);
  topology.nodes[4].data.ports[0].enabled = true;
  assert.equal(original.nodes[0].data.ports[0].enabled, false);
});

test("remove prunes links and physical references while keeping other assets", () => {
  const original = fixture();
  const result = removeCanvasSelection(original, ["n0", "n1"]);
  assert.deepEqual(result.nodes.map(n => n.id), ["n2", "n3"]);
  assert.deepEqual(result.edges.map(e => e.id), ["e2"]);
  assert.equal(result.siteLinks?.length, 0);
  assert.equal(result.physical?.ports.length, 0);
  assert.equal(result.physical?.cables.length, 0);
  assert.equal(result.physical?.power.length, 0);
  assert.equal(result.physical?.placements.length, 0);
  assert.equal(result.physical?.racks.length, 1);
  assert.equal(original.nodes.length, 4);
});

test("alignment, distribution and snapping preserve other coordinates and input", () => {
  const original = fixture();
  const aligned = alignCanvasSelection(original, ["n1", "n3"], "left");
  assert.equal(aligned.nodes[3].position.x, 100);
  assert.equal(aligned.nodes[3].position.y, 90);
  assert.equal(original.nodes[3].position.x, 300);
  const fixtureWithSizes={...original,nodes:original.nodes.map((node,index)=>({...node,measured:{width:[100,140,100,80][index],height:[40,50,40,30][index]}}))};
  const distributed = distributeCanvasSelection(fixtureWithSizes, ["n0", "n1", "n3"], "horizontal");
  assert.equal(distributed.nodes[1].position.x-100,distributed.nodes[3].position.x-distributed.nodes[1].position.x-140);
  assert.ok(distributed.nodes[1].position.x>=116);
  assert.equal(distributed.nodes[2].position.x, 200);
  assert.equal(alignCanvasSelection(original, ["n1", "n3"], "top").nodes[3].position.y, 30);
  const vertical=distributeCanvasSelection(fixtureWithSizes, ["n0", "n1", "n3"], "vertical");
  assert.equal(vertical.nodes[1].position.y-40,vertical.nodes[3].position.y-vertical.nodes[1].position.y-50);
  assert.deepEqual(snapCanvasPosition({ x: 31, y: -11 }), { x: 40, y: -20 });
  assert.throws(() => snapCanvasPosition({ x: 1, y: 2 }, 0));
  assert.throws(() => duplicateCanvasSelection(original, ["n0"], () => "n0"));
});


test("connections require two existing free ports and cannot reuse a socket", () => {
  const topology = fixture();
  const sourceHandle = topology.nodes[0].data.ports[2].name;
  const targetHandle = topology.nodes[3].data.ports[2].name;
  const connection = { source: "n0", target: "n3", sourceHandle, targetHandle };
  assert.equal(canConnectPorts(topology, connection), true);
  assert.equal(canConnectPorts(topology, { ...connection, source: "missing" }), false);
  assert.equal(canConnectPorts(topology, { ...connection, sourceHandle: "missing" }), false);
  assert.equal(canConnectPorts(topology, { ...connection, sourceHandle: topology.edges[0].sourceHandle }), false);
  assert.equal(canConnectPorts(topology, { ...connection, target: "n0" }), false);
});

test("two distinct free ports on the same switch form a persistent local patch", () => {
  const node=fixture().nodes[0];
  node.data.vlans=[{id:10,name:"USERS"}];
  node.data.ports[0].vlan=1;
  node.data.ports[1].vlan=10;
  node.data.ports[0].enabled=true;node.data.ports[1].enabled=true;
  const topology:Topology={nodes:[node],edges:[]};
  const local={source:node.id,target:node.id,sourceHandle:node.data.ports[0].name,targetHandle:node.data.ports[1].name};
  assert.equal(canConnectPorts(topology,local),true);
  assert.equal(canConnectPorts(topology,{...local,targetHandle:local.sourceHandle}),false);
  assert.equal(proposeAutoTrunk(topology,local),undefined);
  const patched={...topology,edges:[{...local,id:"patch"}]};
  assert.deepEqual(readTopology(patched).edges,patched.edges);
  assert.ok(diagnose(patched).some(issue=>issue.severity==="warning"&&issue.message.includes("raccordement local")));
  assert.ok(!diagnose(patched).some(issue=>issue.severity==="error"));
  const router={...node,data:vendors.cisco.createDevice("router","R1")};
  assert.equal(canConnectPorts({nodes:[router],edges:[]},{...local,sourceHandle:router.data.ports[0].name,targetHandle:router.data.ports[1].name}),false);
});

test("automatic trunk proposes common VLANs on two default access ports only",()=>{
  const [a,b]=fixture().nodes;
  a.data.vlans=[{id:10,name:"USERS"},{id:20,name:"GUEST"}]; b.data.vlans=[{id:10,name:"USERS"}];
  const topology:Topology={nodes:[a,b],edges:[]};
  const connection={source:a.id,target:b.id,sourceHandle:a.data.ports[0].name,targetHandle:b.data.ports[0].name};
  const result=proposeAutoTrunk(topology,connection);
  assert.ok(result);
  assert.deepEqual(result.vlans,[1,10]); assert.deepEqual(result.omitted,[20]);
  assert.equal(result.sourcePorts[0].mode,"trunk");assert.equal(result.sourcePorts[0].allowedVlans,"1,10");
  assert.equal(result.targetPorts[0].mode,"trunk");
  assert.equal(a.data.ports[0].mode,"access");
  a.data.ports[0].vlan=10;
  assert.equal(proposeAutoTrunk(topology,connection),undefined);
});


test("catalog placement avoids existing measured equipment and preserves the grid", () => {
  const original = fixture();
  const existing = { ...original.nodes[0], position: { x: 0, y: 0 }, measured: { width: 250, height: 220 } };
  const newNode = original.nodes[1];
  const placed = placeNewCanvasNode([existing], newNode, { x: 125, y: 110 });
  assert.equal(placed.x % 20, 0);
  assert.equal(placed.y % 20, 0);
  assert.ok(placed.x >= 266 || placed.x <= -216 || placed.y >= 236 || placed.y <= -184);
  const face = deviceFaceLayout(newNode.data);
  const free = placeNewCanvasNode([], newNode, { x: (face.width + 10) / 2, y: face.height / 2 });
  assert.deepEqual(free, { x: 0, y: 0 });
});
