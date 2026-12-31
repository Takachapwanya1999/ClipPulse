import { simulatedViews } from "./youtube-demo";
import { z } from "zod";

export function youtubeStaging() {
  return (process.env.VERCEL_ENV === "preview" &&
    process.env.NEON_PROJECT_ID === "autumn-frog-23465979") ||
    (!process.env.VERCEL && process.env.AUTH_GOOGLE_ID === "clippulse-test" &&
      process.env.AUTH_URL === "http://localhost:3219");
}

const responseSchema = z.object({
  items: z.array(z.object({
    id: z.string(),
    status: z.object({ privacyStatus: z.literal("public"), uploadStatus: z.literal("processed") }),
    statistics: z.object({ viewCount: z.string().regex(/^\d{1,20}$/) }),
  })).length(1),
});

// This result is for display only. Do not persist it or pass it to the CPM ledger.
export async function publicViewCount(id: string, key: string, request = fetch) {
  if (!key || !/^[\w-]{11}$/.test(id) || simulatedViews(id) !== null) return null;
  const url = new URL("https://www.googleapis.com/youtube/v3/videos");
  url.searchParams.set("part", "statistics,status");
  url.searchParams.set("id", id);
  url.searchParams.set("fields", "items(id,status(privacyStatus,uploadStatus),statistics(viewCount))");
  try {
    const response = await request(url, {
      headers: { "X-Goog-Api-Key": key },
      redirect: "error", cache: "no-store", signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) return null;
    const parsed = responseSchema.safeParse(await response.json());
    if (!parsed.success) return null;
    const item = parsed.data.items[0];
    return item.id === id ? item.statistics.viewCount : null;
  } catch {
    return null;
  }
}
