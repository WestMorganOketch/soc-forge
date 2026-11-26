import { Award, Flame, Trophy } from "lucide-react";

export type LearnerBadge = {
  slug: string;
  title: string;
  description: string;
  icon: string;
  awarded_at: string;
};

export function GamificationSummary({
  points,
  labsSolved,
  streak,
  rank,
  badges,
}: {
  points: number;
  labsSolved: number;
  streak: number;
  rank: string;
  badges: LearnerBadge[];
}) {
  return (
    <section className="rounded-xl border border-forge-line bg-forge-panel p-5" aria-label="Your progress and achievements">
      <div className="grid gap-5 sm:grid-cols-3">
        <div className="flex items-center gap-3">
          <Trophy className="text-forge-mint" size={20} aria-hidden="true" />
          <div><p className="text-xs text-forge-muted">RANK</p><p className="font-semibold">{rank}</p></div>
        </div>
        <div className="flex items-center gap-3">
          <Award className="text-forge-mint" size={20} aria-hidden="true" />
          <div><p className="text-xs text-forge-muted">POINTS · LABS SOLVED</p><p className="font-semibold">{points} · {labsSolved}</p></div>
        </div>
        <div className="flex items-center gap-3">
          <Flame className="text-orange-300" size={20} aria-hidden="true" />
          <div><p className="text-xs text-forge-muted">DAILY STREAK</p><p className="font-semibold">{streak} {streak === 1 ? "day" : "days"}</p></div>
        </div>
      </div>
      <div className="mt-5 border-t border-forge-line pt-4">
        <h2 className="text-sm font-semibold">Badges</h2>
        {badges.length > 0 ? (
          <ul className="mt-3 flex flex-wrap gap-2">
            {badges.map((badge) => (
              <li key={badge.slug} title={badge.description} className="rounded-lg border border-forge-mint/20 bg-forge-mint/5 px-3 py-2 text-xs">
                <span className="font-medium text-forge-mint">{badge.title}</span>
              </li>
            ))}
          </ul>
        ) : <p className="mt-2 text-sm text-forge-muted">Solve a lab or complete lessons to earn badges.</p>}
      </div>
    </section>
  );
}
