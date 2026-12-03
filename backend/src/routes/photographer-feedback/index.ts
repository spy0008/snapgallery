
import { Hono } from "hono";
import { z } from "zod";
import type { AppEnv } from "../../types/env";
import { authMiddleware } from "../../middleware/auth";
import { createAdminSupabase } from "../../lib/supabase";
import { successResponse, errorResponse } from "../../utils/response";
import { requireFeatureAccess } from "../../services/feature-access";
import { AppError } from "../../utils/app-error";

const feedback = new Hono<AppEnv>();

feedback.use("*", authMiddleware);

// GET /api/photographer-feedback/galleries/:galleryId
feedback.get("/galleries/:galleryId", async (c) => {
  const galleryId = z.string().uuid().safeParse(c.req.param("galleryId"));

  if (!galleryId.success) {
    return errorResponse(c, "INVALID_ID", "Invalid gallery ID", 400);
  }

  const userId = c.get("userId");
  const supabase = createAdminSupabase(c.env);

  // 1. Verify that this gallery belongs to the authenticated photographer.
  const { data: gallery, error: galleryError } = await supabase
    .from("galleries")
    .select("id, title, photographer_id")
    .eq("id", galleryId.data)
    .eq("photographer_id", userId)
    .maybeSingle();

  if (galleryError) {
    console.error("Feedback gallery lookup failed:", galleryError);
    return errorResponse(
      c,
      "GALLERY_FETCH_FAILED",
      "Unable to retrieve gallery",
      500,
    );
  }

  if (!gallery) {
    return errorResponse(c, "GALLERY_NOT_FOUND", "Gallery not found", 404);
  }

  // 2. Check that the photographer's plan supports both features.
  try {
    await requireFeatureAccess(c.env, userId, "favourites");
    await requireFeatureAccess(c.env, userId, "comments");
  } catch (error) {
    if (error instanceof AppError) {
      return errorResponse(
        c,
        error.code,
        error.message,
        error.statusCode,
      );
    }

    throw error;
  }

  // 3. Retrieve favourites for this gallery.
  const { data: favourites, error: favouritesError } = await supabase
    .from("media_favourites")
    .select("id, media_id, created_at")
    .eq("gallery_id", galleryId.data)
    .order("created_at", { ascending: false });

  if (favouritesError) {
    console.error("Favourite lookup failed:", favouritesError);
    return errorResponse(
      c,
      "FAVOURITES_FETCH_FAILED",
      "Unable to retrieve favourites",
      500,
    );
  }

  // 4. Retrieve comments for this gallery.
  const { data: comments, error: commentsError } = await supabase
    .from("media_comments")
    .select("id, media_id, content, created_at")
    .eq("gallery_id", galleryId.data)
    .order("created_at", { ascending: false });

  if (commentsError) {
    console.error("Comment lookup failed:", commentsError);
    return errorResponse(
      c,
      "COMMENTS_FETCH_FAILED",
      "Unable to retrieve comments",
      500,
    );
  }

  // 5. Fetch media details for all referenced media.
  const mediaIds = [
    ...new Set([
      ...(favourites ?? []).map((item) => item.media_id),
      ...(comments ?? []).map((item) => item.media_id),
    ]),
  ];

  let mediaById = new Map<string, {
    id: string;
    original_filename: string;
    mime_type: string;
    media_type: string;
    size_bytes: number;
  }>();

  if (mediaIds.length > 0) {
    const { data: media, error: mediaError } = await supabase
      .from("media")
      .select("id, original_filename, mime_type, media_type, size_bytes")
      .eq("gallery_id", galleryId.data)
      .eq("photographer_id", userId)
      .in("id", mediaIds);

    if (mediaError) {
      console.error("Feedback media lookup failed:", mediaError);
      return errorResponse(
        c,
        "MEDIA_FETCH_FAILED",
        "Unable to retrieve feedback media",
        500,
      );
    }

    mediaById = new Map(
      (media ?? []).map((item) => [item.id, item]),
    );
  }

  // 6. Attach media details to favourites and comments.
  const enrichedFavourites = (favourites ?? [])
    .map((item) => ({
      ...item,
      media: mediaById.get(item.media_id) ?? null,
    }))
    .filter((item) => item.media !== null);

  const enrichedComments = (comments ?? [])
    .map((item) => ({
      ...item,
      media: mediaById.get(item.media_id) ?? null,
    }))
    .filter((item) => item.media !== null);

  return successResponse(
    c,
    {
      gallery,
      summary: {
        totalFavourites: enrichedFavourites.length,
        totalComments: enrichedComments.length,
      },
      favourites: enrichedFavourites,
      comments: enrichedComments,
    },
    "Gallery feedback retrieved successfully",
  );
});

export default feedback;
