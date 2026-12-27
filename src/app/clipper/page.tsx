import { redirect } from "next/navigation";
import { deleteSubmission, joinCampaign, submitClip } from "@/app/actions";
import { auth } from "@/auth";
import { AppHeader } from "@/components/app-header";
import { centsToDecimal, decimalToCents } from "@/lib/domain/cpm";
import { prisma } from "@/lib/prisma";

function money(amount: { toFixed: (digits: number) => string }): string {
  return `$${amount.toFixed(2)}`;
}

export default async function ClipperDashboard({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const session = await auth();
  if (!session?.user) {
    redirect("/sign-in");
  }
  if (!session.user.onboardingComplete) {
    redirect("/onboarding");
  }
  if (session.user.role !== "CLIPPER") {
    redirect("/creator");
  }

  const [{ error }, campaigns, submissions] = await Promise.all([
    searchParams,
    prisma.campaign.findMany({
      where: {
        status: "ACTIVE",
        remainingBudget: { gt: 0 },
        members: { some: { clipperId: session.user.id } },
      },
      select: { id: true, title: true, podcastName: true, episodeOrDriveUrl: true, guidelines: true, cpmRate: true },
      orderBy: { createdAt: "desc" },
    }),
    prisma.submission.findMany({
      where: { clipperId: session.user.id },
      orderBy: { createdAt: "desc" },
      select: {
        id: true, status: true, normalizedUrl: true, currentViews: true,
        verifiedViews: true, earnedAmount: true, lastCheckedAt: true,
        campaign: { select: { title: true, podcastName: true } },
        snapshots: {
          select: { id: true, viewCount: true, capturedAt: true },
          orderBy: { capturedAt: "desc" }, take: 5,
        },
      },
    }),
  ]);
  const totalEarnedCents = submissions.reduce(
    (total, submission) => total + decimalToCents(submission.earnedAmount.toString()),
    0,
  );

  return (
    <main className="page-shell">
      <AppHeader name={session.user.name ?? null} role="CLIPPER" />
      {error ? <p className="notice notice-error">{error}</p> : null}
      <section>
        <p className="eyebrow">CLIPPER WORKSPACE</p>
        <h1>Your clips, tracked.</h1>
        <p className="muted">
          {submissions.length} submissions · ${centsToDecimal(totalEarnedCents)} earned from verified views
        </p>
      </section>

      <section className="card section">
        <h2>Join a private campaign</h2>
        <p className="muted">Ask the campaign creator for an invite code to access their campaign.</p>
        <form action={joinCampaign} className="inline-form">
          <div className="field">
            <label htmlFor="inviteCode">Invite code</label>
            <input id="inviteCode" name="inviteCode" minLength={20} maxLength={64} required />
          </div>
          <button className="button button-secondary" type="submit">Join campaign</button>
        </form>
      </section>

      <section className="card section">
        <h2>Submit a published clip</h2>
        <p className="muted">
          Duplicate links are blocked across the platform. Only YouTube Shorts, TikTok, and
          Instagram Reels links are accepted.
        </p>
        {campaigns.length === 0 ? (
          <div className="empty-state">There are no active campaigns with budget available.</div>
        ) : (
          <>
            {campaigns.map((campaign) => (
              <details key={campaign.id} className="section">
                <summary>{campaign.title} · Campaign brief</summary>
                <a href={campaign.episodeOrDriveUrl} target="_blank" rel="noreferrer">Open source material</a>
                {campaign.guidelines && <p style={{ whiteSpace: "pre-wrap" }}>{campaign.guidelines}</p>}
              </details>
            ))}
            <form action={submitClip} className="form-grid">
              <div className="field field-full">
                <label htmlFor="campaignId">Campaign</label>
                <select id="campaignId" name="campaignId" required defaultValue="">
                  <option value="" disabled>Select a campaign</option>
                  {campaigns.map((campaign) => (
                    <option key={campaign.id} value={campaign.id}>
                      {campaign.title} · {campaign.podcastName} · CPM ${campaign.cpmRate.toFixed(4)}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field field-full">
                <label htmlFor="rawUrl">Published clip URL</label>
                <input
                  id="rawUrl"
                  name="rawUrl"
                  type="url"
                  placeholder="https://www.youtube.com/shorts/..."
                  maxLength={2048}
                  required
                />
              </div>
              <div className="field-full">
                <button className="button button-primary" type="submit">Submit clip</button>
              </div>
            </form>
          </>
        )}
      </section>

      <section className="section">
        <div className="section-heading">
          <h2>Your submissions</h2>
        </div>
        {submissions.length === 0 ? (
          <div className="empty-state">Your submitted clips and review history will appear here.</div>
        ) : (
          <div className="grid">
            {submissions.map((submission) => (
              <article className="card campaign-card" key={submission.id}>
                <div className="card-heading">
                  <div>
                    <h3>{submission.campaign.title}</h3>
                    <p className="muted">{submission.campaign.podcastName}</p>
                  </div>
                  <span className={`status status-${submission.status.toLowerCase()}`}>
                    {submission.status}
                  </span>
                </div>
                <a className="fine-print" href={submission.normalizedUrl} target="_blank" rel="noreferrer">
                  Open submitted clip
                </a>
                <div className="campaign-meta">
                  <span>Current views: {submission.currentViews.toLocaleString()}</span>
                  <span>Verified: {submission.verifiedViews.toLocaleString()}</span>
                  <span>Earned: {money(submission.earnedAmount)}</span>
                </div>
                {submission.lastCheckedAt ? (
                  <p className="fine-print">
                    Last manually verified {submission.lastCheckedAt.toLocaleString()}
                  </p>
                ) : null}
                {submission.snapshots.length > 0 ? (
                  <details>
                    <summary className="muted">View snapshot history</summary>
                    <ul className="fine-print">
                      {submission.snapshots.map((snapshot) => (
                        <li key={snapshot.id}>
                          {snapshot.viewCount.toLocaleString()} views · {snapshot.capturedAt.toLocaleString()}
                        </li>
                      ))}
                    </ul>
                  </details>
                ) : null}
                {submission.status === "PENDING" ? (
                  <form action={deleteSubmission}>
                    <input type="hidden" name="submissionId" value={submission.id} />
                    <button className="button button-danger" type="submit">Remove pending submission</button>
                  </form>
                ) : null}
              </article>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}
