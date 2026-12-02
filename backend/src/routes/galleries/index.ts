import { Hono } from "hono";
import { z } from "zod";
import type { AppEnv } from "../../types/env";
import { authMiddleware } from "../../middleware/auth";
import { createUserSupabase } from "../../lib/supabase";
import { successResponse, errorResponse } from "../../utils/response";
import { hashPin } from "../../utils/pin";
import { checkGalleryQuota } from "../../services/gallery-quota";
import { AppError } from "../../utils/app-error";

const galleries = new Hono<AppEnv>();

galleries.use("*", authMiddleware);

const galleryFields =
  "id, photographer_id, title, description, status, allow_downloads, expires_at, cover_image_path, created_at, updated_at";

// Generate a cryptographically random sharing token.
function generateShareToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));

  let binary = "";
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }

  return btoa(binary)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

// Store only the SHA-256 hash of the sharing token.
async function hashToken(token: string) {
  const encoded = new TextEncoder().encode(token);
  const hash = await crypto.subtle.digest("SHA-256", encoded);

  return Array.from(new Uint8Array(hash))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

const createGallerySchema = z
  .object({
    title: z.string().trim().min(2).max(150),
    description: z.string().max(2000).nullable().optional(),
    allowDownloads: z.boolean().optional(),
    expiresAt: z.string().datetime().nullable().optional(),
  })
  .strict();

const updateGallerySchema = z
  .object({
    title: z.string().trim().min(2).max(150).optional(),
    description: z.string().max(2000).nullable().optional(),
    allowDownloads: z.boolean().optional(),
    expiresAt: z.string().datetime().nullable().optional(),
    status: z.enum(["draft", "active", "archived"]).optional(),
  })
  .strict()
  .refine((data) => Object.keys(data).length > 0, {
    message: "At least one field is required",
  });

// POST /api/galleries
galleries.post("/", async (c) => {
  const body = await c.req.json().catch(() => null);
  const validation = createGallerySchema.safeParse(body);

  if (!validation.success) {
    return errorResponse(
      c,
      "VALIDATION_ERROR",
      "Please provide valid gallery details",
      422,
    );
  }

  const shareToken = generateShareToken();
  const shareTokenHash = await hashToken(shareToken);

  const supabase = createUserSupabase(c.env, c.get("accessToken"));

  const userId = c.get("userId");

  try {
    await checkGalleryQuota(supabase, userId);
  } catch (error) {
    if (error instanceof AppError) {
      return errorResponse(c, error.code, error.message, error.statusCode);
    }

    throw error;
  }

  const { data, error } = await supabase
    .from("galleries")
    .insert({
      photographer_id: c.get("userId"),
      title: validation.data.title,
      description: validation.data.description ?? null,
      allow_downloads: validation.data.allowDownloads ?? true,
      expires_at: validation.data.expiresAt ?? null,
      share_token_hash: shareTokenHash,
    })
    .select(galleryFields)
    .single();

  if (error || !data) {
    console.error("Gallery creation failed:", error);

    return errorResponse(
      c,
      "GALLERY_CREATE_FAILED",
      "Unable to create gallery",
      500,
    );
  }

  return successResponse(
    c,
    {
      gallery: data,
      shareToken,
    },
    "Gallery created successfully",
    201,
  );
});

// GET /api/galleries
galleries.get("/", async (c) => {
  const limitValue = Number(c.req.query("limit") ?? 20);
  const offsetValue = Number(c.req.query("offset") ?? 0);

  const limit = Number.isInteger(limitValue)
    ? Math.min(Math.max(limitValue, 1), 50)
    : 20;

  const offset = Number.isInteger(offsetValue) ? Math.max(offsetValue, 0) : 0;

  const supabase = createUserSupabase(c.env, c.get("accessToken"));

  const { data, error, count } = await supabase
    .from("galleries")
    .select(galleryFields, { count: "exact" })
    .eq("photographer_id", c.get("userId"))
    .order("created_at", { ascending: false })
    .range(offset, offset + limit - 1);

  if (error) {
    console.error("Gallery listing failed:", error);

    return errorResponse(
      c,
      "GALLERY_LIST_FAILED",
      "Unable to retrieve galleries",
      500,
    );
  }

  return successResponse(
    c,
    {
      galleries: data ?? [],
      pagination: {
        total: count ?? 0,
        limit,
        offset,
      },
    },
    "Galleries retrieved successfully",
  );
});

// GET /api/galleries/:id
galleries.get("/:id", async (c) => {
  const id = z.string().uuid().safeParse(c.req.param("id"));

  if (!id.success) {
    return errorResponse(c, "INVALID_ID", "Invalid gallery ID", 400);
  }

  const supabase = createUserSupabase(c.env, c.get("accessToken"));

  const { data, error } = await supabase
    .from("galleries")
    .select(galleryFields)
    .eq("id", id.data)
    .eq("photographer_id", c.get("userId"))
    .maybeSingle();

  if (error) {
    return errorResponse(
      c,
      "GALLERY_FETCH_FAILED",
      "Unable to retrieve gallery",
      500,
    );
  }

  if (!data) {
    return errorResponse(c, "GALLERY_NOT_FOUND", "Gallery not found", 404);
  }

  return successResponse(c, data, "Gallery retrieved successfully");
});

// PATCH /api/galleries/:id
galleries.patch("/:id", async (c) => {
  const id = z.string().uuid().safeParse(c.req.param("id"));

  if (!id.success) {
    return errorResponse(c, "INVALID_ID", "Invalid gallery ID", 400);
  }

  const body = await c.req.json().catch(() => null);
  const validation = updateGallerySchema.safeParse(body);

  if (!validation.success) {
    return errorResponse(
      c,
      "VALIDATION_ERROR",
      "Please provide valid gallery details",
      422,
    );
  }

  const input = validation.data;
  const updates: Record<string, unknown> = {};

  if (input.title !== undefined) updates.title = input.title;
  if (input.description !== undefined) updates.description = input.description;
  if (input.allowDownloads !== undefined) {
    updates.allow_downloads = input.allowDownloads;
  }
  if (input.expiresAt !== undefined) {
    updates.expires_at = input.expiresAt;
  }
  if (input.status !== undefined) updates.status = input.status;

  updates.updated_at = new Date().toISOString();

  const supabase = createUserSupabase(c.env, c.get("accessToken"));

  const userId = c.get("userId");

  // Get the current gallery status
  const { data: existingGallery, error: fetchError } = await supabase
    .from("galleries")
    .select("id, status")
    .eq("id", id.data)
    .eq("photographer_id", userId)
    .maybeSingle();

  if (fetchError) {
    return errorResponse(
      c,
      "GALLERY_FETCH_FAILED",
      "Unable to fetch gallery",
      500,
    );
  }

  if (!existingGallery) {
    return errorResponse(c, "GALLERY_NOT_FOUND", "Gallery not found", 404);
  }

  // Check quota only when activating a draft or archived gallery
  if (input.status === "active" && existingGallery.status !== "active") {
    try {
      await checkGalleryQuota(supabase, userId, id.data);
    } catch (error) {
      if (error instanceof AppError) {
        return errorResponse(c, error.code, error.message, error.statusCode);
      }

      throw error;
    }
  }

  const { data, error } = await supabase
    .from("galleries")
    .update(updates)
    .eq("id", id.data)
    .eq("photographer_id", c.get("userId"))
    .select(galleryFields)
    .maybeSingle();

  if (error) {
    console.error("Gallery update failed:", error);

    return errorResponse(
      c,
      "GALLERY_UPDATE_FAILED",
      "Unable to update gallery",
      500,
    );
  }

  if (!data) {
    return errorResponse(c, "GALLERY_NOT_FOUND", "Gallery not found", 404);
  }

  return successResponse(c, data, "Gallery updated successfully");
});

// DELETE /api/galleries/:id
galleries.delete("/:id", async (c) => {
  const id = z.string().uuid().safeParse(c.req.param("id"));

  if (!id.success) {
    return errorResponse(c, "INVALID_ID", "Invalid gallery ID", 400);
  }

  const supabase = createUserSupabase(c.env, c.get("accessToken"));
  const userId = c.get("userId");

  // 1. Verify gallery ownership and retrieve its cover image path.
  const { data: gallery, error: galleryError } = await supabase
    .from("galleries")
    .select("id, cover_image_path")
    .eq("id", id.data)
    .eq("photographer_id", userId)
    .maybeSingle();

  if (galleryError) {
    console.error("Gallery lookup before deletion failed:", galleryError);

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

  // 2. Retrieve all media belonging to this gallery.
  const { data: media, error: mediaError } = await supabase
    .from("media")
    .select("id, storage_path")
    .eq("gallery_id", gallery.id)
    .eq("photographer_id", userId);

  if (mediaError) {
    console.error("Gallery media lookup failed:", mediaError);

    return errorResponse(
      c,
      "MEDIA_LOOKUP_FAILED",
      "Unable to retrieve gallery media",
      500,
    );
  }

  // 3. Collect unique storage paths.
  const storagePaths = new Set<string>(
    (media ?? []).map((item) => item.storage_path),
  );

  // Include the cover image only if it belongs to this gallery's folder.
  const expectedFolder = `${userId}/${gallery.id}/`;

  if (
    gallery.cover_image_path &&
    gallery.cover_image_path.startsWith(expectedFolder)
  ) {
    storagePaths.add(gallery.cover_image_path);
  }

  const paths = Array.from(storagePaths);

  // 4. Remove stored files in batches.
  // Do not delete database records if Storage cleanup fails.
  for (let i = 0; i < paths.length; i += 100) {
    const batch = paths.slice(i, i + 100);

    const { error: storageError } = await supabase.storage
      .from("snapgallery-media")
      .remove(batch);

    if (storageError) {
      console.error("Gallery Storage cleanup failed:", storageError);

      return errorResponse(
        c,
        "GALLERY_STORAGE_DELETE_FAILED",
        "Unable to delete gallery files. Please try again.",
        500,
      );
    }
  }

  // 5. Delete media database records.
  const { error: deleteMediaError } = await supabase
    .from("media")
    .delete()
    .eq("gallery_id", gallery.id)
    .eq("photographer_id", userId);

  if (deleteMediaError) {
    console.error("Gallery media deletion failed:", deleteMediaError);

    return errorResponse(
      c,
      "GALLERY_MEDIA_DELETE_FAILED",
      "Files were removed, but media records could not be deleted. Please contact support.",
      500,
    );
  }

  // 6. Delete the gallery itself.
  const { data: deletedGallery, error: deleteGalleryError } = await supabase
    .from("galleries")
    .delete()
    .eq("id", gallery.id)
    .eq("photographer_id", userId)
    .select("id")
    .maybeSingle();

  if (deleteGalleryError) {
    console.error("Gallery deletion failed:", deleteGalleryError);

    return errorResponse(
      c,
      "GALLERY_DELETE_FAILED",
      "Media was removed, but the gallery could not be deleted. Please contact support.",
      500,
    );
  }

  if (!deletedGallery) {
    return errorResponse(
      c,
      "GALLERY_DELETE_FAILED",
      "Unable to delete gallery",
      500,
    );
  }

  return successResponse(
    c,
    { id: deletedGallery.id },
    "Gallery and its media deleted successfully",
  );
});

// ============================================
// PATCH /api/galleries/:id/pin
// Set or change gallery PIN
// ============================================

galleries.patch("/:id/pin", async (c) => {
  const id = z.string().uuid().safeParse(c.req.param("id"));

  if (!id.success) {
    return errorResponse(c, "INVALID_ID", "Invalid gallery ID", 400);
  }

  const body = await c.req.json().catch(() => null);

  const validation = z
    .object({
      pin: z.string().regex(/^\d{4,8}$/, "PIN must contain 4 to 8 digits"),
    })
    .strict()
    .safeParse(body);

  if (!validation.success) {
    return errorResponse(
      c,
      "INVALID_PIN",
      "PIN must contain 4 to 8 digits",
      422,
    );
  }

  const supabase = createUserSupabase(c.env, c.get("accessToken"));

  // Verify ownership before updating.
  const { data: gallery, error: fetchError } = await supabase
    .from("galleries")
    .select("id")
    .eq("id", id.data)
    .eq("photographer_id", c.get("userId"))
    .maybeSingle();

  if (fetchError) {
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

  const pinHash = await hashPin(validation.data.pin);

  const { error } = await supabase
    .from("galleries")
    .update({
      access_pin_hash: pinHash,
      updated_at: new Date().toISOString(),
    })
    .eq("id", id.data)
    .eq("photographer_id", c.get("userId"));

  if (error) {
    console.error("Gallery PIN update failed:", error);
    return errorResponse(
      c,
      "PIN_UPDATE_FAILED",
      "Unable to update gallery PIN",
      500,
    );
  }

  return successResponse(c, null, "Gallery PIN saved successfully");
});

// ============================================
// DELETE /api/galleries/:id/pin
// Remove gallery PIN
// ============================================

galleries.delete("/:id/pin", async (c) => {
  const id = z.string().uuid().safeParse(c.req.param("id"));

  if (!id.success) {
    return errorResponse(c, "INVALID_ID", "Invalid gallery ID", 400);
  }

  const supabase = createUserSupabase(c.env, c.get("accessToken"));

  const { data, error } = await supabase
    .from("galleries")
    .update({
      access_pin_hash: null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", id.data)
    .eq("photographer_id", c.get("userId"))
    .select("id")
    .maybeSingle();

  if (error) {
    return errorResponse(
      c,
      "PIN_REMOVE_FAILED",
      "Unable to remove gallery PIN",
      500,
    );
  }

  if (!data) {
    return errorResponse(c, "GALLERY_NOT_FOUND", "Gallery not found", 404);
  }

  return successResponse(
    c,
    { id: data.id },
    "Gallery PIN removed successfully",
  );
});

export default galleries;
