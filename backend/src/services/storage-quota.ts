import type { SupabaseClient } from "@supabase/supabase-js";
import { PLAN_CONFIG, type PlanKey } from "../config/plans";
import { AppError } from "../utils/app-error";

const PAGE_SIZE = 1000;

export async function checkStorageQuota(
  supabase: SupabaseClient,
  userId: string,
  incomingBytes: number,
) {
  if (!Number.isSafeInteger(incomingBytes) || incomingBytes <= 0) {
    throw new AppError(400, "INVALID_FILE_SIZE", "Invalid upload size");
  }

  // 1. Retrieve photographer account.
  const { data: account, error: accountError } = await supabase
    .from("photographer_accounts")
    .select("plan_key, subscription_status, trial_ends_at")
    .eq("user_id", userId)
    .maybeSingle();

  if (accountError) {
    console.error("Storage account lookup failed:", accountError);

    throw new AppError(
      500,
      "ACCOUNT_LOOKUP_FAILED",
      "Unable to verify your subscription",
    );
  }

  if (!account) {
    throw new AppError(
      404,
      "ACCOUNT_NOT_FOUND",
      "Photographer account not found",
    );
  }

  // 2. Validate subscription plan.
  const planKey = account.plan_key as PlanKey;
  const plan = PLAN_CONFIG[planKey];

  if (!plan) {
    throw new AppError(500, "INVALID_PLAN", "Photographer has an invalid plan");
  }

  // 3. Validate subscription status.
  const status = account.subscription_status;

  if (status === "trialing") {
    const trialEnd = account.trial_ends_at
      ? new Date(account.trial_ends_at).getTime()
      : NaN;

    if (!Number.isFinite(trialEnd) || trialEnd <= Date.now()) {
      throw new AppError(
        403,
        "SUBSCRIPTION_INACTIVE",
        "Your free trial has expired. Please choose a plan to continue.",
      );
    }
  } else if (status === "expired" || status === "cancelled") {
    throw new AppError(
      403,
      "SUBSCRIPTION_INACTIVE",
      "Your plan is inactive. Please renew your subscription.",
    );
  } else if (status !== "active" && status !== "past_due") {
    throw new AppError(
      403,
      "SUBSCRIPTION_INACTIVE",
      "Your subscription is not active.",
    );
  }

  // 4. Calculate total storage usage using pagination.
  // Supabase can limit the number of rows returned by a single query.
  let usedBytes = 0;
  let offset = 0;

  while (true) {
    const { data: media, error: mediaError } = await supabase
      .from("media")
      .select("size_bytes")
      .eq("photographer_id", userId)
      .range(offset, offset + PAGE_SIZE - 1);

    if (mediaError) {
      console.error("Storage usage lookup failed:", mediaError);

      throw new AppError(
        500,
        "STORAGE_USAGE_CHECK_FAILED",
        "Unable to check storage usage",
      );
    }

    const records = media ?? [];

    for (const item of records) {
      const sizeBytes = Number(item.size_bytes);

      if (!Number.isSafeInteger(sizeBytes) || sizeBytes < 0) {
        throw new AppError(
          500,
          "INVALID_STORAGE_RECORD",
          "Unable to calculate storage usage",
        );
      }

      usedBytes += sizeBytes;

      if (!Number.isSafeInteger(usedBytes)) {
        throw new AppError(
          500,
          "STORAGE_USAGE_OVERFLOW",
          "Unable to calculate storage usage",
        );
      }
    }

    if (records.length < PAGE_SIZE) {
      break;
    }

    offset += PAGE_SIZE;
  }

  // 5. Calculate available storage.
  const availableBytes = Math.max(0, plan.storageLimitBytes - usedBytes);

  // 6. Reject uploads exceeding the plan limit.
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
