import { ipv4ToNumber, numberToIpv4 } from "./model.ts";
import { siteFor } from "./audit.ts";
import type { Topology } from "./projects.ts";

export function agencyProbeTargets(topology: Topology, site: string) {
  return topology.nodes.filter(node => siteFor(topology, node.data).id === site).flatMap(node => {
    const addresses = [...new Set([node.data.management?.address, ...node.data.ports.filter(port => port.enabled).flatMap(port => [port.address, ...(port.subinterfaces ?? []).filter(sub => sub.enabled).map(sub => sub.address)])])].filter((address): address is string => {
      if (!address) return false;
      try { const number = ipv4ToNumber(address); return number > 0 && number < 0xe0000000 && numberToIpv4(number) === address; } catch { return false; }
    });
    return addresses.map(address => ({ name: node.data.hostname, address, id: JSON.stringify([node.id,address]) }));
  });
}

/** A bounded, user-executed Linux probe. Each request targets an explicitly selected IPv4 address. */
export function agencyProbeScript(topology: Topology, site: string, selected: Record<string, "icmp" | "http" | "https">) {
  const targets = agencyProbeTargets(topology, site).filter(target => ["icmp", "http", "https"].includes(selected[target.id])).map(target => ({ name: target.name, address: target.address, protocol: selected[target.id] }));
  if (!targets.length || targets.length > 100) throw new Error("Select 1–100 declared probe targets.");
  const encoded = JSON.stringify(JSON.stringify(targets));
  return `#!/usr/bin/env python3
# Run from the authorized monitoring network on Linux with Python 3 and ping.
# One bounded check per target; repeat through your monitoring scheduler.
import csv
import datetime
import http.client
import json
import subprocess
import sys

TARGETS = json.loads(${encoded})


def csv_safe(value):
    text = str(value)
    return "'" + text if text.lstrip().startswith(("=", "+", "-", "@")) else text


def check(target):
    ip = target['address']
    protocol = target['protocol']
    try:
        if protocol == 'icmp':
            result = subprocess.run(['ping', '-n', '-c', '1', '-W', '2', ip], capture_output=True, timeout=4, check=False)
            if result.returncode == 0:
                return 'pass', 'ICMP echo reply'
            return 'fail', 'ping exit ' + str(result.returncode)
        client = (http.client.HTTPSConnection if protocol == 'https' else http.client.HTTPConnection)(ip, timeout=4)
        try:
            client.request('GET', '/')
            response = client.getresponse()
            return ('pass' if 200 <= response.status < 400 else 'fail'), 'HTTP ' + str(response.status)
        finally:
            client.close()
    except (OSError, subprocess.SubprocessError, http.client.HTTPException) as error:
        return 'error', type(error).__name__


writer = csv.writer(sys.stdout)
writer.writerow(['timestamp_utc', 'device', 'address', 'protocol', 'result', 'detail'])
for target in TARGETS:
    outcome, detail = check(target)
    writer.writerow([datetime.datetime.now(datetime.timezone.utc).isoformat(), csv_safe(target['name']), target['address'], target['protocol'], outcome, detail])
`;
}
