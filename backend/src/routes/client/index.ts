import { Hono } from "hono";
import { z } from "zod";
import type { AppEnv } from "../../types/env";
import { createAdminSupabase } from "../../lib/supabase";
import { successResponse, errorResponse } from "../../utils/response";
import { verifyPin } from "../../utils/pin";
import {
  hashText,
  createClientSessionToken,
} from "../../utils/client-security";
import { requireClientSession } from "../../middleware/client-session";
import interactions from "./interactions";

const client = new Hono<AppEnv>();

const BUCKET_NAME = "snapgallery-media";
const SIGNED_URL_EXPIRY = 300; // 5 minutes

async function hashShareToken(token: string) {
  const encoded = new TextEncoder().encode(token);
  const hash = await crypto.subtle.digest("SHA-256", encoded);

  return Array.from(new Uint8Array(hash))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

const accessSchema = z
  .object({
    shareToken: z.string().min(32).max(128),
    pin: z
      .string()
      .regex(/^\d{4,8}$/)
      .optional(),
    limit: z.number().int().min(1).max(30).optional(),
    offset: z.number().int().min(0).optional(),
  })
  .strict();

// POST /api/client/galleries/access
client.post("/galleries/access", async (c) => {
  const body = await c.req.json().catch(() => null);
  const validation = accessSchema.safeParse(body);

  if (!validation.success) {
    return errorResponse(
      c,
      "INVALID_REQUEST",
      "Please provide a valid gallery share token",
      422,
    );
  }

  const { shareToken, pin, limit = 20, offset = 0 } = validation.data;

  // This public endpoint uses the admin client only for
  // the narrowly scoped share-token lookup and media delivery.
  const supabase = createAdminSupabase(c.env);

  const tokenHash = await hashShareToken(shareToken);

  const clientIp = c.req.header("cf-connecting-ip") ?? "local-development";

  const ipHash = await hashText(clientIp);

  const { data: allowed, error: rateLimitError } = await supabase.rpc(
    "check_client_access_rate_limit",
    {
      p_share_token_hash: tokenHash,
      p_ip_hash: ipHash,
    },
  );

  if (rateLimitError) {
    console.error("Rate limit check failed:", rateLimitError);

    return errorResponse(
      c,
      "RATE_LIMIT_UNAVAILABLE",
      "Unable to verify gallery access right now",
      503,
    );
  }

  if (!allowed) {
    return errorResponse(
      c,
      "TOO_MANY_ATTEMPTS",
      "Too many attempts. Please try again in 15 minutes.",
      429,
    );
  }

  // Find the gallery using its hashed share token.
  const { data: gallery, error: galleryError } = await supabase
    .from("galleries")
    .select(
      "id, title, description, status, allow_downloads, expires_at, cover_image_path, access_pin_hash, created_at",
    )
    .eq("share_token_hash", tokenHash)
    .maybeSingle();

  if (galleryError) {
    console.error("Client gallery lookup failed:", galleryError);

    return errorResponse(
      c,
      "GALLERY_LOOKUP_FAILED",
      "Unable to access gallery",
      500,
    );
  }

  if (!gallery) {
    return errorResponse(
      c,
      "INVALID_SHARE_LINK",
      "This gallery link is invalid",
      404,
    );
  }

  // Only active galleries are available to clients.
  if (gallery.status !== "active") {
    return errorResponse(
      c,
      "GALLERY_UNAVAILABLE",
      "This gallery is not currently available",
      403,
    );
  }

  // Check gallery expiration.
  if (
    gallery.expires_at &&
    new Date(gallery.expires_at).getTime() <= Date.now()
  ) {
    return errorResponse(
      c,
      "GALLERY_EXPIRED",
      "This gallery link has expired",
      410,
    );
  }

  // PIN verification will be implemented in the next step.
  // Verify gallery PIN when protection is enabled.
  if (gallery.access_pin_hash) {
    if (!pin) {
      return errorResponse(
        c,
        "PIN_REQUIRED",
        "Please enter the gallery PIN",
        403,
      );
    }

    const isValidPin = await verifyPin(pin, gallery.access_pin_hash);

    if (!isValidPin) {
      return errorResponse(c, "INVALID_PIN", "Incorrect gallery PIN", 403);
    }
  }

  const sessionToken = createClientSessionToken();
  const sessionTokenHash = await hashText(sessionToken);

  const sessionExpiresAt = new Date(Date.now() + 30 * 60 * 1000).toISOString();

  const { error: sessionError } = await supabase
    .from("client_gallery_sessions")
    .insert({
      token_hash: sessionTokenHash,
      gallery_id: gallery.id,
      expires_at: sessionExpiresAt,
    });

  if (sessionError) {
    console.error("Client session creation failed:", sessionError);

    return errorResponse(
      c,
      "SESSION_CREATION_FAILED",
      "Unable to create gallery session",
      500,
    );
  }

  // Retrieve only ready media belonging to this gallery.
  const {
    data: mediaRecords,
    error: mediaError,
    count,
  } = await supabase
    .from("media")
    .select(
      "id, original_filename, mime_type, media_type, size_bytes, width, height, duration_seconds, storage_path, created_at",
      { count: "exact" },
    )
    .eq("gallery_id", gallery.id)
    .eq("status", "ready")
    .order("created_at", { ascending: false })
    .range(offset, offset + limit - 1);

  if (mediaError) {
    console.error("Client media lookup failed:", mediaError);

    return errorResponse(
      c,
      "MEDIA_LOOKUP_FAILED",
      "Unable to retrieve gallery photos",
      500,
    );
  }

  // Generate short-lived signed URLs.
  const paths = (mediaRecords ?? []).map((item) => item.storage_path);

  let signedUrls: { path: string; signedUrl: string | null }[] = [];

  if (paths.length > 0) {
    const { data: signedData, error: signedError } = await supabase.storage
      .from(BUCKET_NAME)
      .createSignedUrls(paths, SIGNED_URL_EXPIRY);

    if (signedError || !signedData) {
      console.error("Client signed URL generation failed:", signedError);

      return errorResponse(
        c,
        "MEDIA_URL_FAILED",
        "Unable to prepare gallery photos",
        500,
      );
    }

    signedUrls = signedData.map((item) => ({
      path: item.path ?? "",
      signedUrl: item.signedUrl ?? null,
    }));
  }

  const media = (mediaRecords ?? []).map((item) => {
    const signed = signedUrls.find((url) => url.path === item.storage_path);

    return {
      id: item.id,
      filename: item.original_filename,
      mimeType: item.mime_type,
      mediaType: item.media_type,
      sizeBytes: item.size_bytes,
      width: item.width,
      height: item.height,
      durationSeconds: item.duration_seconds,
      createdAt: item.created_at,
      previewUrl: signed?.signedUrl ?? null,
      downloadUrl: gallery.allow_downloads ? (signed?.signedUrl ?? null) : null,
    };
  });

  return successResponse(
    c,
    {
      gallery: {
        id: gallery.id,
        title: gallery.title,
        description: gallery.description,
        allowDownloads: gallery.allow_downloads,
        coverImagePath: gallery.cover_image_path,
      },
      media,
      pagination: {
        total: count ?? 0,
        limit,
        offset,
        hasMore: offset + media.length < (count ?? 0),
      },
      clientSession: {
        token: sessionToken,
        expiresAt: sessionExpiresAt,
      },
      urlExpiresIn: SIGNED_URL_EXPIRY,
    },
    "Gallery accessed successfully",
  );
});

// GET /api/client/galleries/:galleryId/media
client.get("/galleries/:galleryId/media", requireClientSession, async (c) => {
  const galleryId = c.req.param("galleryId");
  const sessionGalleryId = c.get("clientGalleryId");

  if (galleryId !== sessionGalleryId) {
    return errorResponse(
      c,
      "GALLERY_ACCESS_DENIED",
      "This session cannot access this gallery",
      403,
    );
  }

  const supabase = createAdminSupabase(c.env);

  const { data: gallery, error: galleryError } = await supabase
    .from("galleries")
    .select("id, status, allow_downloads, expires_at")
    .eq("id", galleryId)
    .maybeSingle();

  if (galleryError || !gallery) {
    return errorResponse(c, "GALLERY_NOT_FOUND", "Gallery not found", 404);
  }

  if (
    gallery.status !== "active" ||
    (gallery.expires_at && new Date(gallery.expires_at).getTime() <= Date.now())
  ) {
    return errorResponse(
      c,
      "GALLERY_UNAVAILABLE",
      "This gallery is no longer available",
      403,
    );
  }

  const limit = Math.min(Math.max(Number(c.req.query("limit") ?? 20), 1), 30);

  const offset = Math.max(Number(c.req.query("offset") ?? 0), 0);

  const {
    data: records,
    error: mediaError,
    count,
  } = await supabase
    .from("media")
    .select(
      "id, original_filename, mime_type, media_type, size_bytes, width, height, duration_seconds, storage_path, created_at",
      { count: "exact" },
    )
    .eq("gallery_id", galleryId)
    .eq("status", "ready")
    .order("created_at", { ascending: false })
    .range(offset, offset + limit - 1);

  if (mediaError) {
    return errorResponse(
      c,
      "MEDIA_LOOKUP_FAILED",
      "Unable to retrieve gallery media",
      500,
    );
  }

  const paths = (records ?? []).map((item) => item.storage_path);

  let signedUrls: { path: string; signedUrl: string | null }[] = [];

  if (paths.length > 0) {
    const { data, error } = await supabase.storage
      .from("snapgallery-media")
      .createSignedUrls(paths, 300);

    if (error || !data) {
      return errorResponse(
        c,
        "MEDIA_URL_FAILED",
        "Unable to prepare media URLs",
        500,
      );
    }

    signedUrls = data.map((item) => ({
      path: item.path ?? "",
      signedUrl: item.signedUrl ?? null,
    }));
  }

  const media = (records ?? []).map((item) => {
    const signed = signedUrls.find((url) => url.path === item.storage_path);

    return {
      id: item.id,
      filename: item.original_filename,
      mimeType: item.mime_type,
      mediaType: item.media_type,
      sizeBytes: item.size_bytes,
      width: item.width,
      height: item.height,
      durationSeconds: item.duration_seconds,
      createdAt: item.created_at,
      previewUrl: signed?.signedUrl ?? null,
      downloadUrl: gallery.allow_downloads ? (signed?.signedUrl ?? null) : null,
    };
  });

  return successResponse(
    c,
    {
      media,
      pagination: {
        total: count ?? 0,
        limit,
        offset,
        hasMore: offset + media.length < (count ?? 0),
      },
      urlExpiresIn: 300,
    },
    "Gallery media retrieved successfully",
  );
});

client.route("/", interactions);

export default client;
