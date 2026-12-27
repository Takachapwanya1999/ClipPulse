import { PrismaAdapter } from "@auth/prisma-adapter";
import NextAuth from "next-auth";
import Google from "next-auth/providers/google";
import { pool, prisma } from "@/lib/prisma";

export const { handlers, auth, signIn, signOut } = NextAuth({
  adapter: {
    ...PrismaAdapter(prisma),
    // Auth.js still checks expiry, renews sessions and handles revocation.
    // Read the session and its owner in a single indexed lookup.
    async getSessionAndUser(sessionToken) {
      const { rows: [row] } = await pool.query(`
        SELECT s."userId", s.expires AT TIME ZONE 'UTC' AS expires, u.name, u.email,
               u."emailVerified" AT TIME ZONE 'UTC' AS "emailVerified",
               u.image, u.role, u."onboardingComplete"
        FROM "Session" s JOIN "User" u ON u.id = s."userId"
        WHERE s."sessionToken" = $1`, [sessionToken]);
      if (!row) return null;
      const { userId, expires, ...profile } = row;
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
    signIn({ profile }) {
      return profile?.email_verified === true && !!profile.email;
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
