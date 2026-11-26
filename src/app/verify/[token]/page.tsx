import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

const verificationSchema = z.array(z.object({
  path_title: z.string(),
  username: z.string(),
  issued_at: z.string(),
}));

export default async function VerifyCertificatePage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  if (!z.string().uuid().safeParse(token).success) notFound();

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("verify_certificate", { token });
  if (error) throw new Error(`Could not verify certificate: ${error.message}`);
  const [certificate] = verificationSchema.parse(data);
  if (!certificate) notFound();

  return (
    <main className="mx-auto min-h-screen max-w-3xl px-5 py-12">
      <Link href="/" className="text-sm text-forge-mint">SOC Forge by SevenWest</Link>
      <article className="mt-10 rounded-2xl border border-forge-mint/30 bg-forge-panel p-8 text-center sm:p-12">
        <p className="text-xs font-semibold tracking-[0.2em] text-forge-mint">CERTIFICATE VERIFIED</p>
        <h1 className="mt-6 text-3xl font-semibold">Course completion</h1>
        <p className="mt-5 text-forge-muted">This confirms that</p>
        <p className="mt-2 text-2xl font-semibold">{certificate.username}</p>
        <p className="mt-5 text-forge-muted">completed</p>
        <p className="mt-2 text-xl font-semibold text-forge-mint">{certificate.path_title}</p>
        <p className="mt-6 text-sm text-forge-muted">
          Issued {new Intl.DateTimeFormat("en", { dateStyle: "long", timeZone: "UTC" }).format(new Date(certificate.issued_at))}
        </p>
      </article>
    </main>
  );
}
