import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { myProfileSchema } from "@/lib/schemas/profile";
import { getAuthUserOrThrow } from "@/lib/supabase/auth-user";
import { PortalFrame } from "@/components/portals/portal-frame";
import { signOut } from "@/app/actions/auth";

export const dynamic = "force-dynamic";

export default async function FacilitatorCohortPage({
  params,
}: {
  params: Promise<{ cohortId: string }>;
}) {
  const { cohortId } = await params;
  const supabase = await createClient();
  const user = getAuthUserOrThrow(
    await supabase.auth.getUser(),
    "Could not verify session",
  );
  if (!user) redirect("/login");
  const { data: profileData, error: profileError } = await supabase.rpc("get_my_profile").single();
  if (profileError) throw new Error(`Could not load facilitator role: ${profileError.message}`);
  const profile = myProfileSchema.parse(profileData);
  if (profile.role !== "facilitator" || profile.suspended_at) redirect("/dashboard?error=forbidden");

  const { data: cohort, error: cohortError } = await supabase.from("cohorts")
    .select("id,title,invite_code").eq("id", cohortId).eq("owner_id", user.id).maybeSingle();
  if (cohortError) throw new Error(`Could not load cohort: ${cohortError.message}`);
  if (!cohort) notFound();
  const { data: members, error: membersError } = await supabase.from("cohort_members")
    .select("user_id,joined_at").eq("cohort_id", cohort.id);
  if (membersError) throw new Error(`Could not load cohort members: ${membersError.message}`);
  const memberIds = (members ?? []).map((member) => member.user_id);
  const [{ data: profiles, error: profilesError }, { data: progress, error: progressError }, { data: attempts, error: attemptsError }, { data: solves, error: solvesError }] = memberIds.length
    ? await Promise.all([
        supabase.from("profiles").select("id,username,display_name").in("id", memberIds),
        supabase.from("lesson_progress").select("user_id,completed_at,time_spent_seconds").in("user_id", memberIds),
        supabase.from("lab_attempts").select("user_id,lab_id,correct").in("user_id", memberIds),
        supabase.from("lab_solves").select("user_id,lab_id,points_awarded").in("user_id", memberIds),
      ])
    : [
        { data: [], error: null },
        { data: [], error: null },
        { data: [], error: null },
        { data: [], error: null },
      ];
  if (profilesError) throw new Error(`Could not load learner names: ${profilesError.message}`);
  if (progressError) throw new Error(`Could not load cohort progress: ${progressError.message}`);
  if (attemptsError) throw new Error(`Could not load cohort attempts: ${attemptsError.message}`);
  if (solvesError) throw new Error(`Could not load cohort scores: ${solvesError.message}`);

  const roster = (members ?? []).map((member) => {
    const profile = (profiles ?? []).find((item) => item.id === member.user_id);
    return {
      id: member.user_id,
      username: profile?.username ?? "Learner",
      displayName: profile?.display_name || profile?.username || "Learner",
      lessons: (progress ?? []).filter((item) => item.user_id === member.user_id && item.completed_at).length,
      attempts: (attempts ?? []).filter((item) => item.user_id === member.user_id).length,
      points: (solves ?? []).filter((item) => item.user_id === member.user_id).reduce((sum, item) => sum + item.points_awarded, 0),
      time: (progress ?? []).filter((item) => item.user_id === member.user_id).reduce((sum, item) => sum + item.time_spent_seconds, 0),
    };
  });

  const { data: ownedLabs, error: labsError } = await supabase.from("labs")
    .select("id,title").eq("author_id", user.id);
  if (labsError) throw new Error(`Could not load your lab statistics: ${labsError.message}`);
  const ownedLabIds = (ownedLabs ?? []).map((lab) => lab.id);
  const [{ data: labAttempts, error: labAttemptsError }, { data: labSolves, error: labSolvesError }] = ownedLabIds.length && memberIds.length
    ? await Promise.all([
        supabase.from("lab_attempts").select("user_id,lab_id,correct").in("user_id", memberIds).in("lab_id", ownedLabIds),
        supabase.from("lab_solves").select("user_id,lab_id").in("user_id", memberIds).in("lab_id", ownedLabIds),
      ])
    : [{ data: [], error: null }, { data: [], error: null }];
  if (labAttemptsError) throw new Error(`Could not load per-lab attempts: ${labAttemptsError.message}`);
  if (labSolvesError) throw new Error(`Could not load per-lab solves: ${labSolvesError.message}`);

  return (
    <PortalFrame
      role="facilitator"
      userName={profile.display_name || profile.username}
      toolbar={<form action={signOut}><button className="min-h-9 rounded-lg border border-forge-line px-3 text-xs">Sign out</button></form>}
    >
      <div>
      <Link href="/facilitator" className="text-sm text-forge-mint">← Facilitator portal</Link>
      <header className="flex flex-wrap items-end justify-between gap-4 py-8">
        <div><p className="text-xs font-semibold tracking-widest text-forge-mint">COHORT REPORT</p><h1 className="mt-2 text-3xl font-semibold">{cohort.title}</h1><p className="mt-2 text-sm text-forge-muted">{roster.length} enrolled learners · invite <code>{cohort.invite_code}</code></p></div>
        <a href={`/facilitator/cohorts/${cohort.id}/export`} className="rounded-lg border border-forge-line px-4 py-2 text-sm text-forge-mint">Export CSV</a>
      </header>

      <section aria-labelledby="roster-title">
        <h2 id="roster-title" className="text-xl font-semibold">Learner progress</h2>
        <div className="mt-4 overflow-x-auto rounded-xl border border-forge-line">
          <table className="w-full text-left text-sm">
            <thead className="bg-forge-panel text-xs uppercase text-forge-muted"><tr><th className="px-4 py-3">Learner</th><th className="px-4 py-3">Lessons</th><th className="px-4 py-3">Lab attempts</th><th className="px-4 py-3">Points</th><th className="px-4 py-3">Time spent</th></tr></thead>
            <tbody className="divide-y divide-forge-line">
              {roster.map((learner) => <tr key={learner.id}><td className="px-4 py-3">{learner.displayName} <span className="text-xs text-forge-muted">@{learner.username}</span></td><td className="px-4 py-3">{learner.lessons}</td><td className="px-4 py-3">{learner.attempts}</td><td className="px-4 py-3">{learner.points}</td><td className="px-4 py-3">{Math.floor(learner.time / 60)} min</td></tr>)}
              {roster.length === 0 && <tr><td className="px-4 py-5 text-forge-muted" colSpan={5}>No learners have joined yet.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>

      <section className="mt-9" aria-labelledby="lab-stats-title">
        <h2 id="lab-stats-title" className="text-xl font-semibold">Your lab difficulty signals</h2>
        <ul className="mt-4 grid gap-3 md:grid-cols-2">
          {(ownedLabs ?? []).map((lab) => {
            const labRows = (labAttempts ?? []).filter((attempt) => attempt.lab_id === lab.id);
            const solvedUsers = new Set((labSolves ?? []).filter((solve) => solve.lab_id === lab.id).map((solve) => solve.user_id));
            const startedUsers = new Set(labRows.map((attempt) => attempt.user_id));
            const dropoff = [...startedUsers].filter((learnerId) => !solvedUsers.has(learnerId)).length;
            return <li key={lab.id} className="rounded-xl border border-forge-line bg-forge-panel p-4"><h3 className="font-medium">{lab.title}</h3><p className="mt-2 text-sm text-forge-muted">{labRows.filter((attempt) => !attempt.correct).length} failed attempts · {dropoff} learners attempted but did not solve</p></li>;
          })}
          {ownedLabs?.length === 0 && <li className="text-sm text-forge-muted">Your published labs will show cohort difficulty signals here.</li>}
        </ul>
      </section>
      </div>
    </PortalFrame>
  );
}
