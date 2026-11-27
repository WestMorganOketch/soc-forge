import { createClient } from "@/lib/supabase/server";
import { myProfileSchema } from "@/lib/schemas/profile";

async function fetchAll<T>(
  label: string,
  fetchPage: (from: number, to: number) => Promise<{ data: T[] | null; error: { message: string } | null }>,
) {
  const rows: T[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await fetchPage(from, from + 999);
    if (error) throw new Error(`Could not export ${label}: ${error.message}`);
    rows.push(...(data ?? []));
    if (!data || data.length < 1000) return rows;
  }
}

export async function GET() {
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError) throw new Error(`Could not verify session: ${authError.message}`);
  if (!user) return Response.json({ error: "Authentication required." }, { status: 401 });
  const { data: profileData, error: profileError } = await supabase.rpc("get_my_profile").single();
  if (profileError) throw new Error(`Could not load administrator profile: ${profileError.message}`);
  const profile = myProfileSchema.parse(profileData);
  if (profile.role !== "admin" || profile.suspended_at) {
    return Response.json({ error: "Administrator access required." }, { status: 403 });
  }

  const [paths, modules, lessons, labs, questions, hints, solutions] = await Promise.all([
    fetchAll("paths", async (from, to) => await supabase.from("learning_paths")
      .select("id,slug,title,description,display_order,published,review_status,author_id").order("id").range(from, to)),
    fetchAll("modules", async (from, to) => await supabase.from("modules")
      .select("id,path_id,slug,title,summary,display_order,published,review_status,author_id").order("id").range(from, to)),
    fetchAll("lessons", async (from, to) => await supabase.from("lessons")
      .select("id,module_id,slug,title,body_markdown,estimated_minutes,display_order,published,review_status,author_id").order("id").range(from, to)),
    fetchAll("labs", async (from, to) => await supabase.from("labs")
      .select("id,module_id,slug,title,scenario,objectives,dataset_path,difficulty,estimated_minutes,points,tags,attack_ids,display_order,published,review_status,author_id").order("id").range(from, to)),
    fetchAll("questions", async (from, to) => await supabase.from("lab_questions")
      .select("id,lab_id,prompt,answer_type,points,display_order,review_status,author_id").order("id").range(from, to)),
    fetchAll("hints", async (from, to) => await supabase.from("lab_hints")
      .select("id,lab_id,point_cost,display_order,review_status,author_id").order("id").range(from, to)),
    fetchAll("solutions", async (from, to) => await supabase.from("lab_solutions")
      .select("lab_id,solution_markdown,review_status,author_id").order("lab_id").range(from, to)),
  ]);

  const bundle = {
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    securityNote: "Canonical answer rules and private hint text are intentionally excluded.",
    paths,
    modules,
    lessons,
    labs,
    questions,
    hints,
    solutions,
  };
  return new Response(JSON.stringify(bundle, null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": 'attachment; filename="soc-forge-content.json"',
      "Cache-Control": "no-store",
    },
  });
}
