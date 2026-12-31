"use client";

import { useEffect, useState } from "react";
import { checkYoutube, recordVerifiedViews } from "@/app/actions";
import { calculateEarningsCents, centsToDecimal } from "@/lib/domain/cpm";
import { simulatedViews } from "@/lib/domain/youtube-demo";
import type { CreatorCampaign } from "@/lib/dashboard-data";

function LiveCount({ id }: { id: string }) {
  const [result, setResult] = useState("");
  const [attempt, retry] = useState(0);
  useEffect(() => {
    let active = true;
    checkYoutube(id).catch(() => "YouTube unavailable. Try again.")
      .then(message => { if (active) setResult(message); });
    return () => { active = false; };
  }, [id, attempt]);
  return <div className="section stack">
    <p role="status">{result || "Checking YouTube…"}</p>
    <p className="fine-print">ClipPulse earnings are separate from YouTube. Public counts do not confirm ownership or Shorts eligibility.</p>
    <button className="button button-secondary" type="button" disabled={!result}
      onClick={() => { setResult(""); retry(n => n + 1); }}>Check again</button>
  </div>;
}

export function YoutubeReview({ clip, rate }: {
  clip: CreatorCampaign["submissions"][number]; rate: string;
}) {
  const count = simulatedViews(clip.normalizedUrl.split("/").pop() ?? null);
  if (count === null) return <LiveCount id={clip.id} />;
  const estimate = centsToDecimal(calculateEarningsCents(count, rate));
  return <form action={recordVerifiedViews} className="inline-form section">
    <input type="hidden" name="submissionId" value={clip.id} />
    <span>Simulation · {count.toLocaleString("en-US")} test views · ${estimate} at campaign CPM</span>
    {clip.status === "PENDING" && <button className="button button-secondary" type="submit">Approve simulated earnings</button>}
  </form>;
}
