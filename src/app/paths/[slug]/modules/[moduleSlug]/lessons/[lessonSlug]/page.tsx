import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { CheckCircle2, Clock3 } from "lucide-react";
import { markLessonComplete } from "@/app/actions/progress";
import { createClient } from "@/lib/supabase/server";
import { myProfileSchema } from "@/lib/schemas/profile";
import { LessonTimeTracker } from "@/components/learner/lesson-time-tracker";
import { getAuthUserOrThrow } from "@/lib/supabase/auth-user";

export const dynamic = "force-dynamic";

export default async function LessonPage({
  params,
}: {
  params: Promise<{ slug: string; moduleSlug: string; lessonSlug: string }>;
}) {
  const { slug, moduleSlug, lessonSlug } = await params;
  const supabase = await createClient();
  const user = getAuthUserOrThrow(
    await supabase.auth.getUser(),
    "Could not verify session",
  );
  if (!user) {
    redirect(`/login?next=${encodeURIComponent(`/paths/${slug}/modules/${moduleSlug}/lessons/${lessonSlug}`)}`);
  }

  const { data: path, error: pathError } = await supabase
    .from("learning_paths")
    .select("id, slug, title")
    .eq("slug", slug)
    .eq("published", true)
    .maybeSingle();
  if (pathError) throw new Error(`Could not load learning path: ${pathError.message}`);
  if (!path) notFound();

  const { data: module, error: moduleError } = await supabase
    .from("modules")
    .select("id, slug, title")
    .eq("path_id", path.id)
    .eq("slug", moduleSlug)
    .eq("published", true)
    .maybeSingle();
  if (moduleError) throw new Error(`Could not load course module: ${moduleError.message}`);
  if (!module) notFound();

  const { data: lesson, error: lessonError } = await supabase
    .from("lessons")
    .select("id, slug, title, body_markdown, estimated_minutes")
    .eq("module_id", module.id)
    .eq("slug", lessonSlug)
    .eq("published", true)
    .maybeSingle();
  if (lessonError) throw new Error(`Could not load lesson: ${lessonError.message}`);
  if (!lesson) notFound();

  const { data: existingProgress, error: progressError } = await supabase
    .from("lesson_progress")
    .select("completed_at")
    .eq("user_id", user.id)
    .eq("lesson_id", lesson.id)
    .maybeSingle();
  if (progressError) throw new Error(`Could not load lesson progress: ${progressError.message}`);
  const { data: profileData, error: profileError } = await supabase.rpc("get_my_profile").single();
  if (profileError) throw new Error(`Could not load learner role: ${profileError.message}`);
  const profile = myProfileSchema.parse(profileData);

  const basePath = `/paths/${path.slug}`;
  return (
    <main className="mx-auto min-h-screen max-w-4xl px-5 py-8 sm:px-8">
      <nav aria-label="Breadcrumb" className="flex flex-wrap gap-2 text-sm text-forge-muted">
        <Link href="/dashboard" className="hover:text-forge-mint">Dashboard</Link>
        <span aria-hidden="true">/</span>
        <Link href={basePath} className="hover:text-forge-mint">{path.title}</Link>
        <span aria-hidden="true">/</span>
        <Link href={basePath} className="hover:text-forge-mint">{module.title}</Link>
      </nav>
      <header className="border-b border-forge-line py-8">
        <p className="text-xs font-semibold tracking-widest text-forge-mint">LESSON</p>
        <h1 className="mt-2 text-3xl font-semibold sm:text-4xl">{lesson.title}</h1>
        <p className="mt-3 inline-flex items-center gap-2 text-sm text-forge-muted">
          <Clock3 size={15} aria-hidden="true" /> {lesson.estimated_minutes} min
        </p>
      </header>
      {profile.role === "learner" && <LessonTimeTracker lessonId={lesson.id} />}

      <article className="lesson-content py-8">
        <ReactMarkdown
          remarkPlugins={[remarkGfm]}
          components={{
            h1: ({ children }) => <h2 className="mb-4 mt-8 text-2xl font-semibold">{children}</h2>,
            h2: ({ children }) => <h2 className="mb-3 mt-8 text-xl font-semibold text-forge-mint">{children}</h2>,
            h3: ({ children }) => <h3 className="mb-2 mt-6 text-lg font-semibold">{children}</h3>,
            p: ({ children }) => <p className="my-4 leading-7 text-slate-200">{children}</p>,
            ul: ({ children }) => <ul className="my-4 list-disc space-y-2 pl-6 text-slate-200">{children}</ul>,
            ol: ({ children }) => <ol className="my-4 list-decimal space-y-2 pl-6 text-slate-200">{children}</ol>,
            blockquote: ({ children }) => <blockquote className="my-5 border-l-2 border-forge-mint pl-4 text-forge-muted">{children}</blockquote>,
            pre: ({ children }) => <pre className="my-5 overflow-x-auto rounded-lg border border-forge-line bg-forge-base p-4 text-sm leading-6">{children}</pre>,
            code: ({ children, className }) => <code className={`${className ?? ""} rounded bg-forge-base px-1.5 py-0.5 font-mono text-sm text-forge-mint`}>{children}</code>,
            a: ({ children, href }) => <a href={href} target="_blank" rel="noopener noreferrer" className="text-forge-mint underline underline-offset-4">{children}</a>,
            img: ({ src, alt }) => typeof src === "string" && src.startsWith("/")
              ? <Image src={src} alt={alt ?? ""} width={960} height={540} unoptimized className="my-5 h-auto max-w-full rounded-lg border border-forge-line" />
              : <span className="text-sm text-forge-muted">[Image omitted: only same-origin lesson images are allowed.]</span>,
          }}
        >
          {lesson.body_markdown}
        </ReactMarkdown>
      </article>

      <footer className="flex flex-wrap items-center justify-between gap-4 border-t border-forge-line py-6">
        <Link href={basePath} className="text-sm text-forge-muted hover:text-forge-mint">← Back to module</Link>
        {existingProgress?.completed_at ? (
          <span className="inline-flex items-center gap-2 text-sm text-forge-mint">
            <CheckCircle2 size={17} aria-hidden="true" /> Lesson completed
          </span>
        ) : (
          <form action={markLessonComplete}>
            <input type="hidden" name="lessonId" value={lesson.id} />
            <input type="hidden" name="pathSlug" value={path.slug} />
            <button className="min-h-11 rounded-lg bg-forge-mint px-4 font-medium text-forge-base hover:bg-emerald-300">
              Mark lesson complete
            </button>
          </form>
        )}
      </footer>
    </main>
  );
}
