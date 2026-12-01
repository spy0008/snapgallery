import type { User } from "@supabase/supabase-js";

export type Bindings = {
  SUPABASE_URL: string;
  SUPABASE_SERVICE_ROLE_KEY: string;
  SUPABASE_ANON_KEY: string;
  POLAR_ACCESS_TOKEN: string;
  POLAR_API_URL: string;
  POLAR_BASIC_PRODUCT_ID: string;
  POLAR_PRO_PRODUCT_ID: string;
  POLAR_STUDIO_PRODUCT_ID: string;
  FRONTEND_URL: string;
  POLAR_WEBHOOK_SECRET: string;
};

export type AppEnv = {
  Bindings: Bindings;
  Variables: {
    userId: string;
    accessToken: string;
    user: User;
    clientGalleryId: string;
  };
};
