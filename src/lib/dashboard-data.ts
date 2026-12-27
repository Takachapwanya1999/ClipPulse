import { pool } from "./prisma";

// All amounts cross the JSON boundary as fixed-scale decimal strings.
type Campaign = {
  id: string;
  title: string;
  podcastName: string;
  episodeOrDriveUrl: string;
  guidelines: string | null;
  cpmRate: string;
};

type Submission = {
  id: string;
  status: "PENDING" | "APPROVED" | "REJECTED" | "PAID";
  normalizedUrl: string;
  currentViews: number;
  verifiedViews: number;
  earnedAmount: string;
};

export type CreatorCampaign = Campaign & {
  status: "DRAFT" | "ACTIVE" | "PAUSED" | "COMPLETED";
  inviteCode: string;
  totalBudget: string;
  remainingBudget: string;
  submissions: (Submission & { platform: string; clipperName: string })[];
};

export type ClipperData = {
  campaigns: Campaign[];
  submissions: (Submission & {
    campaign: Pick<Campaign, "title" | "podcastName">;
    lastCheckedAt: string | null;
    snapshots: { id: string; viewCount: number; capturedAt: string }[];
  })[];
};

// Use one consistent PostgreSQL statement per dashboard. Scope the outer
// rows by the authenticated account and correlate each nested list by ID.
export async function creatorCampaigns(userId: string) {
  const result = await pool.query<CreatorCampaign>(`
    SELECT c.id, c.title, c."podcastName", c."episodeOrDriveUrl", c.guidelines,
           c.status, c."inviteCode", c."cpmRate"::text, c."totalBudget"::text, c."remainingBudget"::text,
           (SELECT coalesce(json_agg(clip), '[]') FROM (
             SELECT s.id, s.status, s.platform, s."normalizedUrl", s."currentViews",
                    s."verifiedViews", s."earnedAmount"::text,
                    coalesce(nullif(u.name,''), u.email) AS "clipperName"
             FROM "Submission" s JOIN "User" u ON u.id = s."clipperId"
             WHERE s."campaignId" = c.id ORDER BY s."createdAt" DESC, s.id
           ) clip) AS submissions
    FROM "Campaign" c WHERE c."creatorId" = $1 ORDER BY c."createdAt" DESC, c.id`, [userId]);
  return result.rows;
}

export async function clipperDashboard(userId: string) {
  const result = await pool.query<ClipperData>(`
    SELECT
      (SELECT coalesce(json_agg(brief), '[]') FROM (
        SELECT c.id, c.title, c."podcastName", c."episodeOrDriveUrl", c.guidelines, c."cpmRate"::text
        FROM "CampaignMember" m JOIN "Campaign" c ON c.id = m."campaignId"
        WHERE m."clipperId" = $1 AND c.status = 'ACTIVE' AND c."remainingBudget" > 0
        ORDER BY c."createdAt" DESC, c.id
      ) brief) AS campaigns,
      (SELECT coalesce(json_agg(clip), '[]') FROM (
        SELECT s.id, s.status, s."normalizedUrl", s."currentViews", s."verifiedViews",
               s."earnedAmount"::text, s."lastCheckedAt" AT TIME ZONE 'UTC' AS "lastCheckedAt",
               json_build_object('title', c.title, 'podcastName', c."podcastName") AS campaign,
               (SELECT coalesce(json_agg(v), '[]') FROM (
                  SELECT id, "viewCount", "capturedAt" AT TIME ZONE 'UTC' AS "capturedAt"
                  FROM "ViewSnapshot" WHERE "submissionId" = s.id
                  ORDER BY "capturedAt" DESC LIMIT 5
               ) v) AS snapshots
        FROM "Submission" s JOIN "Campaign" c ON c.id = s."campaignId"
        WHERE s."clipperId" = $1 ORDER BY s."createdAt" DESC, s.id
      ) clip) AS submissions`, [userId]);
  return result.rows[0];
}
