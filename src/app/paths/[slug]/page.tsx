import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { CheckCircle2, Circle, Clock3, LockKeyhole } from "lucide-react";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getAuthUserOrThrow } from "@/lib/supabase/auth-user";
import { ProgressRing } from "@/components/portals/visuals";

export const dynamic = "force-dynamic";

const certificateSchema = z.array(z.object({ verification_token: z.string().uuid() }));

export default async function LearningPathPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const supabase = await createClient();
  const user = getAuthUserOrThrow(
    await supabase.auth.getUser(),
    "Could not verify session",
  );
  if (!user) redirect(`/login?next=${encodeURIComponent(`/paths/${slug}`)}`);

  const { data: path, error: pathError } = await supabase
    .from("learning_paths")
    .select("id, slug, title, description")
    .eq("slug", slug)
    .eq("published", true)
    .maybeSingle();
  if (pathError) throw new Error(`Could not load learning path: ${pathError.message}`);
  if (!path) notFound();

  const { data: modules, error: modulesError } = await supabase
    .from("modules")
    .select("id, slug, title, summary, display_order, parent_module_id, week_number")
    .eq("path_id", path.id)
    .eq("published", true)
    .order("display_order");
  if (modulesError) throw new Error(`Could not load course modules: ${modulesError.message}`);

  const allModules = modules ?? [];
  const roots = allModules.filter((module) => !module.parent_module_id);
  const rootIds = roots.map((module) => module.id);
  const moduleIds = allModules.map((module) => module.id);
  const [
    { data: lessons, error: lessonsError },
    { data: labs, error: labsError },
    { data: progress, error: progressError },
    { data: solves, error: solvesError },
    { data: overrides, error: overridesError },
  ] = moduleIds.length > 0
    ? await Promise.all([
        supabase.from("lessons").select("id, slug, module_id, title, estimated_minutes, display_order")
          .in("module_id", moduleIds).eq("published", true).order("display_order"),
        supabase.from("labs").select("id, slug, module_id, title, difficulty, estimated_minutes, points, display_order")
          .in("module_id", moduleIds).eq("published", true).order("display_order"),
        supabase.from("lesson_progress").select("lesson_id, completed_at")
          .eq("user_id", user.id).not("completed_at", "is", null),
        supabase.from("lab_solves").select("lab_id").eq("user_id", user.id),
        rootIds.length
          ? supabase.from("cohort_module_unlock_overrides").select("module_id").in("module_id", rootIds)
          : Promise.resolve({ data: [], error: null }),
      ])
    : [
        { data: [], error: null },
        { data: [], error: null },
        { data: [], error: null },
        { data: [], error: null },
        { data: [], error: null },
      ];
  if (lessonsError) throw new Error(`Could not load lessons: ${lessonsError.message}`);
  if (labsError) throw new Error(`Could not load labs: ${labsError.message}`);
  if (progressError) throw new Error(`Could not load learner progress: ${progressError.message}`);
  if (solvesError) throw new Error(`Could not load lab solves: ${solvesError.message}`);
  if (overridesError) throw new Error(`Could not load cohort unlocks: ${overridesError.message}`);

  const lessonRows = lessons ?? [];
  const labRows = labs ?? [];
  const completedLessons = new Set((progress ?? []).map((item) => item.lesson_id));
  const solvedLabs = new Set((solves ?? []).map((item) => item.lab_id));
  const overrideIds = new Set((overrides ?? []).map((item) => item.module_id));
  const moduleTree = (rootId: string) => allModules
    .filter((module) => module.id === rootId || module.parent_module_id === rootId);
  const completionFor = (moduleIdsForProgress: string[]) => {
    const scopedLessons = lessonRows.filter((lesson) => moduleIdsForProgress.includes(lesson.module_id));
    const scopedLabs = labRows.filter((lab) => moduleIdsForProgress.includes(lab.module_id));
    const total = scopedLessons.length + scopedLabs.length;
    const complete = scopedLessons.filter((lesson) => completedLessons.has(lesson.id)).length
      + scopedLabs.filter((lab) => solvedLabs.has(lab.id)).length;
    return { total, complete, percent: total ? Math.round((complete / total) * 100) : 0 };
  };
  const weekOrder = [...roots].sort((a, b) => {
    const aWeek = a.week_number ?? Number.MAX_SAFE_INTEGER;
    const bWeek = b.week_number ?? Number.MAX_SAFE_INTEGER;
    return aWeek - bWeek || a.display_order - b.display_order;
  });
  const isLocked = (root: (typeof roots)[number]) => {
    if (!root.week_number || root.week_number <= 1 || overrideIds.has(root.id)) return false;
    const previousWeek = weekOrder.find((item) => item.week_number === root.week_number - 1);
    if (!previousWeek) return false;
    const previousTree = moduleTree(previousWeek.id).map((item) => item.id);
    const previousProgress = completionFor(previousTree);
    return previousProgress.total > 0 && previousProgress.complete < previousProgress.total;
  };

  const completedCount = lessonRows.filter((lesson) => completedLessons.has(lesson.id)).length;
  const solvedCount = labRows.filter((lab) => solvedLabs.has(lab.id)).length;
  const allContentCount = lessonRows.length + labRows.length;
  const completionPercent = allContentCount
    ? Math.round(((completedCount + solvedCount) / allContentCount) * 100)
    : 0;
  const pathComplete = allContentCount > 0
    && completedCount === lessonRows.length
    && solvedCount === labRows.length;
  let certificateToken: string | null = null;
  if (pathComplete) {
    const { data: certificateData, error: certificateError } = await supabase
      .rpc("issue_my_certificate", { p_path_id: path.id });
    if (certificateError) throw new Error(`Could not issue path certificate: ${certificateError.message}`);
    const certificate = certificateSchema.parse(certificateData)[0];
    if (!certificate) throw new Error("Certificate service returned no verification token.");
    certificateToken = certificate.verification_token;
  }
  const basePath = `/paths/${path.slug}`;

  return (
    <main className="mx-auto min-h-screen max-w-6xl px-5 py-8 sm:px-8">
      <Link href="/dashboard" className="text-sm text-forge-mint">← Dashboard</Link>
      <header className="py-9">
        <p className="text-xs font-semibold tracking-widest text-forge-mint">LEARNING PATH</p>
        <h1 className="mt-2 text-3xl font-semibold sm:text-4xl">{path.title}</h1>
        <p className="mt-3 max-w-3xl leading-7 text-forge-muted">{path.description}</p>
        <div className="mt-6 flex items-center gap-3 text-sm text-forge-muted">
          <div className="h-2 flex-1 overflow-hidden rounded-full bg-forge-line" role="progressbar" aria-label="Path completion" aria-valuenow={completionPercent} aria-valuemin={0} aria-valuemax={100}>
            <div className="h-full rounded-full bg-forge-mint" style={{ width: `${completionPercent}%` }} />
          </div>
          <span>{completedCount}/{lessonRows.length} lessons · {solvedCount}/{labRows.length} labs · {completionPercent}%</span>
        </div>
      </header>

      {certificateToken && (
        <aside className="mb-6 rounded-xl border border-forge-mint/30 bg-forge-mint/5 p-5" aria-label="Path certificate">
          <h2 className="font-semibold text-forge-mint">Path completed — certificate issued</h2>
          <p className="mt-2 text-sm text-forge-muted">Your completion record is publicly verifiable using its unique code.</p>
          <div className="mt-4 flex flex-wrap gap-4 text-sm">
            <Link href={`/verify/${certificateToken}`} className="text-forge-mint underline">Verify certificate</Link>
            <a href={`/certificates/${certificateToken}`} className="text-forge-mint underline">Download PDF with QR code</a>
          </div>
        </aside>
      )}

      <section className="space-y-5" aria-label="Weekly learning roadmap">
        {weekOrder.map((root, index) => {
          const children = allModules.filter((module) => module.parent_module_id === root.id)
            .sort((a, b) => a.display_order - b.display_order);
          const treeIds = moduleTree(root.id).map((module) => module.id);
          const rootProgress = completionFor(treeIds);
          const weekNumber = root.week_number ?? index + 1;
          const locked = isLocked(root);
          const learningModules = [{ ...root, isRoot: true }, ...children.map((child) => ({ ...child, isRoot: false }))];

          return (
            <article key={root.id} className={`rounded-xl border p-5 sm:p-6 ${locked ? "border-forge-line/70 bg-forge-base/60" : "border-forge-line bg-forge-panel/80"}`}>
              <header className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <p className="text-xs font-semibold tracking-wider text-forge-muted">
                    WEEK {String(weekNumber).padStart(2, "0")}
                  </p>
                  <h2 className="mt-2 text-lg font-semibold">{root.title}</h2>
                  {root.summary && <p className="mt-2 text-sm leading-6 text-forge-muted">{root.summary}</p>}
                </div>
                <div className="flex items-center gap-3">
                  {locked && <span className="inline-flex items-center gap-1 text-xs text-amber-200"><LockKeyhole size={14} /> Locked</span>}
                  <ProgressRing value={rootProgress.percent} label={`Week ${weekNumber} progress`} size={64} />
                </div>
              </header>
              {locked && <p className="mt-4 rounded-lg border border-amber-300/20 bg-amber-300/5 p-3 text-sm text-amber-100">Complete every lesson and lab in the previous week to unlock this week. Your facilitator may grant a cohort override.</p>}

              <div className="mt-5 space-y-4">
                {learningModules.map((learningModule) => {
                  const moduleLessons = lessonRows.filter((lesson) => lesson.module_id === learningModule.id);
                  const moduleLabs = labRows.filter((lab) => lab.module_id === learningModule.id);
                  const moduleProgress = completionFor([learningModule.id]);
                  return (
                    <section key={learningModule.id} className="rounded-lg border border-forge-line/70 p-4">
                      <div className="flex items-center justify-between gap-3">
                        <h3 className="font-semibold">{learningModule.isRoot ? "Week overview" : learningModule.title}</h3>
                        <ProgressRing value={moduleProgress.percent} label={`${learningModule.title} progress`} size={52} />
                      </div>
                      {moduleLessons.length > 0 && (
                        <ol className="mt-3 divide-y divide-forge-line/70">
                          {moduleLessons.map((lesson) => (
                            <li key={lesson.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                              <div className="flex items-center gap-3">
                                {completedLessons.has(lesson.id)
                                  ? <CheckCircle2 className="shrink-0 text-forge-mint" size={18} aria-label="Completed" />
                                  : <Circle className="shrink-0 text-forge-muted" size={18} aria-label="Not completed" />}
                                {locked ? <span className="text-sm text-forge-muted">{lesson.title}</span> : (
                                  <Link href={`${basePath}/modules/${learningModule.slug}/lessons/${lesson.slug}`} className="text-sm hover:text-forge-mint">
                                    {lesson.title}
                                  </Link>
                                )}
                                <span className="inline-flex items-center gap-1 text-xs text-forge-muted"><Clock3 size={13} aria-hidden="true" />{lesson.estimated_minutes} min</span>
                              </div>
                            </li>
                          ))}
                        </ol>
                      )}
                      {moduleLabs.length > 0 && (
                        <div className="mt-3 border-t border-forge-line/70 pt-3">
                          <h4 className="text-sm font-semibold">Practical labs</h4>
                          <ul className="mt-2 space-y-2">
                            {moduleLabs.map((lab) => (
                              <li key={lab.id}>
                                {locked ? (
                                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-forge-line/70 px-3 py-3 text-sm text-forge-muted">
                                    <span>{lab.title}</span>
                                    <span>{lab.difficulty} · {lab.estimated_minutes} min · {lab.points} pts</span>
                                  </div>
                                ) : (
                                  <Link href={`${basePath}/modules/${learningModule.slug}/labs/${lab.slug}`} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-forge-line/70 px-3 py-3 text-sm hover:border-forge-mint/40">
                                    <span>{solvedLabs.has(lab.id) ? "✓ " : ""}{lab.title}</span>
                                    <span className="text-xs text-forge-muted">{lab.difficulty} · {lab.estimated_minutes} min · {lab.points} pts</span>
                                  </Link>
                                )}
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                      {moduleLessons.length === 0 && moduleLabs.length === 0 && (
                        <p className="mt-3 text-sm text-forge-muted">Content will appear here when published.</p>
                      )}
                    </section>
                  );
                })}
              </div>
            </article>
          );
        })}
        {weekOrder.length === 0 && <p className="rounded-xl border border-forge-line p-6 text-sm text-forge-muted">This path has no published modules yet.</p>}
      </section>
    </main>
  );
}
