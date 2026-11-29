import { redirect } from "next/navigation";
import Link from "next/link";
import { Activity, Award, BookOpen, CalendarClock, Flame, ShieldCheck, Target, Trophy } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { signOut } from "@/app/actions/auth";
import { myProfileSchema } from "@/lib/schemas/profile";
import { PortalFrame } from "@/components/portals/portal-frame";
import {
  ProgressRing,
  RankBadge,
  SkillRadar,
  StatCard,
  XpBar,
} from "@/components/portals/visuals";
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

const leaderboardSchema = z.array(z.object({
  position: z.number().int().positive(),
  username: z.string(),
  points: z.number().int().nonnegative(),
  labs_solved: z.number().int().nonnegative(),
}));

const skillAreas = [
  { label: "Log analysis", matches: /log|siem|event|auth/i },
  { label: "Network", matches: /network|dns|web|packet/i },
  { label: "Threat intel", matches: /intel|ioc|phish|enrich/i },
  { label: "Incident response", matches: /incident|triage|response|contain/i },
  { label: "Endpoint", matches: /endpoint|windows|linux|host|forensic/i },
];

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
    { data: labs, error: labsError },
    { data: solves, error: solvesError },
    { data: recentProgress, error: recentProgressError },
    { data: leaderboardData, error: leaderboardError },
    { data: modules, error: modulesError },
    { data: lessons, error: lessonsError },
    { data: completedProgress, error: completedProgressError },
  ] = await Promise.all([
    supabase.rpc("get_my_profile").single(),
    supabase.from("learning_paths").select("id, slug, title, description").eq("published", true).order("display_order"),
    supabase.rpc("get_my_gamification"),
    supabase.from("labs").select("id,tags").eq("published", true),
    supabase.from("lab_solves").select("lab_id").eq("user_id", user.id),
    supabase.from("lesson_progress").select("lesson_id,last_seen_at")
      .eq("user_id", user.id).is("completed_at", null)
      .order("last_seen_at", { ascending: false }).limit(1).maybeSingle(),
    supabase.rpc("get_leaderboard", { p_path_id: null, p_limit: 3 }),
    supabase.from("modules").select("id,path_id").eq("published", true),
    supabase.from("lessons").select("id,module_id").eq("published", true),
    supabase.from("lesson_progress").select("lesson_id")
      .eq("user_id", user.id).not("completed_at", "is", null),
  ]);
  if (profileError) throw new Error(`Could not load learner profile: ${profileError.message}`);
  if (pathsError) throw new Error(`Could not load learning paths: ${pathsError.message}`);
  if (gamificationError) throw new Error(`Could not load learner achievements: ${gamificationError.message}`);
  if (labsError) throw new Error(`Could not load published lab tags: ${labsError.message}`);
  if (solvesError) throw new Error(`Could not load learner lab activity: ${solvesError.message}`);
  if (recentProgressError) throw new Error(`Could not load recent lesson progress: ${recentProgressError.message}`);
  if (leaderboardError) throw new Error(`Could not load the leaderboard: ${leaderboardError.message}`);
  if (modulesError) throw new Error(`Could not load published modules: ${modulesError.message}`);
  if (lessonsError) throw new Error(`Could not load published lessons: ${lessonsError.message}`);
  if (completedProgressError) throw new Error(`Could not load completed lesson progress: ${completedProgressError.message}`);
  const profile = myProfileSchema.parse(profileData);
  const [gamification] = gamificationSchema.parse(gamificationData);
  const leaderboard = leaderboardSchema.parse(leaderboardData);
  if (!gamification) throw new Error("Gamification service returned no learner summary.");
  const solvedLabIds = new Set((solves ?? []).map((solve) => solve.lab_id));
  const skills = skillAreas.map(({ label, matches }) => {
    const areaLabs = (labs ?? []).filter((lab) =>
      Array.isArray(lab.tags) && lab.tags.some((tag: string) => matches.test(tag)),
    );
    const areaSolved = areaLabs.filter((lab) => solvedLabIds.has(lab.id)).length;
    return { label, value: areaLabs.length ? Math.round((areaSolved / areaLabs.length) * 100) : 0 };
  });
  const completedLessonIds = new Set((completedProgress ?? []).map((progress) => progress.lesson_id));
  const pathProgress = new Map((paths ?? []).map((path) => {
    const moduleIds = new Set((modules ?? []).filter((module) => module.path_id === path.id).map((module) => module.id));
    const pathLessons = (lessons ?? []).filter((lesson) => moduleIds.has(lesson.module_id));
    const completed = pathLessons.filter((lesson) => completedLessonIds.has(lesson.id)).length;
    return [path.id, pathLessons.length ? Math.round((completed / pathLessons.length) * 100) : null] as const;
  }));
  let continueLesson: { title: string; href: string } | null = null;
  if (recentProgress?.lesson_id) {
    const { data: lesson, error: lessonError } = await supabase
      .from("lessons")
      .select("slug,title,module:modules!inner(slug,path_id)")
      .eq("id", recentProgress.lesson_id)
      .single();
    if (lessonError) throw new Error(`Could not load your last lesson: ${lessonError.message}`);
    const lessonModule = Array.isArray(lesson.module) ? lesson.module[0] : lesson.module;
    if (!lessonModule) throw new Error("The lesson has no published module.");
    const { data: path, error: pathError } = await supabase
      .from("learning_paths").select("slug").eq("id", lessonModule.path_id).single();
    if (pathError) throw new Error(`Could not load the lesson path: ${pathError.message}`);
    continueLesson = {
      title: lesson.title,
      href: `/paths/${path.slug}/modules/${lessonModule.slug}/lessons/${lesson.slug}`,
    };
  }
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
    <PortalFrame
      role="learner"
      userName={profile.display_name || profile.username}
      toolbar={<div className="flex items-center gap-3">
        {profile.role === "facilitator" && <Link href="/facilitator" className="text-xs text-forge-facilitator">Facilitator portal</Link>}
        {profile.role === "admin" && <Link href="/admin" className="text-xs text-forge-admin">Admin portal</Link>}
        <form action={signOut}><button className="min-h-9 rounded-lg border border-forge-line px-3 text-xs hover:border-forge-learner/50">Sign out</button></form>
      </div>}
    >
      <header className="portal-page-heading">
        <p className="portal-overline">Operator dashboard · {gamification.rank_title}</p>
        <h1>Welcome back, {profile.display_name || profile.username}</h1>
        <p>Pick up your investigation, build practical skills, and keep your learning streak alive.</p>
      </header>

      <section className="mb-6 grid gap-4 lg:grid-cols-[1.15fr_0.85fr]" aria-label="Learner overview">
        <article className="portal-card flex min-h-48 flex-col justify-between gap-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div><p className="portal-overline">Current clearance</p><div className="mt-3"><RankBadge rank={gamification.rank_title} /></div></div>
            <div className="text-right"><p className="portal-overline">Current streak</p><p className="mt-2 inline-flex items-center gap-2 text-2xl font-semibold"><Flame className="text-forge-learner" size={20} aria-hidden="true" />{gamification.current_streak}<span className="text-xs font-normal text-forge-muted">days</span></p></div>
          </div>
          <XpBar points={gamification.points} />
        </article>
        <article className="portal-card">
          <div className="mb-4 flex items-center justify-between gap-2">
            <div><p className="portal-overline">Resume training</p><h2 className="mt-2 text-lg font-semibold">{continueLesson?.title ?? "Your first mission awaits"}</h2></div>
            <Target className="text-forge-learner" size={20} aria-hidden="true" />
          </div>
          {continueLesson ? (
            <Link href={continueLesson.href} className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-forge-learner px-4 text-sm font-semibold text-forge-base">
              Continue lesson <ShieldCheck size={16} aria-hidden="true" />
            </Link>
          ) : paths?.length ? (
            <Link href={`/paths/${paths[0].slug}`} className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-forge-learner px-4 text-sm font-semibold text-forge-base">
              Start {paths[0].title} <ShieldCheck size={16} aria-hidden="true" />
            </Link>
          ) : <p className="text-sm text-forge-muted">A published learning path will appear here when available.</p>}
        </article>
      </section>

      <section className="mb-8 grid gap-3 sm:grid-cols-2 xl:grid-cols-4" aria-label="Progress statistics">
        <StatCard label="Labs solved" value={gamification.labs_solved} detail="Verified investigation results" icon={Activity} />
        <StatCard label="Experience" value={`${gamification.points} XP`} detail="Earned through completed work" icon={Award} />
        <StatCard label="Badges earned" value={gamification.badges.length} detail="Achievements on your profile" icon={Trophy} />
        <StatCard label="Training paths" value={paths?.length ?? 0} detail="Published and ready to explore" icon={BookOpen} />
      </section>

      <section className="mb-8 grid gap-4 lg:grid-cols-[0.8fr_1.2fr]" aria-label="Skills and training roadmap">
        <article className="portal-card">
          <div className="mb-4"><p className="portal-overline">Skill profile</p><h2 className="mt-2 text-lg font-semibold">Investigation domains</h2></div>
          <SkillRadar skills={skills} />
          {!solvedLabIds.size && <p className="mt-3 text-xs text-forge-muted">Complete labs to reveal your domain progress.</p>}
        </article>
        <section id="learning-paths" className="portal-card scroll-mt-6" aria-labelledby="roadmap-title">
          <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
            <div><p className="portal-overline">Training roadmap</p><h2 id="roadmap-title" className="mt-2 text-lg font-semibold">Available learning paths</h2></div>
            <span className="text-xs text-forge-muted">{paths?.length ?? 0} paths available</span>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {(paths ?? []).map((path, index) => (
              <article key={path.id} className="rounded-xl border border-forge-line bg-forge-base/70 p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[10px] tracking-wider text-forge-learner">PATH {String(index + 1).padStart(2, "0")}</span>
                  {pathProgress.get(path.id) === null
                    ? <span className="rounded-full border border-forge-line px-2 py-1 text-[9px] text-forge-muted">NO LESSONS</span>
                    : <ProgressRing value={pathProgress.get(path.id) ?? 0} label={`${path.title} progress`} size={54} />}
                </div>
                <h3 className="mt-2 font-semibold">{path.title}</h3>
                <p className="mt-2 line-clamp-2 text-xs leading-5 text-forge-muted">{path.description}</p>
                <Link href={`/paths/${path.slug}`} className="mt-4 inline-flex items-center gap-2 text-xs font-semibold text-forge-learner">
                  Open path <BookOpen size={14} aria-hidden="true" />
                </Link>
              </article>
            ))}
            {paths?.length === 0 && <p className="rounded-lg border border-dashed border-forge-line p-4 text-sm text-forge-muted">No paths are published yet.</p>}
          </div>
        </section>
      </section>

      <section className="mb-8 grid gap-4 lg:grid-cols-2" aria-label="Cohort work">
        <article className="portal-card">
          <div className="flex items-center gap-2"><CalendarClock size={17} className="text-forge-learner" aria-hidden="true" /><h2 className="text-lg font-semibold">Cohort assignments</h2></div>
          <ul className="mt-4 space-y-3">
            {(assignments ?? []).map((assignment) => {
              const label = assignment.path_id
                ? (paths ?? []).find((path) => path.id === assignment.path_id)?.title
                : assignment.module_id
                  ? (assignedModules ?? []).find((module) => module.id === assignment.module_id)?.title
                  : (assignedLabs ?? []).find((lab) => lab.id === assignment.lab_id)?.title;
              return (
                <li key={assignment.id} className="border-t border-forge-line pt-3">
                  <p className="font-medium">{label ?? "Assigned learning activity"}</p>
                  <p className="mt-1 text-xs text-forge-muted">Due: {assignment.due_at ? new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" }).format(new Date(assignment.due_at)) : "No deadline"}</p>
                </li>
              );
            })}
            {assignments?.length === 0 && <li className="text-sm text-forge-muted">No cohort assignments yet.</li>}
          </ul>
        </article>
        <article className="portal-card">
          <h2 className="text-lg font-semibold">Announcements</h2>
          <ul className="mt-3 space-y-3">
            {(announcements ?? []).map((announcement) => (
              <li key={announcement.id} className="border-t border-forge-line pt-3">
                <p className="font-medium">{announcement.title}</p>
                <p className="mt-1 whitespace-pre-wrap text-sm text-forge-muted">{announcement.body}</p>
              </li>
            ))}
            {announcements?.length === 0 && <li className="text-sm text-forge-muted">Join a cohort to receive facilitator announcements.</li>}
          </ul>
          <form action={joinCohortWithInvite} className="mt-5 flex gap-2 border-t border-forge-line pt-4">
            <label htmlFor="cohort-invite" className="sr-only">Invite code</label>
            <input id="cohort-invite" name="inviteCode" required minLength={8} maxLength={64} placeholder="Enter cohort invite code" className="min-h-10 min-w-0 flex-1 rounded border border-forge-line bg-forge-base px-3 text-sm" />
            <button className="min-h-10 rounded-lg bg-forge-learner px-3 text-sm font-semibold text-forge-base">Join</button>
          </form>
        </article>
      </section>

      <section className="grid gap-4 lg:grid-cols-2" aria-label="Achievements and leaderboard">
        <article className="portal-card">
          <div className="flex items-center justify-between gap-3"><h2 className="text-lg font-semibold">Badge shelf</h2><Link href="/profile" className="text-xs text-forge-learner">View profile</Link></div>
          <ul className="mt-4 flex flex-wrap gap-2">
            {gamification.badges.map((badge) => (
              <li key={badge.slug} title={badge.description} className="rounded-lg border border-forge-line bg-forge-base/70 px-3 py-2 text-xs">
                <span className="font-semibold text-forge-learner">{badge.title}</span>
              </li>
            ))}
          </ul>
          {!gamification.badges.length && <p className="mt-3 text-sm text-forge-muted">Solve a lab or complete lessons to earn your first badge.</p>}
        </article>
        <article className="portal-card">
          <div className="flex items-center justify-between gap-3"><div className="flex items-center gap-2"><Trophy size={17} className="text-forge-learner" aria-hidden="true" /><h2 className="text-lg font-semibold">Global leaderboard</h2></div><Link href="/leaderboard" className="text-xs text-forge-learner">Full rankings</Link></div>
          <ol className="mt-4 space-y-2">
            {leaderboard.map((entry) => (
              <li key={entry.username} className="flex items-center justify-between gap-3 rounded-lg border border-forge-line bg-forge-base/70 px-3 py-2 text-sm">
                <span><span className="mr-3 font-mono text-xs text-forge-learner">#{entry.position}</span>{entry.username}</span>
                <span className="text-xs text-forge-muted">{entry.points} XP · {entry.labs_solved} labs</span>
              </li>
            ))}
            {!leaderboard.length && <li className="text-sm text-forge-muted">Rankings appear after the first verified lab solve.</li>}
          </ol>
        </article>
      </section>
    </PortalFrame>
  );
}
