-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "UserRole" AS ENUM ('CREATOR', 'CLIPPER');

-- CreateEnum
CREATE TYPE "CampaignStatus" AS ENUM ('DRAFT', 'ACTIVE', 'PAUSED', 'COMPLETED');

-- CreateEnum
CREATE TYPE "SubmissionPlatform" AS ENUM ('YOUTUBE_SHORTS', 'TIKTOK', 'INSTAGRAM_REELS');

-- CreateEnum
CREATE TYPE "SubmissionStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'PAID');

-- CreateTable
CREATE TABLE "User" (
    "id" UUID NOT NULL,
    "name" TEXT,
    "email" TEXT NOT NULL,
    "emailVerified" TIMESTAMP(3),
    "image" TEXT,
    "role" "UserRole" NOT NULL DEFAULT 'CLIPPER',
    "onboardingComplete" BOOLEAN NOT NULL DEFAULT false,
    "payoutHandle" TEXT,
    "payoutMethod" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Account" (
    "id" TEXT NOT NULL,
    "userId" UUID NOT NULL,
    "type" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "providerAccountId" TEXT NOT NULL,
    "refresh_token" TEXT,
    "access_token" TEXT,
    "expires_at" INTEGER,
    "token_type" TEXT,
    "scope" TEXT,
    "id_token" TEXT,
    "session_state" TEXT,

    CONSTRAINT "Account_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Session" (
    "id" TEXT NOT NULL,
    "sessionToken" TEXT NOT NULL,
    "userId" UUID NOT NULL,
    "expires" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Session_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VerificationToken" (
    "identifier" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "expires" TIMESTAMP(3) NOT NULL
);

-- CreateTable
CREATE TABLE "Campaign" (
    "id" UUID NOT NULL,
    "creatorId" UUID NOT NULL,
    "inviteCode" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "podcastName" TEXT NOT NULL,
    "episodeOrDriveUrl" TEXT NOT NULL,
    "cpmRate" DECIMAL(10,4) NOT NULL,
    "totalBudget" DECIMAL(12,2) NOT NULL,
    "remainingBudget" DECIMAL(12,2) NOT NULL,
    "status" "CampaignStatus" NOT NULL DEFAULT 'DRAFT',
    "guidelines" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Campaign_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CampaignMember" (
    "id" UUID NOT NULL,
    "campaignId" UUID NOT NULL,
    "clipperId" UUID NOT NULL,
    "joinedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CampaignMember_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Submission" (
    "id" UUID NOT NULL,
    "campaignId" UUID NOT NULL,
    "clipperId" UUID NOT NULL,
    "platform" "SubmissionPlatform" NOT NULL,
    "rawUrl" TEXT NOT NULL,
    "normalizedUrl" TEXT NOT NULL,
    "platformVideoId" TEXT,
    "currentViews" INTEGER NOT NULL DEFAULT 0,
    "verifiedViews" INTEGER NOT NULL DEFAULT 0,
    "earnedAmount" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "status" "SubmissionStatus" NOT NULL DEFAULT 'PENDING',
    "lastCheckedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Submission_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ViewSnapshot" (
    "id" UUID NOT NULL,
    "submissionId" UUID NOT NULL,
    "viewCount" INTEGER NOT NULL,
    "capturedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ViewSnapshot_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE INDEX "User_role_createdAt_idx" ON "User"("role", "createdAt");

-- CreateIndex
CREATE INDEX "Account_userId_idx" ON "Account"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "Account_provider_providerAccountId_key" ON "Account"("provider", "providerAccountId");

-- CreateIndex
CREATE UNIQUE INDEX "Session_sessionToken_key" ON "Session"("sessionToken");

-- CreateIndex
CREATE INDEX "Session_userId_idx" ON "Session"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "VerificationToken_token_key" ON "VerificationToken"("token");

-- CreateIndex
CREATE UNIQUE INDEX "VerificationToken_identifier_token_key" ON "VerificationToken"("identifier", "token");

-- CreateIndex
CREATE UNIQUE INDEX "Campaign_inviteCode_key" ON "Campaign"("inviteCode");

-- CreateIndex
CREATE INDEX "Campaign_creatorId_status_createdAt_idx" ON "Campaign"("creatorId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "Campaign_status_createdAt_idx" ON "Campaign"("status", "createdAt");

-- CreateIndex
CREATE INDEX "CampaignMember_clipperId_joinedAt_idx" ON "CampaignMember"("clipperId", "joinedAt");

-- CreateIndex
CREATE UNIQUE INDEX "CampaignMember_campaignId_clipperId_key" ON "CampaignMember"("campaignId", "clipperId");

-- CreateIndex
CREATE UNIQUE INDEX "Submission_normalizedUrl_key" ON "Submission"("normalizedUrl");

-- CreateIndex
CREATE INDEX "Submission_campaignId_status_createdAt_idx" ON "Submission"("campaignId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "Submission_clipperId_status_createdAt_idx" ON "Submission"("clipperId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "Submission_platform_platformVideoId_idx" ON "Submission"("platform", "platformVideoId");

-- CreateIndex
CREATE INDEX "ViewSnapshot_submissionId_capturedAt_idx" ON "ViewSnapshot"("submissionId", "capturedAt");

-- AddForeignKey
ALTER TABLE "Account" ADD CONSTRAINT "Account_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Session" ADD CONSTRAINT "Session_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Campaign" ADD CONSTRAINT "Campaign_creatorId_fkey" FOREIGN KEY ("creatorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CampaignMember" ADD CONSTRAINT "CampaignMember_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CampaignMember" ADD CONSTRAINT "CampaignMember_clipperId_fkey" FOREIGN KEY ("clipperId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Submission" ADD CONSTRAINT "Submission_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Submission" ADD CONSTRAINT "Submission_clipperId_fkey" FOREIGN KEY ("clipperId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ViewSnapshot" ADD CONSTRAINT "ViewSnapshot_submissionId_fkey" FOREIGN KEY ("submissionId") REFERENCES "Submission"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "Campaign"
ADD CONSTRAINT "Campaign_cpmRate_positive" CHECK ("cpmRate" > 0),
ADD CONSTRAINT "Campaign_totalBudget_positive" CHECK ("totalBudget" > 0),
ADD CONSTRAINT "Campaign_remainingBudget_range" CHECK (
    "remainingBudget" >= 0 AND "remainingBudget" <= "totalBudget"
);

ALTER TABLE "Submission"
ADD CONSTRAINT "Submission_views_nonnegative" CHECK (
    "currentViews" >= 0 AND "verifiedViews" >= 0
),
ADD CONSTRAINT "Submission_verifiedViews_lte_currentViews" CHECK (
    "verifiedViews" <= "currentViews"
),
ADD CONSTRAINT "Submission_earnedAmount_nonnegative" CHECK ("earnedAmount" >= 0);

ALTER TABLE "ViewSnapshot"
ADD CONSTRAINT "ViewSnapshot_viewCount_nonnegative" CHECK ("viewCount" >= 0);
