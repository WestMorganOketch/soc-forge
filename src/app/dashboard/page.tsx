import { redirect } from "next/navigation";
import Link from "next/link";
import { BookOpen, ShieldCheck } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { signOut } from "@/app/actions/auth";
import { myProfileSchema } from "@/lib/schemas/profile";
import { GamificationSummary } from "@/components/gamification/summary";
import { z } from "zod";
import { joinCohortWithInvite } from "@/app/actions/cohorts";
import { getAuthUserOrThrow } from "@/lib/supabase/auth-user";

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
  const user = getAuthUserOrThrow(
    await supabase.auth.getUser(),
    "Could not verify session",
  );
  if (!user) redirect("/login");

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
  const { data: memberships, error: membershipsError } = await supabase
    .from("cohort_members").select("cohort_id").eq("user_id", user.id);
  if (membershipsError) throw new Error(`Could not load cohort memberships: ${membershipsError.message}`);
  const cohortIds = [...new Set((memberships ?? []).map((membership) => membership.cohort_id))];
  const [{ data: announcements, error: announcementsError }, { data: assignments, error: assignmentsError }] = cohortIds.length
    ? await Promise.all([
        supabase.from("cohort_announcements")
          .select("id,title,body,created_at").in("cohort_id", cohortIds).order("created_at", { ascending: false }).limit(10),
        supabase.from("cohort_assignments")
          .select("id,path_id,module_id,lab_id,due_at").in("cohort_id", cohortIds).order("due_at", { ascending: true }),
      ])
    : [{ data: [], error: null }, { data: [], error: null }];
  if (announcementsError) throw new Error(`Could not load cohort announcements: ${announcementsError.message}`);
  if (assignmentsError) throw new Error(`Could not load cohort assignments: ${assignmentsError.message}`);
  const moduleIds = [...new Set((assignments ?? []).flatMap((assignment) => assignment.module_id ? [assignment.module_id] : []))];
  const labIds = [...new Set((assignments ?? []).flatMap((assignment) => assignment.lab_id ? [assignment.lab_id] : []))];
  const [{ data: assignedModules, error: assignedModulesError }, { data: assignedLabs, error: assignedLabsError }] = await Promise.all([
    moduleIds.length ? supabase.from("modules").select("id,title").in("id", moduleIds) : Promise.resolve({ data: [], error: null }),
    labIds.length ? supabase.from("labs").select("id,title").in("id", labIds) : Promise.resolve({ data: [], error: null }),
  ]);
  if (assignedModulesError) throw new Error(`Could not load assigned modules: ${assignedModulesError.message}`);
  if (assignedLabsError) throw new Error(`Could not load assigned labs: ${assignedLabsError.message}`);

  return (
    <main className="mx-auto min-h-screen max-w-6xl px-5 py-8 sm:px-8">
      <header className="flex items-center justify-between border-b border-forge-line pb-5">
        <Link href="/" className="font-semibold tracking-wide">SOC FORGE <span className="text-xs text-forge-muted">BY SEVENWEST</span></Link>
        <div className="flex items-center gap-4">
          <span className="text-sm text-forge-muted">{profile.display_name || profile.username}</span>
          {profile.role === "facilitator" && <Link href="/facilitator" className="text-sm text-forge-mint">Facilitator portal</Link>}
          {profile.role === "admin" && <Link href="/admin" className="text-sm text-forge-mint">Admin portal</Link>}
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
      <section className="mb-8 grid gap-5 lg:grid-cols-2" aria-label="Cohort work">
        <article className="rounded-xl border border-forge-line bg-forge-panel p-5">
          <h2 className="text-lg font-semibold">Join a cohort</h2>
          <form action={joinCohortWithInvite} className="mt-3 flex gap-2">
            <label htmlFor="cohort-invite" className="sr-only">Invite code</label>
            <input id="cohort-invite" name="inviteCode" required minLength={8} maxLength={64} placeholder="Enter invite code" className="min-h-10 min-w-0 flex-1 rounded border border-forge-line bg-forge-base px-3 text-sm" />
            <button className="min-h-10 rounded-lg bg-forge-mint px-3 text-sm font-semibold text-forge-base">Join</button>
          </form>
          <h3 className="mt-6 text-sm font-semibold">Announcements</h3>
          <ul className="mt-2 space-y-3">
            {(announcements ?? []).map((announcement) => (
              <li key={announcement.id} className="border-t border-forge-line pt-3">
                <p className="font-medium">{announcement.title}</p>
                <p className="mt-1 whitespace-pre-wrap text-sm text-forge-muted">{announcement.body}</p>
              </li>
            ))}
            {announcements?.length === 0 && <li className="text-sm text-forge-muted">Join a cohort to receive facilitator announcements.</li>}
          </ul>
        </article>
        <article className="rounded-xl border border-forge-line bg-forge-panel p-5">
          <h2 className="text-lg font-semibold">Cohort assignments</h2>
          <ul className="mt-3 space-y-3">
            {(assignments ?? []).map((assignment) => {
              const label = assignment.path_id
                ? (paths ?? []).find((path) => path.id === assignment.path_id)?.title
                : assignment.module_id
                  ? (assignedModules ?? []).find((module) => module.id === assignment.module_id)?.title
                  : (assignedLabs ?? []).find((lab) => lab.id === assignment.lab_id)?.title;
              return (
                <li key={assignment.id} className="border-t border-forge-line pt-3">
                  <p className="font-medium">{label ?? "Assigned learning activity"}</p>
                  <p className="mt-1 text-xs text-forge-muted">
                    Due: {assignment.due_at ? new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" }).format(new Date(assignment.due_at)) : "No deadline"}
                  </p>
                </li>
              );
            })}
            {assignments?.length === 0 && <li className="text-sm text-forge-muted">No cohort assignments yet.</li>}
          </ul>
        </article>
      </section>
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
