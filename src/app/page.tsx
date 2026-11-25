import { redirect } from "next/navigation";
import { auth } from "@/auth";

export default async function HomePage() {
  const session = await auth();
  if (!session?.user) {
    redirect("/sign-in");
  }
  if (!session.user.onboardingComplete) {
    redirect("/onboarding");
  }
  redirect(session.user.role === "CREATOR" ? "/creator" : "/clipper");
}
