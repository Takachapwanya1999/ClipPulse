import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { Guide, Reel } from "@/components/reel";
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
    <main className="landing">
      <header className="topbar">
        <div className="brand">ClipPulse</div>
        <Guide />
      </header>
      <div className="hero">
      <section className="pitch">
        <p className="eyebrow">Private beta · Invite only</p>
        <h1>More clips.<br/><em>More reach.</em></h1>
        <p className="muted">
          Launch a clipping campaign or turn long videos into short clips. Track submissions, verified views and earnings in one place.
        </p>
        {error && (
          <p className="notice notice-error" role="alert">
            {error === "InviteRequired"
              ? "This Google account hasn’t been invited. Try your invited account or request access below."
              : "Sign-in failed. Try again with a verified Google account."}
          </p>
        )}
        <form action={signInWithGoogle}>
          <button className="button google full-width" type="submit">
            <svg width="21" height="21" viewBox="0 0 24 24" aria-hidden="true">
              <path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.5h6.5a5.5 5.5 0 0 1-2.4 3.6v3h3.8c2.3-2.1 3.6-5.1 3.6-8.8Z"/>
              <path fill="#34A853" d="M12 24c3.3 0 6-1.1 7.9-2.9l-3.8-3a7.2 7.2 0 0 1-11-3.8h-4v3.1A12 12 0 0 0 12 24Z"/>
              <path fill="#FBBC05" d="M5.1 14.3a7.3 7.3 0 0 1 0-4.6V6.6h-4a12 12 0 0 0 0 10.8l4-3.1Z"/>
              <path fill="#EA4335" d="M12 4.7c1.8 0 3.4.6 4.6 1.8L20 3.1A12 12 0 0 0 1.1 6.6l4 3.1A7.3 7.3 0 0 1 12 4.7Z"/>
            </svg>
            Continue with Google
          </button>
        </form>
        <p className="fine-print">Sign in with your invited Google account.</p>
        <a className="beta-request" href="https://www.linkedin.com/in/takafakare-chapwanya-098433263/"
          target="_blank" rel="noopener noreferrer">
          Request access on LinkedIn <span aria-hidden="true">↗</span>
        </a>
      </section>
      <Reel />
      </div>
      <footer className="platforms">
        <small>Supported formats</small>
        <span><svg viewBox="0 0 24 24" aria-hidden><path d="M19 10A5 5 0 0 0 14 1L5 6a5 5 0 0 0 1 9 5 5 0 0 0 5 8l9-5a5 5 0 0 0-1-8M10 8.5l6 3.5-6 3.5z" fillRule="evenodd"/></svg>YouTube Shorts</span>
        <span><svg viewBox="0 0 24 24" aria-hidden><path d="M13 1h4a6 6 0 0 0 6 6v4a10 10 0 0 1-6-2v7a7.5 7.5 0 1 1-9-7.4v4.2A3.5 3.5 0 1 0 13 16Z"/></svg>TikTok</span>
        <span><svg viewBox="0 0 24 24" aria-hidden><g stroke="currentColor" strokeWidth="2" fill="none"><rect x="2" y="2" width="20" height="20" rx="5"/><path d="M2 8h20M7 2l4 6m3-6 4 6"/></g><path d="M10 11l6 4-6 4z"/></svg>Instagram Reels</span>
      </footer>
    </main>
  );
}
