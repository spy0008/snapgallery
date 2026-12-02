import type { Bindings } from "../types/env";

type PolarCheckoutInput = {
  productId: string;
  userId: string;
  email: string;
  planKey: "basic" | "pro" | "studio";
};

type PolarCheckoutResponse = {
  id: string;
  url: string;
  status: string;
};

export async function createPolarCheckout(
  env: Bindings,
  input: PolarCheckoutInput,
): Promise<PolarCheckoutResponse> {
  const apiUrl = env.POLAR_API_URL.replace(/\/+$/, "");

  const response = await fetch(`${apiUrl}/checkouts/`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env.POLAR_ACCESS_TOKEN}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      products: [input.productId],
      external_customer_id: input.userId,
      customer_email: input.email,
      success_url: `${env.FRONTEND_URL}/billing/success?checkout_id={CHECKOUT_ID}`,
      return_url: `${env.FRONTEND_URL}/pricing`,
      allow_trial: false,
      metadata: {
        app_name: "snapgallery",
        user_id: input.userId,
        plan_key: input.planKey,
      },
    }),
  });

  if (!response.ok) {
    const errorText = await response.text();

    console.error(
      "Polar checkout creation failed:",
      response.status,
      errorText,
    );

    throw new Error("Unable to create Polar checkout session");
  }

  const data = (await response.json()) as PolarCheckoutResponse;

  if (!data.id || !data.url) {
    throw new Error("Invalid checkout response from Polar");
  }

  return data;
}

export async function createPolarCustomerPortalSession(
  env: Bindings,
  customerId: string,
) {
  const response = await fetch(`${env.POLAR_API_URL}/customer-sessions/`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env.POLAR_ACCESS_TOKEN}`,
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({
      customer_id: customerId,
      return_url: `${env.FRONTEND_URL}/settings/billing`,
    }),
  });

  const result = (await response.json()) as {
    customer_portal_url?: string;
    expires_at?: string;
    detail?: unknown;
  };

  if (!response.ok || !result.customer_portal_url) {
    throw new Error(
      `Polar customer portal error (${response.status}): ${JSON.stringify(result.detail ?? result)}`,
    );
  }

  return {
    url: result.customer_portal_url,
    expiresAt: result.expires_at,
  };
}
