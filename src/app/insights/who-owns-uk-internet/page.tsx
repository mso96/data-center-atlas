import type { Metadata } from "next";
import { OwnershipStory, storyCopy, storyPaths } from "@/components/insights/stories";
import { StoryPage, storyMetadata } from "@/components/insights/story-page";
import { ogImages } from "@/lib/site";
import { getStories } from "../load-stories";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const { stories } = await getStories();
  const copy = storyCopy(stories).ownership;
  return storyMetadata({ path: storyPaths.ownership, title: copy.title, description: copy.description, image: ogImages.ownership });
}

export default async function OwnershipPage() {
  const { stories, demo } = await getStories();
  return <StoryPage demo={demo} current="ownership"><OwnershipStory stories={stories} /></StoryPage>;
}
