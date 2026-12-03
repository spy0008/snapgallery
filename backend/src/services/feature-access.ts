import type { AppEnv } from "../types/env";
import { createAdminSupabase } from "../lib/supabase";
import { PLAN_CONFIG, type PlanFeature, type PlanKey } from "../config/plans";
import { AppError } from "../utils/app-error";

export async function requireFeatureAccess(
  env: AppEnv["Bindings"],
  userId: string,
  feature: PlanFeature,
): Promise<void> {
  const supabase = createAdminSupabase(env);

  const { data: account, error } = await supabase
    .from("photographer_accounts")
    .select("plan_key, subscription_status, trial_ends_at")
    .eq("user_id", userId)
    .maybeSingle();

  if (error) {
    throw new AppError(
      500,
      "BILLING_LOOKUP_FAILED",
      "Unable to verify your plan.",
    );
  }

  if (!account) {
    throw new AppError(
      403,
      "PLAN_NOT_FOUND",
      "No subscription plan was found.",
    );
  }

  const planKey = account.plan_key as PlanKey;
  const plan = PLAN_CONFIG[planKey];

  if (!plan) {
    throw new AppError(
      403,
      "INVALID_PLAN",
      "Your subscription plan is invalid.",
    );
  }

  const status = account.subscription_status;

  if (status === "trialing") {
    if (
      !account.trial_ends_at ||
      new Date(account.trial_ends_at).getTime() <= Date.now()
    ) {
      throw new AppError(403, "TRIAL_EXPIRED", "Your free trial has expired.");
    }
  } else if (status !== "active" && status !== "past_due") {
    throw new AppError(
      403,
      "SUBSCRIPTION_INACTIVE",
      "An active subscription is required.",
    );
  }

  if (!plan.features[feature]) {
    throw new AppError(
      403,
      "FEATURE_NOT_AVAILABLE",
      `The ${feature} feature is not available on your current plan. Please upgrade your plan.`,
    );
  }
}

export async function getClientGalleryFeatures(
  env: AppEnv["Bindings"],
  userId: string,
): Promise<{
  favourites: boolean;
  comments: boolean;
}> {
  const supabase = createAdminSupabase(env);

  const disabledFeatures = {
    favourites: false,
    comments: false,
  };

  const { data: account, error } = await supabase
    .from("photographer_accounts")
    .select("plan_key, subscription_status, trial_ends_at")
    .eq("user_id", userId)
    .maybeSingle();

  if (error) {
    throw new AppError(
      500,
      "BILLING_LOOKUP_FAILED",
      "Unable to verify gallery features.",
    );
  }

  if (!account) {
    return disabledFeatures;
  }

  const plan = PLAN_CONFIG[account.plan_key as PlanKey];

  if (!plan) {
    return disabledFeatures;
  }

  const status = account.subscription_status;

  if (status === "trialing") {
    if (
      !account.trial_ends_at ||
      new Date(account.trial_ends_at).getTime() <= Date.now()
    ) {
      return disabledFeatures;
    }
  } else if (status !== "active" && status !== "past_due") {
    return disabledFeatures;
  }

  return {
    favourites: plan.features.favourites,
    comments: plan.features.comments,
  };
}
