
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
import {
  createZipStream,
  createUniqueZipNames,
} from "../../services/zip";
import { requireFeatureAccess } from "../../services/feature-access";

const client = new Hono<AppEnv>();

const BUCKET_NAME = "snapgallery-media";
const SIGNED_URL_EXPIRY = 300; // 5 minutes

const uuidSchema = z.string().uuid();

const accessSchema = z
  .object({
    shareToken: z.string().min(32).max(128),
    pin: z.string().regex(/^\d{4,8}$/).optional(),
  })
  .strict();

const paginationSchema = z.object({
  limit: z.coerce.number().int().min(1).max(30).default(20),
  offset: z.coerce.number().int().min(0).default(0),
});

// --------------------------------------------------
// POST /api/client/galleries/access
// Public endpoint: validate share link and create session.
// Media URLs are NOT returned from this endpoint.
// --------------------------------------------------

client.post("/galleries/access", async (c) => {
  const body = await c.req.json().catch(() => null);
  const validation = accessSchema.safeParse(body);

  if (!validation.success) {
    return errorResponse(
      c,
      "INVALID_REQUEST",
      "Please provide a valid gallery share token and PIN",
      422
    );
  }

  const { shareToken, pin } = validation.data;

  const supabase = createAdminSupabase(c.env);

  // Hash the share token before looking it up.
  const tokenHash = await hashText(shareToken);

  // Rate-limit access attempts by share token and IP.
  const clientIp =
    c.req.header("cf-connecting-ip") ?? "local-development";

  const ipHash = await hashText(clientIp);

  const { data: allowed, error: rateLimitError } =
    await supabase.rpc("check_client_access_rate_limit", {
      p_share_token_hash: tokenHash,
      p_ip_hash: ipHash,
    });

  if (rateLimitError) {
    console.error("Rate limit check failed:", rateLimitError);

    return errorResponse(
      c,
      "RATE_LIMIT_UNAVAILABLE",
      "Unable to verify gallery access right now",
      503
    );
  }

  if (!allowed) {
    return errorResponse(
      c,
      "TOO_MANY_ATTEMPTS",
      "Too many attempts. Please try again in 15 minutes.",
      429
    );
  }

  // Find the gallery using its hashed share token.
  const { data: gallery, error: galleryError } = await supabase
    .from("galleries")
    .select(
      "id, title, description, status, allow_downloads, expires_at, cover_image_path, access_pin_hash"
    )
    .eq("share_token_hash", tokenHash)
    .maybeSingle();

  if (galleryError) {
    console.error("Client gallery lookup failed:", galleryError);

    return errorResponse(
      c,
      "GALLERY_LOOKUP_FAILED",
      "Unable to access gallery",
      500
    );
  }

  if (!gallery) {
    return errorResponse(
      c,
      "INVALID_SHARE_LINK",
      "This gallery link is invalid",
      404
    );
  }

  // Only active galleries are available to clients.
  if (gallery.status !== "active") {
    return errorResponse(
      c,
      "GALLERY_UNAVAILABLE",
      "This gallery is not currently available",
      403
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
      410
    );
  }

  // Verify gallery PIN when protection is enabled.
  if (gallery.access_pin_hash) {
    if (!pin) {
      return errorResponse(
        c,
        "PIN_REQUIRED",
        "Please enter the gallery PIN",
        403
      );
    }

    const isValidPin = await verifyPin(
      pin,
      gallery.access_pin_hash
    );

    if (!isValidPin) {
      return errorResponse(
        c,
        "INVALID_PIN",
        "Incorrect gallery PIN",
        403
      );
    }
  }

  // Create a temporary client session.
  const sessionToken = createClientSessionToken();
  const sessionTokenHash = await hashText(sessionToken);

  const sessionExpiresAt = new Date(
    Date.now() + 30 * 60 * 1000
  ).toISOString();

  const { error: sessionError } = await supabase
    .from("client_gallery_sessions")
    .insert({
      token_hash: sessionTokenHash,
      gallery_id: gallery.id,
      expires_at: sessionExpiresAt,
    });

  if (sessionError) {
    console.error(
      "Client session creation failed:",
      sessionError
    );

    return errorResponse(
      c,
      "SESSION_CREATION_FAILED",
      "Unable to create gallery session",
      500
    );
  }

  // Important:
  // Do not fetch media or generate signed URLs here.
  // Clients must use the session-protected media endpoint.

  return successResponse(
    c,
    {
      gallery: {
        id: gallery.id,
        title: gallery.title,
        description: gallery.description,
        allowDownloads: gallery.allow_downloads,
        coverImagePath: gallery.cover_image_path,
        expiresAt: gallery.expires_at,
      },
      clientSession: {
        token: sessionToken,
        expiresAt: sessionExpiresAt,
      },
    },
    "Gallery accessed successfully"
  );
});

// --------------------------------------------------
// GET /api/client/galleries/:galleryId/media
// Requires a valid client gallery session.
// --------------------------------------------------

client.get(
  "/galleries/:galleryId/media",
  requireClientSession,
  async (c) => {
    const galleryId = c.req.param("galleryId");
    const sessionGalleryId = c.get("clientGalleryId");

    const validGalleryId = uuidSchema.safeParse(galleryId);

    if (!validGalleryId.success) {
      return errorResponse(
        c,
        "INVALID_GALLERY_ID",
        "Invalid gallery ID",
        400
      );
    }

    if (galleryId !== sessionGalleryId) {
      return errorResponse(
        c,
        "GALLERY_ACCESS_DENIED",
        "This session cannot access this gallery",
        403
      );
    }

    const pagination = paginationSchema.safeParse(
      c.req.query()
    );

    if (!pagination.success) {
      return errorResponse(
        c,
        "INVALID_PAGINATION",
        "Invalid media pagination parameters",
        422
      );
    }

    const { limit, offset } = pagination.data;

    const supabase = createAdminSupabase(c.env);

    // Recheck gallery availability on every media request.
    const { data: gallery, error: galleryError } = await supabase
      .from("galleries")
      .select("id, status, allow_downloads, expires_at")
      .eq("id", galleryId)
      .maybeSingle();

    if (galleryError) {
      console.error(
        "Client media gallery lookup failed:",
        galleryError
      );

      return errorResponse(
        c,
        "GALLERY_LOOKUP_FAILED",
        "Unable to verify gallery availability",
        500
      );
    }

    if (!gallery) {
      return errorResponse(
        c,
        "GALLERY_NOT_FOUND",
        "Gallery not found",
        404
      );
    }

    if (
      gallery.status !== "active" ||
      (gallery.expires_at &&
        new Date(gallery.expires_at).getTime() <= Date.now())
    ) {
      return errorResponse(
        c,
        "GALLERY_UNAVAILABLE",
        "This gallery is no longer available",
        410
      );
    }

    // Retrieve only ready media belonging to this gallery.
    const {
      data: records,
      error: mediaError,
      count,
    } = await supabase
      .from("media")
      .select(
        "id, original_filename, mime_type, media_type, size_bytes, width, height, duration_seconds, storage_path, created_at",
        { count: "exact" }
      )
      .eq("gallery_id", galleryId)
      .eq("status", "ready")
      .order("created_at", { ascending: false })
      .range(offset, offset + limit - 1);

    if (mediaError) {
      console.error(
        "Client media lookup failed:",
        mediaError
      );

      return errorResponse(
        c,
        "MEDIA_LOOKUP_FAILED",
        "Unable to retrieve gallery media",
        500
      );
    }

    const mediaRecords = records ?? [];

    // Generate signed URLs only after session validation.
    const paths = mediaRecords.map(
      (item) => item.storage_path
    );

    let signedUrls: string[] = [];

    if (paths.length > 0) {
      const { data, error } = await supabase.storage
        .from(BUCKET_NAME)
        .createSignedUrls(paths, SIGNED_URL_EXPIRY);

      if (
        error ||
        !data ||
        data.length !== paths.length ||
        data.some((item) => !item.signedUrl)
      ) {
        console.error(
          "Client signed URL generation failed:",
          error
        );

        return errorResponse(
          c,
          "MEDIA_URL_FAILED",
          "Unable to prepare gallery media URLs",
          500
        );
      }

      signedUrls = data.map((item) => item.signedUrl!);
    }

    const media = mediaRecords.map((item, index) => {
      const signedUrl = signedUrls[index] ?? null;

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
        previewUrl: signedUrl,
        downloadUrl: gallery.allow_downloads
          ? signedUrl
          : null,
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
        urlExpiresIn: SIGNED_URL_EXPIRY,
      },
      "Gallery media retrieved successfully"
    );
  }
);

// --------------------------------------------------
// POST /api/client/galleries/:galleryId/download-zip
// Requires a valid client session and Pro/Studio plan.
// --------------------------------------------------

client.post(
  "/galleries/:galleryId/download-zip",
  requireClientSession,
  async (c) => {
    const galleryId = uuidSchema.safeParse(
      c.req.param("galleryId")
    );

    if (!galleryId.success) {
      return errorResponse(
        c,
        "INVALID_GALLERY_ID",
        "Invalid gallery ID",
        400
      );
    }

    const body = await c.req.json().catch(() => null);

    const validation = z
      .object({
        mediaIds: z.array(z.string().uuid()).min(1).max(50),
      })
      .strict()
      .safeParse(body);

    if (!validation.success) {
      return errorResponse(
        c,
        "INVALID_MEDIA_IDS",
        "Select between 1 and 50 valid files",
        422
      );
    }

    const mediaIds = [...new Set(validation.data.mediaIds)];

    if (mediaIds.length !== validation.data.mediaIds.length) {
      return errorResponse(
        c,
        "DUPLICATE_MEDIA_IDS",
        "Duplicate media IDs are not allowed",
        422
      );
    }

    const sessionGalleryId = c.get("clientGalleryId");

    if (sessionGalleryId !== galleryId.data) {
      return errorResponse(
        c,
        "GALLERY_ACCESS_DENIED",
        "You do not have access to this gallery",
        403
      );
    }

    const supabase = createAdminSupabase(c.env);

    // Verify gallery availability and download permission.
    const { data: gallery, error: galleryError } = await supabase
      .from("galleries")
      .select(
        "id, photographer_id, status, expires_at, allow_downloads"
      )
      .eq("id", galleryId.data)
      .maybeSingle();

    if (galleryError) {
      console.error(
        "ZIP gallery lookup failed:",
        galleryError
      );

      return errorResponse(
        c,
        "GALLERY_LOOKUP_FAILED",
        "Unable to verify gallery",
        500
      );
    }

    if (!gallery) {
      return errorResponse(
        c,
        "GALLERY_NOT_FOUND",
        "Gallery not found",
        404
      );
    }

    if (
      gallery.status !== "active" ||
      (gallery.expires_at &&
        new Date(gallery.expires_at).getTime() <= Date.now())
    ) {
      return errorResponse(
        c,
        "GALLERY_UNAVAILABLE",
        "This gallery is no longer available",
        410
      );
    }

    // ZIP downloads require Pro or Studio.
    await requireFeatureAccess(
      c.env,
      gallery.photographer_id,
      "zipDownloads"
    );

    if (!gallery.allow_downloads) {
      return errorResponse(
        c,
        "DOWNLOADS_DISABLED",
        "Downloads are disabled for this gallery",
        403
      );
    }

    // Retrieve selected media belonging to this gallery.
    const { data: mediaRecords, error: mediaError } =
      await supabase
        .from("media")
        .select(
          "id, original_filename, storage_path, size_bytes"
        )
        .eq("gallery_id", galleryId.data)
        .eq("status", "ready")
        .in("id", mediaIds);

    if (mediaError) {
      console.error(
        "ZIP media lookup failed:",
        mediaError
      );

      return errorResponse(
        c,
        "MEDIA_FETCH_FAILED",
        "Unable to retrieve selected files",
        500
      );
    }

    if (
      !mediaRecords ||
      mediaRecords.length !== mediaIds.length
    ) {
      return errorResponse(
        c,
        "MEDIA_NOT_FOUND",
        "One or more selected files are unavailable",
        404
      );
    }

    // Enforce 500 MB uncompressed size limit.
    const MAX_ZIP_SIZE = 500 * 1024 * 1024;

    const totalSize = mediaRecords.reduce(
      (total, item) => total + Number(item.size_bytes),
      0
    );

    if (totalSize > MAX_ZIP_SIZE) {
      return errorResponse(
        c,
        "ZIP_SIZE_LIMIT_EXCEEDED",
        "Selected files exceed the 500 MB ZIP limit",
        413
      );
    }

    // Generate safe, unique filenames for the archive.
    const uniqueNames = createUniqueZipNames(
      mediaRecords.map((item) => item.original_filename)
    );

    const zipFiles: { name: string; url: string }[] = [];

    // Generate short-lived signed URLs for selected files.
    for (const [index, item] of mediaRecords.entries()) {
      const { data, error } = await supabase.storage
        .from(BUCKET_NAME)
        .createSignedUrl(item.storage_path, SIGNED_URL_EXPIRY);

      if (error || !data?.signedUrl) {
        console.error(
          "ZIP signed URL generation failed:",
          error
        );

        return errorResponse(
          c,
          "SIGNED_URL_FAILED",
          "Unable to prepare selected files",
          500
        );
      }

      zipFiles.push({
        name: uniqueNames[index],
        url: data.signedUrl,
      });
    }

    // Stream the ZIP instead of loading the whole archive into memory.
    const zipStream = createZipStream(zipFiles);

    return new Response(zipStream, {
      status: 200,
      headers: {
        "Content-Type": "application/zip",
        "Content-Disposition":
          'attachment; filename="snapgallery-download.zip"',
        "Cache-Control": "no-store",
      },
    });
  }
);

// Mount client interaction routes.
client.route("/", interactions);

export default client;
