import { test } from "node:test";
import assert from "node:assert/strict";
import { buildDiagram, diagramSvg } from "../src/network/diagrams.ts";
import { exportProject, importProject } from "../src/network/projects.ts";
import { multisite32 } from "./fixtures/multisite32.ts";

test("520 devices across 13 sites retain scoped diagrams and WAN links after export", () => {
  const project = importProject(exportProject(multisite32()));
  assert.equal(project.topology.nodes.length, 520);
  assert.equal(project.topology.edges.length, 507);
  const overview = buildDiagram(project, "multisite");
  assert.equal(overview.nodes.length, 13);
  assert.equal(overview.links.length, 12);
  assert.ok(overview.nodes.every(node => node.deviceCount === 40));
  assert.ok(overview.networks?.every(network => network.siteId.startsWith("site-")));
  const local = buildDiagram(project, "routing", "site-1");
  assert.equal(local.nodes.filter(node => !node.boundary).length, 40);
  assert.equal(local.nodes.filter(node => node.boundary).length, 1);
  assert.ok(local.nodes.filter(node => !node.boundary).every(node => node.siteId === "site-1"));
  assert.ok(local.links.some(link => link.logical && link.transport === "vpn"));
  assert.match(diagramSvg(overview), /Agency 13/);
});

test("1,000 devices across 25 sites retain site ownership and cross-site counts", () => {
  const project = importProject(exportProject(multisite32(25, 40)));
  assert.equal(project.topology.nodes.length, 1000);
  assert.equal(project.topology.edges.length, 975);
  const overview = buildDiagram(project, "multisite");
  assert.equal(overview.nodes.length, 25);
  assert.equal(overview.links.length, 24);
  assert.ok(overview.nodes.every(node => node.deviceCount === 40));
  const local = buildDiagram(project, "routing", "site-24");
  assert.equal(local.nodes.filter(node => !node.boundary).length, 40);
  assert.equal(local.nodes.filter(node => node.boundary).length, 1);
});
