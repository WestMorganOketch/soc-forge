"use client";

import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  useTransition,
  type ReactNode,
} from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Circle, LoaderCircle } from "lucide-react";
import {
  completeLesson,
  recordLessonSection,
  recordLessonTime,
  submitLessonCheckpoint,
} from "@/app/actions/progress";

export type LessonCheckpointQuestion = {
  id: string;
  prompt: string;
  options: { id: string; text: string }[];
};

type LessonExperienceState = {
  lessonId: string;
  pathSlug: string;
  requiredReadingSeconds: number;
  timeSpentSeconds: number;
  sectionTotal: number;
  seenSections: Set<number>;
  checkpointPassed: boolean;
  completedAt: string | null;
  setCheckpointPassed: (passed: boolean) => void;
  setCompletedAt: (completedAt: string) => void;
};

const LessonExperienceContext = createContext<LessonExperienceState | null>(null);

function useLessonExperience() {
  const experience = useContext(LessonExperienceContext);
  if (!experience) throw new Error("Lesson experience controls require their lesson provider.");
  return experience;
}

export function LessonExperience({
  lessonId,
  pathSlug,
  requiredReadingSeconds,
  initialTimeSpentSeconds,
  sectionTotal,
  initialSeenSections,
  initialCheckpointPassed,
  initialCompletedAt,
  children,
}: {
  lessonId: string;
  pathSlug: string;
  requiredReadingSeconds: number;
  initialTimeSpentSeconds: number;
  sectionTotal: number;
  initialSeenSections: number[];
  initialCheckpointPassed: boolean;
  initialCompletedAt: string | null;
  children: ReactNode;
}) {
  const [timeSpentSeconds, setTimeSpentSeconds] = useState(initialTimeSpentSeconds);
  const [seenSections, setSeenSections] = useState(() => new Set(initialSeenSections));
  const [checkpointPassed, setCheckpointPassed] = useState(initialCheckpointPassed);
  const [completedAt, setCompletedAt] = useState(initialCompletedAt);
  const [sectionError, setSectionError] = useState<string | null>(null);

  useEffect(() => {
    if (completedAt) return;
    let active = true;
    let recording = false;
    const record = async () => {
      if (!active || recording) return;
      recording = true;
      try {
        const total = await recordLessonTime(lessonId, 60);
        if (active) setTimeSpentSeconds(total);
      } catch (error) {
        if (active) {
          setSectionError(error instanceof Error ? error.message : "Lesson time could not be recorded.");
        }
      } finally {
        recording = false;
      }
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === "hidden") void record();
    };
    const interval = window.setInterval(() => {
      if (document.visibilityState === "visible") void record();
    }, 15_000);
    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("pagehide", record);
    return () => {
      active = false;
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("pagehide", record);
    };
  }, [completedAt, lessonId]);

  useEffect(() => {
    if (completedAt || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        const sectionIndex = Number((entry.target as HTMLElement).dataset.lessonSectionIndex);
        if (!Number.isInteger(sectionIndex) || sectionIndex < 1 || seenSections.has(sectionIndex)) {
          observer.unobserve(entry.target);
          continue;
        }
        void recordLessonSection(lessonId, sectionIndex)
          .then(() => {
            setSeenSections((current) => new Set(current).add(sectionIndex));
            setSectionError(null);
            observer.unobserve(entry.target);
          })
          .catch((error: unknown) => {
            setSectionError(error instanceof Error ? error.message : "Lesson section could not be recorded.");
          });
      }
    }, { threshold: 0.2 });

    document.querySelectorAll<HTMLElement>("[data-lesson-section-index]").forEach((section) => {
      observer.observe(section);
    });
    return () => observer.disconnect();
  }, [completedAt, lessonId, seenSections]);

  const contextValue = useMemo<LessonExperienceState>(() => ({
    lessonId,
    pathSlug,
    requiredReadingSeconds,
    timeSpentSeconds,
    sectionTotal,
    seenSections,
    checkpointPassed,
    completedAt,
    setCheckpointPassed,
    setCompletedAt,
  }), [
    lessonId,
    pathSlug,
    requiredReadingSeconds,
    timeSpentSeconds,
    sectionTotal,
    seenSections,
    checkpointPassed,
    completedAt,
  ]);

  return (
    <LessonExperienceContext.Provider value={contextValue}>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-forge-line bg-forge-panel px-4 py-3 text-xs text-forge-muted">
          <span>
            Reading time: {Math.min(timeSpentSeconds, requiredReadingSeconds)} / {requiredReadingSeconds} sec
          </span>
          <span>Sections viewed: {seenSections.size} / {sectionTotal}</span>
        </div>
        {sectionError && <p role="status" className="text-sm text-amber-200">{sectionError}</p>}
        {children}
      </div>
    </LessonExperienceContext.Provider>
  );
}

export function LessonCheckpoint({
  questions,
}: {
  questions: LessonCheckpointQuestion[];
}) {
  const { lessonId, pathSlug, checkpointPassed, setCheckpointPassed } = useLessonExperience();
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [score, setScore] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function submit() {
    setError(null);
    startTransition(async () => {
      try {
        const result = await submitLessonCheckpoint(lessonId, pathSlug, answers);
        setScore(result.score_percent);
        setCheckpointPassed(result.passed);
      } catch (submitError) {
        setError(submitError instanceof Error ? submitError.message : "Checkpoint could not be graded.");
      }
    });
  }

  return (
    <section className="rounded-xl border border-forge-line bg-forge-panel/80 p-5" aria-labelledby="checkpoint-title">
      <h2 id="checkpoint-title" className="text-lg font-semibold">Check your understanding</h2>
      {questions.length === 0 ? (
        <p className="mt-3 text-sm text-amber-200">This lesson has no checkpoint yet, so completion is unavailable.</p>
      ) : (
        <>
          <ol className="mt-4 space-y-5">
            {questions.map((question, index) => (
              <li key={question.id}>
                <fieldset>
                  <legend className="text-sm font-medium">{index + 1}. {question.prompt}</legend>
                  <div className="mt-2 space-y-2">
                    {question.options.map((option) => (
                      <label key={option.id} className="flex cursor-pointer items-start gap-2 text-sm text-slate-200">
                        <input
                          type="radio"
                          name={question.id}
                          value={option.id}
                          checked={answers[question.id] === option.id}
                          onChange={() => setAnswers((current) => ({ ...current, [question.id]: option.id }))}
                          className="mt-1 accent-emerald-400"
                        />
                        <span>{option.text}</span>
                      </label>
                    ))}
                  </div>
                </fieldset>
              </li>
            ))}
          </ol>
          <div className="mt-5 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={submit}
              disabled={isPending || Object.keys(answers).length !== questions.length}
              aria-describedby="checkpoint-answer-requirements"
              className="min-h-10 rounded-lg border border-forge-mint/50 px-4 text-sm text-forge-mint hover:bg-forge-mint/10 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isPending ? "Grading…" : checkpointPassed ? "Retake checkpoint" : "Submit answers"}
            </button>
            {Object.keys(answers).length !== questions.length && (
              <p id="checkpoint-answer-requirements" className="text-xs text-forge-muted">
                Answer every question to enable grading.
              </p>
            )}
            {score !== null && (
              <p role="status" className={checkpointPassed ? "text-sm text-forge-mint" : "text-sm text-amber-200"}>
                {checkpointPassed ? "Passed" : "Not passed"} — {score}%. A score of 70% is required.
              </p>
            )}
          </div>
        </>
      )}
      {error && <p role="alert" className="mt-3 text-sm text-rose-300">{error}</p>}
    </section>
  );
}

export function LessonCompletionControls() {
  const {
    lessonId,
    pathSlug,
    requiredReadingSeconds,
    timeSpentSeconds,
    sectionTotal,
    seenSections,
    checkpointPassed,
    completedAt,
    setCompletedAt,
  } = useLessonExperience();
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const timeReady = timeSpentSeconds >= requiredReadingSeconds;
  const sectionsReady = sectionTotal > 0 && seenSections.size >= sectionTotal;
  const ready = timeReady && sectionsReady && checkpointPassed;

  function complete() {
    setError(null);
    startTransition(async () => {
      try {
        const completed = await completeLesson(lessonId, pathSlug);
        setCompletedAt(completed);
        router.refresh();
      } catch (completionError) {
        setError(completionError instanceof Error ? completionError.message : "Lesson completion failed.");
      }
    });
  }

  if (completedAt) {
    return <p className="inline-flex items-center gap-2 text-sm text-forge-mint"><CheckCircle2 size={17} /> Lesson completed</p>;
  }

  return (
    <div className="space-y-3">
      <ul id="lesson-completion-requirements" className="space-y-1 text-xs text-forge-muted" aria-label="Completion requirements">
        <li className="flex items-center gap-2">
          {timeReady ? <CheckCircle2 size={14} className="text-forge-mint" /> : <Circle size={14} />}
          Read for the required time
        </li>
        <li className="flex items-center gap-2">
          {sectionsReady ? <CheckCircle2 size={14} className="text-forge-mint" /> : <Circle size={14} />}
          View every lesson section
        </li>
        <li className="flex items-center gap-2">
          {checkpointPassed ? <CheckCircle2 size={14} className="text-forge-mint" /> : <Circle size={14} />}
          Pass the checkpoint with at least 70%
        </li>
      </ul>
      <button
        type="button"
        onClick={complete}
        disabled={!ready || isPending}
        aria-describedby="lesson-completion-requirements"
        className="min-h-11 rounded-lg bg-forge-mint px-4 font-medium text-forge-base hover:bg-emerald-300 disabled:cursor-not-allowed disabled:opacity-50"
      >
        {isPending ? <LoaderCircle className="animate-spin" size={18} aria-label="Completing lesson" /> : "Complete lesson"}
      </button>
      {error && <p role="alert" className="text-sm text-rose-300">{error}</p>}
    </div>
  );
}
