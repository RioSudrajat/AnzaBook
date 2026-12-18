import type { IncomingMessage } from "node:http";
import express, { type Request } from "express";
import cors from "cors";
import helmet from "helmet";
import { pinoHttp } from "pino-http";
import { toNodeHandler } from "better-auth/node";
import { env, trustProxySetting } from "./config/env";
import { auth, CLIENT_IP_HEADER } from "./lib/auth";
import { logger as defaultLogger, type Logger } from "./lib/logger";
import { requestContext } from "./lib/request-context";
import { limitAuthBody } from "./middleware/body";
import { errorHandler, notFound } from "./middleware/error-handler";
import { apiRouter } from "./routes";

export const SENSITIVE_QUERY =
  /token|code|secret|password|signature|key|lat|lng|latitude|longitude|minLat|maxLat|minLng|maxLng/i;

// Path plus query, with values of credential-like parameters (Better Auth's
// verification tokens, OAuth codes) and ephemeral GPS coordinates (UU PDP)
// blanked out before they reach a log.
export function safeUrl(url: string) {
  const [path, query] = url.split("?", 2);
  if (!query) return path;
  const params = new URLSearchParams(query);
  for (const key of params.keys())
    if (SENSITIVE_QUERY.test(key)) params.set(key, "[redacted]");
  return `${path}?${params.toString()}`;
}

function originalUrl(req: IncomingMessage) {
  return (req as Partial<Request>).originalUrl ?? req.url ?? "";
}

export function createApp({
  logger = defaultLogger,
}: { logger?: Logger } = {}) {
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", trustProxySetting());

  app.use(
    helmet({
      // The web app is a different origin on the same site.
      crossOriginResourcePolicy: { policy: "same-site" },
    }),
  );

  // Request ID + AsyncLocalStorage first, so every later log line (including
  // the access log below and anything a service writes) carries reqId.
  app.use(requestContext);
  app.use(
    pinoHttp({
      logger,
      genReqId: (req) => req.id,
      // The logger's mixin already adds reqId/userId; keep the request object small.
      serializers: {
        req: (req) => ({
          method: req.method,
          url: safeUrl(req.originalUrl ?? req.url),
          remoteAddress: req.remoteAddress,
        }),
        res: (res) => ({ statusCode: res.statusCode }),
      },
      customLogLevel: (req, res, err) => {
        if (err || res.statusCode >= 500) return "error";
        if (res.statusCode >= 400) return "warn";
        // Liveness probes would flood the log at info. Routers rewrite
        // req.url, so match on the original path.
        if (originalUrl(req).startsWith("/api/health")) return "debug";
        return "info";
      },
      customSuccessMessage: (req, res, responseTime) =>
        `${req.method} ${safeUrl(originalUrl(req))} ${res.statusCode} ${Math.round(responseTime)}ms`,
      customErrorMessage: (req, res) =>
        `${req.method} ${safeUrl(originalUrl(req))} ${res.statusCode}`,
    }),
  );

  // The browser calls the API from WEB_URL (plus TRUSTED_ORIGINS) with
  // cookies. Other origins get no CORS headers, so browsers block them.
  app.use(
    cors({
      origin: env.trustedOrigins,
      credentials: true,
      methods: ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
      exposedHeaders: [
        "X-Request-Id",
        "Location",
        "Content-Disposition",
        "X-Export-Truncated",
        "X-Total-Count",
      ],
      maxAge: 600,
    }),
  );

  // Better Auth sees only headers, not the socket. Hand it the client IP
  // Express resolved (honoring TRUST_PROXY) in a header we always overwrite,
  // so its per-IP rate limits work and cannot be spoofed by the client.
  app.use((req, _res, next) => {
    req.headers[CLIENT_IP_HEADER] = req.ip ?? req.socket.remoteAddress ?? "";
    next();
  });

  // Block Better Auth's built-in admin HTTP endpoints (including collapsed slashes
  // or percent-encoded path variations) so all staff mutations stay audited.
  app.use((req, res, next) => {
    if (req.path.toLowerCase().includes("auth")) {
      let decoded = req.path;
      try {
        decoded = decodeURIComponent(req.path);
      } catch {
        notFound(req, res, next);
        return;
      }
      const normalized = decoded.replace(/\/+/g, "/").toLowerCase();
      if (
        normalized === "/api/auth/admin" ||
        normalized.startsWith("/api/auth/admin/")
      ) {
        notFound(req, res, next);
        return;
      }
    }
    next();
  });

  app.all("/api/auth/admin", notFound);
  app.all("/api/auth/admin/*splat", notFound);

  // Better Auth owns /api/auth/*: sign-up, sign-in, session, sign-out.
  // It reads the raw body itself, so no JSON parser may run before it, and
  // limitAuthBody caps that body's size first.
  app.all("/api/auth/*splat", limitAuthBody, toNodeHandler(auth));

  app.use("/api", apiRouter);

  app.use(notFound);
  app.use(errorHandler);
  return app;
}
