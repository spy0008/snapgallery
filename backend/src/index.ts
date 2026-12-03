import { Hono } from "hono";
import { cors } from "hono/cors";
import { AppError } from "./utils/app-error";
import { errorResponse } from "./utils/response";
import auth from "./routes/auth";
import profile from "./routes/profile";
import galleries from "./routes/galleries";
import client from "./routes/client";
import media from "./routes/media";
import health from "./routes/health";
import billing from "./routes/billing";
import polarWebhook from "./routes/webhooks/polar";
import photographerFeedback from "./routes/photographer-feedback";
import type { AppEnv } from "./types/env";
import { validateEnv } from "./config/env";

const app = new Hono<AppEnv>();

app.use(
  "*",
  cors({
    origin: ["http://localhost:5173"],
    allowMethods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowHeaders: ["Content-Type", "Authorization"],
  }),
);

app.use("*", async (c, next) => {
  const result = validateEnv(c.env);

  if (!result.success) {
    console.error(
      "Invalid backend environment configuration:",
      result.error.issues.map((issue) => ({
        field: issue.path.join("."),
        message: issue.message,
      })),
    );

    return c.json(
      {
        success: false,
        error: {
          code: "CONFIGURATION_ERROR",
          message: "Backend configuration is incomplete",
        },
      },
      500,
    );
  }

  await next();
});

app.get("/", (c) => {
  return c.json({
    name: "SnapGallery API",
    version: "1.0.0",
    status: "running",
  });
});

app.route("/api/health", health);
app.route("/api/auth", auth);
app.route("/api/profile", profile);
app.route("/api/galleries", galleries);
app.route("/api/media", media);
app.route("/api/client", client);
app.route("/api/billing", billing);
app.route("/api/webhooks/polar", polarWebhook);
app.route("/api/photographer-feedback", photographerFeedback);

app.notFound((c) => {
  return c.json(
    {
      success: false,
      error: {
        code: "NOT_FOUND",
        message: "API endpoint not found",
      },
    },
    404,
  );
});

app.onError((err, c) => {
  if (err instanceof AppError) {
    return errorResponse(
      c,
      err.code,
      err.message,
      err.statusCode as 400 | 401 | 403 | 404 | 409 | 422 | 429 | 500 | 503,
    );
  }

  console.error("Unhandled API error:", err);

  return errorResponse(
    c,
    "INTERNAL_SERVER_ERROR",
    "An unexpected error occurred",
    500,
  );
});

export default app;
