/** Countries whose facilities are public. Set to null to open every country again.
 * Other countries' records stay stored: they are listed as "coming soon", and their
 * list entries, map pins and facility pages are not served. */
export const enabledCountries: readonly string[] | null = ["GB"];
/** The explorer's country when none (or a closed one) is requested. */
export const defaultCountry: string | null = enabledCountries?.[0] ?? null;
export function isCountryEnabled(code: string | null | undefined): boolean {
  return enabledCountries === null || (!!code && enabledCountries.includes(code.toUpperCase()));
}
/** What the atlas covers while a single country is open: its name, where the map opens and the
 * date of its last official-source review (research/uk-curation.json `reviewedAt`).
 * Update it together with `enabledCountries`; null means the worldwide atlas. */
export const coverage: { code: string; name: string; reviewedAt: string; view: { center: [number, number]; zoom: number } } | null =
  defaultCountry === "GB" && enabledCountries?.length === 1
    ? { code: "GB", name: "United Kingdom", reviewedAt: "2026-12-02", view: { center: [-3.3, 54.6], zoom: 4.4 } }
    : null;
