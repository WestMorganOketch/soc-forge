import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import {
  createFacilitatorHint,
  createFacilitatorLab,
  createFacilitatorLesson,
  createFacilitatorModule,
  createFacilitatorQuestion,
  requestFacilitatorContentChange,
  saveFacilitatorSolution,
  assignCohortWork,
  submitFacilitatorContent,
  uploadFacilitatorDataset,
  updateFacilitatorCourse,
  updateFacilitatorHint,
  updateFacilitatorLab,
  updateFacilitatorLesson,
  updateFacilitatorModule,
  updateFacilitatorQuestion,
} from "@/app/actions/facilitator";
import { MarkdownEditor } from "@/components/facilitator/markdown-editor";
import { createClient } from "@/lib/supabase/server";
import { myProfileSchema } from "@/lib/schemas/profile";
import { getAuthUserOrThrow } from "@/lib/supabase/auth-user";
import { PortalFrame } from "@/components/portals/portal-frame";
import { signOut } from "@/app/actions/auth";

export const dynamic = "force-dynamic";

export default async function FacilitatorCourseBuilder({
  params,
}: {
  params: Promise<{ courseId: string }>;
}) {
  const { courseId } = await params;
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

  const { data: course, error: courseError } = await supabase.from("learning_paths")
    .select("id,title,description,review_status,published").eq("id", courseId).eq("author_id", user.id).maybeSingle();
  if (courseError) throw new Error(`Could not load course: ${courseError.message}`);
  if (!course) notFound();

  const { data: modules, error: modulesError } = await supabase.from("modules")
    .select("id,slug,title,summary,review_status,display_order,published")
    .eq("path_id", course.id).eq("author_id", user.id).order("display_order");
  if (modulesError) throw new Error(`Could not load course modules: ${modulesError.message}`);
  const moduleIds = (modules ?? []).map((module) => module.id);
  const [{ data: lessons, error: lessonsError }, { data: labs, error: labsError }] = moduleIds.length
    ? await Promise.all([
        supabase.from("lessons").select("id,module_id,title,body_markdown,review_status").in("module_id", moduleIds).eq("author_id", user.id),
        supabase.from("labs").select("id,module_id,title,scenario,dataset_path,review_status,published,submission_required").in("module_id", moduleIds).eq("author_id", user.id),
      ])
    : [{ data: [], error: null }, { data: [], error: null }];
  if (lessonsError) throw new Error(`Could not load course lessons: ${lessonsError.message}`);
  if (labsError) throw new Error(`Could not load course labs: ${labsError.message}`);
  const labIds = (labs ?? []).map((lab) => lab.id);
  const [
    { data: questions, error: questionsError },
    { data: hints, error: hintsError },
    { data: solutions, error: solutionsError },
    { data: cohorts, error: cohortsError },
  ] = await Promise.all([
    labIds.length ? supabase.from("lab_questions").select("id,lab_id,prompt,answer_type,review_status").in("lab_id", labIds).eq("author_id", user.id) : Promise.resolve({ data: [], error: null }),
    labIds.length ? supabase.from("lab_hints").select("id,lab_id,display_order,point_cost,review_status").in("lab_id", labIds).eq("author_id", user.id) : Promise.resolve({ data: [], error: null }),
    labIds.length ? supabase.from("lab_solutions").select("id,lab_id,solution_markdown,review_status").in("lab_id", labIds).eq("author_id", user.id) : Promise.resolve({ data: [], error: null }),
    supabase.from("cohorts").select("id,title").eq("owner_id", user.id).eq("active", true),
  ]);
  if (questionsError) throw new Error(`Could not load lab questions: ${questionsError.message}`);
  if (hintsError) throw new Error(`Could not load lab hints: ${hintsError.message}`);
  if (solutionsError) throw new Error(`Could not load lab solutions: ${solutionsError.message}`);
  if (cohortsError) throw new Error(`Could not load your cohorts: ${cohortsError.message}`);

  return (
    <PortalFrame
      role="facilitator"
      userName={profile.display_name || profile.username}
      toolbar={<form action={signOut}><button className="min-h-9 rounded-lg border border-forge-line px-3 text-xs">Sign out</button></form>}
    >
      <div>
      <Link href="/facilitator" className="text-sm text-forge-mint">← Facilitator portal</Link>
      <header className="py-7">
        <p className="text-xs font-semibold tracking-widest text-forge-mint">COURSE BUILDER</p>
        <h1 className="mt-2 text-3xl font-semibold">{course.title}</h1>
        <p className="mt-2 text-sm text-forge-muted">Draft changes are private. Submit each item for review before it is published.</p>
      </header>

      <form action={updateFacilitatorCourse} className="mb-5 grid gap-3 rounded-xl border border-forge-line bg-forge-panel p-4 sm:grid-cols-2">
        <input type="hidden" name="courseId" value={course.id} />
        <label className="text-sm">Edit course title<input name="title" defaultValue={course.title} required className="mt-1 min-h-10 w-full rounded border border-forge-line bg-forge-base px-3" /></label>
        <label className="text-sm sm:col-span-2">Edit description<textarea name="description" defaultValue={course.description} required rows={3} className="mt-1 w-full rounded border border-forge-line bg-forge-base p-3" /></label>
        <button className="min-h-9 rounded border border-forge-line px-3 text-sm text-forge-mint sm:col-span-2">Save course changes</button>
      </form>

      <form action={createFacilitatorModule} className="grid gap-3 rounded-xl border border-forge-line bg-forge-panel p-4 sm:grid-cols-3">
        <input type="hidden" name="pathId" value={course.id} />
        <label className="text-sm">Module title<input name="title" required className="mt-1 min-h-10 w-full rounded border border-forge-line bg-forge-base px-3" /></label>
        <label className="text-sm">Slug<input name="slug" required pattern="[a-z0-9]+(-[a-z0-9]+)*" className="mt-1 min-h-10 w-full rounded border border-forge-line bg-forge-base px-3" /></label>
        <label className="text-sm">Summary<input name="summary" maxLength={2000} className="mt-1 min-h-10 w-full rounded border border-forge-line bg-forge-base px-3" /></label>
        <button className="min-h-10 rounded bg-forge-mint px-4 text-sm font-semibold text-forge-base sm:col-span-3">Add module</button>
      </form>

      <div className="mt-7 space-y-6">
        {(modules ?? []).map((module) => {
          const moduleLessons = (lessons ?? []).filter((lesson) => lesson.module_id === module.id);
          const moduleLabs = (labs ?? []).filter((lab) => lab.module_id === module.id);
          return (
            <section key={module.id} className="rounded-xl border border-forge-line bg-forge-panel p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div><h2 className="text-lg font-semibold">{module.title}</h2><p className="text-xs text-forge-muted">{module.review_status}</p></div>
                {["draft", "rejected"].includes(module.review_status) && (
                  <form action={submitFacilitatorContent}>
                    <input type="hidden" name="table" value="modules" /><input type="hidden" name="contentId" value={module.id} />
                    <button className="rounded border border-forge-mint/40 px-3 py-2 text-xs text-forge-mint">Submit module</button>
                  </form>
                )}
              </div>
              <form action={updateFacilitatorModule} className="mt-3 grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
                <input type="hidden" name="pathId" value={course.id} /><input type="hidden" name="moduleId" value={module.id} />
                <label className="text-xs">Module title<input name="title" defaultValue={module.title} required className="mt-1 min-h-9 w-full rounded border border-forge-line bg-forge-base px-2" /></label>
                <label className="text-xs">Summary<input name="summary" defaultValue={module.summary} className="mt-1 min-h-9 w-full rounded border border-forge-line bg-forge-base px-2" /></label>
                <button className="self-end rounded border border-forge-line px-3 py-2 text-xs text-forge-mint">Save</button>
              </form>
              {(cohorts ?? []).length > 0 && course.published && module.published && (
                <form action={assignCohortWork} className="mt-4 flex flex-wrap gap-2 border-b border-forge-line pb-4">
                  <input type="hidden" name="targetType" value="module" /><input type="hidden" name="targetId" value={module.id} />
                  <label htmlFor={`module-cohort-${module.id}`} className="sr-only">Assign module to cohort</label>
                  <select id={`module-cohort-${module.id}`} name="cohortId" className="min-h-9 rounded border border-forge-line bg-forge-base px-2 text-xs">
                    {(cohorts ?? []).map((cohort) => <option key={cohort.id} value={cohort.id}>{cohort.title}</option>)}
                  </select>
                  <label htmlFor={`module-due-${module.id}`} className="sr-only">Optional module deadline</label>
                  <input id={`module-due-${module.id}`} type="datetime-local" name="dueAt" className="min-h-9 rounded border border-forge-line bg-forge-base px-2 text-xs" />
                  <button className="rounded border border-forge-line px-3 text-xs text-forge-mint">Assign module</button>
                </form>
              )}
              <div className="mt-5 grid gap-5 xl:grid-cols-2">
                <form action={createFacilitatorLesson} className="space-y-3 rounded-lg border border-forge-line p-4">
                  <h3 className="font-medium">New lesson</h3>
                  <input type="hidden" name="courseId" value={course.id} /><input type="hidden" name="moduleId" value={module.id} />
                  <label className="block text-sm">Title<input name="title" required className="mt-1 min-h-9 w-full rounded border border-forge-line bg-forge-base px-2" /></label>
                  <label className="block text-sm">Slug<input name="slug" required pattern="[a-z0-9]+(-[a-z0-9]+)*" className="mt-1 min-h-9 w-full rounded border border-forge-line bg-forge-base px-2" /></label>
                  <MarkdownEditor name="body" label="Lesson Markdown" />
                  <button className="min-h-9 rounded bg-forge-mint px-3 text-sm font-semibold text-forge-base">Save lesson draft</button>
                </form>

                <form action={createFacilitatorLab} className="space-y-3 rounded-lg border border-forge-line p-4">
                  <h3 className="font-medium">New lab</h3>
                  <input type="hidden" name="courseId" value={course.id} /><input type="hidden" name="moduleId" value={module.id} />
                  <label className="block text-sm">Title<input name="title" required className="mt-1 min-h-9 w-full rounded border border-forge-line bg-forge-base px-2" /></label>
                  <label className="block text-sm">Slug<input name="slug" required pattern="[a-z0-9]+(-[a-z0-9]+)*" className="mt-1 min-h-9 w-full rounded border border-forge-line bg-forge-base px-2" /></label>
                  <MarkdownEditor name="scenario" label="Scenario Markdown" />
                  <label className="flex items-center gap-2 text-sm"><input name="submissionRequired" type="checkbox" className="accent-cyan-400" />Require a cohort artifact submission</label>
                  <button className="min-h-9 rounded bg-forge-mint px-3 text-sm font-semibold text-forge-base">Save lab draft</button>
                </form>
              </div>

              {moduleLessons.length > 0 && (
                <div className="mt-5 border-t border-forge-line pt-4">
                  <h3 className="font-medium">Lessons</h3>
                  <ul className="mt-2 space-y-3">{moduleLessons.map((lesson) => (
                    <li key={lesson.id} className="rounded border border-forge-line/70 p-3">
                      <p className="mb-2 text-xs text-forge-muted">{lesson.review_status}</p>
                      <form action={updateFacilitatorLesson} className="space-y-2">
                        <input type="hidden" name="courseId" value={course.id} /><input type="hidden" name="lessonId" value={lesson.id} />
                        <label className="block text-xs">Title<input name="title" defaultValue={lesson.title} required className="mt-1 min-h-9 w-full rounded border border-forge-line bg-forge-base px-2 text-sm" /></label>
                        <MarkdownEditor name="body" label="Lesson Markdown" defaultValue={lesson.body_markdown} />
                        <button className="rounded border border-forge-line px-3 py-2 text-xs text-forge-mint">Save lesson</button>
                      </form>
                      {["draft", "rejected"].includes(lesson.review_status) && <form action={submitFacilitatorContent} className="mt-2"><input type="hidden" name="table" value="lessons" /><input type="hidden" name="contentId" value={lesson.id} /><button className="text-xs text-forge-mint underline">Submit lesson</button></form>}
                    </li>
                  ))}</ul>
                </div>
              )}
              {moduleLabs.length > 0 && (
                <div className="mt-5 border-t border-forge-line pt-4">
                  <h3 className="font-medium">Labs and private answer authoring</h3>
                  <ul className="mt-2 space-y-4">{moduleLabs.map((lab) => (
                    <li key={lab.id} className="rounded-lg border border-forge-line p-3">
                      <div className="flex flex-wrap justify-between gap-2 text-sm"><span>{lab.title} <span className="text-xs text-forge-muted">· {lab.review_status}</span></span><code className="text-xs text-forge-muted">{lab.dataset_path}</code></div>
                      <form action={updateFacilitatorLab} className="mt-3 space-y-2">
                        <input type="hidden" name="courseId" value={course.id} /><input type="hidden" name="labId" value={lab.id} />
                        <label className="block text-xs">Lab title<input name="title" defaultValue={lab.title} required className="mt-1 min-h-9 w-full rounded border border-forge-line bg-forge-base px-2 text-sm" /></label>
                        <MarkdownEditor name="scenario" label="Scenario Markdown" defaultValue={lab.scenario} />
                        <label className="flex items-center gap-2 text-xs"><input name="submissionRequired" type="checkbox" defaultChecked={lab.submission_required} className="accent-cyan-400" />Require cohort artifact submission</label>
                        <button className="rounded border border-forge-line px-3 py-2 text-xs text-forge-mint">Save lab</button>
                      </form>
                      {(cohorts ?? []).length > 0 && course.published && module.published && lab.published && <form action={assignCohortWork} className="mt-3 flex flex-wrap gap-2"><input type="hidden" name="targetType" value="lab" /><input type="hidden" name="targetId" value={lab.id} /><label htmlFor={`lab-cohort-${lab.id}`} className="sr-only">Assign lab to cohort</label><select id={`lab-cohort-${lab.id}`} name="cohortId" className="min-h-9 rounded border border-forge-line bg-forge-base px-2 text-xs">{(cohorts ?? []).map((cohort) => <option key={cohort.id} value={cohort.id}>{cohort.title}</option>)}</select><label htmlFor={`lab-due-${lab.id}`} className="sr-only">Optional lab deadline</label><input id={`lab-due-${lab.id}`} type="datetime-local" name="dueAt" className="min-h-9 rounded border border-forge-line bg-forge-base px-2 text-xs" /><button className="rounded border border-forge-line px-3 text-xs text-forge-mint">Assign lab</button></form>}
                      <form action={uploadFacilitatorDataset} encType="multipart/form-data" className="mt-3 flex flex-wrap gap-2">
                        <input type="hidden" name="labId" value={lab.id} />
                        <label className="text-xs text-forge-muted">Synthetic JSON dataset <input type="file" name="dataset" accept=".json,application/json" required className="ml-2 max-w-52 text-xs" /></label>
                        <button className="rounded border border-forge-line px-3 py-1 text-xs text-forge-mint">Upload dataset</button>
                      </form>
                      <form action={createFacilitatorQuestion} className="mt-3 grid gap-2 rounded border border-forge-line/70 p-3 sm:grid-cols-2">
                        <input type="hidden" name="labId" value={lab.id} />
                        <label className="text-xs">Question<input name="prompt" required maxLength={2000} className="mt-1 min-h-9 w-full rounded border border-forge-line bg-forge-base px-2 text-sm" /></label>
                        <label className="text-xs">Answer type<select name="answerType" className="mt-1 min-h-9 w-full rounded border border-forge-line bg-forge-base px-2 text-sm"><option value="exact">Exact</option><option value="case_insensitive">Case insensitive</option><option value="regex">Regex</option><option value="numeric_range">Numeric range</option></select></label>
                        <label className="text-xs sm:col-span-2">Canonical answer rule (JSON, stored only as a salted hash or encrypted rule)<textarea name="answerRule" required placeholder='{"answer":"example"}' rows={2} className="mt-1 w-full rounded border border-forge-line bg-forge-base p-2 font-mono text-xs" /></label>
                        <button className="min-h-9 rounded border border-forge-line px-3 text-xs text-forge-mint sm:col-span-2">Save private answer key</button>
                      </form>
                      {(questions ?? []).filter((item) => item.lab_id === lab.id).map((question) => (
                        <form key={question.id} action={updateFacilitatorQuestion} className="mt-3 grid gap-2 rounded border border-forge-line/70 p-3 sm:grid-cols-2">
                          <input type="hidden" name="questionId" value={question.id} />
                          <label className="text-xs">Edit question<input name="prompt" defaultValue={question.prompt} required className="mt-1 min-h-9 w-full rounded border border-forge-line bg-forge-base px-2 text-sm" /></label>
                          <label className="text-xs">Answer type<select name="answerType" defaultValue={question.answer_type} className="mt-1 min-h-9 w-full rounded border border-forge-line bg-forge-base px-2 text-sm"><option value="exact">Exact</option><option value="case_insensitive">Case insensitive</option><option value="regex">Regex</option><option value="numeric_range">Numeric range</option></select></label>
                          <label className="text-xs sm:col-span-2">New answer rule (never loaded from storage)<textarea name="answerRule" required placeholder='{"answer":"new value"}' rows={2} className="mt-1 w-full rounded border border-forge-line bg-forge-base p-2 font-mono text-xs" /></label>
                          <button className="min-h-9 rounded border border-forge-line px-3 text-xs text-forge-mint">Save question and answer</button>
                        </form>
                      ))}
                      <form action={createFacilitatorHint} className="mt-3 grid gap-2 rounded border border-forge-line/70 p-3 sm:grid-cols-[1fr_6rem_auto]">
                        <input type="hidden" name="labId" value={lab.id} />
                        <label className="text-xs">Hint content<textarea name="text" required maxLength={1000} rows={2} className="mt-1 w-full rounded border border-forge-line bg-forge-base p-2 text-sm" /></label>
                        <label className="text-xs">Point cost<input name="cost" type="number" min={0} defaultValue={0} className="mt-1 min-h-9 w-full rounded border border-forge-line bg-forge-base px-2" /></label>
                        <button className="self-end rounded border border-forge-line px-3 py-2 text-xs text-forge-mint">Save private hint</button>
                      </form>
                      {(hints ?? []).filter((item) => item.lab_id === lab.id).map((hint) => (
                        <form key={hint.id} action={updateFacilitatorHint} className="mt-3 grid gap-2 rounded border border-forge-line/70 p-3 sm:grid-cols-[1fr_6rem_auto]">
                          <input type="hidden" name="hintId" value={hint.id} />
                          <label className="text-xs">Replace hint {hint.display_order}<textarea name="text" required maxLength={1000} rows={2} className="mt-1 w-full rounded border border-forge-line bg-forge-base p-2" /></label>
                          <label className="text-xs">Point cost<input name="cost" type="number" min={0} defaultValue={hint.point_cost} className="mt-1 min-h-9 w-full rounded border border-forge-line bg-forge-base px-2" /></label>
                          <button className="self-end rounded border border-forge-line px-3 py-2 text-xs text-forge-mint">Update private hint</button>
                        </form>
                      ))}
                      <form action={saveFacilitatorSolution} className="mt-3 space-y-3 rounded border border-forge-line/70 p-3">
                        <input type="hidden" name="labId" value={lab.id} />
                        <h4 className="text-xs font-semibold">Solve-gated solution draft</h4>
                        <MarkdownEditor name="markdown" label="Solution Markdown" defaultValue={(solutions ?? []).find((item) => item.lab_id === lab.id)?.solution_markdown ?? ""} />
                        <button className="min-h-9 rounded border border-forge-line px-3 text-xs text-forge-mint">Save solution</button>
                      </form>
                      <form action={requestFacilitatorContentChange} className="mt-3 grid gap-2 rounded border border-forge-line/70 p-3 sm:grid-cols-[auto_1fr_auto]">
                        <input type="hidden" name="labId" value={lab.id} />
                        <label className="text-xs">Request<select name="requestType" className="mt-1 min-h-9 rounded border border-forge-line bg-forge-base px-2"><option value="hint_change">Hint change</option><option value="answer_change">Answer change</option></select></label>
                        <label className="text-xs">Details<textarea name="details" required maxLength={2000} rows={2} className="mt-1 w-full rounded border border-forge-line bg-forge-base p-2" /></label>
                        <button className="self-end rounded border border-forge-line px-3 py-2 text-xs text-forge-mint">Request change</button>
                      </form>
                      {[...(questions ?? []).filter((item) => item.lab_id === lab.id).map((item) => ({ id: item.id, table: "lab_questions" as const, label: `Question: ${item.prompt}`, status: item.review_status })), ...(hints ?? []).filter((item) => item.lab_id === lab.id).map((item) => ({ id: item.id, table: "lab_hints" as const, label: `Hint ${item.display_order}`, status: item.review_status })), ...(solutions ?? []).filter((item) => item.lab_id === lab.id).map((item) => ({ id: item.id, table: "lab_solutions" as const, label: "Solution", status: item.review_status }))].map((item) => (
                        <form key={`${item.table}-${item.id}`} action={submitFacilitatorContent} className="mt-3 flex items-center justify-between border-t border-forge-line pt-3 text-xs">
                          <span>{item.label} · {item.status}</span>
                          {["draft", "rejected"].includes(item.status) && <><input type="hidden" name="table" value={item.table} /><input type="hidden" name="contentId" value={item.id} /><button className="text-forge-mint underline">Submit</button></>}
                        </form>
                      ))}
                      {["draft", "rejected"].includes(lab.review_status) && <form action={submitFacilitatorContent} className="mt-3"><input type="hidden" name="table" value="labs" /><input type="hidden" name="contentId" value={lab.id} /><button className="text-xs text-forge-mint underline">Submit lab for review</button></form>}
                    </li>
                  ))}</ul>
                </div>
              )}
            </section>
          );
        })}
      </div>
      </div>
    </PortalFrame>
  );
}
