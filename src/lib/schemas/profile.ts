import { z } from "zod";

export const myProfileSchema = z.object({
  id: z.string().uuid(),
  username: z.string(),
  display_name: z.string(),
  role: z.enum(["learner", "facilitator", "admin"]),
  suspended_at: z.string().nullable(),
  avatar_path: z.string().nullable(),
});
