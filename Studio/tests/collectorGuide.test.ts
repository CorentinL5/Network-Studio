import { test } from "node:test";
import assert from "node:assert/strict";
import { collectorGuide } from "../src/network/collectorGuide.ts";

const settings = { bind: "192.0.2.10", flowPort: 2055, syslogPort: 1514,
  senders: "192.0.2.1, 192.0.2.2\n192.0.2.1" };
test("collector guide includes a foreground command and distinct Graylog instructions", () => {
  const guide = collectorGuide(settings);
  assert.ok(guide.includes('nfcapd -C none -4 -b 192.0.2.10 -p 2055 -w "$HOME/network-studio-flows"'));
  assert.ok(guide.includes("Syslog UDP"));
  assert.ok(guide.includes("Bind address et 1514"));
  assert.equal(guide.match(/  - 192\.0\.2\.1\n/g)?.length, 1);
});
test("collector guide rejects unsafe addresses and invalid ports", () => {
  for (const bind of ["0.0.0.0", "224.1.1.1", "192.0.2.01", "127.0.0.1;echo", "300.1.1.1"])
    assert.throws(() => collectorGuide({ ...settings, bind }));
  for (const flowPort of [0, 80, 65536, 1.5, 1514])
    assert.throws(() => collectorGuide({ ...settings, flowPort }));
  assert.throws(() => collectorGuide({ ...settings, senders: "" }));
  assert.throws(() => collectorGuide({ ...settings, senders: "192.0.2.1;touch" }));
});
