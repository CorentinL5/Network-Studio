export const agencyStates = ["planned", "prepared", "passed", "failed"] as const;
export type AgencyState = typeof agencyStates[number];
export interface AgencyEntry { site: string; task: number; date: string; state: AgencyState; note: string; }
export function readAgencyEntries(value: unknown, sites: readonly string[]): AgencyEntry[] | undefined {
  if (value === undefined) return undefined;
  if (!Array.isArray(value) || value.length > 2000) throw new Error("Journal de recette agence invalide.");
  return value.map(item => {
    if (!item || typeof item !== "object" || !sites.includes(item.site) || !Number.isInteger(item.task) || item.task < 1 || item.task > 37 || !agencyStates.includes(item.state) || typeof item.note !== "string" || item.note.length > 1000 || typeof item.date !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(item.date) || !Number.isFinite(Date.parse(item.date)) || (item.state === "passed" && !item.note.trim())) throw new Error("Entrée de recette agence invalide.");
    return { site: item.site, task: item.task, date: item.date, state: item.state, note: item.note };
  });
}
