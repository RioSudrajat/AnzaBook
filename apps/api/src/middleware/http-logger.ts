import type { RequestHandler } from "express";
import type { Logger } from "../lib/logger";
import { getRequestContext } from "../lib/request-context";

const isWorkersRuntime =
  typeof navigator !== "undefined" &&
  navigator.userAgent === "Cloudflare-Workers";

type HttpLoggerOptions = {
  logger: Logger;
  safeUrl: (url: string) => string;
};

// Lightweight access logger replacing pino-http because Wrangler bundles pino's
// browser build, which omits pino.symbols required by pino-http at import time.
export function createHttpLogger({
  logger,
  safeUrl,
}: HttpLoggerOptions): RequestHandler {
  return (req, res, next) => {
    const start = Date.now();
    const requestContext = getRequestContext();
    let logged = false;

    const writeLog = (aborted: boolean) => {
      if (logged) return;
      logged = true;

      const url = safeUrl(req.originalUrl ?? req.url ?? "");
      const statusCode = res.statusCode;
      const err = res.err;
      const responseTime = Math.round(Date.now() - start);
      const isHealth = (req.originalUrl ?? req.url ?? "").startsWith(
        "/api/health",
      );

      const level =
        err || statusCode >= 500
          ? "error"
          : aborted || statusCode >= 400
            ? "warn"
            : isHealth
              ? "debug"
              : "info";

      // Node pino adds reqId/userId via mixin; pino's browser build ignores mixin.
      const correlation = isWorkersRuntime
        ? {
            ...(requestContext?.reqId ? { reqId: requestContext.reqId } : {}),
            ...(requestContext?.userId
              ? { userId: requestContext.userId }
              : {}),
          }
        : undefined;

      const payload = {
        ...correlation,
        req: {
          method: req.method,
          url,
          remoteAddress: req.socket?.remoteAddress,
        },
        res: { statusCode },
        ...(err ? { err } : {}),
        responseTime,
      };

      const message =
        level === "error"
          ? `${req.method} ${url} ${statusCode}`
          : `${req.method} ${url} ${statusCode} ${responseTime}ms`;

      logger[level](payload, message);
    };

    res.once("finish", () => writeLog(false));
    res.once("close", () => {
      if (!res.writableEnded) writeLog(true);
    });
    next();
  };
}
