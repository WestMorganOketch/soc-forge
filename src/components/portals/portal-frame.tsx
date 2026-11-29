import {
  Activity,
  Archive,
  Award,
  BookOpen,
  ClipboardList,
  FileCheck2,
  LayoutDashboard,
  Shield,
  ShieldCheck,
  Users,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

export type PortalRole = "learner" | "facilitator" | "admin";

type PortalLink = {
  label: string;
  href: string;
  icon: LucideIcon;
};

const portalConfig: Record<PortalRole, { title: string; subtitle: string; links: PortalLink[] }> = {
  learner: {
    title: "Mission control",
    subtitle: "Learner portal",
    links: [
      { label: "Mission control", href: "/dashboard", icon: LayoutDashboard },
      { label: "Learning paths", href: "/dashboard#learning-paths", icon: BookOpen },
      { label: "Leaderboard", href: "/leaderboard", icon: Award },
      { label: "Profile & badges", href: "/profile", icon: ShieldCheck },
    ],
  },
  facilitator: {
    title: "Classroom",
    subtitle: "Facilitator portal",
    links: [
      { label: "Classroom overview", href: "/facilitator", icon: LayoutDashboard },
      { label: "Cohorts & classes", href: "/facilitator#cohorts-title", icon: Users },
      { label: "Course builder", href: "/facilitator#courses-title", icon: ClipboardList },
      { label: "Learner view", href: "/dashboard", icon: BookOpen },
    ],
  },
  admin: {
    title: "Control room",
    subtitle: "Administration",
    links: [
      { label: "Control room", href: "/admin", icon: LayoutDashboard },
      { label: "Content manager", href: "/admin/content", icon: Archive },
      { label: "Review queue", href: "/admin#review-queue", icon: FileCheck2 },
      { label: "Learner view", href: "/dashboard", icon: BookOpen },
    ],
  },
};

export function PortalFrame({
  role,
  userName,
  toolbar,
  children,
}: {
  role: PortalRole;
  userName: string;
  toolbar?: ReactNode;
  children: ReactNode;
}) {
  const config = portalConfig[role];
  const RoleIcon = role === "learner" ? ShieldCheck : role === "facilitator" ? Users : Shield;

  return (
    <div className={`portal-shell portal-shell--${role}`}>
      <aside className="portal-sidebar">
        <Link href="/" className="portal-brand" aria-label="SOC Forge home">
          <span className="portal-brand-mark"><ShieldCheck size={20} aria-hidden="true" /></span>
          <span><strong>SOC//FORGE</strong><small>SEVENWEST TRAINING</small></span>
        </Link>
        <div className="portal-identity">
          <RoleIcon size={15} aria-hidden="true" />
          <span>{config.subtitle}</span>
        </div>
        <nav className="portal-nav" aria-label={`${config.subtitle} navigation`}>
          {config.links.map(({ label, href, icon: Icon }, index) => (
            <Link
              key={label}
              href={href}
              className="portal-nav-link"
              aria-current={index === 0 ? "page" : undefined}
            >
              <Icon size={17} aria-hidden="true" />
              <span>{label}</span>
            </Link>
          ))}
        </nav>
        <div className="portal-sidebar-note">
          <Activity size={15} aria-hidden="true" />
          <span>Safe, synthetic training environment</span>
        </div>
      </aside>

      <div className="portal-workspace">
        <header className="portal-topbar">
          <div className="portal-topbar-context">
            <span className="portal-signal" aria-hidden="true" />
            <span>{config.title}</span>
            <span className="portal-divider">/</span>
            <span className="portal-topbar-safe">DEFENSIVE TRAINING</span>
          </div>
          <div className="portal-account">
            <span className="portal-account-name">{userName}</span>
            {toolbar}
          </div>
        </header>
        <main className="portal-content">{children}</main>
      </div>
    </div>
  );
}
