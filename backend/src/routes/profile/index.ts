import { Hono } from "hono";
import { z } from "zod";
import type { AppEnv } from "../../types/env";
import { authMiddleware } from "../../middleware/auth";
import { createUserSupabase } from "../../lib/supabase";
import { successResponse, errorResponse } from "../../utils/response";
import { PLAN_CONFIG, type PlanKey } from "../../config/plans";

const profile = new Hono<AppEnv>();

profile.use("*", authMiddleware);

// GET /api/profile
profile.get("/", async (c) => {
  const supabase = createUserSupabase(c.env, c.get("accessToken"));

  const { data, error } = await supabase
    .from("profiles")
    .select("id, full_name, avatar_url, created_at, updated_at")
    .eq("id", c.get("userId"))
    .single();

  if (error || !data) {
    return errorResponse(
      c,
      "PROFILE_NOT_FOUND",
      "Photographer profile not found",
      404,
    );
  }

  return successResponse(c, data, "Profile retrieved successfully");
});

// PATCH /api/profile
const updateProfileSchema = z
  .object({
    full_name: z.string().trim().min(2).max(100).optional(),
    avatar_url: z.string().url().nullable().optional(),
  })
  .strict()
  .refine((data) => Object.keys(data).length > 0, {
    message: "At least one field is required",
  });

profile.patch("/", async (c) => {
  const body = await c.req.json().catch(() => null);
  const validation = updateProfileSchema.safeParse(body);

  if (!validation.success) {
    return errorResponse(
      c,
      "VALIDATION_ERROR",
      "Please provide valid profile details",
      422,
    );
  }

  const supabase = createUserSupabase(c.env, c.get("accessToken"));

  const { data, error } = await supabase
    .from("profiles")
    .update({
      ...validation.data,
      updated_at: new Date().toISOString(),
    })
    .eq("id", c.get("userId"))
    .select("id, full_name, avatar_url, created_at, updated_at")
    .single();

  if (error || !data) {
    console.error("Profile update failed:", error);

    return errorResponse(
      c,
      "PROFILE_UPDATE_FAILED",
      "Unable to update profile",
      400,
    );
  }

  return successResponse(c, data, "Profile updated successfully");
});

// GET /api/profile/dashboard
profile.get("/dashboard", async (c) => {
  const userId = c.get("userId");
  const supabase = createUserSupabase(c.env, c.get("accessToken"));

  // Get photographer account
  const { data: account, error: accountError } = await supabase
    .from("photographer_accounts")
    .select("plan_key, subscription_status, trial_ends_at")
    .eq("user_id", userId)
    .single();

  if (accountError || !account) {
    return errorResponse(
      c,
      "ACCOUNT_NOT_FOUND",
      "Photographer account not found",
      404,
    );
  }

  const planKey = account.plan_key as PlanKey;
  const plan = PLAN_CONFIG[planKey];

  if (!plan) {
    return errorResponse(c, "INVALID_PLAN", "Invalid subscription plan", 500);
  }

  // Get storage and gallery usage
  const { data: usageData, error: usageError } = await supabase.rpc(
    "get_photographer_usage",
  );

  if (usageError || !usageData?.length) {
    console.error("Dashboard usage query failed:", usageError);

    return errorResponse(
      c,
      "USAGE_FETCH_FAILED",
      "Unable to fetch account usage",
      500,
    );
  }

  const usage = usageData[0];

  const storageUsedBytes = Number(usage.storage_used_bytes);
  const activeGalleries = Number(usage.active_galleries);

  return successResponse(
    c,
    {
      account: {
        plan: planKey,
        planName: plan.name,
        subscriptionStatus: account.subscription_status,
        trialEndsAt: account.trial_ends_at,
      },
      storage: {
        usedBytes: storageUsedBytes,
        limitBytes: plan.storageLimitBytes,
        remainingBytes: Math.max(0, plan.storageLimitBytes - storageUsedBytes),
        usagePercentage: Number(
          ((storageUsedBytes / plan.storageLimitBytes) * 100).toFixed(2),
        ),
      },
      galleries: {
        active: activeGalleries,
        limit: plan.maxActiveGalleries,
        remaining: Math.max(0, plan.maxActiveGalleries - activeGalleries),
      },
    },
    "Dashboard data fetched successfully",
  );
});

export default profile;
