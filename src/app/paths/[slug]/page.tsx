import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { CheckCircle2, Circle, Clock3 } from "lucide-react";
import { z } from "zod";
import { markLessonComplete } from "@/app/actions/progress";
import { createClient } from "@/lib/supabase/server";
import { getAuthUserOrThrow } from "@/lib/supabase/auth-user";

export const dynamic = "force-dynamic";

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
    .select("id, slug, title, summary, display_order")
    .eq("path_id", path.id)
    .eq("published", true)
    .order("display_order");
  if (modulesError) throw new Error(`Could not load course modules: ${modulesError.message}`);

  const moduleIds = (modules ?? []).map((module) => module.id);
  const [
    { data: lessons, error: lessonsError },
    { data: labs, error: labsError },
    { data: progress, error: progressError },
    { data: solves, error: solvesError },
  ] =
    moduleIds.length > 0
      ? await Promise.all([
          supabase.from("lessons").select("id, slug, module_id, title, estimated_minutes, display_order")
            .in("module_id", moduleIds).eq("published", true).order("display_order"),
          supabase.from("labs").select("id, slug, module_id, title, difficulty, estimated_minutes, points, display_order")
            .in("module_id", moduleIds).eq("published", true).order("display_order"),
          supabase.from("lesson_progress").select("lesson_id, completed_at")
            .eq("user_id", user.id).not("completed_at", "is", null),
          supabase.from("lab_solves").select("lab_id").eq("user_id", user.id),
        ])
      : [{ data: [], error: null }, { data: [], error: null }, { data: [], error: null }, { data: [], error: null }];
  if (lessonsError) throw new Error(`Could not load lessons: ${lessonsError.message}`);
  if (labsError) throw new Error(`Could not load labs: ${labsError.message}`);
  if (progressError) throw new Error(`Could not load learner progress: ${progressError.message}`);
  if (solvesError) throw new Error(`Could not load lab solves: ${solvesError.message}`);

  const completed = new Set((progress ?? []).map((item) => item.lesson_id));
  const solved = new Set((solves ?? []).map((item) => item.lab_id));
  const completedCount = (lessons ?? []).filter((lesson) => completed.has(lesson.id)).length;
  const allContentCount = (lessons?.length ?? 0) + (labs?.length ?? 0);
  const solvedCount = (labs ?? []).filter((lab) => solved.has(lab.id)).length;
  const completionPercent = allContentCount
    ? Math.round(((completedCount + solvedCount) / allContentCount) * 100)
    : 0;
  const pathComplete = allContentCount > 0
    && completedCount === (lessons?.length ?? 0)
    && (labs ?? []).every((lab) => solved.has(lab.id));
  let certificateToken: string | null = null;
  if (pathComplete) {
    const { data: certificateData, error: certificateError } = await supabase
      .rpc("issue_my_certificate", { p_path_id: path.id });
    if (certificateError) throw new Error(`Could not issue path certificate: ${certificateError.message}`);
    const certificate = z.array(z.object({ verification_token: z.string().uuid() })).parse(certificateData)[0];
    if (!certificate) throw new Error("Certificate service returned no verification token.");
    certificateToken = certificate.verification_token;
  }
  const basePath = `/paths/${path.slug}`;

  return (
    <main className="mx-auto min-h-screen max-w-5xl px-5 py-8 sm:px-8">
      <Link href="/dashboard" className="text-sm text-forge-mint">← Dashboard</Link>
      <header className="py-9">
        <p className="text-xs font-semibold tracking-widest text-forge-mint">LEARNING PATH</p>
        <h1 className="mt-2 text-3xl font-semibold sm:text-4xl">{path.title}</h1>
        <p className="mt-3 max-w-3xl leading-7 text-forge-muted">{path.description}</p>
        <div className="mt-6 flex items-center gap-3 text-sm text-forge-muted">
          <div className="h-2 flex-1 overflow-hidden rounded-full bg-forge-line" role="progressbar" aria-label="Path completion" aria-valuenow={completionPercent} aria-valuemin={0} aria-valuemax={100}>
            <div className="h-full rounded-full bg-forge-mint" style={{ width: `${completionPercent}%` }} />
          </div>
          <span>{completedCount}/{lessons?.length ?? 0} lessons · {solvedCount}/{labs?.length ?? 0} labs · {completionPercent}%</span>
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

      <section className="space-y-5" aria-label="Modules and lessons">
        {(modules ?? []).map((module, index) => {
          const moduleLessons = (lessons ?? []).filter((lesson) => lesson.module_id === module.id);
          const moduleLabs = (labs ?? []).filter((lab) => lab.module_id === module.id);
          return (
            <article key={module.id} className="rounded-xl border border-forge-line bg-forge-panel/80 p-5 sm:p-6">
              <p className="text-xs font-semibold tracking-wider text-forge-muted">MODULE {String(index + 1).padStart(2, "0")}</p>
              <h2 className="mt-2 text-lg font-semibold">{module.title}</h2>
              {module.summary && <p className="mt-2 text-sm leading-6 text-forge-muted">{module.summary}</p>}
              <ol className="mt-5 divide-y divide-forge-line">
                {moduleLessons.map((lesson) => (
                  <li key={lesson.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                    <div className="flex items-center gap-3">
                      {completed.has(lesson.id)
                        ? <CheckCircle2 className="shrink-0 text-forge-mint" size={18} aria-label="Completed" />
                        : <Circle className="shrink-0 text-forge-muted" size={18} aria-label="Not completed" />}
                      <Link
                        href={`${basePath}/modules/${module.slug}/lessons/${lesson.slug}`}
                        className="text-sm hover:text-forge-mint"
                      >
                        {lesson.title}
                      </Link>
                      <span className="inline-flex items-center gap-1 text-xs text-forge-muted"><Clock3 size={13} aria-hidden="true" />{lesson.estimated_minutes} min</span>
                    </div>
                    {!completed.has(lesson.id) && (
                      <form action={markLessonComplete}>
                        <input type="hidden" name="lessonId" value={lesson.id} />
                        <input type="hidden" name="pathSlug" value={slug} />
                        <button className="rounded-md border border-forge-line px-3 py-1.5 text-xs text-forge-mint hover:border-forge-mint/50">
                          Mark complete
                        </button>
                      </form>
                    )}
                  </li>
                ))}
                {moduleLessons.length === 0 && <li className="py-3 text-sm text-forge-muted">Lessons will appear here when published.</li>}
              </ol>
              {moduleLabs.length > 0 && (
                <div className="mt-5 border-t border-forge-line pt-4">
                  <h3 className="text-sm font-semibold">Practical labs</h3>
                  <ul className="mt-2 space-y-2">
                    {moduleLabs.map((lab) => (
                      <li key={lab.id}>
                        <Link
                          href={`${basePath}/modules/${module.slug}/labs/${lab.slug}`}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-forge-line/70 px-3 py-3 text-sm hover:border-forge-mint/40"
                        >
                          <span>{lab.title}</span>
                          <span className="text-xs text-forge-muted">{lab.difficulty} · {lab.estimated_minutes} min · {lab.points} pts</span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </article>
          );
        })}
        {modules?.length === 0 && <p className="rounded-xl border border-forge-line p-6 text-sm text-forge-muted">This path has no published modules yet.</p>}
      </section>
    </main>
  );
}
