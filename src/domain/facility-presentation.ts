import type { DataCenter } from "./data-center";
import { correctionFor } from "./facility-corrections";

/** Source placeholders are missing information, not publishable values. */
export function knownText(value: string | null | undefined): string | null {
  const text = value?.trim();
  if (!text || /^(?:unclaimed|to be added|t\.?b\.?[cd]\.?|n\/?a|unknown|not available|not specified|to be (?:confirmed|determined)|[-–—]+)$/i.test(text)) return null;
  return text;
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
export function presentFacility<T extends DataCenter>(source: T): T {
  const record = {...source, ...correctionFor(source.id)};
  return {...record, operator: knownText(record.operator), city: knownCity(record.city),
    address: knownAddress(record.address),
    tier: record.tier ? {...record.tier, certification: knownText(record.tier.certification)} : null};
}
