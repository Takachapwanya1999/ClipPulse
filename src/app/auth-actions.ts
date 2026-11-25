"use server";

import { signIn, signOut } from "@/auth";

export async function signInWithGoogle(): Promise<void> {
  if (!process.env.AUTH_GOOGLE_ID || !process.env.AUTH_GOOGLE_SECRET) {
    throw new Error("Configure AUTH_GOOGLE_ID and AUTH_GOOGLE_SECRET before enabling sign-in.");
  }
  await signIn("google", { redirectTo: "/" });
}

export async function signOutUser(): Promise<void> {
  await signOut({ redirectTo: "/sign-in" });
}
