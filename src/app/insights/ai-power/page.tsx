import type { Metadata } from "next";
import { AiPowerStory, storyCopy, storyPaths } from "@/components/insights/stories";
import { StoryPage, storyMetadata } from "@/components/insights/story-page";
import { ogImages } from "@/lib/site";
import { getStories } from "../load-stories";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const { stories } = await getStories();
  const copy = storyCopy(stories).queue;
  return storyMetadata({ path: storyPaths.queue, title: copy.title, description: copy.description, image: ogImages.aiPower });
}

export default async function AiPowerPage() {
  const { stories, demo } = await getStories();
  return <StoryPage demo={demo}><AiPowerStory stories={stories} standalone /></StoryPage>;
}
