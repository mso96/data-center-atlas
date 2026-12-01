import type { DataCenter } from "./data-center";

type Correction = Partial<Pick<DataCenter, "city" | "address">>;
/** Reviewed display corrections to imported records, by facility ID. Null hides a bad value
 * that has no confirmed replacement. Stored records and shared URLs are left as imported. */
export const facilityCorrections: Readonly<Record<string, Correction>> = {
  // NTT Slough 2: the imported 665 Ajax Ave is NTT's Slough 3.
  // https://www.nttdata.com/en-us/services/global-data-centers/global-locations/emea/london-data-centers/slough-2-data-center
  "dc-4765091354165f2b4d5f2fdf7a67e116": { address: "670 Ajax Avenue, Slough Trading Estate, Slough, SL1 4BG, United Kingdom" },
  // Microsoft Orkney: Back Rd KW16 3AW is EMEC's Stromness office; Project Natick was a seabed module, since retrieved.
  // https://www.emec.org.uk/contact-us/
  // https://news.microsoft.com/source/features/sustainability/project-natick-underwater-datacenter/
  "dc-786bd6ea14ac8944725ee620f67e2a4f": { address: null },
  // Iron Mountain London: the imported city is a phone number; all of its London facilities are on its Slough campus.
  // https://www.ironmountain.com/en-gb/data-centers/locations/emea/london
  "dc-94b2a635daeeeb5271647b957804a0cf": { city: "Slough" },
};
export const correctionFor = (id: string): Correction | undefined => Object.hasOwn(facilityCorrections, id) ? facilityCorrections[id] : undefined;

/** Facilities whose stored city differs from the displayed one. */
export const cityCorrections = Object.entries(facilityCorrections).flatMap(([id, c]) => c.city === undefined ? [] : [{ id, city: c.city }]);
const placeholders = (values: unknown[]) => values.map(() => "?").join(",");
/** SQL city predicate that agrees with the displayed (corrected) city. `city` is normalized. */
export function cityClause(city: string): { clause: string; values: string[] } {
  const all = cityCorrections.map(c => c.id);
  const matching = cityCorrections.filter(c => c.city?.toLowerCase() === city).map(c => c.id);
  return { clause: `((city=? AND id NOT IN (${placeholders(all)}))${matching.length ? ` OR id IN (${placeholders(matching)})` : ""})`, values: [city, ...all, ...matching] };
}
/** SQL expression returning the ID of records with a corrected city, else null. IDs are constants above. */
export const correctedCityId = `CASE WHEN id IN (${cityCorrections.map(c => `'${c.id}'`).join(",")}) THEN id END`;
