export function documentationUrl(topic?: string) {
  return `./docs/${topic ? `#${topic}` : ""}`;
}
