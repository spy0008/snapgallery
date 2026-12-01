import { z } from "zod";
import type { Bindings } from "../types/env";

const envSchema = z.object({
  SUPABASE_URL: z.string().url(),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1),
  SUPABASE_ANON_KEY: z.string().min(1),
  POLAR_ACCESS_TOKEN: z.string().min(1),
  POLAR_API_URL: z.string().url(),
  POLAR_BASIC_PRODUCT_ID: z.string().uuid(),
  POLAR_PRO_PRODUCT_ID: z.string().uuid(),
  POLAR_STUDIO_PRODUCT_ID: z.string().uuid(),
  FRONTEND_URL: z.string().url(),
  POLAR_WEBHOOK_SECRET: z.string().min(1),
});

export function validateEnv(env: Bindings) {
  return envSchema.safeParse(env);
}
