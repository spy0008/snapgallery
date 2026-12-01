
import { Hono } from "hono";
import { webhooks } from "@polar-sh/sdk/2026-10";

import type { AppEnv } from "../../types/env";
import { createAdminSupabase } from "../../lib/supabase";
import { applyPolarSubscriptionEvent } from "../../services/polar-subscription";

const polarWebhook = new Hono<AppEnv>();

const subscriptionEvents = new Set([
  "subscription.created",
  "subscription.updated",
  "subscription.active",
  "subscription.canceled",
  "subscription.uncanceled",
  "subscription.past_due",
  "subscription.revoked",
]);

polarWebhook.post("/", async (c) => {
  const rawBody = await c.req.text();

  const webhookId = c.req.header("webhook-id") ?? "";
  const headers = {
    "webhook-id": webhookId,
    "webhook-timestamp": c.req.header("webhook-timestamp") ?? "",
    "webhook-signature": c.req.header("webhook-signature") ?? "",
  };

  if (!webhookId || !headers["webhook-timestamp"] || !headers["webhook-signature"]) {
    return c.json({ success: false, message: "Missing webhook headers." }, 400);
  }

  let event: { type: string; data: unknown };

  try {
    event = await webhooks.validateEvent(
      rawBody,
      headers,
      c.env.POLAR_WEBHOOK_SECRET,
    );
  } catch (error) {
    console.error("Polar webhook signature verification failed.");

    return c.json({
      success: false,
      message: "Invalid webhook signature.",
    }, 403);
  }

  const supabase = createAdminSupabase(c.env);

  // Register this event before processing it.
  const { error: insertError } = await supabase
    .from("polar_webhook_events")
    .insert({
      webhook_id: webhookId,
      event_type: event.type,
      processing_status: "processing",
    });

  if (insertError?.code === "23505") {
    const { data: existingEvent, error: lookupError } = await supabase
      .from("polar_webhook_events")
      .select("processing_status")
      .eq("webhook_id", webhookId)
      .maybeSingle();

    if (lookupError) {
      return c.json({ success: false, message: "Webhook lookup failed." }, 500);
    }

    if (existingEvent?.processing_status === "completed") {
      return c.json({ success: true, message: "Event already processed." });
    }

    // Allow Polar to retry while an earlier attempt is unfinished.
    if (existingEvent?.processing_status === "processing") {
      return c.json({ success: false, message: "Event is still processing." }, 503);
    }

    // Retry a previously failed event.
    const { error: retryError } = await supabase
      .from("polar_webhook_events")
      .update({
        processing_status: "processing",
        error_message: null,
      })
      .eq("webhook_id", webhookId);

    if (retryError) {
      return c.json({ success: false, message: "Unable to retry event." }, 500);
    }
  } else if (insertError) {
    console.error("Webhook event insert failed:", insertError.message);
    return c.json({ success: false, message: "Unable to register event." }, 500);
  }

  try {
    if (subscriptionEvents.has(event.type)) {
      await applyPolarSubscriptionEvent(c.env, event.type, event.data);
    }

    const { error: completeError } = await supabase
      .from("polar_webhook_events")
      .update({
        processing_status: "completed",
        processed_at: new Date().toISOString(),
        error_message: null,
      })
      .eq("webhook_id", webhookId);

    if (completeError) {
      throw new Error(completeError.message);
    }

    return c.json({
      success: true,
      message: "Polar webhook processed successfully.",
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Unknown webhook error";

    console.error("Polar webhook processing failed:", message);

    await supabase
      .from("polar_webhook_events")
      .update({
        processing_status: "failed",
        error_message: message.slice(0, 1000),
      })
      .eq("webhook_id", webhookId);

    return c.json({
      success: false,
      message: "Webhook processing failed.",
    }, 500);
  }
});

export default polarWebhook;
