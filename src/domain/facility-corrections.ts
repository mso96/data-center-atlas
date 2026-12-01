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
  // Imported cities cut to one word of the town; the full town is in the same record's imported address.
  "dc-f8c09e06bc63fba696113266bad9f117": { city: "Hemel Hempstead" },
  "dc-299617f770276f66f5992e66471c41c6": { city: "High Wycombe" },
  "dc-8940ed65ae813fd8af49cbb3d7b698c0": { city: "Iver Heath" },
  "dc-cb314c5d62df3487bd81307b02e8c8b4": { city: "Linford Wood" },
  "dc-3e5cd2ee68a5a6f9afa3756ac57dc7b9": { city: "Milton Keynes" },
  "dc-5153b61ae44c0327af17a5eefba76d6f": { city: "Milton Keynes" },
  "dc-176bf7db92c81f42fe3a251abf82bf43": { city: "Newcastle upon Tyne" },
  "dc-43b81f4baf9a8d79caccb96001a02351": { city: "Newcastle upon Tyne" },
  "dc-4c350c8fd26edcd41b18c798082e9560": { city: "Newcastle upon Tyne" },
  "dc-6001b3d524833edd2504dcfa1376e138": { city: "Newcastle upon Tyne" },
  "dc-be15603b0aec64bf3edbcf4033ab8d53": { city: "Newcastle upon Tyne" },
  "dc-2411922101e6ac6a8e8c651736f5cfab": { city: "North Shields" },
  "dc-9646ea023f8cadff938a872614ecbed0": { city: "St Asaph" },
  "dc-92b77b29d001f74ed263df97edc7c845": { city: "Welwyn Garden City" },
  "dc-9e67b76829a6a871a8f82ed28805ac93": { city: "West Drayton" },
  "dc-85e3d39b2263f981094cbde275e6a9f3": { city: "Wokingham" },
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
