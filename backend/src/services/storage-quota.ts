import type { SupabaseClient } from "@supabase/supabase-js";
import { PLAN_CONFIG, type PlanKey } from "../config/plans";
import { AppError } from "../utils/app-error";

export async function checkStorageQuota(
  supabase: SupabaseClient,
  userId: string,
  incomingBytes: number,
) {
  if (!Number.isSafeInteger(incomingBytes) || incomingBytes <= 0) {
    throw new AppError(400, "INVALID_FILE_SIZE", "Invalid upload size");
  }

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

  const { data: media, error: mediaError } = await supabase
    .from("media")
    .select("size_bytes")
    .eq("photographer_id", userId);

  if (mediaError) {
    throw new AppError(
      500,
      "STORAGE_USAGE_CHECK_FAILED",
      "Unable to check storage usage",
    );
  }

  const usedBytes = (media ?? []).reduce(
    (total, item) => total + Number(item.size_bytes),
    0,
  );

  const availableBytes = Math.max(0, plan.storageLimitBytes - usedBytes);

  if (incomingBytes > availableBytes) {
    throw new AppError(
      413,
      "STORAGE_QUOTA_EXCEEDED",
      `Storage limit exceeded. Your ${plan.name} plan allows ${plan.storageLimitBytes} bytes.`,
    );
  }

  return {
    planKey,
    planName: plan.name,
    storageLimitBytes: plan.storageLimitBytes,
    usedBytes,
    availableBytes,
    incomingBytes,
    remainingBytes: availableBytes - incomingBytes,
  };
}
