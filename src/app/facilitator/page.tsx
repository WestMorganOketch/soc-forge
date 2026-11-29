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
import { PortalFrame } from "@/components/portals/portal-frame";
import { Heatmap, StatCard } from "@/components/portals/visuals";
import { ArtifactReviewForm } from "@/components/artifacts/artifact-review-form";
import { BookOpenCheck, ClipboardCheck, Users } from "lucide-react";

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

  const cohortIds = (cohorts ?? []).map((cohort) => cohort.id);
  const { data: pendingArtifacts, error: pendingArtifactsError } = cohortIds.length
    ? await supabase.from("artifact_submissions")
        .select("id,cohort_id,learner_id,lab_id,file_path,file_name,content_text,submitted_at")
        .in("cohort_id", cohortIds)
        .eq("status", "submitted")
        .order("submitted_at", { ascending: true })
        .limit(30)
    : { data: [], error: null };
  if (pendingArtifactsError) throw new Error(`Could not load artifact review queue: ${pendingArtifactsError.message}`);
  const submissionLearnerIds = [...new Set((pendingArtifacts ?? []).map((submission) => submission.learner_id))];
  const submissionLabIds = [...new Set((pendingArtifacts ?? []).map((submission) => submission.lab_id))];
  const [{ data: submissionProfiles, error: submissionProfilesError }, { data: submissionLabs, error: submissionLabsError }] = pendingArtifacts?.length
    ? await Promise.all([
        supabase.from("profiles").select("id,username,display_name").in("id", submissionLearnerIds),
        supabase.from("labs").select("id,title").in("id", submissionLabIds),
      ])
    : [{ data: [], error: null }, { data: [], error: null }];
  if (submissionProfilesError) throw new Error(`Could not load artifact submitter names: ${submissionProfilesError.message}`);
  if (submissionLabsError) throw new Error(`Could not load artifact lab titles: ${submissionLabsError.message}`);

  const { data: members, error: membersError } = cohortIds.length
    ? await supabase.from("cohort_members").select("cohort_id,user_id").in("cohort_id", cohortIds)
    : { data: [], error: null };
  if (membersError) throw new Error(`Could not load cohort enrollment: ${membersError.message}`);
  const memberIds = [...new Set((members ?? []).map((member) => member.user_id))];
  const [{ data: learnerProfiles, error: learnerProfilesError }, { data: lessonProgress, error: lessonProgressError }, { data: recentLessons, error: recentLessonsError }, { data: deadlines, error: deadlinesError }] = memberIds.length
    ? await Promise.all([
        supabase.from("profiles").select("id,username,display_name").in("id", memberIds),
        supabase.from("lesson_progress").select("user_id,lesson_id,completed_at,last_seen_at").in("user_id", memberIds),
        supabase.from("lessons").select("id,title").eq("published", true).order("display_order").limit(6),
        supabase.from("cohort_assignments").select("cohort_id,due_at").in("cohort_id", cohortIds).not("due_at", "is", null).order("due_at").limit(8),
      ])
    : [
        { data: [], error: null },
        { data: [], error: null },
        { data: [], error: null },
        { data: [], error: null },
      ];
  if (learnerProfilesError) throw new Error(`Could not load cohort learner names: ${learnerProfilesError.message}`);
  if (lessonProgressError) throw new Error(`Could not load cohort lesson activity: ${lessonProgressError.message}`);
  if (recentLessonsError) throw new Error(`Could not load lessons for the class heatmap: ${recentLessonsError.message}`);
  if (deadlinesError) throw new Error(`Could not load cohort deadlines: ${deadlinesError.message}`);
  const heatmapRows = (members ?? []).slice(0, 8).map((member) => {
    const profile = (learnerProfiles ?? []).find((item) => item.id === member.user_id);
    return {
      label: profile?.display_name || profile?.username || "Learner",
      cells: (recentLessons ?? []).map((lesson) => {
        const progress = (lessonProgress ?? []).find((item) => item.user_id === member.user_id && item.lesson_id === lesson.id);
        return progress?.completed_at ? "complete" as const : progress ? "active" as const : "empty" as const;
      }),
    };
  });
  const inactiveLearnerIds = new Set((lessonProgress ?? [])
    .filter((progress) =>
      !progress.completed_at
      && Date.now() - new Date(progress.last_seen_at).getTime() > 7 * 24 * 60 * 60 * 1000,
    )
    .map((progress) => progress.user_id));
  const checkInLearners = [...new Set((members ?? [])
    .map((member) => member.user_id)
    .filter((memberId) => inactiveLearnerIds.has(memberId)))].map((memberId) =>
      (learnerProfiles ?? []).find((item) => item.id === memberId),
    ).filter((item): item is NonNullable<typeof item> => Boolean(item));

  return (
    <PortalFrame
      role="facilitator"
      userName={profile.display_name || profile.username}
      toolbar={<form action={signOut}><button className="min-h-9 rounded-lg border border-forge-line px-3 text-xs">Sign out</button></form>}
    >
      <header className="portal-page-heading">
        <p className="portal-overline">Instructor workspace · private authoring</p>
        <h1>Welcome, {profile.display_name || profile.username}</h1>
        <p>Your cohorts, learner progress, and course drafts in one classroom workspace.</p>
      </header>

      <section className="mb-6 grid gap-3 sm:grid-cols-3" aria-label="Classroom summary">
        <StatCard label="Active cohorts" value={(cohorts ?? []).filter((cohort) => cohort.active).length} detail={`${cohortIds.length} total classes`} icon={Users} />
        <StatCard label="Enrolled learners" value={memberIds.length} detail="Across your cohorts" icon={BookOpenCheck} />
        <StatCard label="Content drafts" value={(courses ?? []).filter((course) => !course.published).length} detail={`${(courses ?? []).filter((course) => course.review_status === "submitted").length} awaiting approval`} icon={ClipboardCheck} />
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

      <section className="mt-8 grid gap-4 lg:grid-cols-[1.2fr_0.8fr]" aria-label="Classroom activity">
        <article className="portal-card">
          <div className="mb-4 flex items-end justify-between gap-3">
            <div><p className="portal-overline">Class activity</p><h2 className="mt-2 text-lg font-semibold">Learner progress heatmap</h2></div>
            <span className="text-xs text-forge-muted">Recent published lessons</span>
          </div>
          {heatmapRows.length && recentLessons?.length
            ? <Heatmap rows={heatmapRows} />
            : <p className="rounded-lg border border-dashed border-forge-line p-4 text-sm text-forge-muted">Enroll learners and publish lessons to populate class activity.</p>}
        </article>
        <div className="grid content-start gap-4">
          <article className="portal-card">
            <p className="portal-overline">Needs attention</p>
            <h2 className="mt-2 text-lg font-semibold">Learners to check in with</h2>
            <ul className="mt-3 space-y-2">
              {checkInLearners.slice(0, 5).map((learner) => (
                <li key={learner.id} className="flex items-center justify-between gap-3 border-t border-forge-line pt-2 text-sm">
                  <span>{learner.display_name || learner.username}</span><span className="text-xs text-forge-facilitator">Inactive 7+ days</span>
                </li>
              ))}
              {!checkInLearners.length && <li className="text-sm text-forge-muted">No incomplete lesson activity is older than seven days.</li>}
            </ul>
          </article>
          <article className="portal-card">
            <p className="portal-overline">Upcoming</p>
            <h2 className="mt-2 text-lg font-semibold">Assignment deadlines</h2>
            <ul className="mt-3 space-y-2">
              {(deadlines ?? []).map((deadline, index) => {
                const cohort = (cohorts ?? []).find((item) => item.id === deadline.cohort_id);
                return <li key={`${deadline.cohort_id}-${deadline.due_at}-${index}`} className="flex items-center justify-between gap-3 border-t border-forge-line pt-2 text-xs"><span>{cohort?.title ?? "Cohort assignment"}</span><time className="text-forge-facilitator">{new Date(deadline.due_at).toLocaleDateString()}</time></li>;
              })}
              {deadlines?.length === 0 && <li className="text-sm text-forge-muted">No upcoming deadlines have been set.</li>}
            </ul>
          </article>
          <article className="portal-card">
            <p className="portal-overline">Review queue</p>
            <h2 className="mt-2 text-lg font-semibold">Artifact submissions</h2>
            <ul className="mt-3 space-y-4">
              {(pendingArtifacts ?? []).map((submission) => {
                const learner = (submissionProfiles ?? []).find((profile) => profile.id === submission.learner_id);
                const lab = (submissionLabs ?? []).find((item) => item.id === submission.lab_id);
                const cohort = (cohorts ?? []).find((item) => item.id === submission.cohort_id);
                return (
                  <li key={submission.id} className="rounded-lg border border-forge-line bg-forge-base p-4">
                    <div className="flex flex-wrap justify-between gap-2 text-sm">
                      <strong>{learner?.display_name || learner?.username || "Learner"}</strong>
                      <time className="text-xs text-forge-muted">{new Date(submission.submitted_at).toLocaleString()}</time>
                    </div>
                    <p className="mt-1 text-xs text-forge-muted">{cohort?.title ?? "Cohort"} · {lab?.title ?? "Lab artifact"}</p>
                    {submission.file_name && (
                      <a className="mt-2 inline-block text-sm text-forge-cyan underline" href={`/api/artifact-submissions/${submission.id}/download`}>
                        Download {submission.file_name}
                      </a>
                    )}
                    {submission.content_text && (
                      <details className="mt-2">
                        <summary className="cursor-pointer text-xs text-forge-cyan">Read submitted report</summary>
                        <pre className="mt-2 max-h-48 overflow-auto whitespace-pre-wrap break-words text-xs text-slate-200">{submission.content_text}</pre>
                      </details>
                    )}
                    <ArtifactReviewForm submissionId={submission.id} />
                  </li>
                );
              })}
              {!pendingArtifacts?.length && <li className="rounded-lg border border-dashed border-forge-line p-4 text-sm text-forge-muted">No submissions are waiting for review.</li>}
            </ul>
          </article>
        </div>
      </section>
    </PortalFrame>
  );
}
