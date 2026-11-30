export type StructuredEntry = { title: string; organisation: string; location: string; start: string; end: string; description: string };
export type BackgroundEntry = string | StructuredEntry;
export function structuredEntry(entry: BackgroundEntry): StructuredEntry {
  return typeof entry === "string" ? { title: "", organisation: "", location: "", start: "", end: "", description: entry } : entry;
}
export function backgroundEntry(row: StructuredEntry): BackgroundEntry {
  return row.title || row.organisation || row.location || row.start || row.end ? row : row.description;
}
