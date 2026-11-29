import Link from "next/link";
import { redirect } from "next/navigation";
import {
  assignCohortWork,
  createFacilitatorCohort,
  createFacilitatorCourse,
  postCohortAnnouncement,
  submitFacilitatorContent,
} from "@/app/actions/facilitator";
import { signOut } from "@/app/actions/auth";
import { createClient } from "@/lib/supabase/server";
import { myProfileSchema } from "@/lib/schemas/profile";
import { getAuthUserOrThrow } from "@/lib/supabase/auth-user";

export const dynamic = "force-dynamic";

export default async function FacilitatorPage() {
  const supabase = await createClient();
  const user = getAuthUserOrThrow(
    await supabase.auth.getUser(),
    "Could not verify session",
  );
  if (!user) redirect("/login?next=%2Ffacilitator");
  const { data: profileData, error: profileError } = await supabase.rpc("get_my_profile").single();
  if (profileError) throw new Error(`Could not load facilitator role: ${profileError.message}`);
  const profile = myProfileSchema.parse(profileData);
  if (profile.role !== "facilitator" || profile.suspended_at) redirect("/dashboard?error=forbidden");

  const [
    { data: courses, error: coursesError },
    { data: cohorts, error: cohortsError },
  ] = await Promise.all([
    supabase.from("learning_paths")
      .select("id, slug, title, review_status, published, created_at")
      .eq("author_id", profile.id)
      .order("created_at", { ascending: false }),
    supabase.from("cohorts")
      .select("id, title, invite_code, active")
      .eq("owner_id", profile.id)
      .order("created_at", { ascending: false }),
  ]);
  if (coursesError) throw new Error(`Could not load your courses: ${coursesError.message}`);
  if (cohortsError) throw new Error(`Could not load your cohorts: ${cohortsError.message}`);

  return (
    <main className="mx-auto min-h-screen max-w-6xl px-5 py-8 sm:px-8">
      <header className="flex items-center justify-between border-b border-forge-line pb-5">
        <Link href="/" className="font-semibold tracking-wide">SOC FORGE <span className="text-xs text-forge-muted">FACILITATOR</span></Link>
        <div className="flex items-center gap-4">
          <Link href="/dashboard" className="text-sm text-forge-muted">Learner view</Link>
          <form action={signOut}><button className="min-h-10 rounded-lg border border-forge-line px-3 text-xs">Sign out</button></form>
        </div>
      </header>
      <section className="py-8">
        <p className="text-xs font-semibold tracking-widest text-forge-mint">FACILITATOR PORTAL</p>
        <h1 className="mt-2 text-3xl font-semibold">Welcome, {profile.display_name || profile.username}</h1>
        <p className="mt-2 text-sm text-forge-muted">Your drafts remain private to you and administrators until reviewed and published.</p>
      </section>

      <div className="grid gap-8 lg:grid-cols-[1.2fr_0.8fr]">
        <section aria-labelledby="courses-title">
          <h2 id="courses-title" className="text-xl font-semibold">Your courses</h2>
          <form action={createFacilitatorCourse} className="mt-4 grid gap-3 rounded-xl border border-forge-line bg-forge-panel p-4 sm:grid-cols-2">
            <label className="text-sm">Title<input name="title" required maxLength={160} className="mt-1 min-h-10 w-full rounded border border-forge-line bg-forge-base px-3" /></label>
            <label className="text-sm">URL slug<input name="slug" required pattern="[a-z0-9]+(-[a-z0-9]+)*" className="mt-1 min-h-10 w-full rounded border border-forge-line bg-forge-base px-3" /></label>
            <label className="text-sm sm:col-span-2">Description<textarea name="description" required maxLength={2000} rows={3} className="mt-1 w-full rounded border border-forge-line bg-forge-base p-3" /></label>
            <button className="min-h-10 rounded-lg bg-forge-mint px-4 text-sm font-semibold text-forge-base sm:col-span-2">Create course draft</button>
          </form>
          <ul className="mt-4 space-y-3">
            {(courses ?? []).map((course) => (
              <li key={course.id} className="rounded-xl border border-forge-line bg-forge-panel p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h3 className="font-semibold">{course.title}</h3>
                    <p className="mt-1 text-xs text-forge-muted">/{course.slug} · {course.review_status}</p>
                  </div>
                  <Link href={`/facilitator/courses/${course.id}`} className="text-sm text-forge-mint underline">Open builder</Link>
                </div>
                {["draft", "rejected"].includes(course.review_status) && (
                  <form action={submitFacilitatorContent} className="mt-3">
                    <input type="hidden" name="table" value="learning_paths" />
                    <input type="hidden" name="contentId" value={course.id} />
                    <button className="min-h-9 rounded border border-forge-mint/40 px-3 text-xs text-forge-mint">Submit for review</button>
                  </form>
                )}
              </li>
            ))}
            {courses?.length === 0 && <li className="rounded-xl border border-dashed border-forge-line p-5 text-sm text-forge-muted">Create your first course draft above.</li>}
          </ul>
        </section>

        <section aria-labelledby="cohorts-title">
          <h2 id="cohorts-title" className="text-xl font-semibold">Cohorts &amp; classes</h2>
          <form action={createFacilitatorCohort} className="mt-4 flex gap-2 rounded-xl border border-forge-line bg-forge-panel p-4">
            <label htmlFor="cohort-title" className="sr-only">Cohort name</label>
            <input id="cohort-title" name="title" required minLength={2} maxLength={120} placeholder="Evening SOC cohort" className="min-h-10 min-w-0 flex-1 rounded border border-forge-line bg-forge-base px-3 text-sm" />
            <button className="min-h-10 rounded-lg bg-forge-mint px-3 text-sm font-semibold text-forge-base">Create</button>
          </form>
          <ul className="mt-4 space-y-3">
            {(cohorts ?? []).map((cohort) => (
              <li key={cohort.id} className="rounded-xl border border-forge-line bg-forge-panel p-4">
                <h3 className="font-semibold"><Link href={`/facilitator/cohorts/${cohort.id}`} className="hover:text-forge-mint">{cohort.title} · report</Link></h3>
                <p className="mt-1 text-xs text-forge-muted">Invite: <code>{cohort.invite_code}</code></p>
                <form action={postCohortAnnouncement} className="mt-4 grid gap-2">
                  <input type="hidden" name="cohortId" value={cohort.id} />
                  <label className="text-xs text-forge-muted">Announcement title<input name="title" required minLength={2} maxLength={160} className="mt-1 min-h-9 w-full rounded border border-forge-line bg-forge-base px-2 text-sm" /></label>
                  <label className="text-xs text-forge-muted">Message<textarea name="body" required maxLength={5000} rows={3} className="mt-1 w-full rounded border border-forge-line bg-forge-base p-2 text-sm" /></label>
                  <button className="min-h-9 rounded border border-forge-line px-3 text-xs text-forge-mint">Post announcement</button>
                </form>
                {(courses ?? []).some((course) => course.published) && (
                  <form action={assignCohortWork} className="mt-3 flex flex-wrap gap-2 border-t border-forge-line pt-3">
                    <input type="hidden" name="cohortId" value={cohort.id} />
                    <input type="hidden" name="targetType" value="path" />
                    <label className="sr-only" htmlFor={`course-${cohort.id}`}>Course assignment</label>
                    <select id={`course-${cohort.id}`} name="targetId" className="min-h-9 flex-1 rounded border border-forge-line bg-forge-base px-2 text-xs">
                      {(courses ?? []).filter((course) => course.published).map((course) => <option key={course.id} value={course.id}>{course.title}</option>)}
                    </select>
                    <label className="sr-only" htmlFor={`due-${cohort.id}`}>Optional deadline</label>
                    <input id={`due-${cohort.id}`} type="datetime-local" name="dueAt" className="min-h-9 rounded border border-forge-line bg-forge-base px-2 text-xs" />
                    <button className="min-h-9 rounded border border-forge-line px-3 text-xs text-forge-mint">Assign path</button>
                  </form>
                )}
              </li>
            ))}
          </ul>
        </section>
      </div>
    </main>
  );
}
