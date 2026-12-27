import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { clipperDashboard } from "@/lib/dashboard-data";
import { ClipperView } from "./view";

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

  const [{ error }, data] = await Promise.all([searchParams, clipperDashboard(session.user.id)]);
  return <ClipperView userId={session.user.id} name={session.user.name ?? null} error={error} initial={data} />;
}
