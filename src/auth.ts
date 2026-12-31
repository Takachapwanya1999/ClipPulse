import { PrismaAdapter } from "@auth/prisma-adapter";
import NextAuth from "next-auth";
import Google from "next-auth/providers/google";
import { pool, prisma } from "@/lib/prisma";
import { batchRead } from "@/lib/batch-read";
import type { AdapterUser } from "next-auth/adapters";

type SessionRow = Omit<AdapterUser, "id"> & {
  sessionToken: string;
  userId: string;
  expires: Date;
};

const lookupSession = batchRead(async tokens => {
  const { rows } = await pool.query<SessionRow>(`
    SELECT s."sessionToken", s."userId", s.expires AT TIME ZONE 'UTC' AS expires,
           u.name, u.email, u."emailVerified" AT TIME ZONE 'UTC' AS "emailVerified",
           u.image, u.role, u."onboardingComplete"
    FROM "Session" s JOIN "User" u ON u.id = s."userId"
    WHERE s."sessionToken" = ANY($1::text[])`, [tokens]);
  return new Map(rows.map(row => [row.sessionToken, row]));
});

export const { handlers, auth, signIn, signOut } = NextAuth({
  adapter: {
    ...PrismaAdapter(prisma),
    // Auth.js still checks expiry, renews sessions and handles revocation.
    // Read the session and its owner in a single indexed lookup.
    async getSessionAndUser(token) {
      if (token.includes("\0")) return null;
      const row = await lookupSession(token);
      if (!row) return null;
      const { userId, expires, sessionToken, ...profile } = row;
      return {
        session: { sessionToken, userId, expires },
        user: { id: userId, ...profile },
      };
    },
  },
  session: { strategy: "database" },
  providers: [
    Google({
      checks: ["state", "pkce"],
      // Only the provider identity is needed after login.
      account: () => ({}),
    }),
  ],
  pages: {
    signIn: "/sign-in",
    error: "/sign-in",
  },
  callbacks: {
    async signIn({ account, profile }) {
      if (account?.provider !== "google" || !account.providerAccountId ||
          profile?.email_verified !== true || !profile.email?.trim()) return false;

      // Auth.js runs this before creating a user or issuing a session.
      // A linked provider identity stays valid after its invitation is removed.
      const { provider, providerAccountId } = account;
      const linked = await prisma.account.findUnique({
        where: { provider_providerAccountId: { provider, providerAccountId } },
        select: { id: true },
      });
      if (linked) return true;

      const email = profile.email.trim().toLowerCase();
      const invited = (process.env.BETA_INVITED_EMAILS ?? "")
        .split(/[,\n]/)
        .some(entry => entry.trim().toLowerCase() === email);
      return invited || "/sign-in?error=InviteRequired";
    },
    session({ session, user }) {
      if (session.user) {
        session.user.id = user.id;
        session.user.role = user.role;
        session.user.onboardingComplete = user.onboardingComplete;
      }
      return session;
    },
  },
});
