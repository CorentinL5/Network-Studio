import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { guideEnglish } from "../src/i18n/guideEnglish.ts";
import { glossary, guideTopicId, topicsForSettingsPage } from "../src/network/guideTopics.ts";
import { documentationUrl } from "../src/network/documentationUrl.ts";

test("the bilingual documentation has unique English anchors and valid contextual links", () => {
  const ids = glossary.map(topic => guideTopicId(topic.name));
  assert.equal(new Set(ids).size, glossary.length);
  for (const topic of glossary) {
    assert.match(guideTopicId(topic.name), /^[a-z0-9]+(?:-[a-z0-9]+)*$/);
    assert.equal(guideEnglish[topic.name]?.length, 3);
  }
  assert.equal(documentationUrl(guideTopicId(topicsForSettingsPage("ospf")[0].name)), "./docs/#ospf");
  assert.equal(documentationUrl(), "./docs/");
});

test("Cisco messages and documentation preserve UTF-8 accents and symbols", () => {
  for (const path of ["../src/vendors/cisco.ts", "../src/network/guideTopics.ts"]) {
    const source = new TextDecoder("utf-8", { fatal: true }).decode(readFileSync(new URL(path, import.meta.url)));
    assert.doesNotMatch(source, /\u00c3[\u0080-\u00ff]|\u00e2[\u0080-\u00bf\u20ac\u2020-\u203a]|\ufffd/);
  }
  assert.match(glossary.find(topic=>topic.name==="DNS")!.example, /\u2192/);
});
