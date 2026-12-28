import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { signInWithGoogle } from "@/app/auth-actions";
import { prepareSignInConnection } from "@/lib/sign-in-connection";

export default async function SignInPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const session = await auth();
  if (session?.user) {
    redirect("/");
  }

  const { error } = await searchParams;
  if (!error) prepareSignInConnection();
  return (
    <main className="auth-shell">
      <section className="auth-card">
        <p className="eyebrow">CLIPPULSE</p>
        <h1>Campaign tracking, without the spreadsheet.</h1>
        <p className="muted">
          Sign in to manage clipping campaigns, review links, and track verified earnings.
        </p>
        {error && (
          <p className="notice notice-error" role="alert">
            Sign-in failed. Try again with a verified Google account.
          </p>
        )}
        <form action={signInWithGoogle}>
          <button className="button button-primary full-width" type="submit">
            Continue with Google
          </button>
        </form>
        <p className="fine-print">
          Sign-in is handled by Google. ClipPulse stores campaign and submission data, not your
          Google password.
        </p>
      </section>
    </main>
  );
}
