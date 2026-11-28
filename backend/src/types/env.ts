
import type { User } from '@supabase/supabase-js'

export type Bindings = {
  SUPABASE_URL: string
  SUPABASE_SERVICE_ROLE_KEY: string
  SUPABASE_ANON_KEY: string
}

export type AppEnv = {
  Bindings: Bindings
  Variables: {
    userId: string
    accessToken: string
    user: User
    clientGalleryId: string
  }
}
