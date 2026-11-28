import { Hono } from "hono";
import { z } from "zod";
import type { AppEnv } from "../../types/env";
import { createAdminSupabase } from "../../lib/supabase";
import { requireClientSession } from "../../middleware/client-session";
import { successResponse, errorResponse } from "../../utils/response";

const interactions = new Hono<AppEnv>();

interactions.use("*", requireClientSession);

const favouriteSchema = z.object({
  mediaId: z.string().uuid(),
});

const commentSchema = z.object({
  mediaId: z.string().uuid(),
  content: z.string().trim().min(1).max(1000),
});

// Add a favourite
interactions.post("/favourites", async (c) => {
  const validation = favouriteSchema.safeParse(await c.req.json().catch(() => null));

  if (!validation.success) {
    return errorResponse(c, "INVALID_REQUEST", "Invalid media ID", 422);
  }

  const galleryId = c.get("clientGalleryId");
  const supabase = createAdminSupabase(c.env);

  const { data: session, error: sessionError } = await supabase
    .from("client_gallery_sessions")
    .select("id")
    .eq("token_hash", await hashSessionFromRequest(c))
    .eq("gallery_id", galleryId)
    .maybeSingle();

  if (sessionError || !session) {
    return errorResponse(c, "INVALID_SESSION", "Invalid client session", 401);
  }

  const { data: media } = await supabase
    .from("media")
    .select("id")
    .eq("id", validation.data.mediaId)
    .eq("gallery_id", galleryId)
    .eq("status", "ready")
    .maybeSingle();

  if (!media) {
    return errorResponse(c, "MEDIA_NOT_FOUND", "Media not found", 404);
  }

  const { error } = await supabase.from("media_favourites").upsert(
    {
      gallery_id: galleryId,
      media_id: media.id,
      client_session_id: session.id,
    },
    { onConflict: "client_session_id,media_id", ignoreDuplicates: true },
  );

  if (error) {
    return errorResponse(c, "FAVOURITE_FAILED", "Unable to favourite media", 500);
  }

  return successResponse(c, { mediaId: media.id }, "Media favourited");
});

// Remove a favourite
interactions.delete("/favourites/:mediaId", async (c) => {
  const mediaId = c.req.param("mediaId");
  const galleryId = c.get("clientGalleryId");
  const supabase = createAdminSupabase(c.env);

  const { data: session } = await supabase
    .from("client_gallery_sessions")
    .select("id")
    .eq("token_hash", await hashSessionFromRequest(c))
    .eq("gallery_id", galleryId)
    .maybeSingle();

  if (!session) {
    return errorResponse(c, "INVALID_SESSION", "Invalid client session", 401);
  }

  const { error } = await supabase
    .from("media_favourites")
    .delete()
    .eq("client_session_id", session.id)
    .eq("media_id", mediaId);

  if (error) {
    return errorResponse(c, "UNFAVOURITE_FAILED", "Unable to remove favourite", 500);
  }

  return successResponse(c, { mediaId }, "Favourite removed");
});

// List favourites
interactions.get("/favourites", async (c) => {
  const galleryId = c.get("clientGalleryId");
  const supabase = createAdminSupabase(c.env);

  const { data: session } = await supabase
    .from("client_gallery_sessions")
    .select("id")
    .eq("token_hash", await hashSessionFromRequest(c))
    .eq("gallery_id", galleryId)
    .maybeSingle();

  if (!session) {
    return errorResponse(c, "INVALID_SESSION", "Invalid client session", 401);
  }

  const { data, error } = await supabase
    .from("media_favourites")
    .select("media_id, created_at")
    .eq("client_session_id", session.id)
    .order("created_at", { ascending: false });

  if (error) {
    return errorResponse(c, "FAVOURITES_FAILED", "Unable to load favourites", 500);
  }

  return successResponse(c, { favourites: data ?? [] });
});

// Add a comment
interactions.post("/comments", async (c) => {
  const validation = commentSchema.safeParse(await c.req.json().catch(() => null));

  if (!validation.success) {
    return errorResponse(c, "INVALID_REQUEST", "Invalid comment details", 422);
  }

  const galleryId = c.get("clientGalleryId");
  const supabase = createAdminSupabase(c.env);

  const { data: session } = await supabase
    .from("client_gallery_sessions")
    .select("id")
    .eq("token_hash", await hashSessionFromRequest(c))
    .eq("gallery_id", galleryId)
    .maybeSingle();

  if (!session) {
    return errorResponse(c, "INVALID_SESSION", "Invalid client session", 401);
  }

  const { data: media } = await supabase
    .from("media")
    .select("id")
    .eq("id", validation.data.mediaId)
    .eq("gallery_id", galleryId)
    .eq("status", "ready")
    .maybeSingle();

  if (!media) {
    return errorResponse(c, "MEDIA_NOT_FOUND", "Media not found", 404);
  }

  const { data, error } = await supabase
    .from("media_comments")
    .insert({
      gallery_id: galleryId,
      media_id: media.id,
      client_session_id: session.id,
      content: validation.data.content,
    })
    .select("id, media_id, content, created_at")
    .single();

  if (error) {
    return errorResponse(c, "COMMENT_FAILED", "Unable to add comment", 500);
  }

  return successResponse(c, data, "Comment added", 201);
});

// List comments for a photo
interactions.get("/comments/:mediaId", async (c) => {
  const galleryId = c.get("clientGalleryId");
  const mediaId = c.req.param("mediaId");
  const supabase = createAdminSupabase(c.env);

  const { data: media } = await supabase
    .from("media")
    .select("id")
    .eq("id", mediaId)
    .eq("gallery_id", galleryId)
    .eq("status", "ready")
    .maybeSingle();

  if (!media) {
    return errorResponse(c, "MEDIA_NOT_FOUND", "Media not found", 404);
  }

  const { data, error } = await supabase
    .from("media_comments")
    .select("id, media_id, content, created_at")
    .eq("gallery_id", galleryId)
    .eq("media_id", mediaId)
    .order("created_at", { ascending: true });

  if (error) {
    return errorResponse(c, "COMMENTS_FAILED", "Unable to load comments", 500);
  }

  return successResponse(c, { comments: data ?? [] });
});

// Delete your own comment
interactions.delete("/comments/:commentId", async (c) => {
  const galleryId = c.get("clientGalleryId");
  const commentId = c.req.param("commentId");
  const supabase = createAdminSupabase(c.env);

  const { data: session } = await supabase
    .from("client_gallery_sessions")
    .select("id")
    .eq("token_hash", await hashSessionFromRequest(c))
    .eq("gallery_id", galleryId)
    .maybeSingle();

  if (!session) {
    return errorResponse(c, "INVALID_SESSION", "Invalid client session", 401);
  }

  const { error, count } = await supabase
    .from("media_comments")
    .delete({ count: "exact" })
    .eq("id", commentId)
    .eq("gallery_id", galleryId)
    .eq("client_session_id", session.id);

  if (error) {
    return errorResponse(c, "COMMENT_DELETE_FAILED", "Unable to delete comment", 500);
  }

  if (!count) {
    return errorResponse(c, "COMMENT_NOT_FOUND", "Comment not found", 404);
  }

  return successResponse(c, { commentId }, "Comment deleted");
});

async function hashSessionFromRequest(c: any): Promise<string> {
  const authorization = c.req.header("Authorization");
  const token = authorization?.startsWith("Bearer ")
    ? authorization.slice(7).trim()
    : "";

  const encoded = new TextEncoder().encode(token);
  const digest = await crypto.subtle.digest("SHA-256", encoded);

  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

export default interactions;