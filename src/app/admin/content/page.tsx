import Link from "next/link";
import { redirect } from "next/navigation";
import {
  deleteAdminContent,
  importAdminContent,
  saveAdminHint,
  saveAdminLab,
  saveAdminLesson,
  saveAdminModule,
  saveAdminPath,
  saveAdminQuestion,
  saveAdminSolution,
  uploadAdminDataset,
} from "@/app/actions/admin-content";
import { MarkdownEditor } from "@/components/facilitator/markdown-editor";
import { createClient } from "@/lib/supabase/server";
import { myProfileSchema } from "@/lib/schemas/profile";
import { getAuthUserOrThrow } from "@/lib/supabase/auth-user";
import { PortalFrame } from "@/components/portals/portal-frame";
import { signOut } from "@/app/actions/auth";

export const dynamic = "force-dynamic";

export default async function AdminContentPage() {
  const supabase = await createClient();
  const user = getAuthUserOrThrow(
    await supabase.auth.getUser(),
    "Could not verify session",
  );
  if (!user) redirect("/login?next=%2Fadmin%2Fcontent");
  const { data: profileData, error: profileError } = await supabase.rpc("get_my_profile").single();
  if (profileError) throw new Error(`Could not load administrator profile: ${profileError.message}`);
  const profile = myProfileSchema.parse(profileData);
  if (profile.role !== "admin" || profile.suspended_at) redirect("/dashboard?error=forbidden");

  const [
    { data: paths, error: pathsError },
    { data: modules, error: modulesError },
    { data: lessons, error: lessonsError },
    { data: labs, error: labsError },
    { data: questions, error: questionsError },
    { data: hints, error: hintsError },
    { data: solutions, error: solutionsError },
  ] = await Promise.all([
    supabase.from("learning_paths").select("id,slug,title,description,published,review_status").order("display_order"),
    supabase.from("modules").select("id,path_id,slug,title,summary,published,review_status").order("display_order"),
    supabase.from("lessons").select("id,module_id,slug,title,body_markdown,published,review_status").order("display_order"),
    supabase.from("labs").select("id,module_id,slug,title,scenario,dataset_path,points,published,review_status,submission_required").order("display_order"),
    supabase.from("lab_questions").select("id,lab_id,prompt,answer_type,points,review_status").order("display_order"),
    supabase.from("lab_hints").select("id,lab_id,display_order,point_cost,review_status").order("display_order"),
    supabase.from("lab_solutions").select("lab_id,solution_markdown,review_status"),
  ]);
  if (pathsError) throw new Error(`Could not load paths: ${pathsError.message}`);
  if (modulesError) throw new Error(`Could not load modules: ${modulesError.message}`);
  if (lessonsError) throw new Error(`Could not load lessons: ${lessonsError.message}`);
  if (labsError) throw new Error(`Could not load labs: ${labsError.message}`);
  if (questionsError) throw new Error(`Could not load questions: ${questionsError.message}`);
  if (hintsError) throw new Error(`Could not load hints: ${hintsError.message}`);
  if (solutionsError) throw new Error(`Could not load solutions: ${solutionsError.message}`);

  return (
    <PortalFrame
      role="admin"
      userName={profile.display_name || profile.username}
      toolbar={<form action={signOut}><button className="min-h-9 rounded-lg border border-forge-line px-3 text-xs">Sign out</button></form>}
    >
      <div>
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-forge-line pb-5">
        <div><Link href="/admin" className="text-sm text-forge-mint">← Admin governance</Link><h1 className="mt-3 text-3xl font-semibold">Course content manager</h1></div>
        <div className="flex flex-wrap gap-3"><a href="/admin/content/export" className="rounded border border-forge-line px-3 py-2 text-sm text-forge-mint">Export content JSON</a><Link href="/admin" className="self-center text-sm text-forge-muted">Admin home</Link></div>
      </header>

      <form action={importAdminContent} className="my-5 flex flex-wrap items-end gap-3 rounded-xl border border-forge-line bg-forge-panel p-4">
        <label className="min-w-60 flex-1 text-sm">Import content bundle<input type="file" name="bundle" accept=".json,application/json" required className="mt-2 block w-full text-xs" /></label>
        <button className="min-h-10 rounded border border-forge-line px-4 text-sm text-forge-mint">Import as drafts</button>
        <p className="basis-full text-xs text-forge-muted">Every question needs an answerRule and each hint needs privateText. These are stored only as a salted hash/encrypted rule or in private storage. Imported datasets must be uploaded separately; imported content stays unpublished.</p>
      </form>

      <form action={saveAdminPath} className="my-7 grid gap-3 rounded-xl border border-forge-line bg-forge-panel p-4 md:grid-cols-2">
        <h2 className="font-semibold md:col-span-2">Create learning path</h2>
        <label className="text-sm">Title<input name="title" required minLength={2} maxLength={160} className="mt-1 min-h-10 w-full rounded border border-forge-line bg-forge-base px-3" /></label>
        <label className="text-sm">Slug<input name="slug" required pattern="[a-z0-9]+(-[a-z0-9]+)*" className="mt-1 min-h-10 w-full rounded border border-forge-line bg-forge-base px-3" /></label>
        <label className="text-sm md:col-span-2">Description<textarea name="description" required maxLength={2000} rows={3} className="mt-1 w-full rounded border border-forge-line bg-forge-base p-3" /></label>
        <label className="text-sm">State<select name="published" defaultValue="false" className="mt-1 min-h-10 w-full rounded border border-forge-line bg-forge-base px-3"><option value="false">Draft</option><option value="true">Published</option></select></label>
        <button className="self-end rounded bg-forge-mint px-4 py-2 text-sm font-semibold text-forge-base">Create path</button>
      </form>

      <div className="space-y-7">
        {(paths ?? []).map((path) => {
          const pathModules = (modules ?? []).filter((module) => module.path_id === path.id);
          return (
            <section key={path.id} className="rounded-xl border border-forge-line bg-forge-panel p-5">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-xl font-semibold">{path.title} <span className="ml-2 text-xs text-forge-muted">{path.review_status}</span></h2>
                <form action={deleteAdminContent}><input type="hidden" name="table" value="learning_paths" /><input type="hidden" name="id" value={path.id} /><button className="text-xs text-rose-300 underline">Delete path and descendants</button></form>
              </div>
              <form action={saveAdminPath} className="grid gap-2 md:grid-cols-2">
                <input type="hidden" name="id" value={path.id} />
                <label className="text-xs">Title<input name="title" defaultValue={path.title} required className="mt-1 min-h-9 w-full rounded border border-forge-line bg-forge-base px-2 text-sm" /></label>
                <label className="text-xs">Slug<input name="slug" defaultValue={path.slug} required pattern="[a-z0-9]+(-[a-z0-9]+)*" className="mt-1 min-h-9 w-full rounded border border-forge-line bg-forge-base px-2 text-sm" /></label>
                <label className="text-xs md:col-span-2">Description<textarea name="description" defaultValue={path.description} required rows={2} className="mt-1 w-full rounded border border-forge-line bg-forge-base p-2 text-sm" /></label>
                <label className="text-xs">State<select name="published" defaultValue={String(path.published)} className="mt-1 min-h-9 rounded border border-forge-line bg-forge-base px-2"><option value="false">Draft</option><option value="true">Published</option></select></label>
                <button className="self-end rounded border border-forge-line px-3 py-2 text-xs text-forge-mint">Save path</button>
              </form>

              <form action={saveAdminModule} className="mt-5 grid gap-2 rounded-lg border border-forge-line p-3 md:grid-cols-4">
                <input type="hidden" name="pathId" value={path.id} />
                <label className="text-xs">New module title<input name="title" required className="mt-1 min-h-9 w-full rounded border border-forge-line bg-forge-base px-2" /></label>
                <label className="text-xs">Slug<input name="slug" required pattern="[a-z0-9]+(-[a-z0-9]+)*" className="mt-1 min-h-9 w-full rounded border border-forge-line bg-forge-base px-2" /></label>
                <label className="text-xs">Summary<input name="summary" className="mt-1 min-h-9 w-full rounded border border-forge-line bg-forge-base px-2" /></label>
                <div className="flex items-end gap-2"><select name="published" className="min-h-9 rounded border border-forge-line bg-forge-base px-2 text-xs"><option value="false">Draft</option><option value="true">Published</option></select><button className="min-h-9 flex-1 rounded bg-forge-mint px-2 text-xs font-semibold text-forge-base">Add module</button></div>
              </form>

              <div className="mt-5 space-y-5">
                {pathModules.map((module) => {
                  const moduleLessons = (lessons ?? []).filter((lesson) => lesson.module_id === module.id);
                  const moduleLabs = (labs ?? []).filter((lab) => lab.module_id === module.id);
                  return (
                    <article key={module.id} className="rounded-lg border border-forge-line p-4">
                      <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><h3 className="font-semibold">{module.title}</h3><form action={deleteAdminContent}><input type="hidden" name="table" value="modules" /><input type="hidden" name="id" value={module.id} /><button className="text-xs text-rose-300 underline">Delete module</button></form></div>
                      <form action={saveAdminModule} className="grid gap-2 md:grid-cols-4">
                        <input type="hidden" name="id" value={module.id} /><input type="hidden" name="pathId" value={path.id} />
                        <label className="text-xs">Title<input name="title" defaultValue={module.title} required className="mt-1 min-h-9 w-full rounded border border-forge-line bg-forge-base px-2" /></label>
                        <label className="text-xs">Slug<input name="slug" defaultValue={module.slug} required className="mt-1 min-h-9 w-full rounded border border-forge-line bg-forge-base px-2" /></label>
                        <label className="text-xs">Summary<input name="summary" defaultValue={module.summary} className="mt-1 min-h-9 w-full rounded border border-forge-line bg-forge-base px-2" /></label>
                        <div className="flex items-end gap-2"><select name="published" defaultValue={String(module.published)} className="min-h-9 rounded border border-forge-line bg-forge-base px-2 text-xs"><option value="false">Draft</option><option value="true">Published</option></select><button className="min-h-9 flex-1 rounded border border-forge-line px-2 text-xs text-forge-mint">Save</button></div>
                      </form>

                      <div className="mt-4 grid gap-5 xl:grid-cols-2">
                        <div className="space-y-3">
                          <h4 className="text-sm font-semibold">Lessons</h4>
                          <form action={saveAdminLesson} className="grid gap-2 rounded border border-forge-line p-3">
                            <input type="hidden" name="moduleId" value={module.id} />
                            <label className="text-xs">Title<input name="title" required className="mt-1 min-h-9 w-full rounded border border-forge-line bg-forge-base px-2" /></label>
                            <label className="text-xs">Slug<input name="slug" required className="mt-1 min-h-9 w-full rounded border border-forge-line bg-forge-base px-2" /></label>
                            <MarkdownEditor name="body" label="Lesson Markdown" />
                            <div className="flex items-center gap-2"><select name="published" className="min-h-9 rounded border border-forge-line bg-forge-base px-2 text-xs"><option value="false">Draft</option><option value="true">Published</option></select><button className="rounded bg-forge-mint px-3 py-2 text-xs font-semibold text-forge-base">Create lesson</button></div>
                          </form>
                          {moduleLessons.map((lesson) => <details key={lesson.id} className="rounded border border-forge-line p-3"><summary className="cursor-pointer text-sm">{lesson.title} · {lesson.review_status}</summary>
                            <form action={saveAdminLesson} className="mt-3 space-y-2"><input type="hidden" name="id" value={lesson.id} /><input type="hidden" name="moduleId" value={module.id} />
                              <label className="block text-xs">Title<input name="title" defaultValue={lesson.title} required className="mt-1 min-h-9 w-full rounded border border-forge-line bg-forge-base px-2" /></label>
                              <label className="block text-xs">Slug<input name="slug" defaultValue={lesson.slug} required className="mt-1 min-h-9 w-full rounded border border-forge-line bg-forge-base px-2" /></label>
                              <MarkdownEditor name="body" label="Markdown" defaultValue={lesson.body_markdown} />
                              <select name="published" defaultValue={String(lesson.published)} className="min-h-9 rounded border border-forge-line bg-forge-base px-2 text-xs"><option value="false">Draft</option><option value="true">Published</option></select>
                              <button className="ml-2 rounded border border-forge-line px-3 py-2 text-xs text-forge-mint">Save lesson</button>
                            </form>
                            <form action={deleteAdminContent} className="mt-2"><input type="hidden" name="table" value="lessons" /><input type="hidden" name="id" value={lesson.id} /><button className="text-xs text-rose-300 underline">Delete lesson</button></form>
                          </details>)}
                        </div>

                        <div className="space-y-3">
                          <h4 className="text-sm font-semibold">Labs and private answer authoring</h4>
                          <form action={saveAdminLab} className="space-y-2 rounded border border-forge-line p-3">
                            <input type="hidden" name="moduleId" value={module.id} />
                            <label className="block text-xs">Title<input name="title" required className="mt-1 min-h-9 w-full rounded border border-forge-line bg-forge-base px-2" /></label>
                            <label className="block text-xs">Slug<input name="slug" required className="mt-1 min-h-9 w-full rounded border border-forge-line bg-forge-base px-2" /></label>
                            <MarkdownEditor name="scenario" label="Scenario Markdown" />
                            <label className="block text-xs">Dataset storage path<input name="datasetPath" required defaultValue={`admin/${module.id}/dataset.json`} className="mt-1 min-h-9 w-full rounded border border-forge-line bg-forge-base px-2" /></label>
                            <label className="block text-xs">Points<input name="points" type="number" min={0} defaultValue={100} className="mt-1 min-h-9 w-full rounded border border-forge-line bg-forge-base px-2" /></label>
                            <label className="flex items-center gap-2 text-xs"><input name="submissionRequired" type="checkbox" />Require cohort artifact submission</label>
                            <div className="flex items-center gap-2"><select name="published" className="min-h-9 rounded border border-forge-line bg-forge-base px-2 text-xs"><option value="false">Draft</option><option value="true">Published</option></select><button className="rounded bg-forge-mint px-3 py-2 text-xs font-semibold text-forge-base">Create lab</button></div>
                          </form>
                          {moduleLabs.map((lab) => {
                            const labQuestions = (questions ?? []).filter((question) => question.lab_id === lab.id);
                            const labHints = (hints ?? []).filter((hint) => hint.lab_id === lab.id);
                            const solution = (solutions ?? []).find((item) => item.lab_id === lab.id);
                            return <details key={lab.id} className="rounded border border-forge-line p-3"><summary className="cursor-pointer text-sm">{lab.title} · {lab.review_status}</summary>
                              <form action={saveAdminLab} className="mt-3 space-y-2"><input type="hidden" name="id" value={lab.id} /><input type="hidden" name="moduleId" value={module.id} />
                                <label className="block text-xs">Title<input name="title" defaultValue={lab.title} required className="mt-1 min-h-9 w-full rounded border border-forge-line bg-forge-base px-2" /></label>
                                <label className="block text-xs">Slug<input name="slug" defaultValue={lab.slug} required className="mt-1 min-h-9 w-full rounded border border-forge-line bg-forge-base px-2" /></label>
                                <MarkdownEditor name="scenario" label="Scenario Markdown" defaultValue={lab.scenario} />
                                <label className="block text-xs">Dataset path<input name="datasetPath" defaultValue={lab.dataset_path} required className="mt-1 min-h-9 w-full rounded border border-forge-line bg-forge-base px-2" /></label>
                                <label className="block text-xs">Points<input name="points" type="number" min={0} defaultValue={lab.points} className="mt-1 min-h-9 w-full rounded border border-forge-line bg-forge-base px-2" /></label>
                                <label className="flex items-center gap-2 text-xs"><input name="submissionRequired" type="checkbox" defaultChecked={lab.submission_required} />Require cohort artifact submission</label>
                                <div className="flex items-center gap-2"><select name="published" defaultValue={String(lab.published)} className="min-h-9 rounded border border-forge-line bg-forge-base px-2 text-xs"><option value="false">Draft</option><option value="true">Published</option></select><button className="rounded border border-forge-line px-3 py-2 text-xs text-forge-mint">Save lab</button></div>
                              </form>
                              <form action={uploadAdminDataset} encType="multipart/form-data" className="mt-3 flex flex-wrap items-center gap-2"><input type="hidden" name="labId" value={lab.id} /><label className="text-xs">Upload JSON dataset<input type="file" name="dataset" accept=".json,application/json" required className="ml-2 max-w-52" /></label><button className="rounded border border-forge-line px-3 py-2 text-xs text-forge-mint">Upload</button></form>
                              <form action={saveAdminQuestion} className="mt-3 grid gap-2 rounded border border-forge-line/70 p-3">
                                <input type="hidden" name="labId" value={lab.id} /><label className="text-xs">New question<input name="prompt" required className="mt-1 min-h-9 w-full rounded border border-forge-line bg-forge-base px-2" /></label>
                                <label className="text-xs">Answer format<select name="answerType" className="mt-1 min-h-9 rounded border border-forge-line bg-forge-base px-2"><option value="exact">Exact</option><option value="case_insensitive">Case insensitive</option><option value="regex">Regex</option><option value="numeric_range">Numeric range</option></select></label>
                                <label className="text-xs">Private answer rule (JSON)<textarea name="answerRule" required placeholder='{"answer":"value"}' rows={2} className="mt-1 w-full rounded border border-forge-line bg-forge-base p-2 font-mono" /></label><button className="rounded border border-forge-line px-3 py-2 text-xs text-forge-mint">Save private answer</button>
                              </form>
                              {labQuestions.map((question) => <div key={question.id} className="mt-3 rounded border border-forge-line/70 p-3"><form action={saveAdminQuestion} className="grid gap-2">
                                <input type="hidden" name="labId" value={lab.id} /><input type="hidden" name="questionId" value={question.id} />
                                <label className="text-xs">Prompt<input name="prompt" defaultValue={question.prompt} required className="mt-1 min-h-9 w-full rounded border border-forge-line bg-forge-base px-2" /></label>
                                <label className="text-xs">Answer format<select name="answerType" defaultValue={question.answer_type} className="mt-1 min-h-9 rounded border border-forge-line bg-forge-base px-2"><option value="exact">Exact</option><option value="case_insensitive">Case insensitive</option><option value="regex">Regex</option><option value="numeric_range">Numeric range</option></select></label>
                                <label className="text-xs">Replacement answer rule (never read from storage)<textarea name="answerRule" required placeholder='{"answer":"new value"}' rows={2} className="mt-1 w-full rounded border border-forge-line bg-forge-base p-2 font-mono" /></label><button className="rounded border border-forge-line px-3 py-2 text-xs text-forge-mint">Update private answer</button>
                              </form><form action={deleteAdminContent} className="mt-2"><input type="hidden" name="table" value="lab_questions" /><input type="hidden" name="id" value={question.id} /><button className="text-xs text-rose-300 underline">Delete question and its private key</button></form></div>)}
                              <form action={saveAdminHint} className="mt-3 grid gap-2 rounded border border-forge-line/70 p-3 md:grid-cols-[1fr_auto_auto]">
                                <input type="hidden" name="labId" value={lab.id} /><label className="text-xs">New private hint<textarea name="text" required rows={2} className="mt-1 w-full rounded border border-forge-line bg-forge-base p-2" /></label>
                                <label className="text-xs">Cost<input name="pointCost" type="number" min={0} defaultValue={0} className="mt-1 min-h-9 w-20 rounded border border-forge-line bg-forge-base px-2" /></label><button className="self-end rounded border border-forge-line px-3 py-2 text-xs text-forge-mint">Add hint</button>
                              </form>
                              {labHints.map((hint) => <div key={hint.id} className="mt-2 rounded border border-forge-line/70 p-3"><form action={saveAdminHint} className="grid gap-2 md:grid-cols-[1fr_auto_auto]">
                                <input type="hidden" name="labId" value={lab.id} /><input type="hidden" name="hintId" value={hint.id} /><label className="text-xs">Replace hint {hint.display_order}<textarea name="text" required rows={2} className="mt-1 w-full rounded border border-forge-line bg-forge-base p-2" /></label><label className="text-xs">Cost<input name="pointCost" type="number" min={0} defaultValue={hint.point_cost} className="mt-1 min-h-9 w-20 rounded border border-forge-line bg-forge-base px-2" /></label><button className="self-end rounded border border-forge-line px-3 py-2 text-xs text-forge-mint">Update</button>
                              </form><form action={deleteAdminContent} className="mt-2"><input type="hidden" name="table" value="lab_hints" /><input type="hidden" name="id" value={hint.id} /><button className="text-xs text-rose-300 underline">Delete hint and its private text</button></form></div>)}
                              <form action={saveAdminSolution} className="mt-3 space-y-2 rounded border border-forge-line/70 p-3"><input type="hidden" name="labId" value={lab.id} /><MarkdownEditor name="markdown" label="Solution Markdown" defaultValue={solution?.solution_markdown ?? ""} /><button className="rounded border border-forge-line px-3 py-2 text-xs text-forge-mint">Save solution</button></form>
                              {solution && <form action={deleteAdminContent} className="mt-2"><input type="hidden" name="table" value="lab_solutions" /><input type="hidden" name="id" value={lab.id} /><button className="text-xs text-rose-300 underline">Delete solution</button></form>}
                              <form action={deleteAdminContent} className="mt-3"><input type="hidden" name="table" value="labs" /><input type="hidden" name="id" value={lab.id} /><button className="text-xs text-rose-300 underline">Delete lab and related answers</button></form>
                            </details>;
                          })}
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>
      </div>
    </PortalFrame>
  );
}
