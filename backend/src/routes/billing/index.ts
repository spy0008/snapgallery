import { Hono } from "hono";
import { z } from "zod";

import type { AppEnv } from "../../types/env";
import { authMiddleware } from "../../middleware/auth";
import { createPolarCheckout } from "../../services/polar";
import { createAdminSupabase } from "../../lib/supabase";
import { createPolarCustomerPortalSession } from "../../services/polar";

const billing = new Hono<AppEnv>();

const checkoutSchema = z.object({
  plan: z.enum(["basic", "pro", "studio"]),
});

billing.use("*", authMiddleware);

billing.post("/checkout", async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = checkoutSchema.safeParse(body);

  if (!parsed.success) {
    return c.json(
      {
        success: false,
        message: "Invalid plan. Choose basic, pro, or studio.",
      },
      400,
    );
  }

  const user = c.get("user");

  if (!user.email) {
    return c.json(
      {
        success: false,
        message: "Your account does not have an email address.",
      },
      400,
    );
  }

  const productIds = {
    basic: c.env.POLAR_BASIC_PRODUCT_ID,
    pro: c.env.POLAR_PRO_PRODUCT_ID,
    studio: c.env.POLAR_STUDIO_PRODUCT_ID,
  };

  try {
    const checkout = await createPolarCheckout(c.env, {
      productId: productIds[parsed.data.plan],
      userId: user.id,
      email: user.email,
      planKey: parsed.data.plan,
    });

    return c.json({
      success: true,
      message: "Checkout session created successfully.",
      data: {
        checkoutId: checkout.id,
        checkoutUrl: checkout.url,
      },
    });
  } catch (error) {
    console.error("Billing checkout error:", error);

    return c.json(
      {
        success: false,
        message: "Unable to create checkout session. Please try again.",
      },
      502,
    );
  }
});

billing.post("/portal", async (c) => {
  const user = c.get("user");

  const supabase = createAdminSupabase(c.env);

  const { data: account, error } = await supabase
    .from("photographer_accounts")
    .select("polar_customer_id")
    .eq("user_id", user.id)
    .maybeSingle();

  if (error) {
    return c.json(
      { success: false, message: "Unable to fetch billing account." },
      500,
    );
  }

  if (!account?.polar_customer_id) {
    return c.json(
      {
        success: false,
        message:
          "No Polar customer found. Please subscribe to a paid plan first.",
      },
      409,
    );
  }

  try {
    const session = await createPolarCustomerPortalSession(
      c.env,
      account.polar_customer_id,
    );

    return c.json({
      success: true,
      data: {
        portalUrl: session.url,
        expiresAt: session.expiresAt,
      },
    });
  } catch (error) {
    console.error("Polar portal error:", error);

    return c.json(
      { success: false, message: "Unable to create customer portal session." },
      502,
    );
  }
});

export default billing;
