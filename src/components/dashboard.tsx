import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { clipperDashboard, creatorCampaigns } from "@/lib/dashboard-data";
import { CreatorView } from "@/app/creator/view";
import { ClipperView } from "@/app/clipper/view";
import { youtubeStaging } from "@/lib/domain/youtube";

type Props = {
  requestedRole?: "CREATOR" | "CLIPPER";
  searchParams: Promise<{ error?: string }>;
};

// The home page can serve the authorized view immediately. Direct links to
// the other workspace still redirect before any account data is loaded.
export async function Dashboard({ requestedRole, searchParams }: Props) {
  const session = await auth();
  if (!session?.user) redirect("/sign-in");
  const { id, role, onboardingComplete, name } = session.user;
  if (!onboardingComplete) redirect("/onboarding");
  if (requestedRole && requestedRole !== role) {
    redirect(role === "CREATOR" ? "/creator" : "/clipper");
  }
  if (role === "CREATOR") {
    const [{ error }, data] = await Promise.all([searchParams, creatorCampaigns(id)]);
    return <CreatorView youtube={youtubeStaging()} userId={id} name={name ?? null} error={error} initial={data} />;
  }
  const [{ error }, data] = await Promise.all([searchParams, clipperDashboard(id)]);
  return <ClipperView youtube={youtubeStaging()} userId={id} name={name ?? null} error={error} initial={data} />;
}
