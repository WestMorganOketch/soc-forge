import Link from "next/link";
import { redirect } from "next/navigation";
import {
  resolveFacilitatorRequest,
  reviewFacilitatorContent,
  setAccountActive,
  setContentReviewRequired,
  setFacilitatorAccount,
} from "@/app/actions/admin";
import { signOut } from "@/app/actions/auth";
import { createClient } from "@/lib/supabase/server";
import { myProfileSchema } from "@/lib/schemas/profile";
import { z } from "zod";
import { getAuthUserOrThrow } from "@/lib/supabase/auth-user";
import { PortalFrame } from "@/components/portals/portal-frame";
import { MetricBar, StatCard } from "@/components/portals/visuals";
import { Activity, BookOpen, ClipboardCheck, Users } from "lucide-react";

export const dynamic = "force-dynamic";

const pendingSchema = z.array(z.object({
  content_id: z.string().uuid(),
  table_name: z.enum(["learning_paths", "modules", "lessons", "labs", "lab_questions", "lab_hints", "lab_solutions"]),
  title: z.string(),
  author_username: z.string(),
  review_status: z.enum(["draft", "submitted", "published", "rejected"]),
}));
const accountSchema = z.array(z.object({
  id: z.string().uuid(),
  username: z.string(),
  display_name: z.string(),
  role: z.enum(["learner", "facilitator", "admin"]),
  suspended_at: z.string().nullable(),
}));
const auditSchema = z.array(z.object({
  id: z.string().uuid(),
  actor_id: z.string().uuid().nullable(),
  action: z.string(),
  entity_type: z.string(),
  entity_id: z.string().uuid().nullable(),
  metadata: z.record(z.string(), z.unknown()),
  created_at: z.string(),
}));
const metricsSchema = z.array(z.object({
  total_users: z.number().int().nonnegative(),
  active_facilitators: z.number().int().nonnegative(),
  published_paths: z.number().int().nonnegative(),
  published_lessons: z.number().int().nonnegative(),
  published_labs: z.number().int().nonnegative(),
  completed_lessons: z.number().int().nonnegative(),
  lab_attempts: z.number().int().nonnegative(),
  lab_solves: z.number().int().nonnegative(),
}));

export default async function AdminPage() {
  const supabase = await createClient();
  const user = getAuthUserOrThrow(
    await supabase.auth.getUser(),
    "Could not verify session",
  );
  if (!user) redirect("/login?next=%2Fadmin");
  const { data: profileData, error: profileError } = await supabase.rpc("get_my_profile").single();
  if (profileError) throw new Error(`Could not load administrator profile: ${profileError.message}`);
  const profile = myProfileSchema.parse(profileData);
  if (profile.role !== "admin" || profile.suspended_at) redirect("/dashboard?error=forbidden");

  const [
    { data: pendingData, error: pendingError },
    { data: accountsData, error: accountsError },
    { data: setting, error: settingError },
    { data: requests, error: requestsError },
    { data: auditData, error: auditError },
    { data: paths, error: pathsError },
    { data: modules, error: modulesError },
    { data: lessons, error: lessonsError },
    { data: labs, error: labsError },
    { data: questions, error: questionsError },
    { data: hints, error: hintsError },
    { data: solutions, error: solutionsError },
    { data: metricsData, error: metricsError },
  ] = await Promise.all([
    supabase.rpc("admin_pending_content"),
    supabase.rpc("admin_list_facilitator_accounts"),
    supabase.from("content_review_settings").select("review_required").eq("singleton", true).single(),
    supabase.from("facilitator_content_requests").select("id,request_type,details,status,created_at,lab_id,facilitator_id").eq("status", "open").order("created_at"),
    supabase.from("admin_audit_log").select("id,actor_id,action,entity_type,entity_id,metadata,created_at").order("created_at", { ascending: false }).limit(100),
    supabase.from("learning_paths").select("id,title,author_id,review_status").not("author_id", "is", null),
    supabase.from("modules").select("id,title,author_id,review_status").not("author_id", "is", null),
    supabase.from("lessons").select("id,title,author_id,review_status").not("author_id", "is", null),
    supabase.from("labs").select("id,title,author_id,review_status").not("author_id", "is", null),
    supabase.from("lab_questions").select("id,prompt,author_id,review_status").not("author_id", "is", null),
    supabase.from("lab_hints").select("id,display_order,author_id,review_status").not("author_id", "is", null),
    supabase.from("lab_solutions").select("id,lab_id,author_id,review_status").not("author_id", "is", null),
    supabase.rpc("admin_dashboard_metrics"),
  ]);
  if (pendingError) throw new Error(`Could not load pending reviews: ${pendingError.message}`);
  if (accountsError) throw new Error(`Could not load facilitator accounts: ${accountsError.message}`);
  if (settingError) throw new Error(`Could not load review workflow setting: ${settingError.message}`);
  if (requestsError) throw new Error(`Could not load facilitator requests: ${requestsError.message}`);
  if (auditError) throw new Error(`Could not load the audit log: ${auditError.message}`);
  if (pathsError) throw new Error(`Could not load facilitator courses: ${pathsError.message}`);
  if (modulesError) throw new Error(`Could not load facilitator modules: ${modulesError.message}`);
  if (lessonsError) throw new Error(`Could not load facilitator lessons: ${lessonsError.message}`);
  if (labsError) throw new Error(`Could not load facilitator labs: ${labsError.message}`);
  if (questionsError) throw new Error(`Could not load facilitator questions: ${questionsError.message}`);
  if (hintsError) throw new Error(`Could not load facilitator hints: ${hintsError.message}`);
  if (solutionsError) throw new Error(`Could not load facilitator solutions: ${solutionsError.message}`);
  if (metricsError) throw new Error(`Could not load platform analytics: ${metricsError.message}`);
  const pending = pendingSchema.parse(pendingData);
  const accounts = accountSchema.parse(accountsData);
  const facilitatorContent = [
    ...(paths ?? []).map((item) => ({ id: item.id, title: item.title, authorId: item.author_id, type: "Course", status: item.review_status })),
    ...(modules ?? []).map((item) => ({ id: item.id, title: item.title, authorId: item.author_id, type: "Module", status: item.review_status })),
    ...(lessons ?? []).map((item) => ({ id: item.id, title: item.title, authorId: item.author_id, type: "Lesson", status: item.review_status })),
    ...(labs ?? []).map((item) => ({ id: item.id, title: item.title, authorId: item.author_id, type: "Lab", status: item.review_status })),
    ...(questions ?? []).map((item) => ({ id: item.id, title: item.prompt, authorId: item.author_id, type: "Question", status: item.review_status })),
    ...(hints ?? []).map((item) => ({ id: item.id, title: `Hint ${item.display_order}`, authorId: item.author_id, type: "Hint", status: item.review_status })),
    ...(solutions ?? []).map((item) => ({ id: item.id, title: `Solution for lab ${item.lab_id}`, authorId: item.author_id, type: "Solution", status: item.review_status })),
  ];
  const authorIds = [...new Set(facilitatorContent.map((item) => item.authorId).filter((id): id is string => Boolean(id)))];
  const { data: authors, error: authorsError } = authorIds.length
    ? await supabase.from("profiles").select("id,username").in("id", authorIds)
    : { data: [], error: null };
  if (authorsError) throw new Error(`Could not load facilitator names: ${authorsError.message}`);
  const audit = auditSchema.parse(auditData);
  const [metrics] = metricsSchema.parse(metricsData);
  if (!metrics) throw new Error("Analytics service returned no summary.");
  const maxMetric = Math.max(
    metrics.total_users,
    metrics.active_facilitators,
    metrics.published_paths,
    metrics.published_lessons,
    metrics.published_labs,
    metrics.completed_lessons,
    metrics.lab_attempts,
    metrics.lab_solves,
    1,
  );
  const submittedCount = pending.filter((item) => item.review_status === "submitted").length;
  const unpublishedCount = facilitatorContent.filter((item) => item.status !== "published").length;

  return (
    <PortalFrame
      role="admin"
      userName={profile.display_name || profile.username}
      toolbar={<form action={signOut}><button className="min-h-9 rounded-lg border border-forge-line px-3 text-xs">Sign out</button></form>}
    >
      <header className="portal-page-heading">
        <p className="portal-overline">Platform observability · privileged access</p>
        <h1>Control room</h1>
        <p>Review operations, account governance, content health, and platform activity.</p>
      </header>

      <section className="mb-8 rounded-xl border border-forge-line bg-forge-panel p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div><h2 className="font-semibold">Content publishing policy</h2><p className="mt-1 text-sm text-forge-muted">Review is enabled: {setting.review_required ? "required" : "auto-publish"}.</p></div>
          <form action={setContentReviewRequired} className="flex gap-2">
            <label htmlFor="review-required" className="sr-only">Require review before publishing</label>
            <select id="review-required" name="reviewRequired" defaultValue={String(setting.review_required)} className="min-h-10 rounded border border-forge-line bg-forge-base px-3 text-sm"><option value="true">Require approval</option><option value="false">Auto-publish</option></select>
            <button className="min-h-10 rounded bg-forge-mint px-3 text-sm font-semibold text-forge-base">Save</button>
          </form>
        </div>
      </section>

      <section className="mb-10" aria-labelledby="analytics-title">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <div><p className="portal-overline">Platform telemetry</p><h2 id="analytics-title" className="mt-2 text-xl font-semibold">Platform analytics</h2></div>
          <span className="text-xs text-forge-muted">Live totals · not a time series</span>
        </div>
        <div className="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard label="Registered users" value={metrics.total_users} detail="All active and suspended accounts" icon={Users} />
          <StatCard label="Facilitators" value={metrics.active_facilitators} detail="Currently active staff accounts" icon={Activity} />
          <StatCard label="Published learning" value={metrics.published_paths + metrics.published_lessons + metrics.published_labs} detail="Paths, lessons, and labs" icon={BookOpen} />
          <StatCard label="Review queue" value={submittedCount} detail="Facilitator submissions pending" icon={ClipboardCheck} />
        </div>
        <dl className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
          {[
            ["Users", metrics.total_users],
            ["Active facilitators", metrics.active_facilitators],
            ["Published paths", metrics.published_paths],
            ["Published lessons", metrics.published_lessons],
            ["Published labs", metrics.published_labs],
            ["Lesson completions", metrics.completed_lessons],
            ["Lab attempts", metrics.lab_attempts],
            ["Lab solves", metrics.lab_solves],
          ].map(([label, value]) => (
            <div key={label} className="rounded-xl border border-forge-line bg-forge-panel p-4">
              <dt className="text-xs text-forge-muted">{label}</dt>
              <dd className="mt-2 text-2xl font-semibold text-forge-mint">{value}</dd>
            </div>
          ))}
        </dl>
        <article className="portal-card mt-4">
          <h3 className="text-sm font-semibold">Activity volume</h3>
          <p className="mt-1 text-xs text-forge-muted">Relative counts across current platform totals.</p>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <MetricBar label="Users" value={metrics.total_users} max={maxMetric} />
            <MetricBar label="Active facilitators" value={metrics.active_facilitators} max={maxMetric} />
            <MetricBar label="Published lessons" value={metrics.published_lessons} max={maxMetric} />
            <MetricBar label="Published labs" value={metrics.published_labs} max={maxMetric} />
            <MetricBar label="Lab attempts" value={metrics.lab_attempts} max={maxMetric} />
            <MetricBar label="Verified lab solves" value={metrics.lab_solves} max={maxMetric} />
          </div>
        </article>
      </section>

      <section className="mb-8 grid gap-4 lg:grid-cols-2" aria-label="Operational health">
        <article className="portal-card">
          <p className="portal-overline">Content health</p>
          <h2 className="mt-2 text-lg font-semibold">Facilitator-authored inventory</h2>
          <p className="mt-2 text-sm text-forge-muted">{facilitatorContent.length} tracked content records · {unpublishedCount} not yet published.</p>
          <Link href="/admin/content" className="mt-4 inline-flex text-sm font-semibold text-forge-admin">Open content manager →</Link>
        </article>
        <article className="portal-card">
          <p className="portal-overline">Automation visibility</p>
          <h2 className="mt-2 text-lg font-semibold">Workflow health</h2>
          <p className="mt-2 text-sm text-forge-muted">Delivery and webhook health are not surfaced in this dashboard yet; inspect the n8n execution history for run status.</p>
        </article>
      </section>

      <section className="grid gap-8 xl:grid-cols-2">
        <div>
          <h2 id="review-queue" className="text-xl font-semibold">Submissions awaiting review</h2>
          <ul className="mt-4 space-y-3">
            {pending.map((item) => (
              <li key={`${item.table_name}:${item.content_id}`} className="rounded-xl border border-forge-line bg-forge-panel p-4">
                <p className="font-medium">{item.title}</p>
                <p className="mt-1 text-xs text-forge-muted">{item.table_name} · by @{item.author_username}</p>
                <form action={reviewFacilitatorContent} className="mt-3 grid gap-2 sm:grid-cols-[1fr_auto_auto]">
                  <input type="hidden" name="table" value={item.table_name} /><input type="hidden" name="contentId" value={item.content_id} />
                  <label className="text-xs text-forge-muted">Feedback<input name="feedback" maxLength={2000} className="mt-1 min-h-9 w-full rounded border border-forge-line bg-forge-base px-2 text-sm" /></label>
                  <button name="approve" value="true" className="self-end rounded bg-forge-mint px-3 py-2 text-xs font-semibold text-forge-base">Approve</button>
                  <button name="approve" value="false" className="self-end rounded border border-rose-400/40 px-3 py-2 text-xs text-rose-200">Reject</button>
                </form>
              </li>
            ))}
            {pending.length === 0 && <li className="rounded-xl border border-dashed border-forge-line p-5 text-sm text-forge-muted">No submissions are waiting for review.</li>}
          </ul>
        </div>

        <div>
          <h2 className="text-xl font-semibold">Accounts</h2>
          <ul className="mt-4 space-y-3">
            {accounts.map((account) => (
              <li key={account.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-forge-line bg-forge-panel p-4">
                <div><p className="font-medium">{account.display_name || account.username}</p><p className="text-xs text-forge-muted">@{account.username} · {account.role}{account.suspended_at ? " · deactivated" : ""}</p></div>
                <div className="flex flex-wrap gap-2">
                  <form action={setAccountActive}>
                    <input type="hidden" name="userId" value={account.id} />
                    <button name="active" value={account.suspended_at ? "true" : "false"} className={account.suspended_at ? "rounded border border-forge-mint/40 px-3 py-2 text-xs text-forge-mint" : "rounded border border-rose-400/40 px-3 py-2 text-xs text-rose-200"}>
                      {account.suspended_at ? "Reactivate account" : "Deactivate account"}
                    </button>
                  </form>
                  {account.role === "learner" && !account.suspended_at && <form action={setFacilitatorAccount}>
                    <input type="hidden" name="userId" value={account.id} />
                    <button name="active" value="true" className="rounded border border-forge-mint/40 px-3 py-2 text-xs text-forge-mint">Promote to facilitator</button>
                  </form>}
                </div>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="mt-10">
        <h2 className="text-xl font-semibold">Facilitator content requests</h2>
        <ul className="mt-4 space-y-3">
          {(requests ?? []).map((request) => (
            <li key={request.id} className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-forge-line bg-forge-panel p-4">
              <div><p className="font-medium">{request.request_type.replace("_", " ")}</p><p className="mt-1 text-sm text-forge-muted">{request.details}</p><p className="mt-1 text-xs text-forge-muted">Lab {request.lab_id}</p></div>
              <form action={resolveFacilitatorRequest} className="flex gap-2"><input type="hidden" name="requestId" value={request.id} /><button name="status" value="resolved" className="rounded border border-forge-mint/40 px-3 py-2 text-xs text-forge-mint">Resolve</button><button name="status" value="rejected" className="rounded border border-rose-400/40 px-3 py-2 text-xs text-rose-200">Reject</button></form>
            </li>
          ))}
          {requests?.length === 0 && <li className="text-sm text-forge-muted">No open requests.</li>}
        </ul>
      </section>

      <section className="mt-10">
        <h2 className="text-xl font-semibold">Facilitator content inventory</h2>
        <ul className="mt-4 grid gap-2 md:grid-cols-2">
          {facilitatorContent.map((item) => (
            <li key={`${item.type}:${item.id}`} className="rounded-lg border border-forge-line bg-forge-panel p-3">
              <p className="truncate text-sm font-medium">{item.title}</p>
              <p className="mt-1 text-xs text-forge-muted">{item.type} · @{authors?.find((author) => author.id === item.authorId)?.username ?? "unknown"} · {item.status}</p>
            </li>
          ))}
          {facilitatorContent.length === 0 && <li className="text-sm text-forge-muted">No facilitator-authored content exists.</li>}
        </ul>
      </section>

      <section id="audit-log" className="mt-10">
        <h2 className="text-xl font-semibold">Recent audit events</h2>
        <ol className="mt-4 divide-y divide-forge-line rounded-xl border border-forge-line bg-forge-panel">
          {audit.map((entry) => (
            <li key={entry.id} className="p-3 text-sm">
              <p>{entry.action.replaceAll("_", " ")} · {entry.entity_type} · {entry.entity_id ?? "—"}</p>
              <p className="mt-1 text-xs text-forge-muted">{new Date(entry.created_at).toLocaleString()} · actor {entry.actor_id ?? "system"} · {JSON.stringify(entry.metadata)}</p>
            </li>
          ))}
          {audit.length === 0 && <li className="p-4 text-sm text-forge-muted">No administrative events recorded.</li>}
        </ol>
      </section>
    </PortalFrame>
  );
}
