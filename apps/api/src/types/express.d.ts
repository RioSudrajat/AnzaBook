import type { AuthSession } from "../lib/auth";

declare global {
  namespace Express {
    interface Request {
      // Set by requireAuth after an authoritative Better Auth session lookup.
      auth?: AuthSession;
      // Set by requestContext for end-to-end request correlation.
      id?: string;
    }
    interface Response {
      // Set by errorHandler so httpLogger records unexpected errors once.
      err?: Error;
    }
  }
}

export {};
