import type { Bindings } from "../types/env";
import { createAdminSupabase } from "../lib/supabase";

type PlanKey = "trial" | "basic" | "pro" | "studio";

type PolarSubscriptionPayload = {
  id: string;
  status: string;
  customer_id: string;
  product_id: string;
  current_period_end?: string | null;
  cancel_at_period_end?: boolean;
  customer?: {
    id?: string;
    external_id?: string | null;
  };
  metadata?: Record<string, unknown>;
};

function getPlanFromProduct(env: Bindings, productId: string): PlanKey | null {
  if (productId === env.POLAR_BASIC_PRODUCT_ID) return "basic";
  if (productId === env.POLAR_PRO_PRODUCT_ID) return "pro";
  if (productId === env.POLAR_STUDIO_PRODUCT_ID) return "studio";

  return null;
}

export async function applyPolarSubscriptionEvent(
  env: Bindings,
  eventType: string,
  rawData: unknown,
): Promise<void> {
  const data = rawData as PolarSubscriptionPayload;

  if (!data?.id || !data.product_id || !data.customer_id) {
    throw new Error("Invalid Polar subscription payload");
  }

  const planKey = getPlanFromProduct(env, data.product_id);

  if (!planKey) {
    throw new Error(`Unknown Polar product ID: ${data.product_id}`);
  }

  const externalUserId = data.customer?.external_id;
  const metadataUserId = data.metadata?.user_id;

  const userId =
    externalUserId ||
    (typeof metadataUserId === "string" ? metadataUserId : null);

  if (!userId) {
    throw new Error("Polar subscription is missing the SnapGallery user ID");
  }

  const supabase = createAdminSupabase(env);

  let subscriptionStatus:
    | "trialing"
    | "active"
    | "past_due"
    | "cancelled"
    | "expired"
    | null = null;

  if (eventType === "subscription.revoked") {
    subscriptionStatus = "expired";
  } else if (eventType === "subscription.past_due") {
    subscriptionStatus = "past_due";
  } else if (eventType === "subscription.canceled") {
    const periodEnd = data.current_period_end
      ? new Date(data.current_period_end).getTime()
      : 0;

    subscriptionStatus =
      data.cancel_at_period_end && periodEnd > Date.now()
        ? "active"
        : "cancelled";
  } else if (
    eventType === "subscription.active" ||
    eventType === "subscription.uncanceled" ||
    eventType === "subscription.updated"
  ) {
    if (data.status === "active") {
      subscriptionStatus = "active";
    } else if (data.status === "trialing") {
      subscriptionStatus = "trialing";
    } else if (data.status === "past_due") {
      subscriptionStatus = "past_due";
    } else if (data.status === "canceled") {
      const periodEnd = data.current_period_end
        ? new Date(data.current_period_end).getTime()
        : 0;

      subscriptionStatus =
        data.cancel_at_period_end && periodEnd > Date.now()
          ? "active"
          : "cancelled";
    } else if (
      data.status === "unpaid" ||
      data.status === "revoked" ||
      data.status === "incomplete_expired"
    ) {
      subscriptionStatus = "expired";
    }
  }

  // Ignore subscription states that should not change account access.
  if (!subscriptionStatus) return;

  const { data: updatedAccount, error } = await supabase
    .from("photographer_accounts")
    .update({
      polar_customer_id: data.customer_id,
      polar_subscription_id: data.id,
      polar_product_id: data.product_id,
      subscription_status: subscriptionStatus,
      plan_key: planKey,
      subscription_current_period_end: data.current_period_end ?? null,
      cancel_at_period_end: data.cancel_at_period_end ?? false,
      updated_at: new Date().toISOString(),
    })
    .eq("user_id", userId)
    .select("user_id")
    .maybeSingle();

  if (error) {
    throw new Error(`Unable to update subscription: ${error.message}`);
  }

  if (!updatedAccount) {
    throw new Error(`No photographer account found for user: ${userId}`);
  }
}
