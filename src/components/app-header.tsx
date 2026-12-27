import { DashboardUpdates } from "./dashboard-updates";
import Link from "next/link";
import { signOutUser } from "@/app/auth-actions";

export function AppHeader({
  name,
  role,
}: {
  name: string | null;
  role: "CREATOR" | "CLIPPER";
}) {
  return (
    <header className="topbar">
      <DashboardUpdates />
      <Link className="brand" href="/">CLIPPULSE</Link>
      <nav>
        <span className="muted">{name || "Account"} · {role.toLowerCase()}</span>
        <form action={signOutUser}>
          <button className="button button-quiet" type="submit">Sign out</button>
        </form>
      </nav>
    </header>
  );
}
