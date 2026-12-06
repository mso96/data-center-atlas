import type { Metadata } from "next";
import { HomesStory, storyCopy, storyPaths } from "@/components/insights/stories";
import { StoryPage, storyMetadata } from "@/components/insights/story-page";
import { ogImages } from "@/lib/site";
import { getStories } from "../load-stories";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const { stories } = await getStories();
  const copy = storyCopy(stories).homes;
  return storyMetadata({ path: storyPaths.homes, title: copy.title, description: copy.description, image: ogImages.homes });
}

export default async function HomesPage() {
  const { stories, demo } = await getStories();
  return <StoryPage demo={demo}><HomesStory stories={stories} standalone /></StoryPage>;
}
