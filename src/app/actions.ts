"use server";

import { randomBytes } from "node:crypto";
import { Prisma } from "@/generated/prisma/client";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { auth } from "@/auth";
import { calculateEarningsCents, centsToDecimal, decimalToCents } from "@/lib/domain/cpm";
import { InvalidSubmissionUrlError, normalizeSubmissionUrl } from "@/lib/domain/submission-url";
import { prisma } from "@/lib/prisma";
import { simulatedViews } from "@/lib/domain/youtube-demo";
import { publicViewCount, youtubeStaging } from "@/lib/domain/youtube";

type DashboardRole = "CREATOR" | "CLIPPER";

const campaignInput = z.object({
  title: z.string().trim().min(3).max(120),
  podcastName: z.string().trim().min(1).max(120),
  episodeOrDriveUrl: z
    .string()
    .trim()
    .url()
    .max(2048)
    .refine((value) => {
      if (!/^https?:\/\//.test(value) || !URL.canParse(value)) return false;
      const url = new URL(value);
      return !url.username && !url.password;
    }),
  cpmRate: z.string().regex(/^\d{1,6}(?:\.\d{1,4})?$/),
  totalBudget: z
    .string()
    .regex(/^\d{1,10}(?:\.\d{1,2})?$/)
    .refine((value) => {
      try {
        return decimalToCents(value) > 0;
      } catch {
        return false;
      }
    }),
  guidelines: z.string().trim().max(5000),
});

function fail(path: string, message: string): never {
  redirect(`${path}?error=${encodeURIComponent(message)}`);
}

async function requireRole(role: DashboardRole): Promise<string> {
  const session = await auth();
  if (!session?.user?.id) {
    redirect("/sign-in");
  }
  if (!session.user.onboardingComplete) {
    redirect("/onboarding");
  }
  if (session.user.role !== role) {
    redirect("/");
  }
  return session.user.id;
}

function isUniqueConstraintError(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === "P2002"
  );
}

export async function createCampaign(formData: FormData): Promise<void> {
  const creatorId = await requireRole("CREATOR");
  const parsed = campaignInput.safeParse({
    title: formData.get("title"),
    podcastName: formData.get("podcastName"),
    episodeOrDriveUrl: formData.get("episodeOrDriveUrl"),
    cpmRate: formData.get("cpmRate"),
    totalBudget: formData.get("totalBudget"),
    guidelines: formData.get("guidelines") ?? "",
  });
  if (!parsed.success) {
    fail("/creator", "Check the campaign details and try again.");
  }
  if (Number(parsed.data.cpmRate) <= 0) {
    fail("/creator", "CPM rate must be greater than zero.");
  }

  const budget = new Prisma.Decimal(parsed.data.totalBudget);
  await prisma.campaign.create({
    data: {
      creatorId,
      inviteCode: randomBytes(18).toString("base64url"),
      title: parsed.data.title,
      podcastName: parsed.data.podcastName,
      episodeOrDriveUrl: parsed.data.episodeOrDriveUrl,
      cpmRate: new Prisma.Decimal(parsed.data.cpmRate),
      totalBudget: budget,
      remainingBudget: budget,
      guidelines: parsed.data.guidelines || null,
    },
  });
  revalidatePath("/creator");
  revalidatePath("/");
}

export async function updateCampaign(formData: FormData): Promise<void> {
  const creatorId = await requireRole("CREATOR");
  const campaignId = z.string().uuid().safeParse(formData.get("campaignId"));
  const parsed = campaignInput.safeParse({
    title: formData.get("title"),
    podcastName: formData.get("podcastName"),
    episodeOrDriveUrl: formData.get("episodeOrDriveUrl"),
    cpmRate: formData.get("cpmRate"),
    totalBudget: formData.get("totalBudget"),
    guidelines: formData.get("guidelines") ?? "",
  });
  if (!campaignId.success || !parsed.success) {
    fail("/creator", "Check the campaign details and try again.");
  }
  if (Number(parsed.data.cpmRate) <= 0) {
    fail("/creator", "CPM rate must be greater than zero.");
  }

  const budget = new Prisma.Decimal(parsed.data.totalBudget);
  const result = await prisma.campaign.updateMany({
    where: { id: campaignId.data, creatorId, status: "DRAFT", submissions: { none: {} } },
    data: {
      title: parsed.data.title,
      podcastName: parsed.data.podcastName,
      episodeOrDriveUrl: parsed.data.episodeOrDriveUrl,
      cpmRate: new Prisma.Decimal(parsed.data.cpmRate),
      totalBudget: budget,
      remainingBudget: budget,
      guidelines: parsed.data.guidelines || null,
    },
  });
  if (!result.count) {
    fail("/creator", "Only draft campaigns without submissions can be edited.");
  }
  revalidatePath("/creator");
  revalidatePath("/");
}

export async function deleteCampaign(formData: FormData): Promise<void> {
  const creatorId = await requireRole("CREATOR");
  const campaignId = z.string().uuid().safeParse(formData.get("campaignId"));
  if (!campaignId.success) {
    fail("/creator", "Invalid campaign.");
  }

  const result = await prisma.campaign.deleteMany({
    where: { id: campaignId.data, creatorId, status: "DRAFT", submissions: { none: {} } },
  });
  if (!result.count) {
    fail("/creator", "Only draft campaigns without submissions can be deleted.");
  }
  revalidatePath("/creator");
  revalidatePath("/");
}

export async function changeCampaignStatus(formData: FormData): Promise<void> {
  const creatorId = await requireRole("CREATOR");
  const campaignId = z.string().uuid().safeParse(formData.get("campaignId"));
  const nextStatus = z
    .enum(["ACTIVE", "PAUSED", "COMPLETED"])
    .safeParse(formData.get("status"));
  if (!campaignId.success || !nextStatus.success) {
    fail("/creator", "Invalid campaign status.");
  }

  const campaign = await prisma.campaign.findFirst({
    where: { id: campaignId.data, creatorId },
    select: { id: true, status: true },
  });
  if (!campaign) {
    fail("/creator", "Campaign not found.");
  }

  const allowed: Record<string, string[]> = {
    DRAFT: ["ACTIVE"],
    ACTIVE: ["PAUSED", "COMPLETED"],
    PAUSED: ["ACTIVE", "COMPLETED"],
    COMPLETED: [],
  };
  if (!allowed[campaign.status]?.includes(nextStatus.data)) {
    fail("/creator", "That campaign status change is not allowed.");
  }

  const result = await prisma.campaign.updateMany({
    where: { id: campaign.id, creatorId, status: campaign.status },
    data: { status: nextStatus.data },
  });
  if (!result.count) fail("/creator", "Campaign status changed. Refresh and try again.");
  revalidatePath("/creator");
  revalidatePath("/clipper");
  revalidatePath("/");
}

export async function submitClip(formData: FormData): Promise<void> {
  const clipperId = await requireRole("CLIPPER");
  const campaignId = z.string().uuid().safeParse(formData.get("campaignId"));
  const rawUrl = z.string().trim().min(1).max(2048).safeParse(formData.get("rawUrl"));
  if (!campaignId.success || !rawUrl.success) {
    fail("/clipper", "Choose a campaign and enter a valid link.");
  }

  let normalized;
  try {
    normalized = normalizeSubmissionUrl(rawUrl.data);
  } catch (error) {
    if (error instanceof InvalidSubmissionUrlError) {
      fail("/clipper", error.message);
    }
    throw error;
  }

  try {
    await prisma.$transaction(async tx => {
      const accepting = await tx.$queryRaw<{ id: string }[]>`
        SELECT c.id FROM "Campaign" c
        JOIN "CampaignMember" m ON m."campaignId" = c.id
        WHERE c.id = ${campaignId.data}::uuid AND m."clipperId" = ${clipperId}::uuid
          AND c.status = 'ACTIVE' AND c."remainingBudget" > 0 FOR SHARE OF c, m`;
      if (!accepting.length) fail("/clipper", "This campaign is not accepting submissions.");
      // A TikTok username can change without changing the video ID.
      const { platform, platformVideoId, normalizedUrl } = normalized;
      if (platform === "TIKTOK" && platformVideoId) {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(7541, hashtext(${platformVideoId}))`;
        if (await tx.submission.findFirst({ where: { platform, platformVideoId }, select: { id: true } })) {
          fail("/clipper", "This link has already been submitted.");
        }
      }
      const demo = platform === "YOUTUBE_SHORTS" ? simulatedViews(platformVideoId) : null;
      if (demo !== null && !youtubeStaging()) fail("/clipper", "Test links are reserved for staging.");
      await tx.submission.create({
        data: { campaignId: campaignId.data, clipperId, platform, rawUrl: rawUrl.data, normalizedUrl, platformVideoId,
          currentViews: demo ?? 0 },
      });
    });
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      fail("/clipper", "This link has already been submitted.");
    }
    throw error;
  }
  revalidatePath("/clipper");
  revalidatePath("/creator");
  revalidatePath("/");
}

export async function joinCampaign(formData: FormData): Promise<void> {
  const clipperId = await requireRole("CLIPPER");
  const inviteCode = z.string().trim().min(20).max(64).safeParse(formData.get("inviteCode"));
  if (!inviteCode.success) {
    fail("/clipper", "Enter a valid campaign invite code.");
  }

  try {
    await prisma.$transaction(async tx => {
      const [campaign] = await tx.$queryRaw<{ id: string }[]>`
        SELECT id FROM "Campaign" WHERE "inviteCode" = ${inviteCode.data}
          AND status = 'ACTIVE' AND "remainingBudget" > 0 FOR SHARE`;
      if (!campaign) fail("/clipper", "This invite is invalid or the campaign is no longer accepting clippers.");
      await tx.campaignMember.create({ data: { campaignId: campaign.id, clipperId } });
    });
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      fail("/clipper", "You already joined this campaign.");
    }
    throw error;
  }
  revalidatePath("/clipper");
  revalidatePath("/creator");
  revalidatePath("/");
}

export async function deleteSubmission(formData: FormData): Promise<void> {
  const clipperId = await requireRole("CLIPPER");
  const submissionId = z.string().uuid().safeParse(formData.get("submissionId"));
  if (!submissionId.success) {
    fail("/clipper", "Invalid submission.");
  }

  const result = await prisma.submission.deleteMany({
    where: { id: submissionId.data, clipperId, status: "PENDING" },
  });
  if (result.count === 0) {
    fail("/clipper", "Only your pending submissions can be removed.");
  }
  revalidatePath("/clipper");
  revalidatePath("/creator");
  revalidatePath("/");
}

export async function checkYoutube(id: string): Promise<string> {
  const creatorId = await requireRole("CREATOR");
  if (!youtubeStaging() || !z.string().uuid().safeParse(id).success) return "Check unavailable.";
  const key = process.env.YOUTUBE_API_KEY;
  if (!key) return "Live checks disabled. Staging needs a YouTube API key.";
  const clip = await prisma.submission.findFirst({
    where: { id, platform: "YOUTUBE_SHORTS", campaign: { creatorId }, status: { in: ["PENDING", "APPROVED"] } },
    select: { platformVideoId: true },
  });
  const count = clip?.platformVideoId && await publicViewCount(clip.platformVideoId, key);
  return count == null ? "YouTube count unavailable. Check the video or try again."
    : "YouTube reports " + BigInt(count).toLocaleString("en-US") + " public views. Display only.";
}

export async function recordVerifiedViews(formData: FormData): Promise<void> {
  const creatorId = await requireRole("CREATOR");
  const submissionId = z.string().uuid().safeParse(formData.get("submissionId"));
  const views = z.string().regex(/^\d+$/)
    .transform(Number)
    .pipe(z.number().int().min(0).max(2_147_483_647))
    .safeParse(formData.get("verifiedViews"));
  if (!submissionId.success) {
    fail("/creator", "Enter a valid non-negative view count.");
  }

  await prisma.$transaction(
    async (tx) => {
      // Serialize reviews sharing a budget and exclude payment until commit.
      // Read balances only after both locks have been acquired.
      const locked = await tx.$queryRaw<{ id: string }[]>`
        SELECT s.id FROM "Submission" s
        JOIN "Campaign" c ON c.id = s."campaignId"
        WHERE s.id = ${submissionId.data}::uuid AND c."creatorId" = ${creatorId}::uuid
        FOR UPDATE OF c, s`;
      if (!locked.length) fail("/creator", "This submission is no longer available for review.");
      const submission = await tx.submission.findFirst({
        where: {
          id: submissionId.data,
          campaign: { creatorId },
          status: { in: ["PENDING", "APPROVED"] },
        },
        include: { campaign: true },
      });
      if (!submission) {
        fail("/creator", "This submission is no longer available for review.");
      }
      let count = views.data;
      if (submission.platform === "YOUTUBE_SHORTS" && !youtubeStaging() &&
          simulatedViews(submission.platformVideoId) !== null) {
        fail("/creator", "Test clips cannot be approved here.");
      }
      if (youtubeStaging() && submission.platform === "YOUTUBE_SHORTS") {
        const demo = simulatedViews(submission.platformVideoId);
        if (demo === null) fail("/creator", "Live YouTube counts are for display only.");
        count = demo;
      }
      if (count === undefined) fail("/creator", "Enter a valid non-negative view count.");
      if (count < submission.verifiedViews) {
        fail("/creator", "Verified views cannot be reduced.");
      }
      if (submission.status === "APPROVED" && count === submission.verifiedViews) return;

      const earnedCents = calculateEarningsCents(
        count,
        submission.campaign.cpmRate.toString(),
      );
      const previousEarnedCents = decimalToCents(submission.earnedAmount.toString());
      const additionalEarnings = earnedCents - previousEarnedCents;
      const remainingCents = decimalToCents(submission.campaign.remainingBudget.toString());
      if (additionalEarnings < 0) {
        fail("/creator", "Calculated earnings cannot be lower than the amount already allocated.");
      }
      if (additionalEarnings > remainingCents) {
        fail("/creator", "This view count would exceed the campaign's remaining budget.");
      }

      await tx.campaign.update({
        where: { id: submission.campaignId },
        data: {
          remainingBudget: new Prisma.Decimal(
            centsToDecimal(remainingCents - additionalEarnings),
          ),
        },
      });
      await tx.submission.update({
        where: { id: submission.id },
        data: {
          currentViews: count,
          verifiedViews: count,
          earnedAmount: new Prisma.Decimal(centsToDecimal(earnedCents)),
          status: "APPROVED",
          lastCheckedAt: new Date(),
          snapshots: {
            create: { viewCount: count },
          },
        },
      });
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
  ).catch((error: unknown) => {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2034") {
      fail("/creator", "Another review changed the budget. Check the latest balance and try again.");
    }
    throw error;
  });
  revalidatePath("/creator");
  revalidatePath("/clipper");
  revalidatePath("/");
}

export async function rejectSubmission(formData: FormData): Promise<void> {
  const creatorId = await requireRole("CREATOR");
  const submissionId = z.string().uuid().safeParse(formData.get("submissionId"));
  if (!submissionId.success) {
    fail("/creator", "Invalid submission.");
  }

  const result = await prisma.submission.updateMany({
    where: {
      id: submissionId.data,
      campaign: { creatorId },
      status: "PENDING",
    },
    data: { status: "REJECTED" },
  });
  if (result.count === 0) {
    fail("/creator", "Only pending submissions can be rejected.");
  }
  revalidatePath("/creator");
  revalidatePath("/clipper");
  revalidatePath("/");
}

export async function markSubmissionPaid(formData: FormData): Promise<void> {
  const creatorId = await requireRole("CREATOR");
  const submissionId = z.string().uuid().safeParse(formData.get("submissionId"));
  if (!submissionId.success) {
    fail("/creator", "Invalid submission.");
  }

  const views = z.string().regex(/^\d{1,10}$/).transform(Number)
    .pipe(z.number().max(2_147_483_647)).safeParse(formData.get("expectedViews"));
  const amount = z.string().regex(/^\d{1,10}\.\d{2}$/).safeParse(formData.get("expectedAmount"));
  if (!views.success || !amount.success) fail("/creator", "Check the latest earnings before recording payment.");
  const clip = await prisma.submission.findFirst({
    where: { id: submissionId.data, campaign: { creatorId } },
    select: { platform: true, platformVideoId: true },
  });
  if (!clip || (clip.platform === "YOUTUBE_SHORTS" && simulatedViews(clip.platformVideoId) !== null)) {
    fail("/creator", "This submission is unavailable for payment.");
  }
  const expected = {
    ...clip,
    id: submissionId.data,
    campaign: { creatorId },
    verifiedViews: views.data,
    earnedAmount: new Prisma.Decimal(amount.data),
  };
  const result = await prisma.submission.updateMany({
    where: { ...expected, status: "APPROVED" },
    data: { status: "PAID" },
  });
  if (!result.count && !await prisma.submission.findFirst({
    where: { ...expected, status: "PAID" }, select: { id: true },
  })) {
    fail("/creator", "The review changed. Check the latest earnings before recording payment.");
  }
  revalidatePath("/creator");
  revalidatePath("/clipper");
  revalidatePath("/");
}
