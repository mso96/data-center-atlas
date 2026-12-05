import type { DataCenter } from "./data-center";
import { correctionFor } from "./facility-corrections";

/** Source placeholders are missing information, not publishable values. */
export function knownText(value: string | null | undefined): string | null {
  const text = value?.trim();
  if (!text || /^(?:unclaimed|to be added|t\.?b\.?[cd]\.?|n\/?a|unknown|not available|not specified|to be (?:confirmed|determined)|[-–—]+)$/i.test(text)) return null;
  return text;
}
/** The Ringmast4r adapter writes attribution and a location caveat into `description`: provenance, not a facility biography. */
export function isDatasetProvenance(description: string | null | undefined): boolean {
  return /^Data centers \(c\) Ringmast4r\b/.test(description?.trim() ?? "");
}
/** Facility description fit to show as an "About" text, or null. */
export function facilityBiography(description: string | null | undefined): string | null {
  return isDatasetProvenance(description) ? null : knownText(description);
}
/** Cities without letters are phone numbers or postcode fragments from the source. */
export function knownCity(value: string | null | undefined): string | null {
  const city = knownText(value);
  return city && /\p{L}/u.test(city) && !/^[+#]/.test(city) ? city : null;
}
function knownAddress(value: string | null): string | null {
  // An address containing a placeholder is incomplete; do not present it as a street address.
  if (/\b(?:t\.?b\.?[cd]\.?|to be (?:confirmed|determined|added))\b|^n\/a\b/i.test(value ?? "")) return null;
  // Some UK source addresses end with the operator's phone number.
  return knownText(value?.replace(/\b(UK|United Kingdom)\s+[+\d(][\d\s().+-]{7,}$/, "$1"));
}
/** Some UK records carry coordinates of a same-named place abroad. Such a pin is hidden, not replaced. */
export function isMisplaced({countryCode, latitude, longitude}: Pick<DataCenter, "countryCode" | "latitude" | "longitude">): boolean {
  return countryCode === "GB" && latitude !== null && longitude !== null
    && !(latitude > 49 && latitude < 61.5 && longitude > -9 && longitude < 2.5);
}
export function presentFacility<T extends DataCenter & {locationWithheld?: boolean}>(source: T): T {
  const record = {...source, ...correctionFor(source.id)};
  return {...record, ...(isMisplaced(record) ? {latitude: null, longitude: null, locationWithheld: true} : {}),
    operator: knownText(record.operator), city: knownCity(record.city),
    address: knownAddress(record.address),
    tier: record.tier ? {...record.tier, certification: knownText(record.tier.certification)} : null};
}
