import { Hono } from "hono";
import { z } from "zod";
import type { AppEnv } from "../../types/env";
import { authMiddleware } from "../../middleware/auth";
import { createUserSupabase } from "../../lib/supabase";
import { successResponse, errorResponse } from "../../utils/response";

const media = new Hono<AppEnv>();

media.use("*", authMiddleware);

const BUCKET_NAME = "snapgallery-media";

// Initial upload limit: 50 MB per file.
// Keep this at or below your Supabase bucket's configured limit.
const MAX_FILE_SIZE = 50 * 1024 * 1024;

const allowedMimeTypes: Record<
  string,
  {
    mediaType: "image" | "video";
    extension: string;
  }
> = {
  "image/jpeg": { mediaType: "image", extension: "jpg" },
  "image/png": { mediaType: "image", extension: "png" },
  "image/webp": { mediaType: "image", extension: "webp" },
  "image/gif": { mediaType: "image", extension: "gif" },
  "image/avif": { mediaType: "image", extension: "avif" },
  "video/mp4": { mediaType: "video", extension: "mp4" },
  "video/webm": { mediaType: "video", extension: "webm" },
  "video/quicktime": { mediaType: "video", extension: "mov" },
};

const updateMediaSchema = z.object({
  originalFilename: z.string().trim().min(1).max(255).optional(),
});

const galleryIdSchema = z.string().uuid();

// POST /api/media/upload
media.post("/upload", async (c) => {
  // 1. Read multipart form data
  let body: Record<string, string | File>;

  try {
    body = await c.req.parseBody();
  } catch {
    return errorResponse(
      c,
      "INVALID_FORM_DATA",
      "Unable to read uploaded file",
      400,
    );
  }

  const file = body.file;
  const galleryId = body.galleryId;

  // 2. Validate uploaded file
  if (!(file instanceof File)) {
    return errorResponse(c, "FILE_REQUIRED", "Please provide a file", 400);
  }

  if (typeof galleryId !== "string") {
    return errorResponse(
      c,
      "GALLERY_ID_REQUIRED",
      "Gallery ID is required",
      400,
    );
  }

  const validGalleryId = galleryIdSchema.safeParse(galleryId);

  if (!validGalleryId.success) {
    return errorResponse(c, "INVALID_GALLERY_ID", "Invalid gallery ID", 400);
  }

  if (file.size <= 0) {
    return errorResponse(c, "EMPTY_FILE", "The uploaded file is empty", 422);
  }

  if (file.size > MAX_FILE_SIZE) {
    return errorResponse(
      c,
      "FILE_TOO_LARGE",
      "Maximum allowed file size is 50 MB",
      422,
    );
  }

  const mimeType = file.type.toLowerCase();
  const fileConfig = allowedMimeTypes[mimeType];

  if (!fileConfig) {
    return errorResponse(
      c,
      "UNSUPPORTED_FILE_TYPE",
      "This image or video format is not supported",
      422,
    );
  }

  // 3. Get authenticated user and Supabase client
  const userId = c.get("userId");

  const supabase = createUserSupabase(c.env, c.get("accessToken"));

  // 4. Verify gallery ownership
  const { data: gallery, error: galleryError } = await supabase
    .from("galleries")
    .select("id")
    .eq("id", validGalleryId.data)
    .eq("photographer_id", userId)
    .maybeSingle();

  if (galleryError) {
    console.error("Gallery verification failed:", galleryError);

    return errorResponse(
      c,
      "GALLERY_CHECK_FAILED",
      "Unable to verify gallery",
      500,
    );
  }

  if (!gallery) {
    return errorResponse(
      c,
      "GALLERY_NOT_FOUND",
      "Gallery not found or you do not have access",
      404,
    );
  }

  // 5. Generate a safe storage path
  const fileId = crypto.randomUUID();
  const storagePath = `${userId}/${gallery.id}/${fileId}.${fileConfig.extension}`;

  const originalFilename =
    file.name.split(/[\\/]/).pop()?.slice(0, 255) ||
    `upload.${fileConfig.extension}`;

  // 6. Upload original file to private Supabase Storage
  const { error: uploadError } = await supabase.storage
    .from(BUCKET_NAME)
    .upload(storagePath, file, {
      contentType: mimeType,
      upsert: false,
    });

  if (uploadError) {
    console.error("Storage upload failed:", uploadError);

    return errorResponse(
      c,
      "FILE_UPLOAD_FAILED",
      "Unable to upload file to storage",
      500,
    );
  }

  // 7. Save metadata in the media table
  const { data: mediaRecord, error: databaseError } = await supabase
    .from("media")
    .insert({
      gallery_id: gallery.id,
      photographer_id: userId,
      original_filename: originalFilename,
      storage_path: storagePath,
      mime_type: mimeType,
      media_type: fileConfig.mediaType,
      size_bytes: file.size,
      status: "ready",
    })
    .select(
      "id, gallery_id, original_filename, mime_type, media_type, size_bytes, status, created_at",
    )
    .single();

  // 8. Roll back storage upload if database insertion fails
  if (databaseError || !mediaRecord) {
    console.error("Media metadata insertion failed:", databaseError);

    const { error: cleanupError } = await supabase.storage
      .from(BUCKET_NAME)
      .remove([storagePath]);

    if (cleanupError) {
      console.error("Storage cleanup failed:", cleanupError);
    }

    return errorResponse(
      c,
      "MEDIA_RECORD_FAILED",
      "Unable to save uploaded file details",
      500,
    );
  }

  return successResponse(c, mediaRecord, "File uploaded successfully", 201);
});

// ============================================
// GET /api/media/gallery/:galleryId
// List files in a photographer's gallery
// ============================================

media.get("/gallery/:galleryId", async (c) => {
  const galleryId = z.string().uuid().safeParse(c.req.param("galleryId"));

  if (!galleryId.success) {
    return errorResponse(c, "INVALID_GALLERY_ID", "Invalid gallery ID", 400);
  }

  const userId = c.get("userId");
  const supabase = createUserSupabase(c.env, c.get("accessToken"));

  // Verify gallery ownership
  const { data: gallery, error: galleryError } = await supabase
    .from("galleries")
    .select("id")
    .eq("id", galleryId.data)
    .eq("photographer_id", userId)
    .maybeSingle();

  if (galleryError) {
    return errorResponse(
      c,
      "GALLERY_CHECK_FAILED",
      "Unable to verify gallery",
      500,
    );
  }

  if (!gallery) {
    return errorResponse(c, "GALLERY_NOT_FOUND", "Gallery not found", 404);
  }

  const limitValue = Number(c.req.query("limit") ?? 20);
  const offsetValue = Number(c.req.query("offset") ?? 0);

  const limit = Number.isInteger(limitValue)
    ? Math.min(Math.max(limitValue, 1), 50)
    : 20;

  const offset = Number.isInteger(offsetValue) ? Math.max(offsetValue, 0) : 0;

  const { data, error, count } = await supabase
    .from("media")
    .select(
      "id, gallery_id, original_filename, mime_type, media_type, size_bytes, width, height, duration_seconds, status, created_at",
      { count: "exact" },
    )
    .eq("gallery_id", galleryId.data)
    .eq("photographer_id", userId)
    .order("created_at", { ascending: false })
    .range(offset, offset + limit - 1);

  if (error) {
    console.error("Media listing failed:", error);
    return errorResponse(
      c,
      "MEDIA_LIST_FAILED",
      "Unable to retrieve media",
      500,
    );
  }

  return successResponse(
    c,
    {
      media: data ?? [],
      pagination: {
        total: count ?? 0,
        limit,
        offset,
      },
    },
    "Gallery media retrieved successfully",
  );
});

// ============================================
// GET /api/media/:id/download
// Generate a temporary download URL
// ============================================

media.get("/:id/download", async (c) => {
  const mediaId = z.string().uuid().safeParse(c.req.param("id"));

  if (!mediaId.success) {
    return errorResponse(c, "INVALID_MEDIA_ID", "Invalid media ID", 400);
  }

  const userId = c.get("userId");
  const supabase = createUserSupabase(c.env, c.get("accessToken"));

  const { data: mediaRecord, error } = await supabase
    .from("media")
    .select("id, storage_path, original_filename, status")
    .eq("id", mediaId.data)
    .eq("photographer_id", userId)
    .maybeSingle();

  if (error) {
    return errorResponse(
      c,
      "MEDIA_FETCH_FAILED",
      "Unable to retrieve media",
      500,
    );
  }

  if (!mediaRecord) {
    return errorResponse(c, "MEDIA_NOT_FOUND", "Media not found", 404);
  }

  if (mediaRecord.status !== "ready") {
    return errorResponse(
      c,
      "MEDIA_NOT_READY",
      "This file is not ready for download",
      422,
    );
  }

  // Signed URL expires after 60 seconds.
  const { data: signedData, error: signedError } = await supabase.storage
    .from(BUCKET_NAME)
    .createSignedUrl(mediaRecord.storage_path, 60, {
      download: mediaRecord.original_filename,
    });

  if (signedError || !signedData) {
    console.error("Signed URL generation failed:", signedError);
    return errorResponse(
      c,
      "DOWNLOAD_URL_FAILED",
      "Unable to generate download link",
      500,
    );
  }

  return successResponse(
    c,
    {
      downloadUrl: signedData.signedUrl,
      expiresIn: 60,
    },
    "Temporary download link generated successfully",
  );
});

// ============================================
// DELETE /api/media/:id
// Delete a media file and its database record
// ============================================

media.delete("/:id", async (c) => {
  const mediaId = z.string().uuid().safeParse(c.req.param("id"));

  if (!mediaId.success) {
    return errorResponse(c, "INVALID_MEDIA_ID", "Invalid media ID", 400);
  }

  const userId = c.get("userId");
  const supabase = createUserSupabase(c.env, c.get("accessToken"));

  // Find the file and verify ownership
  const { data: mediaRecord, error: fetchError } = await supabase
    .from("media")
    .select("id, storage_path")
    .eq("id", mediaId.data)
    .eq("photographer_id", userId)
    .maybeSingle();

  if (fetchError) {
    return errorResponse(
      c,
      "MEDIA_FETCH_FAILED",
      "Unable to retrieve media",
      500,
    );
  }

  if (!mediaRecord) {
    return errorResponse(c, "MEDIA_NOT_FOUND", "Media not found", 404);
  }

  // Delete the private storage object first.
  const { error: storageError } = await supabase.storage
    .from(BUCKET_NAME)
    .remove([mediaRecord.storage_path]);

  if (storageError) {
    console.error("Storage deletion failed:", storageError);
    return errorResponse(
      c,
      "STORAGE_DELETE_FAILED",
      "Unable to delete stored file",
      500,
    );
  }

  // Delete its database record.
  const { error: databaseError } = await supabase
    .from("media")
    .delete()
    .eq("id", mediaId.data)
    .eq("photographer_id", userId);

  if (databaseError) {
    console.error("Media database deletion failed:", databaseError);
    return errorResponse(
      c,
      "MEDIA_DELETE_RECORD_FAILED",
      "File was removed from storage, but its database record could not be deleted. Contact support.",
      500,
    );
  }

  return successResponse(c, { id: mediaId.data }, "Media deleted successfully");
});

// PATCH /api/media/:id — update media metadata
media.patch("/:id", authMiddleware, async (c) => {
  const mediaId = c.req.param("id");
  const validation = updateMediaSchema.safeParse(
    await c.req.json().catch(() => null),
  );

  if (!validation.success) {
    return errorResponse(c, "INVALID_REQUEST", "Invalid media details", 422);
  }

  const supabase = createUserSupabase(c.env, c.get("accessToken"));

  const { data, error } = await supabase
    .from("media")
    .update({
      original_filename: validation.data.originalFilename,
      updated_at: new Date().toISOString(),
    })
    .eq("id", mediaId)
    .eq("photographer_id", c.get("userId"))
    .select("id, original_filename, updated_at")
    .maybeSingle();

  if (error) {
    return errorResponse(
      c,
      "MEDIA_UPDATE_FAILED",
      "Unable to update media",
      500,
    );
  }

  if (!data) {
    return errorResponse(c, "MEDIA_NOT_FOUND", "Media not found", 404);
  }

  return successResponse(c, data, "Media updated successfully");
});

// GET /api/media/:id — get individual media details
media.get("/:id", authMiddleware, async (c) => {
  const mediaId = c.req.param("id");
  const supabase = createUserSupabase(c.env, c.get("accessToken"));

  const { data, error } = await supabase
    .from("media")
    .select(
      "id, gallery_id, original_filename, mime_type, media_type, size_bytes, width, height, duration_seconds, status, created_at, updated_at",
    )
    .eq("id", mediaId)
    .eq("photographer_id", c.get("userId"))
    .maybeSingle();

  if (error) {
    return errorResponse(
      c,
      "MEDIA_LOOKUP_FAILED",
      "Unable to retrieve media",
      500,
    );
  }

  if (!data) {
    return errorResponse(c, "MEDIA_NOT_FOUND", "Media not found", 404);
  }

  return successResponse(c, data, "Media retrieved successfully");
});

export default media;
