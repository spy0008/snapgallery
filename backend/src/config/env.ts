
import { z } from 'zod'
import type { Bindings } from '../types/env'

const envSchema = z.object({
  SUPABASE_URL: z.string().url(),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1),
  SUPABASE_ANON_KEY: z.string().min(1),
})

export function validateEnv(env: Bindings) {
  return envSchema.safeParse(env)
}
