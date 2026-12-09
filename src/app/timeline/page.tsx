import type { Metadata } from "next";
import { TimelineView } from "@/components/timeline/timeline-view";
import { openRepository } from "@/data";
import { loadTimeline } from "@/data/timeline";
import { parseTimelineParams } from "@/domain/timeline";
import { ogImages, siteName } from "@/lib/site";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const title = "UK data centres by opening year";
const description = "A year-by-year map of UK data centres from 2000 to today, for the sites whose opening year is published by the operator or an official record.";
export const metadata: Metadata = {
  title, description, alternates: { canonical: "/timeline" },
  openGraph: { type: "website", siteName, locale: "en_GB", url: "/timeline", title: `${title} | ${siteName}`, description, images: [ogImages.home] },
};

export default async function TimelinePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = parseTimelineParams(await searchParams);
  const context = openRepository();
  try {
    const timeline = await loadTimeline(context.repository);
    return <TimelineView timeline={timeline} params={params} demo={context.mode === "demo"} />;
  } finally { context.close(); }
}
