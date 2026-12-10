import type { MetadataRoute } from "next";
import { openRepository } from "@/data";
import { coverage, enabledCountries } from "@/domain/countries";
import { siteUrl } from "@/lib/site";
export const runtime = "nodejs";
// Read from the database on request: the Cloudflare build has no data to prerender from.
export const dynamic = "force-dynamic";

/** Home, Insights, About and every public facility page. Hidden records, closed countries and
 * unmapped records are excluded by the same filters the explorer uses. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const url = (path: string) => new URL(path, siteUrl).toString();
  const lastModified = coverage?.reviewedAt;
  const pages: MetadataRoute.Sitemap = [
    { url: url("/"), lastModified, changeFrequency: "weekly", priority: 1 },
    { url: url("/insights"), lastModified, changeFrequency: "weekly", priority: 0.8 },
    { url: url("/insights/ai-power"), lastModified, changeFrequency: "monthly", priority: 0.8 },
    { url: url("/insights/homes"), lastModified, changeFrequency: "monthly", priority: 0.8 },
    { url: url("/insights/who-owns-uk-internet"), lastModified, changeFrequency: "monthly", priority: 0.8 },
    { url: url("/timeline"), lastModified, changeFrequency: "monthly", priority: 0.6 },
    { url: url("/quiz"), lastModified, changeFrequency: "monthly", priority: 0.6 },
    { url: url("/data"),lastModified, changeFrequency: "monthly", priority: 0.5 },
    { url: url("/about"), lastModified, changeFrequency: "monthly", priority: 0.5 },
  ];
  const context = openRepository();
  try {
    for (const countryCode of enabledCountries ?? [null]) {
      for (let page = 1, totalPages = 1; page <= totalPages; page++) {
        const result = await context.repository.list({ countryCode, mappedOnly: true }, { page, pageSize: 100 });
        totalPages = result.totalPages;
        for (const facility of result.items) if (facility.detailPath) pages.push({ url: url(facility.detailPath), lastModified, changeFrequency: "monthly", priority: 0.7 });
      }
    }
  } finally { context.close(); }
  return pages;
}
