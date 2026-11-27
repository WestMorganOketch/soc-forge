"use client";

import { useEffect, useState } from "react";
import { recordLessonTime } from "@/app/actions/progress";

export function LessonTimeTracker({ lessonId }: { lessonId: string }) {
  const [error, setError] = useState(false);

  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.visibilityState !== "visible") return;
      void recordLessonTime(lessonId, 60)
        .then(() => setError(false))
        .catch(() => setError(true));
    }, 60_000);
    return () => window.clearInterval(timer);
  }, [lessonId]);

  return error
    ? <p role="status" className="text-xs text-amber-200">Lesson time could not be recorded. Refresh to retry.</p>
    : null;
}
