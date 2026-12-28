import test from "node:test";
import assert from "node:assert/strict";
import { vendors } from "../src/vendors/index.ts";

for (const os of ["windows2022", "windows2025", "linux"]) {
  test(`${os}: DHCP must not lease the server's own address`, () => {
    const device = vendors.servers.createDevice("server", "SRV1", os);
    Object.assign(device.ports[0], { enabled: true, address: "10.20.0.15", prefix: 24 });
    device.services!.dhcp = true;
    device.dhcpPools = [{ name: "Clients", address: "10.20.0.0", prefix: 24,
      first: "10.20.0.10", last: "10.20.0.100", gateway: "10.20.0.1" }];
    assert.throws(() => vendors.servers.generate(device), /adresse du serveur.*dans la plage DHCP/);
    device.ports[0].address = "10.20.0.2";
    const output = vendors.servers.generate(device).text;
    if (os.startsWith("windows")) assert.match(output, /Add-DhcpServerv4Scope[^\n]+-State InActive/);
    else assert.match(output, /range 10\.20\.0\.10 10\.20\.0\.100;/);
  });
}


test("FortiGate rejects a DHCP range containing its declared DNS server", () => {
  const device = vendors.fortinet.createDevice("firewall", "FW1");
  Object.assign(device.ports[0], {enabled:true,address:"10.20.0.1",prefix:24,zone:"lan"});
  device.dhcpPools = [{name:"LAN",address:"10.20.0.0",prefix:24,gateway:"10.20.0.1",first:"10.20.0.10",last:"10.20.0.100",dns:"10.20.0.20"}];
  assert.throws(()=>vendors.fortinet.generate(device),/adresse DNS.*dans la plage DHCP/);
  device.dhcpPools[0].dns = "10.20.0.2";
  assert.match(vendors.fortinet.generate(device).text,/set dns-server1 10\.20\.0\.2/);
});
