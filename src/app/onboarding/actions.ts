"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";

export async function completeOnboarding(formData: FormData): Promise<void> {
  const session = await auth();
  if (!session?.user?.id) {
    redirect("/sign-in");
  }
  if (session.user.onboardingComplete) {
    redirect("/");
  }

  const role = z.enum(["CREATOR", "CLIPPER"]).safeParse(formData.get("role"));
  if (!role.success) {
    redirect("/onboarding?error=Choose%20a%20role%20to%20continue.");
  }

  const result = await prisma.user.updateMany({
    where: { id: session.user.id, onboardingComplete: false },
    data: { role: role.data, onboardingComplete: true },
  });
  if (!result.count) redirect("/");
  redirect(role.data === "CREATOR" ? "/creator" : "/clipper");
}
