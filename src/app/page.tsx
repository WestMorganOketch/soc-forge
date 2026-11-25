import { ArrowRight, BookOpen, Flame, ShieldCheck, TerminalSquare } from "lucide-react";
import Link from "next/link";

const paths = [
  {
    title: "SOC Foundations",
    description:
      "Build core analyst habits: understand alerts, read logs, and turn evidence into a clear incident ticket.",
    modules: 8,
    labs: 12,
    level: "BEGINNER",
    progress: 0,
    href: "/paths/soc-foundations",
  },
  {
    title: "SOC Analyst Intermediate",
    description:
      "Practice detection engineering, endpoint and network investigations, triage, and incident response.",
    modules: 8,
    labs: 14,
    level: "INTERMEDIATE",
    progress: 0,
    href: "/paths/soc-analyst-intermediate",
  },
];

export default function Home() {
  return (
    <main className="mx-auto min-h-screen max-w-7xl px-5 pb-16 sm:px-8">
      <header className="flex items-center justify-between border-b border-forge-line py-5">
        <Link href="/" className="flex items-center gap-3" aria-label="SOC Forge home">
          <span className="grid h-10 w-10 place-items-center rounded-xl border border-forge-mint/30 bg-forge-mint/10 text-forge-mint">
            <ShieldCheck size={21} aria-hidden="true" />
          </span>
          <span>
            <span className="block font-semibold tracking-wide">SOC FORGE</span>
            <span className="block text-xs text-forge-muted">BY SEVENWEST</span>
          </span>
        </Link>
        <nav aria-label="Main navigation" className="flex items-center gap-5 text-sm text-forge-muted">
          <a className="hidden transition hover:text-white sm:inline" href="#paths">Learning paths</a>
          <Link className="rounded-lg border border-forge-line px-4 py-2 text-white transition hover:border-forge-mint/60" href="/login">
            Sign in
          </Link>
        </nav>
      </header>

      <section className="grid gap-10 py-16 md:grid-cols-[1.25fr_0.75fr] md:items-center md:py-24">
        <div>
          <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-forge-mint/20 bg-forge-mint/5 px-3 py-1.5 text-xs font-medium tracking-wide text-forge-mint">
            <span className="h-1.5 w-1.5 rounded-full bg-forge-mint" />
            A PRACTICAL SOC ANALYST LEARNING ENVIRONMENT
          </div>
          <h1 className="max-w-3xl text-4xl font-semibold leading-tight tracking-tight sm:text-6xl">
            Learn to investigate.
            <span className="block text-forge-mint">Practice with purpose.</span>
          </h1>
          <p className="mt-6 max-w-2xl text-base leading-7 text-forge-muted sm:text-lg">
            Build real analyst habits with guided lessons and safe, synthetic investigations. Query evidence, explain what you found, and grow your SOC skills one case at a time.
          </p>
          <a href="#paths" className="mt-8 inline-flex min-h-12 items-center gap-2 rounded-lg bg-forge-mint px-5 font-semibold text-forge-base transition hover:bg-emerald-300">
            Explore learning paths <ArrowRight size={17} aria-hidden="true" />
          </a>
        </div>
        <div className="rounded-2xl border border-forge-line bg-forge-panel/80 p-5 shadow-2xl shadow-black/20 sm:p-7">
          <div className="mb-6 flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm text-forge-muted">
              <TerminalSquare size={17} className="text-forge-mint" aria-hidden="true" />
              analyst@sevenwest: ~
            </div>
            <span className="flex gap-1.5" aria-label="Terminal simulation">
              <i className="h-2.5 w-2.5 rounded-full bg-red-400/80" />
              <i className="h-2.5 w-2.5 rounded-full bg-amber-300/80" />
              <i className="h-2.5 w-2.5 rounded-full bg-forge-mint/80" />
            </span>
          </div>
          <div className="space-y-4 font-mono text-sm">
            <p><span className="text-forge-mint">$</span> forge inspect auth.log</p>
            <p className="text-forge-muted">Loaded synthetic dataset · 248 events</p>
            <p className="text-forge-mint">12:04:19Z  failed login  user=analyst.src=198.51.100.42</p>
            <p><span className="text-forge-mint">$</span> forge query &quot;failed login&quot;</p>
            <p className="text-forge-muted">3 results · All activity is simulated</p>
          </div>
          <div className="mt-7 border-t border-forge-line pt-5 text-xs leading-5 text-forge-muted">
            Browser-based practice. No live targets, malware, or real-world systems.
          </div>
        </div>
      </section>

      <section id="paths" aria-labelledby="paths-title" className="scroll-mt-8">
        <div className="mb-7 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-semibold tracking-[0.18em] text-forge-mint">YOUR LEARNING JOURNEY</p>
            <h2 id="paths-title" className="mt-2 text-2xl font-semibold sm:text-3xl">Choose a path</h2>
          </div>
          <p className="text-sm text-forge-muted">Start with the foundations, then level up.</p>
        </div>
        <div className="grid gap-5 lg:grid-cols-2">
          {paths.map((path) => (
            <article key={path.title} className="group rounded-2xl border border-forge-line bg-forge-panel/70 p-6 transition hover:border-forge-mint/40 sm:p-7">
              <div className="flex items-center justify-between">
                <span className="rounded-md border border-forge-line px-2.5 py-1 text-[10px] font-bold tracking-wider text-forge-muted">{path.level}</span>
                <BookOpen size={18} className="text-forge-mint" aria-hidden="true" />
              </div>
              <h3 className="mt-5 text-xl font-semibold">{path.title}</h3>
              <p className="mt-3 min-h-12 text-sm leading-6 text-forge-muted">{path.description}</p>
              <div className="mt-5 flex gap-5 text-xs text-forge-muted">
                <span>{path.modules} modules</span>
                <span>{path.labs}+ practical labs</span>
              </div>
              <div className="mt-6 flex items-center justify-between border-t border-forge-line pt-5">
                <span className="text-xs text-forge-muted">{path.progress}% complete</span>
                <Link href={path.href} className="inline-flex items-center gap-2 text-sm font-medium text-forge-mint transition group-hover:gap-3">
                  View path <ArrowRight size={16} aria-hidden="true" />
                </Link>
              </div>
            </article>
          ))}
        </div>
      </section>

      <section className="mt-12 flex flex-col gap-3 rounded-xl border border-amber-200/20 bg-amber-200/5 p-4 text-sm leading-6 text-amber-100/80 sm:flex-row sm:items-start sm:gap-4 sm:p-5" aria-label="Legal and ethical use">
        <Flame className="mt-0.5 shrink-0 text-amber-200" size={18} aria-hidden="true" />
        <p><strong className="text-amber-100">Legal &amp; ethical use:</strong> SOC Forge is for education and authorized defensive practice only. Lab evidence is synthetic; do not use platform techniques against systems without explicit permission.</p>
      </section>
      <footer className="mt-14 border-t border-forge-line pt-6 text-xs text-forge-muted">
        SOC Forge by SevenWest · Safe practice for the next generation of defenders.
      </footer>
    </main>
  );
}
