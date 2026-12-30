import { AsyncLocalStorage } from "node:async_hooks";

export interface R2ObjectLike {
  arrayBuffer(): Promise<ArrayBuffer>;
}

export interface R2BucketLike {
  put(
    key: string,
    value: ArrayBuffer | ArrayBufferView | string | ReadableStream | Blob,
    options?: {
      httpMetadata?: { contentType?: string; cacheControl?: string };
    },
  ): Promise<unknown>;
  get(key: string): Promise<R2ObjectLike | null>;
  head(key: string): Promise<unknown | null>;
  delete(key: string): Promise<void>;
}

export type WorkerRequestContext = {
  hyperdriveFreshUrl?: string;
  hyperdriveCachedUrl?: string;
  hasHyperdriveCached?: boolean;
  mediaBucket?: R2BucketLike;
  waitUntil?: (promise: Promise<unknown>) => void;
};

const workerContextStorage = new AsyncLocalStorage<WorkerRequestContext>();

export function runWithWorkerContext<T>(
  context: WorkerRequestContext,
  fn: () => T,
): T {
  return workerContextStorage.run(context, fn);
}

export function getWorkerContext(): WorkerRequestContext | undefined {
  return workerContextStorage.getStore();
}
