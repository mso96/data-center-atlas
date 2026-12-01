import type { DataCenter } from "./data-center";

type Correction = Partial<Pick<DataCenter, "city" | "address">>;
/** Reviewed display corrections to imported records, by facility ID. Null hides a bad value
 * that has no confirmed replacement. Stored records and shared URLs are left as imported. */
export const facilityCorrections: Readonly<Record<string, Correction>> = {
  // NTT Slough 2: the imported 665 Ajax Ave is NTT's Slough 3.
  // https://www.nttdata.com/en-us/services/global-data-centers/global-locations/emea/london-data-centers/slough-2-data-center
  "dc-4765091354165f2b4d5f2fdf7a67e116": { address: "670 Ajax Avenue, Slough Trading Estate, Slough, SL1 4BG, United Kingdom" },
};
export const correctionFor = (id: string): Correction | undefined => Object.hasOwn(facilityCorrections, id) ? facilityCorrections[id] : undefined;
