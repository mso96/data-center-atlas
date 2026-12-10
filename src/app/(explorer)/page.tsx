import type { Metadata } from "next";
import { AppShell } from "@/components/layout/app-shell";
import { openRepository } from "@/data";
import { loadExplorer } from "@/data/explorer";
import { loadHeaderStats } from "@/data/header-stats";
import { parseQuery } from "@/domain/explorer-query";
import { parseMapView } from "@/domain/map-heatmap";
import { homeDescription, homeTitle, ogImages, siteName } from "@/lib/site";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// Filtered and selected views are the same page for search engines.
export const metadata: Metadata = {
  alternates: { canonical: "/" },
  openGraph: { type: "website", siteName, locale: "en_GB", url: "/", title: homeTitle, description: homeDescription, images: [ogImages.home] },
};
export default async function Home({searchParams}: {searchParams: Promise<Record<string,string|string[]|undefined>>}) {
  const params = new URLSearchParams();
  for (const [key,value] of Object.entries(await searchParams)) if(typeof value === "string") params.set(key,value);
  const context = openRepository();
  try {
    const query = parseQuery(params);
    const initial = await loadExplorer(context.repository, query, context.mode, context.dataset);
    const stats = await loadHeaderStats(context.repository, context.mode);
    // The dataset credit is shown on /about, not on the map; keep it out of the page payload too.
    return <AppShell initial={{ ...initial, dataset: null }} stats={stats} initialView={parseMapView(params)} />;
  }
  finally { context.close(); }
}
