import { test } from "node:test";
import assert from "node:assert/strict";
import { compatibleMedia, portMediaPresentation } from "../src/network/connectionMedia.ts";
import { emptyPhysical } from "../src/network/physical.ts";
import type { Topology } from "../src/network/projects.ts";

test("declared supports constrain connections and link media render on both endpoints", () => {
  const topology: Topology = { nodes: [], edges: [{ id: "e", source: "a", sourceHandle: "p", target: "b", targetHandle: "q" }], physical: emptyPhysical() };
  topology.physical!.ports = [{ nodeId: "a", port: "p", media: ["fiber", "dac"] }, { nodeId: "b", port: "q", media: ["fiber"] }];
  assert.deepEqual(compatibleMedia(topology, "a", "p", "b", "q"), ["fiber"]);
  assert.equal(portMediaPresentation(topology).get("a"), undefined);
  topology.physical!.cables = [{ edgeId: "e", medium: "fiber" }];
  assert.equal(portMediaPresentation(topology).get("a")?.get("p"), "fiber");
  assert.equal(portMediaPresentation(topology).get("b")?.get("q"), "fiber");
  topology.physical!.ports[1].media = ["wireless"];
  assert.deepEqual(compatibleMedia(topology, "a", "p", "b", "q"), []);
});
