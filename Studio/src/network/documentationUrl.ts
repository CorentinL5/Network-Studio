import { validDocumentationTopic } from "./documentationChapters.ts";

export function documentationHash(topic?: string) {
  return `#docs${topic ? `/${validDocumentationTopic(topic)}` : ""}`;
}

export function documentationUrl(topic?: string) {
  return `./${documentationHash(topic)}`;
}

export function documentationRequestFromHash(hash: string): { topic: string } | null {
  if (hash === "#docs") return { topic: validDocumentationTopic(undefined) };
  if (hash.startsWith("#docs/")) return { topic: validDocumentationTopic(hash.slice(6)) };
  return null;
}

export function legacyDocumentationUrl(hash: string) {
  return `../${documentationHash(hash.slice(1) || undefined)}`;
}

export function replaceDocumentationHash(topic?: string) {
  const url = new URL(location.href);
  url.hash = documentationHash(topic);
  history.replaceState(history.state, "", url);
}
