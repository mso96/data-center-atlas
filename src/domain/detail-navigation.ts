import type { PublicFacility } from "../data/repository";
import type { ResearchFact } from "./research/profile";
import { parseQuery, serializeQuery } from "./explorer-query";
/** Return navigation only accepts explorer parameters, never an arbitrary redirect URL. */
export function returnQuery(value: string | undefined, selectedId: string) {
 const query=parseQuery(new URLSearchParams(value ?? ""));
 return serializeQuery({...query,selectedId});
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
