import type { Metadata } from "next";
import { cache } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ArrowUpRight, Globe2, MapPin, Server, Zap, BookOpen, BadgeCheck } from "lucide-react";
import { GithubLink } from "@/components/layout/github-link";
import { ReportErrorLink } from "@/components/layout/contribute-links";
import { openRepository } from "@/data";
import { hasValidCoordinates, locationNote } from "@/domain/data-center";
import { isCountryEnabled } from "@/domain/countries";
import { facilityTabs, returnQuery } from "@/domain/detail-navigation";
import { facilityBiography, isDatasetProvenance } from "@/domain/facility-presentation";
import { LocationMap } from "@/components/facility/location-map";
import { Citations, EnergyBlock, FacilityOverview, GlanceRows, HomesBlock } from "@/components/facility/overview";
import { certificateSnapshot, networkSnapshot, siteGridSnapshot } from "@/data/energy";
import { comparisonFactors } from "@/data/comparison-factors";
import { certificateFacts, siteGridFacts } from "@/domain/energy";
import { homesSentence, sitePower } from "@/domain/homes";
import { ogImages, siteName, siteUrl } from "@/lib/site";
import { OwnerTreeSection } from "@/components/facility/owner-tree";
import { ownershipSnapshot } from "@/data/stories";
import { ownerTreeImagePath, ownerTreeSummary, siteOwnerTree } from "@/domain/owner-tree";
export const runtime="nodejs";
export const dynamic="force-dynamic";
type Props={params:Promise<{country:string;slug:string}>;searchParams:Promise<Record<string,string|string[]|undefined>>};
const loadFacility = cache(async (country:string,slug:string) => {
 const context=openRepository();
 try {
  const facility=await context.repository.getByPath(`/${country}/${slug}`);
  if(!facility || !isCountryEnabled(facility.countryCode) || (!hasValidCoordinates(facility) && !facility.locationWithheld)) notFound();
  return {facility,profile:await context.getResearch(facility.id)};
 } finally { context.close(); }
});
export async function generateMetadata({params}:Props):Promise<Metadata> {
 const {country,slug}=await params;
 const {facility}=await loadFacility(country,slug);
 const location=[facility.city,facility.country].filter(Boolean).join(", ");
 const name=facility.name.replace(/^Demo — /,"");
 const title=`${name}${facility.city ? `, ${facility.city}` : ""}: data centre`;
 const stage=facility.status==="planned" ? "a planned data centre" : facility.status==="under-construction" ? "a data centre under construction" : "a data centre";
 const description=`${name} is ${stage}${location ? ` in ${location}` : ""}${facility.operator ? `, operated by ${facility.operator}` : ""}.${facility.address ? ` Address: ${facility.address}.` : ""} See it on the map with its official source.`;
 const tree=siteOwnerTree(facility.id,ownershipSnapshot);
 // A site traced to an operating company uses that company's ownership card (scripts/insights/owner-tree-og-images.mts).
 const image=tree?.root.companyNumber ? {url:ownerTreeImagePath(tree.root.companyNumber),width:1200,height:630,alt:`Who owns ${name}: ${ownerTreeSummary(tree)}`} : {...ogImages.facility,alt:`${name} on ${siteName}`};
 return {title,description,alternates:{canonical:facility.detailPath},
  openGraph:{type:"website",siteName,locale:"en_GB",title:`${title} | ${siteName}`,description,url:facility.detailPath,images:[image]},
  twitter:{card:"summary_large_image",title:`${title} | ${siteName}`,description,images:[image.url]},
  // Unmapped imported records are not on the map or in the sitemap and are unreviewed: keep them out of search.
  ...(facility.isDemo || !hasValidCoordinates(facility) ? {robots:{index:false,follow:true}} : {})};
}
export default async function FacilityPage({params,searchParams}:Props){
 const [{country,slug},search]=await Promise.all([params,searchParams]);
 const {facility,profile}=await loadFacility(country,slug);
 const id=facility.id;
 const backQuery=returnQuery(typeof search.return==="string"?search.return:undefined,id);
 const backHref=`/?${backQuery}`;
 const href=(next:string)=>`${facility.detailPath}?${new URLSearchParams({tab:next,return:backQuery})}`;
 const facts=profile?.status==="reviewed" ? profile.facts.filter(f=>f.status==="verified") : [];
 const sourcedSections=(["location","specs","overview"] as const).filter(section=>facts.some(f=>f.section===section || (section==="specs" && f.category==="Services"))).map(section=>section.charAt(0).toUpperCase()+section.slice(1));
 const website=profile?.status==="reviewed" ? profile.website : null;
 const aliases=profile?.aliases.filter(alias=>alias.trim().toLowerCase()!==facility.name.trim().toLowerCase()) ?? [];
 const isRing=facility.sourceUrl?.startsWith("https://github.com/Ringmast4r/Global-Data-Center-Map/");
 // Corrected records keep the dataset's provenance text as their description: credit it at the bottom, never as the "About" text.
 const fromDataset=isRing || isDatasetProvenance(facility.description);
 const biography=isRing ? null : facilityBiography(facility.description);
 const baseSpecs=[
  ["Power capacity",facility.powerCapacityMw!==null?`${facility.powerCapacityMw.toLocaleString("en-US")} MW`:null],
  ["Facility area",facility.facilityAreaSqM!==null?`${facility.facilityAreaSqM.toLocaleString("en-US")} m²`:null],
  ["PUE",facility.pue], ["Tier",facility.tier?.level], ["Certification",facility.tier?.certification], ["Operational since",facility.operationalYear],
 ].filter(([,value])=>value!==null && value!==undefined && value!=="");
 // Verified facts lead; sections with nothing to show are not offered as tabs.
 const gridFacts=siteGridFacts(id,siteGridSnapshot,networkSnapshot);
 const certificates=certificateFacts(id,certificateSnapshot);
 const sitePowerFigure=sitePower(facts.filter(f=>f.glance).map(f=>({glance:f.glance!,value:f.value,label:f.label})),certificateSnapshot.sites[id]?.certificates ?? [],comparisonFactors);
 const powerFact=sitePowerFigure && sitePowerFigure.basis!=="metered" ? facts.find(f=>f.glance && f.value===sitePowerFigure.published) ?? null : null;
 const homes=sitePowerFigure && (sitePowerFigure.basis==="metered" || powerFact) ? <HomesBlock sentence={homesSentence(sitePowerFigure,comparisonFactors)} fact={powerFact} profile={profile} certificate={sitePowerFigure.sourceUrl ? {url:sitePowerFigure.sourceUrl,title:sitePowerFigure.sourceTitle ?? "Certificate"} : null} factor={{url:comparisonFactors.home.url,title:comparisonFactors.home.source}}/> : null;
 const tabs=facilityTabs({facts,hasSpecs:baseSpecs.length>0,hasOverview:aliases.length>0 || Boolean(biography) || gridFacts.length>0 || Boolean(certificates) || Boolean(homes)});
 const tab=tabs.find(t=>t===search.tab) ?? tabs[0];
 const sectionFacts=facts.filter(f=>f.section===tab || (tab==="specs" && f.category==="Services"));
  const location=[facility.city,facility.country].filter(Boolean).join(", ");
 const tree=siteOwnerTree(id,ownershipSnapshot);
 const retrieved=new Intl.DateTimeFormat("en-GB",{day:"numeric",month:"long",year:"numeric",timeZone:"UTC"}).format(new Date(ownershipSnapshot.retrieved));
 return <div className="profile-page">
  <header className="atlas-header"><Link className="wordmark" href={backHref}><Globe2 size={20}/><span>Data Center <strong>Atlas</strong></span></Link><nav className="header-nav" aria-label="Site"><Link href="/about">About &amp; sources</Link><Link className="profile-back" href={backHref}><ArrowLeft size={14}/>Back to map</Link><GithubLink /></nav></header>
  <main className="profile-main">
   <div className="profile-breadcrumb"><Link href={backHref}>Explore</Link><span>/</span>{facility.country && facility.countryCode ? <Link href={`/?countryCode=${facility.countryCode}`}>{facility.country}</Link> : <span>Data center</span>}</div>
   <section className="profile-hero"><div><p className="eyebrow">{facility.countryCode === "GB" ? "DATA CENTRE" : "DATA CENTER"}</p><h1>{facility.name.replace(/^Demo — /,"")}</h1>{location && <p className="profile-location"><MapPin size={16}/>{location}</p>}
    <div className="profile-badges">{facility.operator && <span><Server size={13}/>{facility.operator}</span>}{facility.status && <span className="profile-status">{facility.status.replaceAll("-"," ")}</span>}{facility.isDemo && <span>Fictional demo facility</span>}</div>
   </div>{facts.length > 0 ? <div className="profile-verification">
    <span className="profile-verified-badge" aria-describedby="profile-verification-note"><BadgeCheck size={16} aria-hidden="true"/>Source-verified</span>
    <p id="profile-verification-note">Sourced information: {sourcedSections.join(", ")}. Only cited facts are verified; other fields may be incomplete. Map location may be approximate.</p>
   </div> : <div className="profile-research-label"><BookOpen size={16} aria-hidden="true"/>{isRing ? "Dataset profile" : "Checked against an official source"}</div>}</section>
   <nav className="profile-tabs" aria-label="Facility sections">{tabs.map(t=><Link prefetch={false} key={t} href={href(t)} aria-current={tab===t?"page":undefined}>{t.charAt(0).toUpperCase()+t.slice(1)}</Link>)}</nav>
   <div className="profile-columns"><article className="profile-content">
    {tab==="overview" && <FacilityOverview facts={facts} profile={profile} fallbackDescription={biography} aliases={aliases} energy={<>{homes}<EnergyBlock grid={gridFacts} certificates={certificates}/></>}/>}
    {tab==="specs" && <>
     {sectionFacts.filter(f=>f.category==="Summary").map(f=><p className="profile-note" key={f.id}>{f.value}<Citations fact={f} profile={profile!}/></p>)}
     {sectionFacts.length>0 && [...new Set(sectionFacts.filter(f=>f.category!=="Summary").map(f=>f.category))].map(category=><section key={category} className="profile-block"><h2>{category}</h2><dl className="profile-specs">{sectionFacts.filter(f=>f.category===category).map(f=><div key={f.id}><dt>{f.label}</dt><dd>{f.value}<Citations fact={f} profile={profile!}/></dd></div>)}</dl></section>)}
     {baseSpecs.length>0 && <section className="profile-block"><h2><Zap size={16}/> Imported specifications</h2><p className="profile-note">Reported in the source dataset; scope and current availability are not independently verified.</p><dl className="profile-specs">{baseSpecs.map(([label,value])=><div key={String(label)}><dt>{label}</dt><dd>{value}</dd></div>)}</dl></section>}
    </>}
    {tab==="location" && <><h2>Location</h2>{facility.address && <p className="profile-summary">{facility.address}</p>}{hasValidCoordinates(facility) ? <><p className="profile-note">{locationNote(facility) ?? (isRing ? "This map uses the imported location. It may identify a city or regional centre rather than the facility building." : "The pin marks the postcode of the address published by the operator or in a government record, so it can sit a short distance from the building.")}{facility.locationSource && facility.locationPrecision!=="postcode" && <> <a className="profile-location-source" href={facility.locationSource} target="_blank" rel="noreferrer">Location source<ArrowUpRight size={12} aria-hidden="true"/></a></>}</p><LocationMap facility={facility}/></> : <p className="profile-note">No map is shown because the imported coordinates are not in this facility’s country.</p>}{sectionFacts.map(f=><p className="profile-note" key={f.id}>{f.value}<Citations fact={f} profile={profile!}/></p>)}</>}
   </article><aside className="profile-aside" aria-label="Facility information"><h2>At a glance</h2><dl>{[["Operator",facility.operator],["Stage",facility.status ? facility.status.charAt(0).toUpperCase()+facility.status.slice(1).replaceAll("-"," ") : null]].filter(([,v])=>v).map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}{profile && <GlanceRows facts={facts} profile={profile}/>}{[["City",facility.city],["Address",facility.address]].filter(([,v])=>v).map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}{website && <div><dt>{website.kind==="host-facility" ? "Host facility website" : "Website"}</dt><dd><a className="profile-website" href={website.url} target="_blank" rel="noreferrer">{website.label}<ArrowUpRight size={13} aria-hidden="true"/></a></dd></div>}</dl><p className="profile-note">Only available information is shown. Source details may change over time.</p></aside></div>
   <OwnerTreeSection tree={tree} basis={tree?.basis} siteName={facility.name.replace(/^Demo — /,"")} shareUrl={new URL(`${facility.detailPath}#ownership`,siteUrl).toString()} retrieved={retrieved}/>
   <footer className="profile-sources"><h2>Sources & attribution</h2>
    {profile && profile.sources.length>0 && <ul className="profile-source-list">{profile.sources.map(s=><li key={s.id}><a href={s.url} target="_blank" rel="noreferrer">{s.title}<ArrowUpRight size={13}/></a><p>Accessed {s.accessedAt}{s.publishedAt ? ` · Published ${s.publishedAt}` : ""}</p></li>)}</ul>}
    {facility.sourceUrl && !isRing && <div><a href={facility.sourceUrl} target="_blank" rel="noreferrer">{`Official record: ${new URL(facility.sourceUrl).hostname.replace(/^www\./,"")}`}<ArrowUpRight size={13}/></a><p>Name, operator and address checked against this source. <Link href="/about">How this atlas is verified</Link>.</p></div>}
    {fromDataset && <div className="profile-attribution"><a href={isRing && facility.sourceUrl ? facility.sourceUrl : "https://github.com/Ringmast4r/Global-Data-Center-Map"} target="_blank" rel="noreferrer">Data centers © Ringmast4r — Global-Data-Center-Map<ArrowUpRight size={13}/></a><p>{isRing ? "Imported snapshot. Coordinates may be approximate." : "Original listing; corrected from the sources above."}</p></div>}
    <p className="contribute-row">Something wrong or out of date? <ReportErrorLink facility={facility}/> with a link to an official source.</p>
   </footer>
  </main>
 </div>;
}
