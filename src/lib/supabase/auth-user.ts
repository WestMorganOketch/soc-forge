import {
  isAuthSessionMissingError,
  type AuthError,
  type User,
} from "@supabase/supabase-js";

type GetUserResult = {
  data: { user: User | null };
  error: AuthError | null;
};

export function getAuthUserOrThrow(
  result: GetUserResult,
  context: string,
): User | null {
  const { user } = result.data;
  if (result.error && !(user === null && isAuthSessionMissingError(result.error))) {
    throw new Error(`${context}: ${result.error.message}`);
  }
  return user;
}
