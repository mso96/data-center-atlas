import { cache } from "react";
import { openRepository } from "@/data";
import { loadStories, type Stories } from "@/data/stories";

/** One read per request, shared by generateMetadata and the page. */
export const getStories = cache(async (): Promise<{ stories: Stories; demo: boolean }> => {
  const context = openRepository();
  try {
    return { stories: await loadStories(context.repository), demo: context.mode === "demo" };
  } finally { context.close(); }
});
