import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!url || !serviceRoleKey) {
  throw new Error(
    "Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY before running npm run seed.",
  );
}

const supabase = createClient(url, serviceRoleKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

const paths = [
  {
    slug: "soc-foundations",
    title: "SOC Foundations",
    description: "Core SOC workflows, networking, operating systems, log analysis, phishing, SIEM, and incident tickets.",
    display_order: 1,
    published: true,
  },
  {
    slug: "soc-analyst-intermediate",
    title: "SOC Analyst Intermediate",
    description: "Detection engineering, endpoint and network investigations, alert triage, and incident response.",
    display_order: 2,
    published: true,
  },
];

const { error } = await supabase.from("learning_paths").upsert(paths, { onConflict: "slug" });
if (error) {
  throw new Error(`Could not seed learning paths: ${error.message}`);
}

console.info(`Seeded ${paths.length} SOC Forge learning paths.`);
