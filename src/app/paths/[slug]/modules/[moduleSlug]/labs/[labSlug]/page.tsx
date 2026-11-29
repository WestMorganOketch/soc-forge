import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { AnswerForm } from "@/components/labs/answer-form";
import { DatasetConsole } from "@/components/labs/dataset-console";
import { HintCard } from "@/components/labs/hint-card";
import { SimulatedTerminal } from "@/components/labs/simulated-terminal";
import { LabWorkbench } from "@/components/labs/lab-workbench";
import { SupplementalAnalystTools } from "@/components/labs/supplemental-analyst-tools";
import { ArtifactSubmissionForm } from "@/components/artifacts/artifact-submission-form";
import { createClient } from "@/lib/supabase/server";
import { myProfileSchema } from "@/lib/schemas/profile";
import { z } from "zod";
import { getAuthUserOrThrow } from "@/lib/supabase/auth-user";

export const dynamic = "force-dynamic";

export default async function LabPage({
  params,
}: {
  params: Promise<{ slug: string; moduleSlug: string; labSlug: string }>;
}) {
  const { slug, moduleSlug, labSlug } = await params;
  const supabase = await createClient();
  const user = getAuthUserOrThrow(
    await supabase.auth.getUser(),
    "Could not verify session",
  );
  if (!user) {
    redirect(`/login?next=${encodeURIComponent(`/paths/${slug}/modules/${moduleSlug}/labs/${labSlug}`)}`);
  }

  const { data: path, error: pathError } = await supabase
    .from("learning_paths")
    .select("id, slug, title")
    .eq("slug", slug)
    .eq("published", true)
    .maybeSingle();
  if (pathError) throw new Error(`Could not load learning path: ${pathError.message}`);
  if (!path) notFound();

  const { data: module, error: moduleError } = await supabase
    .from("modules")
    .select("id, title, path_id")
    .eq("path_id", path.id)
    .eq("slug", moduleSlug)
    .eq("published", true)
    .maybeSingle();
  if (moduleError) throw new Error(`Could not load lab module: ${moduleError.message}`);
  if (!module) notFound();

  const { data: lab, error: labError } = await supabase
    .from("labs")
    .select("id, module_id, slug, title, scenario, objectives, dataset_path, difficulty, estimated_minutes, points, tags, attack_ids, submission_required")
    .eq("module_id", module.id)
    .eq("slug", labSlug)
    .eq("published", true)
    .maybeSingle();
  if (labError) throw new Error(`Could not load lab: ${labError.message}`);
  if (!lab) notFound();

  const [
    { data: questions, error: questionError },
    { data: hints, error: hintError },
    { data: solves, error: solveError },
    { data: correctAttempts, error: attemptError },
    { data: datasetUrl, error: datasetError },
    { data: profileData, error: profileError },
  ] = await Promise.all([
    supabase.from("lab_questions").select("id, prompt, answer_type, points, display_order")
      .eq("lab_id", lab.id).order("display_order"),
    supabase.from("lab_hints").select("id, point_cost, display_order")
      .eq("lab_id", lab.id).order("display_order"),
    supabase.from("lab_solves").select("solved_at").eq("user_id", user.id).eq("lab_id", lab.id).maybeSingle(),
    supabase.from("lab_attempts").select("question_id").eq("user_id", user.id).eq("lab_id", lab.id).eq("correct", true),
    supabase.storage.from("datasets").createSignedUrl(lab.dataset_path, 300),
    supabase.rpc("get_my_profile").single(),
  ]);
  if (questionError) throw new Error(`Could not load lab questions: ${questionError.message}`);
  if (hintError) throw new Error(`Could not load hint list: ${hintError.message}`);
  if (solveError) throw new Error(`Could not load lab solve status: ${solveError.message}`);
  if (attemptError) throw new Error(`Could not load question progress: ${attemptError.message}`);
  if (datasetError) throw new Error(`Could not access lab dataset: ${datasetError.message}`);
  if (profileError) throw new Error(`Could not load account role: ${profileError.message}`);
  if (!datasetUrl.signedUrl) throw new Error("Could not create a temporary dataset link.");
  const profile = myProfileSchema.parse(profileData);
  const objectives = z.array(z.string()).parse(lab.objectives);
  const tags = z.array(z.string()).parse(lab.tags);
  const attackIds = z.array(z.string()).parse(lab.attack_ids);

  let eligibleCohorts: { id: string; title: string }[] = [];
  let artifactSubmissions: {
    id: string;
    status: string;
    score: number | null;
    feedback: string | null;
    file_name: string | null;
    content_text: string | null;
    submitted_at: string;
  }[] = [];
  if (lab.submission_required && profile.role === "learner" && !profile.suspended_at) {
    const [{ data: cohortRows, error: cohortsError }, { data: submissionRows, error: submissionsError }] = await Promise.all([
      supabase.rpc("get_my_lab_submission_cohorts", { p_lab_id: lab.id }),
      supabase.from("artifact_submissions")
        .select("id,status,score,feedback,file_name,content_text,submitted_at")
        .eq("learner_id", user.id)
        .eq("lab_id", lab.id)
        .order("submitted_at", { ascending: false })
        .limit(10),
    ]);
    if (cohortsError) throw new Error(`Could not load eligible submission cohorts: ${cohortsError.message}`);
    if (submissionsError) throw new Error(`Could not load your artifact submissions: ${submissionsError.message}`);
    eligibleCohorts = z.array(z.object({
      cohort_id: z.string().uuid(),
      cohort_title: z.string(),
    })).parse(cohortRows ?? []).map((cohort) => ({ id: cohort.cohort_id, title: cohort.cohort_title }));
    artifactSubmissions = submissionRows ?? [];
  }

  const solved = Boolean(solves);
  const solvedQuestions = new Set((correctAttempts ?? []).map((attempt) => attempt.question_id));
  const isStaff = profile.role === "admin";
  let solutionMarkdown: string | null = null;
  if (solved || isStaff) {
    const { data: solution, error: solutionError } = await supabase
      .from("lab_solutions")
      .select("solution_markdown")
      .eq("lab_id", lab.id)
      .maybeSingle();
    if (solutionError) throw new Error(`Could not load lab solution: ${solutionError.message}`);
    solutionMarkdown = solution?.solution_markdown ?? null;
  }

  return (
    <main className="mx-auto min-h-screen max-w-7xl px-5 py-8 sm:px-8">
      <nav aria-label="Breadcrumb" className="flex flex-wrap gap-2 text-sm text-forge-muted">
        <Link href="/dashboard" className="hover:text-forge-mint">Dashboard</Link>
        <span aria-hidden="true">/</span>
        <Link href={`/paths/${path.slug}`} className="hover:text-forge-mint">{path.title}</Link>
        <span aria-hidden="true">/</span>
        <span>{module.title}</span>
      </nav>

      <header className="border-b border-forge-line py-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-xs font-semibold tracking-widest text-forge-mint">SYNTHETIC INVESTIGATION</p>
            <h1 className="mt-2 text-3xl font-semibold sm:text-4xl">{lab.title}</h1>
            <p className="mt-3 text-sm text-forge-muted">
              {lab.difficulty} · {lab.estimated_minutes} min · {lab.points} points · {tags.join(", ")}
            </p>
          </div>
          {solved && <span className="rounded-full border border-forge-mint/30 bg-forge-mint/10 px-3 py-1 text-sm text-forge-mint">Solved</span>}
        </div>
      </header>

      <div className="grid items-start gap-6 py-8 xl:grid-cols-[minmax(15rem,0.8fr)_minmax(0,1.8fr)_minmax(19rem,0.9fr)]">
        <aside className="space-y-5 xl:sticky xl:top-6">
          <section className="rounded-xl border border-forge-line bg-forge-panel p-5 sm:p-6">
            <h2 className="text-lg font-semibold">Briefing</h2>
            <div className="mt-3 leading-7 text-slate-200">
              <ReactMarkdown remarkPlugins={[remarkGfm]}>{lab.scenario}</ReactMarkdown>
            </div>
            <h3 className="mt-6 font-semibold">Objectives</h3>
            <ul className="mt-3 list-disc space-y-2 pl-5 text-sm leading-6 text-forge-muted">
              {objectives.map((objective) => <li key={objective}>{objective}</li>)}
            </ul>
            {attackIds.length > 0 && <p className="mt-5 text-xs text-forge-muted">ATT&amp;CK: {attackIds.join(", ")}</p>}
          </section>
          <p className="rounded-lg border border-forge-line p-4 text-xs leading-5 text-forge-muted">
            This lab uses invented identities, reserved example IP addresses, and synthetic logs. No real systems are involved.
          </p>
        </aside>

        <div className="min-w-0 space-y-5">
          <DatasetConsole datasetUrl={datasetUrl.signedUrl} />
          <SimulatedTerminal datasetUrl={datasetUrl.signedUrl} />
          <LabWorkbench datasetUrl={datasetUrl.signedUrl} />
          <SupplementalAnalystTools />
        </div>

        <aside className="space-y-6 xl:sticky xl:top-6 xl:max-h-[calc(100vh-3rem)] xl:overflow-y-auto">
          <section aria-labelledby="questions-title" className="space-y-4">
            <div>
              <p className="text-xs font-semibold tracking-widest text-forge-mint">INVESTIGATION TASKS</p>
              <h2 id="questions-title" className="mt-1 text-xl font-semibold">Questions</h2>
              <p className="mt-2 text-sm text-forge-muted">Answers are checked securely; only an HMAC digest of each attempt is retained.</p>
            </div>
            {questions.map((question, index) => {
              const questionSolved = solved || solvedQuestions.has(question.id);
              return (
                <article key={question.id} className="rounded-xl border border-forge-line bg-forge-panel p-5">
                  <div className="flex items-start justify-between gap-4">
                    <h3 className="font-medium"><span className="mr-2 text-forge-mint">{String(index + 1).padStart(2, "0")}.</span>{question.prompt}</h3>
                    <span className="shrink-0 text-xs text-forge-muted">{question.points} pts</span>
                  </div>
                  <AnswerForm labId={lab.id} questionId={question.id} solved={questionSolved} />
                  {questionSolved && <p className="mt-2 text-xs text-forge-mint">Correct answer recorded.</p>}
                </article>
              );
            })}
            {questions.length === 0 && <p className="rounded-lg border border-forge-line p-4 text-sm text-forge-muted">This lab has no published questions.</p>}
          </section>

          <section className="rounded-xl border border-forge-line bg-forge-panel p-5" aria-labelledby="hints-title">
            <h2 id="hints-title" className="text-lg font-semibold">Hints</h2>
            <p className="mt-2 text-sm leading-6 text-forge-muted">Each hint can be unlocked once. Costs are deducted from your available points.</p>
            <div className="mt-4 space-y-3">
              {hints.map((hint, index) => (
                <HintCard key={hint.id} hintId={hint.id} pointCost={hint.point_cost} index={index} />
              ))}
              {hints.length === 0 && <p className="text-sm text-forge-muted">No hints are available.</p>}
            </div>
          </section>

          {lab.submission_required && profile.role === "learner" && !profile.suspended_at && (
            eligibleCohorts.length
              ? <ArtifactSubmissionForm labId={lab.id} cohorts={eligibleCohorts} submissions={artifactSubmissions} />
              : <section className="rounded-xl border border-forge-line bg-forge-panel p-5" aria-labelledby="artifact-submission-title">
                  <h2 id="artifact-submission-title" className="font-semibold">Cohort deliverable</h2>
                  <p className="mt-2 text-sm text-forge-muted">This lab requires a cohort assignment before you can submit an artifact.</p>
                </section>
          )}

          {solutionMarkdown && (
            <section className="rounded-xl border border-forge-mint/30 bg-forge-mint/5 p-5" aria-labelledby="solution-title">
              <h2 id="solution-title" className="text-lg font-semibold text-forge-mint">Investigation write-up</h2>
              <div className="mt-3 text-sm leading-6 text-slate-200">
                <ReactMarkdown remarkPlugins={[remarkGfm]}>{solutionMarkdown}</ReactMarkdown>
              </div>
            </section>
          )}
        </aside>
      </div>
    </main>
  );
}
