import { redirect } from "next/navigation";
import {
  changeCampaignStatus,
  createCampaign,
  deleteCampaign,
  markSubmissionPaid,
  recordVerifiedViews,
  rejectSubmission,
  updateCampaign,
} from "@/app/actions";
import { auth } from "@/auth";
import { AppHeader } from "@/components/app-header";
import { prisma } from "@/lib/prisma";

function money(amount: { toFixed: (digits: number) => string }): string {
  return `$${amount.toFixed(2)}`;
}

export default async function CreatorDashboard({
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
  if (session.user.role !== "CREATOR") {
    redirect("/clipper");
  }

  const [{ error }, campaigns] = await Promise.all([
    searchParams,
    prisma.campaign.findMany({
      where: { creatorId: session.user.id },
      orderBy: { createdAt: "desc" },
      include: {
        submissions: {
          orderBy: { createdAt: "desc" },
          select: {
            id: true, status: true, platform: true, normalizedUrl: true,
            currentViews: true, verifiedViews: true, earnedAmount: true,
            clipper: { select: { name: true, email: true } },
          },
        },
      },
    }),
  ]);
  const submissionCount = campaigns.reduce((total, campaign) => total + campaign.submissions.length, 0);

  return (
    <main className="page-shell">
      <AppHeader name={session.user.name ?? null} role="CREATOR" />
      {error ? <p className="notice notice-error">{error}</p> : null}
      <section>
        <p className="eyebrow">CREATOR WORKSPACE</p>
        <div className="section-heading">
          <div>
            <h1>Your campaigns</h1>
            <p className="muted">
              {campaigns.length} {campaigns.length === 1 ? "campaign" : "campaigns"} ·{" "}
              {submissionCount} submissions
            </p>
          </div>
        </div>
      </section>

      <section className="card section">
        <h2>Launch a campaign</h2>
        <form action={createCampaign} className="form-grid">
          <div className="field">
            <label htmlFor="title">Campaign title</label>
            <input id="title" name="title" minLength={3} maxLength={120} required />
          </div>
          <div className="field">
            <label htmlFor="podcastName">Podcast / channel</label>
            <input id="podcastName" name="podcastName" maxLength={120} required />
          </div>
          <div className="field field-full">
            <label htmlFor="episodeOrDriveUrl">Episode or source URL</label>
            <input id="episodeOrDriveUrl" name="episodeOrDriveUrl" type="url" maxLength={2048} required />
          </div>
          <div className="field">
            <label htmlFor="cpmRate">CPM rate (USD per 1,000 verified views)</label>
            <input id="cpmRate" name="cpmRate" type="number" min="0.0001" max="999999.9999" step="0.0001" required />
          </div>
          <div className="field">
            <label htmlFor="totalBudget">Total budget (USD)</label>
            <input id="totalBudget" name="totalBudget" type="number" min="0.01" max="9999999999.99" step="0.01" required />
          </div>
          <div className="field field-full">
            <label htmlFor="guidelines">Clipping guidelines</label>
            <textarea id="guidelines" name="guidelines" maxLength={5000} />
          </div>
          <div className="field-full">
            <button className="button button-primary" type="submit">Create draft campaign</button>
          </div>
        </form>
      </section>

      <section className="section">
        <div className="section-heading">
          <h2>Campaign management</h2>
        </div>
        {campaigns.length === 0 ? (
          <div className="empty-state">Create a draft above to start your first campaign.</div>
        ) : (
          <div className="grid">
            {campaigns.map((campaign) => (
              <article className="card campaign-card" key={campaign.id}>
                <div>
                  <div className="card-heading">
                    <h3>{campaign.title}</h3>
                    <span className={`status status-${campaign.status.toLowerCase()}`}>
                      {campaign.status}
                    </span>
                  </div>
                  <p className="muted">{campaign.podcastName}</p>
                  <div className="campaign-meta">
                    <span>CPM ${campaign.cpmRate.toFixed(4)} / 1k</span>
                    <span>Remaining {money(campaign.remainingBudget)}</span>
                    <span>Budget {money(campaign.totalBudget)}</span>
                  </div>
                  <p className="fine-print">
                    Private invite code: <strong>{campaign.inviteCode}</strong>
                  </p>
                  <p className="fine-print">
                    <a href={campaign.episodeOrDriveUrl} target="_blank" rel="noreferrer">
                      Open episode or source
                    </a>
                    {campaign.guidelines ? ` · ${campaign.guidelines}` : ""}
                  </p>
                </div>

                <div className="actions">
                  {campaign.status === "DRAFT" ? (
                    <>
                      <form action={changeCampaignStatus}>
                        <input type="hidden" name="campaignId" value={campaign.id} />
                        <input type="hidden" name="status" value="ACTIVE" />
                        <button className="button button-primary" type="submit">Activate</button>
                      </form>
                      {campaign.submissions.length === 0 ? (
                        <form action={deleteCampaign}>
                          <input type="hidden" name="campaignId" value={campaign.id} />
                          <button className="button button-danger" type="submit">Delete draft</button>
                        </form>
                      ) : null}
                    </>
                  ) : null}
                  {campaign.status === "ACTIVE" || campaign.status === "PAUSED" ? (
                    <>
                      <form action={changeCampaignStatus}>
                        <input type="hidden" name="campaignId" value={campaign.id} />
                        <input
                          type="hidden"
                          name="status"
                          value={campaign.status === "ACTIVE" ? "PAUSED" : "ACTIVE"}
                        />
                        <button className="button button-secondary" type="submit">
                          {campaign.status === "ACTIVE" ? "Pause" : "Resume"}
                        </button>
                      </form>
                      <form action={changeCampaignStatus}>
                        <input type="hidden" name="campaignId" value={campaign.id} />
                        <input type="hidden" name="status" value="COMPLETED" />
                        <button className="button button-quiet" type="submit">Complete</button>
                      </form>
                    </>
                  ) : null}
                </div>

                {campaign.status === "DRAFT" && campaign.submissions.length === 0 ? (
                  <>
                    <hr className="divider" />
                    <details>
                      <summary className="muted">Edit draft</summary>
                      <form action={updateCampaign} className="form-grid section">
                        <input type="hidden" name="campaignId" value={campaign.id} />
                        <div className="field">
                          <label htmlFor={`title-${campaign.id}`}>Title</label>
                          <input id={`title-${campaign.id}`} name="title" defaultValue={campaign.title} required />
                        </div>
                        <div className="field">
                          <label htmlFor={`podcast-${campaign.id}`}>Podcast / channel</label>
                          <input id={`podcast-${campaign.id}`} name="podcastName" defaultValue={campaign.podcastName} required />
                        </div>
                        <div className="field field-full">
                          <label htmlFor={`source-${campaign.id}`}>Source URL</label>
                          <input id={`source-${campaign.id}`} name="episodeOrDriveUrl" type="url" defaultValue={campaign.episodeOrDriveUrl} required />
                        </div>
                        <div className="field">
                          <label htmlFor={`rate-${campaign.id}`}>CPM (USD)</label>
                          <input id={`rate-${campaign.id}`} name="cpmRate" type="number" min="0.0001" step="0.0001" defaultValue={campaign.cpmRate.toString()} required />
                        </div>
                        <div className="field">
                          <label htmlFor={`budget-${campaign.id}`}>Budget (USD)</label>
                          <input id={`budget-${campaign.id}`} name="totalBudget" type="number" min="0.01" step="0.01" defaultValue={campaign.totalBudget.toString()} required />
                        </div>
                        <div className="field field-full">
                          <label htmlFor={`guidelines-${campaign.id}`}>Guidelines</label>
                          <textarea id={`guidelines-${campaign.id}`} name="guidelines" defaultValue={campaign.guidelines ?? ""} />
                        </div>
                        <div className="field-full">
                          <button className="button button-secondary" type="submit">Save draft</button>
                        </div>
                      </form>
                    </details>
                  </>
                ) : null}

                <hr className="divider" />
                <div>
                  <h3>Submissions ({campaign.submissions.length})</h3>
                  {campaign.submissions.length === 0 ? (
                    <p className="fine-print">No clips submitted yet.</p>
                  ) : (
                    <div className="stack">
                      {campaign.submissions.map((submission) => (
                        <div className="card" key={submission.id}>
                          <div className="card-heading">
                            <strong>{submission.clipper.name || submission.clipper.email}</strong>
                            <span className={`status status-${submission.status.toLowerCase()}`}>
                              {submission.status}
                            </span>
                          </div>
                          <p className="submission-meta">
                            <span>{submission.platform.replace(/_/g, " ")}</span>
                            <span>{submission.verifiedViews.toLocaleString()} verified views</span>
                            <span>{money(submission.earnedAmount)} earned</span>
                          </p>
                          <a className="fine-print" href={submission.normalizedUrl} target="_blank" rel="noreferrer">
                            Open submitted clip
                          </a>
                          {submission.status === "PENDING" || submission.status === "APPROVED" ? (
                            <form action={recordVerifiedViews} className="inline-form section">
                              <input type="hidden" name="submissionId" value={submission.id} />
                              <div className="field">
                                <label htmlFor={`views-${submission.id}`}>Verified views</label>
                                <input
                                  id={`views-${submission.id}`}
                                  name="verifiedViews"
                                  type="number"
                                  min={submission.verifiedViews}
                                  max="2147483647"
                                  step="1"
                                  defaultValue={submission.currentViews}
                                  required
                                />
                              </div>
                              <button className="button button-secondary" type="submit">
                                Save snapshot &amp; approve
                              </button>
                            </form>
                          ) : null}
                          <div className="actions section">
                            {submission.status === "PENDING" ? (
                              <form action={rejectSubmission}>
                                <input type="hidden" name="submissionId" value={submission.id} />
                                <button className="button button-danger" type="submit">Reject</button>
                              </form>
                            ) : null}
                            {submission.status === "APPROVED" ? (
                              <form action={markSubmissionPaid}>
                                <input type="hidden" name="submissionId" value={submission.id} />
                                <input type="hidden" name="expectedViews" value={submission.verifiedViews} />
                                <input type="hidden" name="expectedAmount" value={submission.earnedAmount.toFixed(2)} />
                                <button className="button button-primary" type="submit">
                                  Mark as paid (external)
                                </button>
                              </form>
                            ) : null}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}
