import assert from "node:assert/strict";
import test from "node:test";
import {
  InvalidSubmissionUrlError,
  normalizeSubmissionUrl,
} from "./submission-url";

test("normalizes YouTube Shorts links and removes tracking parameters", () => {
  assert.deepEqual(
    normalizeSubmissionUrl("https://www.youtube.com/shorts/abcdefghijk?feature=share"),
    {
      platform: "YOUTUBE_SHORTS",
      normalizedUrl: "https://youtube.com/shorts/abcdefghijk",
      platformVideoId: "abcdefghijk",
    },
  );
});

test("normalizes TikTok and Instagram aliases", () => {
  assert.equal(
    normalizeSubmissionUrl("https://www.tiktok.com/@Creator/video/123456789?x=1").normalizedUrl,
    "https://www.tiktok.com/@creator/video/123456789",
  );
  assert.equal(
    normalizeSubmissionUrl("https://instagram.com/reels/ABC_123/").normalizedUrl,
    "https://www.instagram.com/reel/ABC_123/",
  );
});

test("accepts TikTok short links without inventing a video id", () => {
  const result = normalizeSubmissionUrl("https://vm.tiktok.com/AbC123/?x=1");
  assert.equal(result.normalizedUrl, "https://vm.tiktok.com/AbC123");
  assert.equal(result.platformVideoId, null);
});

test("rejects unsupported, deceptive, and non-standard-port URLs", () => {
  assert.throws(
    () => normalizeSubmissionUrl("https://youtube.com.evil.test/shorts/abcdefghijk"),
    InvalidSubmissionUrlError,
  );
  assert.throws(
    () => normalizeSubmissionUrl("https://youtube.com:8443/shorts/abcdefghijk"),
    InvalidSubmissionUrlError,
  );
  assert.throws(
    () => normalizeSubmissionUrl("https://youtube.com/watch?v=abcdefghijk"),
    InvalidSubmissionUrlError,
  );
});
