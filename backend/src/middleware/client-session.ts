
import { createMiddleware } from "hono/factory";
import type { AppEnv } from "../types/env";
import { createAdminSupabase } from "../lib/supabase";
import { hashText } from "../utils/client-security";
import { errorResponse } from "../utils/response";

export const requireClientSession = createMiddleware<AppEnv>(
  async (c, next) => {
    const authorization = c.req.header("Authorization");

    if (!authorization) {
      return errorResponse(
        c,
        "CLIENT_SESSION_REQUIRED",
        "A valid client session is required",
        401,
      );
    }

    // Bearer authentication scheme is case-insensitive.
    const match = authorization.match(/^Bearer\s+(.+)$/i);
    const token = match?.[1]?.trim();

    if (!token || token.length < 32 || token.length > 512) {
      return errorResponse(
        c,
        "CLIENT_SESSION_INVALID",
        "Your gallery session is invalid or expired",
        401,
      );
    }

    try {
      const tokenHash = await hashText(token);
      const supabase = createAdminSupabase(c.env);

      const { data: session, error } = await supabase
        .from("client_gallery_sessions")
        .select("gallery_id, expires_at")
        .eq("token_hash", tokenHash)
        .maybeSingle();

      if (error) {
        console.error("Client session lookup failed:", error);

        return errorResponse(
          c,
          "SESSION_LOOKUP_FAILED",
          "Unable to verify client session",
          500,
        );
      }

      if (
        !session ||
        !session.gallery_id ||
        !session.expires_at ||
        new Date(session.expires_at).getTime() <= Date.now()
      ) {
        return errorResponse(
          c,
          "CLIENT_SESSION_INVALID",
          "Your gallery session is invalid or expired",
          401,
        );
      }

      c.set("clientGalleryId", session.gallery_id);

      await next();
    } catch (error) {
      console.error("Client session verification failed:", error);

      return errorResponse(
        c,
        "SESSION_VERIFICATION_FAILED",
        "Unable to verify client session",
        500,
      );
    }
  },
);
