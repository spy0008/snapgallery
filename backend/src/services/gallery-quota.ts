import type { SupabaseClient } from "@supabase/supabase-js";
import { PLAN_CONFIG, type PlanKey } from "../config/plans";
import { AppError } from "../utils/app-error";

export async function checkGalleryQuota(
  supabase: SupabaseClient,
  userId: string,
  excludeGalleryId?: string,
) {
  const { data: account, error: accountError } = await supabase
    .from("photographer_accounts")
    .select("plan_key, subscription_status, trial_ends_at")
    .eq("user_id", userId)
    .single();

  if (accountError || !account) {
    throw new AppError(
      404,
      "ACCOUNT_NOT_FOUND",
      "Photographer account not found",
    );
  }

  const planKey = account.plan_key as PlanKey;
  const plan = PLAN_CONFIG[planKey];

  if (!plan) {
    throw new AppError(500, "INVALID_PLAN", "Photographer has an invalid plan");
  }

  if (
    account.subscription_status === "expired" ||
    account.subscription_status === "cancelled" ||
    (account.subscription_status === "trialing" &&
      new Date(account.trial_ends_at).getTime() <= Date.now())
  ) {
    throw new AppError(
      403,
      "SUBSCRIPTION_INACTIVE",
      "Your plan is inactive. Please renew your subscription.",
    );
  }

  let query = supabase
    .from("galleries")
    .select("id", { count: "exact", head: true })
    .eq("photographer_id", userId)
    .eq("status", "active");

  if (excludeGalleryId) {
    query = query.neq("id", excludeGalleryId);
  }

  const { count, error: galleryError } = await query;

  if (galleryError) {
    throw new AppError(
      500,
      "GALLERY_USAGE_CHECK_FAILED",
      "Unable to check active gallery usage",
    );
  }

  const usedGalleries = count ?? 0;
  const availableGalleries = Math.max(
    0,
    plan.maxActiveGalleries - usedGalleries,
  );

  if (availableGalleries <= 0) {
    throw new AppError(
      403,
      "GALLERY_QUOTA_EXCEEDED",
      `Your ${plan.name} plan allows a maximum of ${plan.maxActiveGalleries} active galleries.`,
    );
  }

  return {
    planKey,
    planName: plan.name,
    maxActiveGalleries: plan.maxActiveGalleries,
    usedGalleries,
    availableGalleries,
  };
}
