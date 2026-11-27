import { describe, expect, it } from "vitest";
import { isProtectedPath, roleCanAccessPath } from "./route-access";

describe("role-protected portal paths", () => {
  it("requires session middleware for portal and learner routes", () => {
    expect(isProtectedPath("/admin")).toBe(true);
    expect(isProtectedPath("/admin/reviews")).toBe(true);
    expect(isProtectedPath("/facilitator/courses/id")).toBe(true);
    expect(isProtectedPath("/paths/foundations")).toBe(true);
    expect(isProtectedPath("/login")).toBe(false);
  });

  it("restricts administrator routes to administrators", () => {
    expect(roleCanAccessPath("/admin", "admin")).toBe(true);
    expect(roleCanAccessPath("/admin/users", "facilitator")).toBe(false);
    expect(roleCanAccessPath("/admin/users", "learner")).toBe(false);
  });

  it("restricts facilitator routes to active facilitators", () => {
    expect(roleCanAccessPath("/facilitator", "facilitator")).toBe(true);
    expect(roleCanAccessPath("/facilitator/courses/id", "learner")).toBe(false);
    expect(roleCanAccessPath("/facilitator", "admin")).toBe(false);
  });

  it("allows all signed-in roles to use published learning routes", () => {
    expect(roleCanAccessPath("/paths/foundations", "learner")).toBe(true);
    expect(roleCanAccessPath("/paths/foundations", "facilitator")).toBe(true);
    expect(roleCanAccessPath("/paths/foundations", "admin")).toBe(true);
  });
});
