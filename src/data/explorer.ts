import type { DataCenterRepository, PublicFacility, FacilityPage, FilterOptions, MapFeatures } from "./repository";
import type { ExplorerQuery } from "../domain/explorer-query";
import { coverage, defaultCountry, isCountryEnabled } from "../domain/countries";
export interface DatasetCredit { label: string; url: string; notice: string }
export interface ExplorerResult {
  dataset: DatasetCredit | null;
  query: ExplorerQuery; page: FacilityPage; options: FilterOptions; features: MapFeatures;
  selected: PublicFacility | null; mode: "demo" | "imported";
}
export async function loadExplorer(repository: DataCenterRepository, requested: ExplorerQuery, mode: "demo"|"imported", dataset = process.env.ATLAS_DATASET): Promise<ExplorerResult> {
  // Closed countries are not navigable: their requests fall back to the default country.
  const query = isCountryEnabled(requested.filters.countryCode) ? requested : {...requested,filters:{...requested.filters,countryCode:defaultCountry}};
  const allCountries = await repository.getFilterOptions({mappedOnly:true});
  const globalOptions = {...allCountries,countries:allCountries.countries.map(country => isCountryEnabled(country.code) ? country : {...country,comingSoon:true})};
  const scopedOptions = query.filters.countryCode ? await repository.getFilterOptions({countryCode:query.filters.countryCode,mappedOnly:true}) : globalOptions;
  const filters = {...query.filters,mappedOnly:true};
  if (filters.city && !scopedOptions.cities.some(city => city.toLowerCase() === filters.city!.toLowerCase())) delete filters.city;
  let page = await repository.list(filters,{page:query.page,pageSize:20});
  if(page.page > Math.max(1,page.totalPages)) page = await repository.list(filters,{page:Math.max(1,page.totalPages),pageSize:20});
  const features = await repository.getMapFeatures(filters);
  const candidate = query.selectedId ? await repository.getById(query.selectedId) : null;
  // The map holds every match, including matches only the repository can judge (official names).
  const selected = candidate && features.features.some(feature => feature.id === candidate.id) ? candidate : null;
  return { dataset: mode === "imported" && dataset === "ringmast4r" ? { label:"Data centers (c) Ringmast4r — Global-Data-Center-Map", url:"https://github.com/Ringmast4r/Global-Data-Center-Map", notice: coverage ? "The starting list of sites, reviewed one by one: names, operators and addresses were corrected from official sources, and pins moved to the official postcode." : "Locations are approximate and may be city or regional centroids." } : null, query:{filters,page:page.page,selectedId:selected?.id ?? null},page,features,selected,mode,
    options:{...scopedOptions,countries:globalOptions.countries} };
}
