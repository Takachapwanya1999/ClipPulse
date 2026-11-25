export type SubmissionPlatform =
  | "YOUTUBE_SHORTS"
  | "TIKTOK"
  | "INSTAGRAM_REELS";

export interface NormalizedSubmissionUrl {
  platform: SubmissionPlatform;
  normalizedUrl: string;
  platformVideoId: string | null;
}

export class InvalidSubmissionUrlError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InvalidSubmissionUrlError";
  }
}

const YOUTUBE_HOSTS = new Set(["youtube.com", "www.youtube.com", "m.youtube.com"]);
const TIKTOK_HOSTS = new Set([
  "tiktok.com",
  "www.tiktok.com",
  "m.tiktok.com",
  "vm.tiktok.com",
  "vt.tiktok.com",
]);
const INSTAGRAM_HOSTS = new Set([
  "instagram.com",
  "www.instagram.com",
  "m.instagram.com",
]);

function parseHttpUrl(rawUrl: string): URL {
  let url: URL;

  try {
    url = new URL(rawUrl.trim());
  } catch {
    throw new InvalidSubmissionUrlError("Enter a valid absolute URL.");
  }

  if (
    (url.protocol !== "http:" && url.protocol !== "https:") ||
    url.username !== "" ||
    url.password !== "" ||
    url.port !== ""
  ) {
    throw new InvalidSubmissionUrlError("Only public HTTP(S) links are supported.");
  }

  return url;
}

function trimTrailingSlashes(path: string): string {
  return path.replace(/\/+$/, "");
}

export function normalizeSubmissionUrl(rawUrl: string): NormalizedSubmissionUrl {
  const url = parseHttpUrl(rawUrl);
  const host = url.hostname.toLowerCase();
  const path = trimTrailingSlashes(url.pathname);

  if (YOUTUBE_HOSTS.has(host)) {
    const match = /^\/shorts\/([A-Za-z0-9_-]{11})$/.exec(path);
    if (!match) {
      throw new InvalidSubmissionUrlError(
        "Use a YouTube Shorts link in the form youtube.com/shorts/{videoId}.",
      );
    }

    return {
      platform: "YOUTUBE_SHORTS",
      normalizedUrl: `https://youtube.com/shorts/${match[1]}`,
      platformVideoId: match[1],
    };
  }

  if (TIKTOK_HOSTS.has(host)) {
    const videoMatch = /^\/@([A-Za-z0-9._]+)\/video\/(\d+)$/.exec(path);
    if (videoMatch) {
      return {
        platform: "TIKTOK",
        normalizedUrl: `https://www.tiktok.com/@${videoMatch[1].toLowerCase()}/video/${videoMatch[2]}`,
        platformVideoId: videoMatch[2],
      };
    }

    if (
      (host === "vm.tiktok.com" || host === "vt.tiktok.com") &&
      /^\/[A-Za-z0-9]+$/.test(path)
    ) {
      return {
        platform: "TIKTOK",
        normalizedUrl: `https://${host}${path}`,
        platformVideoId: null,
      };
    }

    throw new InvalidSubmissionUrlError(
      "Use a TikTok video link in the form tiktok.com/@user/video/{videoId}.",
    );
  }

  if (INSTAGRAM_HOSTS.has(host)) {
    const match = /^\/reels?\/([A-Za-z0-9_-]+)$/.exec(path);
    if (!match) {
      throw new InvalidSubmissionUrlError(
        "Use an Instagram Reel link in the form instagram.com/reel/{shortcode}.",
      );
    }

    return {
      platform: "INSTAGRAM_REELS",
      normalizedUrl: `https://www.instagram.com/reel/${match[1]}/`,
      platformVideoId: match[1],
    };
  }

  throw new InvalidSubmissionUrlError(
    "Supported platforms are YouTube Shorts, TikTok, and Instagram Reels.",
  );
}
