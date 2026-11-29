import Link from "next/link";
import { redirect } from "next/navigation";
import { GamificationSummary } from "@/components/gamification/summary";
import { createClient } from "@/lib/supabase/server";
import { getAuthUserOrThrow } from "@/lib/supabase/auth-user";
import { myProfileSchema } from "@/lib/schemas/profile";
import { z } from "zod";

export const dynamic = "force-dynamic";

const gamificationSchema = z.array(z.object({
  points: z.number().int().nonnegative(),
  labs_solved: z.number().int().nonnegative(),
  current_streak: z.number().int().nonnegative(),
  rank_slug: z.string(),
  rank_title: z.string(),
  badges: z.array(z.object({
    slug: z.string(),
    title: z.string(),
    description: z.string(),
    icon: z.string(),
    awarded_at: z.string(),
  })),
}));

export default async function ProfilePage() {
  const supabase = await createClient();
  const user = getAuthUserOrThrow(
    await supabase.auth.getUser(),
    "Could not verify session",
  );
  if (!user) redirect("/login");

  const [{ data: profileData, error: profileError }, { data, error }] = await Promise.all([
    supabase.rpc("get_my_profile").single(),
    supabase.rpc("get_my_gamification"),
  ]);
  if (profileError) throw new Error(`Could not load profile: ${profileError.message}`);
  if (error) throw new Error(`Could not load profile achievements: ${error.message}`);
  const profile = myProfileSchema.parse(profileData);
  const [summary] = gamificationSchema.parse(data);
  if (!summary) throw new Error("Gamification service returned no learner summary.");

  return (
    <main className="mx-auto min-h-screen max-w-5xl px-5 py-8 sm:px-8">
      <Link href="/dashboard" className="text-sm text-forge-mint">← Dashboard</Link>
      <header className="py-8">
        <p className="text-xs font-semibold tracking-widest text-forge-mint">LEARNER PROFILE</p>
        <h1 className="mt-2 text-3xl font-semibold">{profile.display_name || profile.username}</h1>
        <p className="mt-2 text-sm text-forge-muted">@{profile.username}</p>
      </header>
      <GamificationSummary
        points={summary.points}
        labsSolved={summary.labs_solved}
        streak={summary.current_streak}
        rank={summary.rank_title}
        badges={summary.badges}
      />
      <Link href="/leaderboard" className="mt-6 inline-flex min-h-11 items-center rounded-lg border border-forge-line px-4 text-sm text-forge-mint">
        Compare on the leaderboard
      </Link>
    </main>
  );
}
