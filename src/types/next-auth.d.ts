import type { DefaultSession } from "next-auth";

type UserRole = "CREATOR" | "CLIPPER";

declare module "next-auth" {
  interface User {
    role: UserRole;
    onboardingComplete: boolean;
  }

  interface Session {
    user: {
      id: string;
      role: UserRole;
      onboardingComplete: boolean;
    } & DefaultSession["user"];
  }
}
