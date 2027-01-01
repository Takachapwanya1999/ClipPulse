"use client";

import { isDemoUrl } from "@/lib/domain/youtube-demo";

import type { ClipperData } from "@/lib/dashboard-data";
import { useDashboard } from "@/components/dashboard-updates";
import { deleteSubmission, joinCampaign, submitClip } from "@/app/actions";
import { AppHeader } from "@/components/app-header";
import { centsToDecimal, decimalToCents } from "@/lib/domain/cpm";

const utcFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: "UTC", year: "numeric", month: "numeric", day: "numeric",
  hour: "numeric", minute: "2-digit", second: "2-digit",
});

function money(amount: string) {
  return `$${amount}`;
}

type Props = { youtube: boolean; initial: ClipperData; userId: string; name: string | null; error?: string };

export function ClipperView({ youtube, name, error, initial, userId }: Props) {
  const { campaigns, submissions } = useDashboard(userId, "CLIPPER", initial);
  const totalEarnedCents = submissions.filter(s => !isDemoUrl(s.normalizedUrl)).reduce(
    (total, submission) => total + decimalToCents(submission.earnedAmount),
    0,
  );

  return (
    <main className="page-shell">
      <AppHeader name={name} role="CLIPPER" />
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
                      {campaign.title} · {campaign.podcastName} · CPM ${campaign.cpmRate}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field field-full">
                <label htmlFor="rawUrl">Published clip URL</label>
                {youtube && <p className="fine-print">For simulated earnings use https://youtube.com/shorts/CPdemo01000 (1,000 test views). Change the last five digits for another count. Real YouTube links are display only.</p>}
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
            <form id="remove-clip" action={deleteSubmission} hidden />
            {submissions.map((submission) => (
              <article className="card campaign-card submission-card" key={submission.id}>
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
                  <span>{isDemoUrl(submission.normalizedUrl) ? "Simulated" : "Current"} views: {submission.currentViews.toLocaleString("en-US")}</span>
                  <span>Verified: {submission.verifiedViews.toLocaleString("en-US")}</span>
                  <span>{isDemoUrl(submission.normalizedUrl) ? "Simulated" : "Earned"}: {money(submission.earnedAmount)}</span>
                </div>
                {submission.lastCheckedAt ? (
                  <p className="fine-print">
                    Last manually verified {utcFormatter.format(new Date(submission.lastCheckedAt))} UTC
                  </p>
                ) : null}
                {submission.snapshots.length > 0 ? (
                  <details>
                    <summary className="muted">View snapshot history</summary>
                    <ul className="fine-print">
                      {submission.snapshots.map((snapshot) => (
                        <li key={snapshot.id}>
                          {snapshot.viewCount.toLocaleString("en-US")} views · {utcFormatter.format(new Date(snapshot.capturedAt))} UTC
                        </li>
                      ))}
                    </ul>
                  </details>
                ) : null}
                {submission.status === "PENDING" ? (
                  <button className="button button-danger" type="submit" form="remove-clip"
                    name="submissionId" value={submission.id}>Remove pending submission</button>
                ) : null}
              </article>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}
