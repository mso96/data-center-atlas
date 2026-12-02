/** Countries whose facilities are public. Set to null to open every country again.
 * Other countries' records stay stored: they are listed as "coming soon", and their
 * list entries, map pins and facility pages are not served. */
export const enabledCountries: readonly string[] | null = ["GB"];
/** The explorer's country when none (or a closed one) is requested. */
export const defaultCountry: string | null = enabledCountries?.[0] ?? null;
export function isCountryEnabled(code: string | null | undefined): boolean {
  return enabledCountries === null || (!!code && enabledCountries.includes(code.toUpperCase()));
}
