import { createClient } from "@/lib/supabase/server";
import { myProfileSchema } from "@/lib/schemas/profile";

function csvCell(value: string | number) {
  const text = String(value).replace(/[\r\n]+/g, " ");
  const safe = /^[=+\-@\t]/.test(text) ? `'${text}` : text;
  return `"${safe.replace(/"/g, '""')}"`;
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ cohortId: string }> },
) {
  const { cohortId } = await params;
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError) throw new Error(`Could not verify session: ${authError.message}`);
  if (!user) return Response.json({ error: "Authentication required." }, { status: 401 });
  const { data, error: profileError } = await supabase.rpc("get_my_profile").single();
  if (profileError) throw new Error(`Could not load facilitator role: ${profileError.message}`);
  const profile = myProfileSchema.parse(data);
  if (profile.role !== "facilitator" || profile.suspended_at) return Response.json({ error: "Forbidden." }, { status: 403 });

  const { data: cohort, error: cohortError } = await supabase.from("cohorts")
    .select("id,title").eq("id", cohortId).eq("owner_id", user.id).maybeSingle();
  if (cohortError) throw new Error(`Could not load cohort export: ${cohortError.message}`);
  if (!cohort) return Response.json({ error: "Cohort not found." }, { status: 404 });

  const { data: members, error: membersError } = await supabase.from("cohort_members")
    .select("user_id").eq("cohort_id", cohort.id);
  if (membersError) throw new Error(`Could not load cohort roster: ${membersError.message}`);
  const ids = (members ?? []).map((member) => member.user_id);
  const [{ data: profiles, error: profilesError }, { data: progress, error: progressError }, { data: attempts, error: attemptsError }, { data: solves, error: solvesError }] = ids.length
    ? await Promise.all([
        supabase.from("profiles").select("id,username").in("id", ids),
        supabase.from("lesson_progress").select("user_id,completed_at,time_spent_seconds").in("user_id", ids),
        supabase.from("lab_attempts").select("user_id").in("user_id", ids),
        supabase.from("lab_solves").select("user_id,points_awarded").in("user_id", ids),
      ])
    : [{ data: [], error: null }, { data: [], error: null }, { data: [], error: null }, { data: [], error: null }];
  if (profilesError) throw new Error(`Could not load cohort profile export: ${profilesError.message}`);
  if (progressError) throw new Error(`Could not load cohort progress export: ${progressError.message}`);
  if (attemptsError) throw new Error(`Could not load cohort attempts export: ${attemptsError.message}`);
  if (solvesError) throw new Error(`Could not load cohort scores export: ${solvesError.message}`);

  const rows = [
    ["username", "completed_lessons", "lab_attempts", "points", "time_spent_seconds"],
    ...(members ?? []).map(({ user_id }) => {
      const username = (profiles ?? []).find((item) => item.id === user_id)?.username ?? "Learner";
      const learnerProgress = (progress ?? []).filter((item) => item.user_id === user_id);
      return [
        username,
        learnerProgress.filter((item) => item.completed_at).length,
        (attempts ?? []).filter((item) => item.user_id === user_id).length,
        (solves ?? []).filter((item) => item.user_id === user_id).reduce((sum, item) => sum + item.points_awarded, 0),
        learnerProgress.reduce((sum, item) => sum + item.time_spent_seconds, 0),
      ];
    }),
  ];
  const csv = rows.map((row) => row.map(csvCell).join(",")).join("\r\n");
  const filename = cohort.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "cohort";
  return new Response(`\uFEFF${csv}`, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}-progress.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
