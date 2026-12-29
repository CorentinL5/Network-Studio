import { vendors } from "../../src/vendors/index.ts";
import type { Project } from "../../src/network/projects.ts";

/** Reproducible, synthetic project for editor and persistence stress tests. */
export function multisite32(siteCount = 13, devicesPerSite = 40): Project {
  const sites = Array.from({ length: siteCount }, (_, i) => ({
    id: `site-${i}`, name: `Agency ${i + 1}`, network: `10.${i}.0.0`, prefix: 16,
  }));
  const nodes: Project["topology"]["nodes"] = [];
  const edges: Project["topology"]["edges"] = [];
  const siteLinks: NonNullable<Project["topology"]["siteLinks"]> = [];
  for (let site = 0; site < sites.length; site++) {
    for (let n = 0; n < devicesPerSite; n++) {
      const id = `s${site}-${n}`;
      const device = vendors.cisco.createDevice(n === 0 ? "router" : "switch", id);
      device.siteId = sites[site].id;
      device.vlans = [{ id: 10, name: "Users" }, { id: 70, name: "Management" }];
      nodes.push({ id, type: "device", position: { x: site * 10000 + (n % 8) * 400, y: Math.floor(n / 8) * 240 }, data: device });
      if (n > 0) {
        const previous = nodes[nodes.length - 2];
        edges.push({ id: `c-${site}-${n}`, source: previous.id, target: id,
          sourceHandle: previous.data.ports[1].name, targetHandle: device.ports[0].name });
      }
    }
    if (site > 0) siteLinks.push({ id: `wan-${site}`, source: "s0-0", target: `s${site}-0`, transport: "vpn" });
  }
  return { id: "stress-832", name: `Multisite stress ${siteCount * devicesPerSite}`, topology: { sites, nodes, edges, siteLinks } };
}
