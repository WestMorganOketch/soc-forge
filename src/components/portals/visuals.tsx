import {
  Activity,
  Award,
  Flame,
  type LucideIcon,
} from "lucide-react";
import type { ReactNode } from "react";

export function StatCard({
  label,
  value,
  detail,
  icon: Icon,
}: {
  label: string;
  value: string | number;
  detail?: string;
  icon: LucideIcon;
}) {
  return (
    <article className="portal-card portal-stat-card">
      <div className="portal-stat-icon"><Icon size={18} aria-hidden="true" /></div>
      <p className="portal-overline">{label}</p>
      <p className="portal-stat-value">{value}</p>
      {detail && <p className="portal-card-detail">{detail}</p>}
    </article>
  );
}

export function MetricBar({
  label,
  value,
  max,
}: {
  label: string;
  value: number;
  max: number;
}) {
  const percent = max > 0 ? Math.min(100, Math.round((value / max) * 100)) : 0;
  return (
    <div className="metric-bar">
      <div className="metric-bar-label"><span>{label}</span><strong>{value.toLocaleString()}</strong></div>
      <div className="metric-bar-track" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={max} aria-valuenow={value}>
        <span style={{ width: `${percent}%` }} />
      </div>
    </div>
  );
}

export function RankBadge({ rank }: { rank: string }) {
  return (
    <span className="rank-badge">
      <Award size={15} aria-hidden="true" />
      {rank}
    </span>
  );
}

export function XpBar({
  points,
  label = "XP",
}: {
  points: number;
  label?: string;
}) {
  const milestones = [0, 100, 500, 1500, 3500, 7000];
  const next = milestones.find((milestone) => milestone > points);
  const previous = [...milestones].reverse().find((milestone) => milestone <= points) ?? 0;
  const progress = next === undefined ? 100 : Math.min(100, Math.round(((points - previous) / (next - previous)) * 100));

  return (
    <div className="xp-bar-wrap">
      <div className="xp-bar-label"><span>{label}</span><span>{points} XP{next === undefined ? " · MAX RANK" : ` · ${next - points} TO NEXT RANK`}</span></div>
      <div className="xp-bar-track" role="progressbar" aria-label="Experience points to next rank" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress}>
        <span className="xp-bar-fill" style={{ width: `${progress}%` }} />
      </div>
    </div>
  );
}

export function AttackTags({ tags }: { tags: string[] }) {
  if (!tags.length) return null;
  return (
    <ul className="attack-tags" aria-label="MITRE ATT&CK tags">
      {tags.map((tag) => <li key={tag}>{tag}</li>)}
    </ul>
  );
}

export function DifficultyPill({ difficulty }: { difficulty: string }) {
  const normalized = difficulty.toLowerCase();
  const className = normalized === "hard" || normalized === "advanced"
    ? "difficulty-pill difficulty-pill--hard"
    : normalized === "medium" || normalized === "intermediate"
      ? "difficulty-pill difficulty-pill--medium"
      : "difficulty-pill";
  return <span className={className}>{difficulty}</span>;
}

export function ProgressRing({
  value,
  label,
  size = 76,
}: {
  value: number;
  label: string;
  size?: number;
}) {
  const safeValue = Math.max(0, Math.min(100, Math.round(value)));
  const radius = 30;
  const circumference = 2 * Math.PI * radius;
  return (
    <div className="progress-ring" role="img" aria-label={`${label}: ${safeValue}%`}>
      <svg width={size} height={size} viewBox="0 0 76 76" aria-hidden="true">
        <circle className="progress-ring-track" cx="38" cy="38" r={radius} />
        <circle
          className="progress-ring-value"
          cx="38"
          cy="38"
          r={radius}
          strokeDasharray={circumference}
          strokeDashoffset={circumference * (1 - safeValue / 100)}
        />
      </svg>
      <span>{safeValue}%</span>
    </div>
  );
}

export function SkillRadar({
  skills,
}: {
  skills: { label: string; value: number }[];
}) {
  const count = Math.max(skills.length, 3);
  const center = 100;
  const radius = 68;
  const getPoints = (scale: number) => skills.map((skill, index) => {
    const angle = -Math.PI / 2 + (2 * Math.PI * index) / count;
    const distance = radius * scale * Math.max(0, Math.min(100, skill.value)) / 100;
    return `${center + Math.cos(angle) * distance},${center + Math.sin(angle) * distance}`;
  }).join(" ");
  const axes = skills.map((skill, index) => {
    const angle = -Math.PI / 2 + (2 * Math.PI * index) / count;
    return {
      label: skill.label,
      value: skill.value,
      x: center + Math.cos(angle) * radius,
      y: center + Math.sin(angle) * radius,
    };
  });

  return (
    <div className="skill-radar">
      <svg viewBox="0 0 200 200" role="img" aria-label={`Skill profile: ${skills.map((skill) => `${skill.label} ${skill.value}%`).join(", ")}`}>
        {[0.33, 0.66, 1].map((scale) => (
          <polygon key={scale} points={getPoints(scale)} className="skill-radar-grid" />
        ))}
        {axes.map((axis) => <line key={axis.label} x1={center} y1={center} x2={axis.x} y2={axis.y} className="skill-radar-axis" />)}
        <polygon points={getPoints(1)} className="skill-radar-area" />
      </svg>
      <ul className="skill-radar-labels">
        {skills.map((skill) => <li key={skill.label}><span>{skill.label}</span><strong>{skill.value}%</strong></li>)}
      </ul>
    </div>
  );
}

export function Heatmap({
  rows,
}: {
  rows: { label: string; cells: ("complete" | "active" | "empty")[] }[];
}) {
  return (
    <div className="heatmap" role="table" aria-label="Cohort activity heatmap">
      {rows.map((row) => (
        <div className="heatmap-row" role="row" key={row.label}>
          <span className="heatmap-row-label" role="rowheader">{row.label}</span>
          <div className="heatmap-cells">
            {row.cells.map((status, index) => (
              <span
                key={`${row.label}-${index}`}
                className={`heatmap-cell heatmap-cell--${status}`}
                role="cell"
                aria-label={`${row.label}, item ${index + 1}: ${status}`}
              />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

export function KillChainStepper({ steps, current }: { steps: string[]; current: number }) {
  return (
    <ol className="kill-chain" aria-label="Investigation stages">
      {steps.map((step, index) => (
        <li key={step} className={index < current ? "kill-chain-step is-complete" : index === current ? "kill-chain-step is-current" : "kill-chain-step"}>
          <span>{String(index + 1).padStart(2, "0")}</span>
          <strong>{step}</strong>
        </li>
      ))}
    </ol>
  );
}

export function EvidenceTimeline({
  events,
}: {
  events: { time: string; title: string; detail: string }[];
}) {
  return (
    <ol className="evidence-timeline">
      {events.map((event) => (
        <li key={`${event.time}-${event.title}`}>
          <time>{event.time}</time>
          <div><strong>{event.title}</strong><p>{event.detail}</p></div>
        </li>
      ))}
    </ol>
  );
}

export function TerminalWindow({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <section className="terminal-window" aria-label={title}>
      <header><span className="terminal-dots" aria-hidden="true">● ● ●</span><strong>{title}</strong></header>
      <div>{children}</div>
    </section>
  );
}

export function CommandPrompt({ children }: { children: ReactNode }) {
  return <p className="command-prompt"><span aria-hidden="true">$</span> {children}</p>;
}

export function HintDrawer({
  title = "Need a nudge?",
  points,
  children,
}: {
  title?: string;
  points: number;
  children: ReactNode;
}) {
  return (
    <details className="hint-drawer">
      <summary><Flame size={15} aria-hidden="true" />{title}<span>−{points} XP</span></summary>
      <div>{children}</div>
    </details>
  );
}

export function ActivityMarker({ children }: { children: ReactNode }) {
  return <span className="activity-marker"><Activity size={14} aria-hidden="true" />{children}</span>;
}

export function PortalSkeleton({ label = "Loading portal" }: { label?: string }) {
  return (
    <div className="portal-skeleton" aria-busy="true" aria-label={label}>
      <span className="portal-skeleton-line portal-skeleton-line--short" />
      <span className="portal-skeleton-line portal-skeleton-line--title" />
      <span className="portal-skeleton-line" />
      <div className="portal-skeleton-grid">
        <span /><span /><span />
      </div>
    </div>
  );
}

export function EmptyState({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <div className="portal-empty-state">
      <Activity size={18} aria-hidden="true" />
      <h3>{title}</h3>
      <div>{children}</div>
    </div>
  );
}

export function ToastNotice({
  children,
  tone = "success",
}: {
  children: ReactNode;
  tone?: "success" | "error";
}) {
  return (
    <div className={`portal-toast portal-toast--${tone}`} role={tone === "error" ? "alert" : "status"} aria-live={tone === "error" ? "assertive" : "polite"}>
      {children}
    </div>
  );
}
