import { AuthApiError, AuthSessionMissingError } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { getAuthUserOrThrow } from "./auth-user";

describe("getAuthUserOrThrow", () => {
  it("treats a missing session as an unauthenticated visitor", () => {
    expect(getAuthUserOrThrow({
      data: { user: null },
      error: new AuthSessionMissingError(),
    }, "Could not verify session")).toBeNull();
  });

  it("surfaces authentication service errors", () => {
    const error = new AuthApiError("Auth unavailable", 503, "unexpected_failure");
    expect(() => getAuthUserOrThrow({
      data: { user: null },
      error,
    }, "Could not verify session")).toThrow("Could not verify session: Auth unavailable");
  });
});
