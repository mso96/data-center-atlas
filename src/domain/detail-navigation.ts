import type { PublicFacility } from "../data/repository";
import type { ResearchFact } from "./research/profile";
import { parseQuery, serializeQuery } from "./explorer-query";
import { parseMapView, withMapView } from "./map-heatmap";
/** Return navigation only accepts explorer parameters, never an arbitrary redirect URL. */
export function returnQuery(value: string | undefined, selectedId: string) {
 const params=new URLSearchParams(value ?? "");
 const query=parseQuery(params);
 // The map view (dots or a heatmap) survives the trip to a facility page and back.
 return withMapView(serializeQuery({...query,selectedId}),parseMapView(params));
}
export function detailHref(facility: Pick<PublicFacility,"id"|"detailPath">, query: string) {
 return `${facility.detailPath ?? `/data-centers/${encodeURIComponent(facility.id)}`}?${new URLSearchParams({return:returnQuery(query,facility.id)})}`;
}
export type FacilityTab = "overview" | "specs" | "location";
/** The first tab is the default view: researched facts when there are any, otherwise the location. */
export function facilityTabs({facts,hasSpecs,hasOverview}: {facts: Pick<ResearchFact,"section"|"category">[]; hasSpecs: boolean; hasOverview: boolean}): FacilityTab[] {
 const sourced=facts.some(f=>f.section!=="location");
 const specs=hasSpecs || facts.some(f=>f.section==="specs" || f.category==="Services");
 const tabs: FacilityTab[]=[];
 if(sourced || hasOverview) tabs.push("overview");
 if(specs) tabs.push("specs");
 return sourced ? [...tabs,"location"] : ["location",...tabs];
}
