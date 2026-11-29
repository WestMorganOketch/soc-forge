import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getAuthUserOrThrow } from "@/lib/supabase/auth-user";
import { z } from "zod";

export const dynamic = "force-dynamic";

const leaderboardSchema = z.array(z.object({
  position: z.number().int().positive(),
  username: z.string(),
  points: z.number().int().nonnegative(),
  labs_solved: z.number().int().nonnegative(),
}));

export default async function LeaderboardPage({
  searchParams,
}: {
  searchParams: Promise<{ path?: string }>;
}) {
  const { path: selectedSlug } = await searchParams;
  const supabase = await createClient();
  const user = getAuthUserOrThrow(
    await supabase.auth.getUser(),
    "Could not verify session",
  );
  if (!user) redirect("/login");

  const { data: paths, error: pathsError } = await supabase
    .from("learning_paths")
    .select("id, slug, title")
    .eq("published", true)
    .order("display_order");
  if (pathsError) throw new Error(`Could not load leaderboard paths: ${pathsError.message}`);
  const selectedPath = paths?.find((path) => path.slug === selectedSlug);
  const { data, error } = await supabase.rpc("get_leaderboard", {
    p_path_id: selectedPath?.id ?? null,
    p_limit: 50,
  });
  if (error) throw new Error(`Could not load leaderboard: ${error.message}`);
  const rows = leaderboardSchema.parse(data);

  return (
    <main className="mx-auto min-h-screen max-w-5xl px-5 py-8 sm:px-8">
      <Link href="/dashboard" className="text-sm text-forge-mint">← Dashboard</Link>
      <header className="flex flex-wrap items-end justify-between gap-4 py-8">
        <div>
          <p className="text-xs font-semibold tracking-widest text-forge-mint">COMMUNITY</p>
          <h1 className="mt-2 text-3xl font-semibold">Leaderboard</h1>
          <p className="mt-2 text-sm text-forge-muted">Available points are solve rewards minus hint costs.</p>
        </div>
        <form method="get" className="flex items-center gap-2">
          <label htmlFor="path" className="text-sm text-forge-muted">Scope</label>
          <select id="path" name="path" defaultValue={selectedPath?.slug ?? ""} className="min-h-10 rounded-lg border border-forge-line bg-forge-panel px-3 text-sm">
            <option value="">All paths</option>
            {(paths ?? []).map((path) => <option value={path.slug} key={path.id}>{path.title}</option>)}
          </select>
          <button className="min-h-10 rounded-lg bg-forge-mint px-3 text-sm font-medium text-forge-base">Apply</button>
        </form>
      </header>
      <div className="overflow-x-auto rounded-xl border border-forge-line">
        <table className="w-full text-left text-sm">
          <thead className="bg-forge-panel text-xs uppercase tracking-wide text-forge-muted">
            <tr><th scope="col" className="px-4 py-3">Rank</th><th scope="col" className="px-4 py-3">Analyst</th><th scope="col" className="px-4 py-3">Points</th><th scope="col" className="px-4 py-3">Labs solved</th></tr>
          </thead>
          <tbody className="divide-y divide-forge-line">
            {rows.map((row) => (
              <tr key={row.username}>
                <td className="px-4 py-3">{row.position}</td>
                <td className="px-4 py-3 font-medium">{row.username}</td>
                <td className="px-4 py-3">{row.points}</td>
                <td className="px-4 py-3">{row.labs_solved}</td>
              </tr>
            ))}
            {rows.length === 0 && <tr><td className="px-4 py-6 text-forge-muted" colSpan={4}>No lab solves yet in this scope.</td></tr>}
          </tbody>
        </table>
      </div>
    </main>
  );
}
