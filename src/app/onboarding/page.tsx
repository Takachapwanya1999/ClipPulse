import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { completeOnboarding } from "@/app/onboarding/actions";

export default async function OnboardingPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const session = await auth();
  if (!session?.user) {
    redirect("/sign-in");
  }
  if (session.user.onboardingComplete) {
    redirect("/");
  }
  const { error } = await searchParams;

  return (
    <main className="auth-shell">
      <section className="auth-card">
        <p className="brand">ClipPulse</p>
        <h1>How will you use ClipPulse?</h1>
        <p className="muted">Choose carefully. Your role is locked once you continue.</p>
        {error ? <p className="notice notice-error">{error}</p> : null}
        <form action={completeOnboarding} className="stack">
          <label className="choice">
            <input type="radio" name="role" value="CREATOR" required />
            <span>
              <strong>Creator / campaign manager</strong>
              <small>Launch campaigns, review submissions, and manage budgets.</small>
            </span>
          </label>
          <label className="choice">
            <input type="radio" name="role" value="CLIPPER" required />
            <span>
              <strong>Clipper</strong>
              <small>Join by invite code, submit published clips, and track earnings.</small>
            </span>
          </label>
          <button className="button button-primary" type="submit">Continue</button>
        </form>
      </section>
    </main>
  );
}
