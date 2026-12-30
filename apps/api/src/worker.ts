import http from "node:http";
import { handleAsNodeRequest } from "cloudflare:node";
import { runWithWorkerContext } from "./lib/worker-context";

const WORKER_SERVER_PORT = 8787;

type WorkerEnv = Env & {
  DATABASE_URL?: string;
};

let serverReadyPromise: Promise<void> | null = null;

function ensureProcessEnv(env: WorkerEnv) {
  // Ensure env.ts schema validation sees a valid Postgres URL when only Hyperdrive is bound.
  if (!process.env.DATABASE_URL && env.HYPERDRIVE_FRESH?.connectionString) {
    process.env.DATABASE_URL = env.HYPERDRIVE_FRESH.connectionString;
  }
}

async function ensureServerListening(env: WorkerEnv): Promise<void> {
  if (!serverReadyPromise) {
    serverReadyPromise = (async () => {
      ensureProcessEnv(env);
      const { createApp } = await import("./app");
      const app = createApp();
      const server = http.createServer(app);
      await new Promise<void>((resolve) => {
        server.listen(WORKER_SERVER_PORT, () => resolve());
      });
    })().catch((err) => {
      serverReadyPromise = null;
      throw err;
    });
  }
  await serverReadyPromise;
}

export default {
  async fetch(
    request: Request,
    env: WorkerEnv,
    ctx: ExecutionContext,
  ): Promise<Response> {
    ensureProcessEnv(env);
    await ensureServerListening(env);
    return runWithWorkerContext(
      {
        hyperdriveFreshUrl: env.HYPERDRIVE_FRESH?.connectionString,
        hyperdriveCachedUrl:
          env.HYPERDRIVE_CACHED?.connectionString ??
          env.HYPERDRIVE_FRESH?.connectionString,
        hasHyperdriveCached: Boolean(env.HYPERDRIVE_CACHED?.connectionString),
        mediaBucket: env.MEDIA_BUCKET,
        waitUntil: (promise) => ctx.waitUntil(promise),
      },
      () => handleAsNodeRequest(WORKER_SERVER_PORT, request, env, ctx),
    );
  },
} satisfies ExportedHandler<Env>;
