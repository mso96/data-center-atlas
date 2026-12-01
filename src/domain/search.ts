/** Words of a multi-word search; bounded so a long query cannot exceed SQL parameter limits. */
export const searchWords = (search: string) => search.split(/\s+/).filter(Boolean).slice(0, 8);
// One- and two-character words ("8" in "Equinix London 8") must match a whole word.
const isShort = (word: string) => word.length < 3;

/** Matches the phrase itself, or every word in any order. `text` and `search` are lowercase. */
export function matchesSearch(text: string, search: string): boolean {
  if (text.includes(search)) return true;
  const padded = ` ${text.replaceAll("\n", " ")} `;
  return searchWords(search).every(word => isShort(word) ? padded.includes(` ${word} `) : text.includes(word));
}
/** SQL equivalent, also matching official names from reviewed profiles (e.g. "Equinix LD8"). */
export function searchClause(search: string): { clause: string; values: string[] } {
  const alias = "id IN (SELECT facility_id FROM research_profiles WHERE json_extract(profile,'$.status')='reviewed' AND instr(lower(json_extract(profile,'$.aliases')),?)>0)";
  const words = searchWords(search);
  return {
    clause: `(instr(search_text,?)>0 OR (${words.map(word => `(${isShort(word) ? "instr(' '||replace(search_text,char(10),' ')||' ',?)>0" : `instr(search_text,?)>0 OR ${alias}`})`).join(" AND ")}))`,
    values: [search, ...words.flatMap(word => isShort(word) ? [` ${word} `] : [word, word])],
  };
}
