import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { creatorCampaigns } from "@/lib/dashboard-data";
import { CreatorView } from "./view";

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

  const [{ error }, data] = await Promise.all([searchParams, creatorCampaigns(session.user.id)]);
  return <CreatorView userId={session.user.id} name={session.user.name ?? null} error={error} initial={data} />;
}
