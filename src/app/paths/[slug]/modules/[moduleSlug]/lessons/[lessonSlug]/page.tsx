import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { z } from "zod";
import type { ReactNode } from "react";
import { Clock3 } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { myProfileSchema } from "@/lib/schemas/profile";
import {
  LessonCheckpoint,
  LessonCompletionControls,
  LessonExperience,
  type LessonCheckpointQuestion,
} from "@/components/learner/lesson-experience";
import { getAuthUserOrThrow } from "@/lib/supabase/auth-user";

export const dynamic = "force-dynamic";

type LessonSection = { title: string; markdown: string };

function splitLessonSections(markdown: string, fallbackTitle: string): LessonSection[] {
  const sections: LessonSection[] = [];
  const lines = markdown.split(/\r?\n/);
  let currentTitle = fallbackTitle;
  let currentLines: string[] = [];
  let fence: { marker: string; length: number } | null = null;

  for (const line of lines) {
    const fenceLine = line.match(/^\s*(`{3,}|~{3,})/);
    if (fenceLine) {
      if (!fence) fence = { marker: fenceLine[1]![0]!, length: fenceLine[1]!.length };
      else if (fenceLine[1]![0] === fence.marker && fenceLine[1]!.length >= fence.length) fence = null;
      currentLines.push(line);
      continue;
    }
    const heading = !fence ? line.match(/^(#{1,3})\s+(.+?)\s*#*\s*$/) : null;
    if (heading) {
      if (currentLines.some((content) => content.trim())) {
        if (sections.length > 0) {
          sections.push({ title: currentTitle, markdown: currentLines.join("\n").trim() });
          currentLines = [];
        }
      }
      currentTitle = heading[2]!.trim();
      currentLines.push(line);
    } else {
      currentLines.push(line);
    }
  }
  if (currentLines.some((content) => content.trim())) {
    sections.push({ title: currentTitle, markdown: currentLines.join("\n").trim() });
  }
  return sections.length ? sections : [{ title: fallbackTitle, markdown }];
}

const checkpointQuestionsSchema = z.array(
  z.object({
    id: z.string().uuid(),
    prompt: z.string(),
    options: z.array(z.object({ id: z.string(), text: z.string() })),
  }),
);
const lessonStartSchema = z.array(z.object({
  required_reading_seconds: z.number(),
  time_spent_seconds: z.number(),
  completed_at: z.string().nullable(),
  checkpoint_passed: z.boolean(),
  seen_sections: z.array(z.number().int()),
}));

const markdownComponents = {
  h1: ({ children }: { children?: ReactNode }) => <h2 className="mb-4 mt-8 text-2xl font-semibold">{children}</h2>,
  h2: ({ children }: { children?: ReactNode }) => <h2 className="mb-3 mt-8 text-xl font-semibold text-forge-mint">{children}</h2>,
  h3: ({ children }: { children?: ReactNode }) => <h3 className="mb-2 mt-6 text-lg font-semibold">{children}</h3>,
  p: ({ children }: { children?: ReactNode }) => <p className="my-4 leading-7 text-slate-200">{children}</p>,
  ul: ({ children }: { children?: ReactNode }) => <ul className="my-4 list-disc space-y-2 pl-6 text-slate-200">{children}</ul>,
  ol: ({ children }: { children?: ReactNode }) => <ol className="my-4 list-decimal space-y-2 pl-6 text-slate-200">{children}</ol>,
  blockquote: ({ children }: { children?: ReactNode }) => <blockquote className="my-5 border-l-2 border-forge-mint pl-4 text-forge-muted">{children}</blockquote>,
  pre: ({ children }: { children?: ReactNode }) => <pre className="my-5 overflow-x-auto rounded-lg border border-forge-line bg-forge-base p-4 text-sm leading-6">{children}</pre>,
  code: ({ children, className }: { children?: ReactNode; className?: string }) => <code className={`${className ?? ""} rounded bg-forge-base px-1.5 py-0.5 font-mono text-sm text-forge-mint`}>{children}</code>,
  a: ({ children, href }: { children?: ReactNode; href?: string }) => <a href={href} target="_blank" rel="noopener noreferrer" className="text-forge-mint underline underline-offset-4">{children}</a>,
  img: ({ src, alt }: { src?: string | Blob; alt?: string }) => typeof src === "string" && src.startsWith("/")
    ? <Image src={src} alt={alt ?? ""} width={960} height={540} unoptimized className="my-5 h-auto max-w-full rounded-lg border border-forge-line" />
    : <span className="text-sm text-forge-muted">[Image omitted: only same-origin lesson images are allowed.]</span>,
};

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

  const { data: profileData, error: profileError } = await supabase.rpc("get_my_profile").single();
  if (profileError) throw new Error(`Could not load learner role: ${profileError.message}`);
  const profile = myProfileSchema.parse(profileData);
  const isLearner = profile.role === "learner";

  const { data: startData, error: startError } = isLearner
    ? await supabase.rpc("start_lesson", { p_lesson_id: lesson.id })
    : { data: null, error: null };
  const isLockedByWeek = startError?.code === "42501"
    && startError.message === "Complete the previous week before opening this content";
  if (startError && !isLockedByWeek) throw new Error(`Could not start lesson: ${startError.message}`);

  if (isLockedByWeek) {
    return (
      <main className="mx-auto min-h-screen max-w-4xl px-5 py-8 sm:px-8">
        <nav aria-label="Breadcrumb" className="flex flex-wrap gap-2 text-sm text-forge-muted">
          <Link href="/dashboard" className="hover:text-forge-mint">Dashboard</Link>
          <span aria-hidden="true">/</span>
          <Link href={`/paths/${path.slug}`} className="hover:text-forge-mint">{path.title}</Link>
          <span aria-hidden="true">/</span>
          <span>{lesson.title}</span>
        </nav>
        <section role="status" className="mt-10 rounded-2xl border border-amber-300/30 bg-forge-panel p-6 sm:p-8">
          <p className="font-mono text-xs font-semibold tracking-widest text-amber-200">WEEK LOCKED</p>
          <h1 className="mt-3 text-3xl font-semibold">{lesson.title}</h1>
          <p className="mt-4 max-w-2xl leading-7 text-slate-200">
            Complete all lessons and labs in the previous week before opening this lesson. Your facilitator may also unlock the week for your cohort.
          </p>
          <Link href={`/paths/${path.slug}`} className="mt-6 inline-flex min-h-11 items-center rounded-lg border border-amber-200/40 px-4 text-sm font-semibold text-amber-100 hover:bg-amber-200/10">
            Review your path
          </Link>
        </section>
      </main>
    );
  }

  const [
    { data: progress, error: progressError },
    { data: questionData, error: questionsError },
  ] = await Promise.all([
    supabase.from("lesson_progress")
      .select("completed_at, time_spent_seconds, checkpoint_passed_at")
      .eq("user_id", user.id)
      .eq("lesson_id", lesson.id)
      .maybeSingle(),
    supabase.from("lesson_checkpoint_questions")
      .select("id, prompt, options")
      .eq("lesson_id", lesson.id)
      .order("display_order"),
  ]);
  if (progressError) throw new Error(`Could not load lesson progress: ${progressError.message}`);
  if (questionsError) throw new Error(`Could not load lesson checkpoint: ${questionsError.message}`);
  const start = isLearner
    ? lessonStartSchema.parse(startData)[0]
    : null;
  if (isLearner && !start) throw new Error("Lesson service returned no reading requirements.");
  const lessonState = isLearner && start
    ? {
        requiredReadingSeconds: start.required_reading_seconds,
        timeSpentSeconds: start.time_spent_seconds,
        seenSections: start.seen_sections,
        checkpointPassed: start.checkpoint_passed,
      }
    : null;
  const questions = checkpointQuestionsSchema.parse(questionData ?? []) as LessonCheckpointQuestion[];
  const sections = splitLessonSections(lesson.body_markdown, lesson.title);
  const basePath = `/paths/${path.slug}`;

  const content = (
    <>
      {sections.map((section, index) => (
        <section
          key={`${section.title}-${index}`}
          id={`section-${index + 1}`}
          data-lesson-section-index={index + 1}
          className="scroll-mt-24 border-b border-forge-line/70 pb-5"
        >
          <div className="lesson-content">
            <ReactMarkdown remarkPlugins={[remarkGfm]} components={markdownComponents}>
              {section.markdown}
            </ReactMarkdown>
          </div>
        </section>
      ))}
    </>
  );

  return (
    <main className="mx-auto min-h-screen max-w-7xl px-5 py-8 sm:px-8">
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

      <div className="grid gap-8 py-8 lg:grid-cols-[15rem_minmax(0,1fr)]">
        <aside className="lg:sticky lg:top-8 lg:h-fit">
          <h2 className="text-xs font-semibold uppercase tracking-widest text-forge-muted">On this page</h2>
          <nav aria-label="Lesson table of contents" className="mt-3 border-l border-forge-line pl-3">
            <ol className="space-y-2">
              {sections.map((section, index) => (
                <li key={`${section.title}-${index}`}>
                  <a href={`#section-${index + 1}`} className="text-sm text-forge-muted hover:text-forge-mint">
                    {section.title}
                  </a>
                </li>
              ))}
            </ol>
          </nav>
        </aside>

        <article className="min-w-0 space-y-7">
          {isLearner && lessonState ? (
            <LessonExperience
              lessonId={lesson.id}
              pathSlug={path.slug}
              requiredReadingSeconds={lessonState.requiredReadingSeconds}
              initialTimeSpentSeconds={lessonState.timeSpentSeconds}
              sectionTotal={sections.length}
              initialSeenSections={lessonState.seenSections}
              initialCheckpointPassed={lessonState.checkpointPassed}
              initialCompletedAt={progress?.completed_at ?? null}
            >
              {content}
              <LessonCheckpoint questions={questions} />
              <footer className="flex flex-wrap items-start justify-between gap-5 border-t border-forge-line py-6">
                <Link href={basePath} className="text-sm text-forge-muted hover:text-forge-mint">← Back to module</Link>
                <LessonCompletionControls />
              </footer>
            </LessonExperience>
          ) : (
            <>
              {content}
              <Link href={basePath} className="text-sm text-forge-muted hover:text-forge-mint">← Back to module</Link>
            </>
          )}
        </article>
      </div>
    </main>
  );
}
