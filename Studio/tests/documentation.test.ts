import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { guideEnglish } from "../src/i18n/guideEnglish.ts";
import { glossary, guideTopicId, topicsForSettingsPage } from "../src/network/guideTopics.ts";
import { documentationUrl, documentationRequestFromHash, legacyDocumentationUrl } from "../src/network/documentationUrl.ts";
import { documentationChapters, chapterForTopic, validDocumentationTopic } from "../src/network/documentationChapters.ts";

test("the bilingual documentation has unique English anchors and valid contextual links", () => {
  const ids = glossary.map(topic => guideTopicId(topic.name));
  assert.equal(new Set(ids).size, glossary.length);
  for (const topic of glossary) {
    assert.match(guideTopicId(topic.name), /^[a-z0-9]+(?:-[a-z0-9]+)*$/);
    assert.equal(guideEnglish[topic.name]?.length, 3);
  }
  assert.equal(documentationUrl(guideTopicId(topicsForSettingsPage("ospf")[0].name)), "./#docs/ospf");
  assert.equal(documentationUrl(), "./#docs");
});

test("Cisco messages and documentation preserve UTF-8 accents and symbols", () => {
  for (const path of ["../src/vendors/cisco.ts", "../src/network/guideTopics.ts", "../src/network/validation.ts"]) {
    const source = new TextDecoder("utf-8", { fatal: true }).decode(readFileSync(new URL(path, import.meta.url)));
    assert.doesNotMatch(source, /\u00c3[\u0080-\u00ff]|\u00e2[\u0080-\u00bf\u20ac\u2020-\u203a]|\ufffd/);
  }
  assert.match(glossary.find(topic=>topic.name==="DNS")!.example, /\u2192/);
});

test("documentation chapters cover each existing topic exactly once and preserve deep links", () => {
  const topics = documentationChapters.flatMap(chapter => [...chapter.topics]);
  assert.equal(new Set(topics).size, topics.length);
  assert.deepEqual(new Set(topics), new Set(["getting-started", "configuration-workflow", ...glossary.map(topic => guideTopicId(topic.name))]));
  assert.equal(chapterForTopic("ospf").id, "routing");
  assert.equal(chapterForTopic("vdom").id, "security");
  assert.equal(chapterForTopic("dhcp").id, "services");
  assert.equal(validDocumentationTopic("not-a-topic"), "getting-started");
  assert.equal(validDocumentationTopic("ospf"), "ospf");
});
test("legacy documentation URLs open the integrated editor at the requested topic", () => {
  assert.equal(legacyDocumentationUrl("#ospf"), "../#docs/ospf");
  assert.equal(legacyDocumentationUrl(""), "../#docs");
  assert.deepEqual(documentationRequestFromHash("#docs/ospf"), { topic: "ospf" });
  assert.deepEqual(documentationRequestFromHash("#docs"), { topic: "getting-started" });
  assert.deepEqual(documentationRequestFromHash("#docs/unknown"), { topic: "getting-started" });
  assert.equal(documentationRequestFromHash("#other"), null);
});
