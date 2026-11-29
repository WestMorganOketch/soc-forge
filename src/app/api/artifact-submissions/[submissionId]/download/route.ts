import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ submissionId: string }> },
) {
  const { submissionId } = await params;
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError) throw new Error(`Could not verify session: ${authError.message}`);
  if (!user) return Response.json({ error: "Authentication required." }, { status: 401 });

  const { data: submission, error: submissionError } = await supabase
    .from("artifact_submissions")
    .select("file_path")
    .eq("id", submissionId)
    .maybeSingle();
  if (submissionError) throw new Error(`Could not load artifact submission: ${submissionError.message}`);
  if (!submission?.file_path) return Response.json({ error: "Artifact not found." }, { status: 404 });

  const { data: signedUrl, error: signedUrlError } = await supabase.storage
    .from("artifacts")
    .createSignedUrl(submission.file_path, 60, { download: true });
  if (signedUrlError) throw new Error(`Could not create temporary artifact link: ${signedUrlError.message}`);
  if (!signedUrl.signedUrl) throw new Error("Could not create a temporary artifact link.");

  return new Response(null, {
    status: 303,
    headers: {
      Location: signedUrl.signedUrl,
      "Cache-Control": "no-store",
    },
  });
}
