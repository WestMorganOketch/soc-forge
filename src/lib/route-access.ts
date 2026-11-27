import type { z } from "zod";
import { myProfileSchema } from "@/lib/schemas/profile";

type MemberRole = z.infer<typeof myProfileSchema>["role"];

const protectedPrefixes = ["/admin", "/facilitator", "/dashboard", "/paths"];

export function isProtectedPath(pathname: string) {
  return protectedPrefixes.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}

export function roleCanAccessPath(pathname: string, role: MemberRole) {
  if (pathname === "/admin" || pathname.startsWith("/admin/")) return role === "admin";
  if (pathname === "/facilitator" || pathname.startsWith("/facilitator/")) return role === "facilitator";
  return true;
}
