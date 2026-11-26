import { redirect } from "next/navigation";
import Link from "next/link";
import { BookOpen, ShieldCheck } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { signOut } from "@/app/actions/auth";
import { myProfileSchema } from "@/lib/schemas/profile";
import { GamificationSummary } from "@/components/gamification/summary";
import { z } from "zod";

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

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) redirect("/login");

  const [
    { data: profileData, error: profileError },
    { data: paths, error: pathsError },
    { data: gamificationData, error: gamificationError },
  ] = await Promise.all([
    supabase.rpc("get_my_profile").single(),
    supabase.from("learning_paths").select("id, slug, title, description").eq("published", true).order("display_order"),
    supabase.rpc("get_my_gamification"),
  ]);
  if (profileError) throw new Error(`Could not load learner profile: ${profileError.message}`);
  if (pathsError) throw new Error(`Could not load learning paths: ${pathsError.message}`);
  if (gamificationError) throw new Error(`Could not load learner achievements: ${gamificationError.message}`);
  const profile = myProfileSchema.parse(profileData);
  const [gamification] = gamificationSchema.parse(gamificationData);
  if (!gamification) throw new Error("Gamification service returned no learner summary.");

  return (
    <main className="mx-auto min-h-screen max-w-6xl px-5 py-8 sm:px-8">
      <header className="flex items-center justify-between border-b border-forge-line pb-5">
        <Link href="/" className="font-semibold tracking-wide">SOC FORGE <span className="text-xs text-forge-muted">BY SEVENWEST</span></Link>
        <div className="flex items-center gap-4">
          <span className="text-sm text-forge-muted">{profile.display_name || profile.username}</span>
          <form action={signOut}>
            <button className="min-h-10 rounded-lg border border-forge-line px-3 text-xs hover:border-forge-mint/50">
              Sign out
            </button>
          </form>
        </div>
      </header>
      <section className="py-10">
        <p className="text-xs font-semibold tracking-widest text-forge-mint">LEARNER DASHBOARD</p>
        <h1 className="mt-2 text-3xl font-semibold">Welcome, {profile.display_name || profile.username}</h1>
        <p className="mt-2 text-forge-muted">Choose a path to start building practical analyst skills.</p>
      </section>
      <div className="mb-8 flex flex-wrap gap-3">
        <GamificationSummary
          points={gamification.points}
          labsSolved={gamification.labs_solved}
          streak={gamification.current_streak}
          rank={gamification.rank_title}
          badges={gamification.badges}
        />
        <Link href="/leaderboard" className="inline-flex min-h-11 items-center rounded-lg border border-forge-line px-4 text-sm text-forge-mint hover:border-forge-mint/50">
          View leaderboard
        </Link>
        <Link href="/profile" className="inline-flex min-h-11 items-center rounded-lg border border-forge-line px-4 text-sm text-forge-mint hover:border-forge-mint/50">
          Profile &amp; badges
        </Link>
      </div>
      <section className="grid gap-4 md:grid-cols-2" aria-label="Published learning paths">
        {(paths ?? []).map((path) => (
          <article key={path.id} className="rounded-xl border border-forge-line bg-forge-panel p-5">
            <BookOpen className="text-forge-mint" aria-hidden="true" size={20} />
            <h2 className="mt-4 text-lg font-semibold">{path.title}</h2>
            <p className="mt-2 text-sm leading-6 text-forge-muted">{path.description}</p>
            <Link href={`/paths/${path.slug}`} className="mt-5 inline-flex items-center gap-2 text-sm text-forge-mint">
              Open path <ShieldCheck size={16} aria-hidden="true" />
            </Link>
          </article>
        ))}
        {paths?.length === 0 && <p className="text-sm text-forge-muted">No learning paths are published yet.</p>}
      </section>
    </main>
  );
}
