import "dotenv/config";
import { Prisma } from "../src/generated/prisma/client";
import { randomBytes } from "node:crypto";
import { prisma } from "../src/lib/prisma";

async function main(): Promise<void> {
  if (process.env.NODE_ENV === "production") {
    throw new Error("The development seed is disabled in production.");
  }

  const creatorEmail = process.env.SEED_CREATOR_EMAIL?.trim().toLowerCase();
  const clipperEmail = process.env.SEED_CLIPPER_EMAIL?.trim().toLowerCase();
  if (!creatorEmail || !clipperEmail || creatorEmail === clipperEmail) {
    throw new Error("Set distinct SEED_CREATOR_EMAIL and SEED_CLIPPER_EMAIL values.");
  }

  const creator = await prisma.user.upsert({
    where: { email: creatorEmail },
    update: { name: "Demo Creator", role: "CREATOR", onboardingComplete: true },
    create: {
      email: creatorEmail,
      name: "Demo Creator",
      role: "CREATOR",
      onboardingComplete: true,
    },
  });
  await prisma.user.upsert({
    where: { email: clipperEmail },
    update: { name: "Demo Clipper", role: "CLIPPER", onboardingComplete: true },
    create: {
      email: clipperEmail,
      name: "Demo Clipper",
      role: "CLIPPER",
      onboardingComplete: true,
    },
  });

  const existingCampaign = await prisma.campaign.findFirst({
    where: { creatorId: creator.id, title: "Podcast launch campaign" },
  });
  if (!existingCampaign) {
    await prisma.campaign.create({
      data: {
        creatorId: creator.id,
        inviteCode: randomBytes(18).toString("base64url"),
        title: "Podcast launch campaign",
        podcastName: "The ClipPulse Podcast",
        episodeOrDriveUrl: "https://example.com/episode",
        cpmRate: new Prisma.Decimal("5.00"),
        totalBudget: new Prisma.Decimal("500.00"),
        remainingBudget: new Prisma.Decimal("500.00"),
        status: "ACTIVE",
        guidelines: "Submit original short-form clips from the episode.",
      },
    });
  }
}

main()
  .catch((error: unknown) => {
    console.error("Seed failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
