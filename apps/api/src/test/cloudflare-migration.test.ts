import { describe, expect, it } from "vitest";
import { authDestination } from "../../../web/src/lib/auth-destination";
import { databaseError } from "../db/connection";
import { WorkersR2StorageProvider, storeValidatedOgPng } from "../lib/storage";
import { runWithWorkerContext, type R2BucketLike } from "../lib/worker-context";

const MINIMAL_PNG = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
]);

function createFakeBucket(): R2BucketLike & {
  store: Map<string, Uint8Array>;
} {
  const store = new Map<string, Uint8Array>();
  return {
    store,
    async put(key, value) {
      if (value instanceof Uint8Array) {
        store.set(key, value);
      } else if (ArrayBuffer.isView(value)) {
        store.set(
          key,
          new Uint8Array(value.buffer, value.byteOffset, value.byteLength),
        );
      } else if (value instanceof ArrayBuffer) {
        store.set(key, new Uint8Array(value));
      } else if (typeof value === "string") {
        store.set(key, Buffer.from(value));
      }
    },
    async get(key) {
      const data = store.get(key);
      if (!data) return null;
      return {
        async arrayBuffer() {
          return data.buffer.slice(
            data.byteOffset,
            data.byteOffset + data.byteLength,
          ) as ArrayBuffer;
        },
      };
    },
    async head(key) {
      return store.has(key) ? { key } : null;
    },
    async delete(key) {
      store.delete(key);
    },
  };
}

describe("Cloudflare Workers R2 storage & OG validation", () => {
  it("stores, heads, reads, and deletes via WorkersR2StorageProvider", async () => {
    const bucket = createFakeBucket();
    const provider = new WorkersR2StorageProvider({
      bucket,
      publicDomain: "https://assets.avens.my.id/",
    });

    await provider.putObject(
      "og/books/laskar-pelangi.png",
      MINIMAL_PNG,
      "image/png",
    );
    expect(await provider.headObject("og/books/laskar-pelangi.png")).toBe(true);
    expect(await provider.headObject("og/books/missing.png")).toBe(false);
    expect(provider.getPublicUrl("og/books/laskar-pelangi.png")).toBe(
      "https://assets.avens.my.id/og/books/laskar-pelangi.png",
    );

    const read = await provider.readObject("og/books/laskar-pelangi.png");
    expect(read?.equals(MINIMAL_PNG)).toBe(true);

    await provider.deleteObject("og/books/laskar-pelangi.png");
    expect(await provider.headObject("og/books/laskar-pelangi.png")).toBe(
      false,
    );
  });

  it("validates PNG magic bytes and og/ prefix in storeValidatedOgPng", async () => {
    const bucket = createFakeBucket();
    await runWithWorkerContext({ mediaBucket: bucket }, async () => {
      const stored = await storeValidatedOgPng(
        "og/events/diskusi-senja.png",
        MINIMAL_PNG,
      );
      expect(stored.key).toBe("og/events/diskusi-senja.png");
      expect(bucket.store.has("og/events/diskusi-senja.png")).toBe(true);

      await expect(
        storeValidatedOgPng("images/escape.png", MINIMAL_PNG),
      ).rejects.toMatchObject({ status: 400 });

      await expect(
        storeValidatedOgPng(
          "og/books/bad.png",
          Buffer.from("not-a-png-file!!"),
        ),
      ).rejects.toMatchObject({ status: 415 });
    });
  });
});

describe("authDestination expanded public routes", () => {
  it("allows safe deep links to events, posts, discussions, profiles, publishers, and communities", () => {
    expect(authDestination("/events/bedah-buku-jakarta")).toBe(
      "/events/bedah-buku-jakarta",
    );
    expect(authDestination("/post/quote/abc-123")).toBe("/post/quote/abc-123");
    expect(authDestination("/discussions/session/xyz-456")).toBe(
      "/discussions/session/xyz-456",
    );
    expect(authDestination("/u/rio.sudrajat")).toBe("/u/rio.sudrajat");
    expect(authDestination("/p/penerbit-rakyat")).toBe("/p/penerbit-rakyat");
    expect(authDestination("/c/klub-baca-bandung")).toBe(
      "/c/klub-baca-bandung",
    );
  });

  it("still rejects open redirects and unknown paths", () => {
    expect(authDestination("https://evil.example/app")).toBeUndefined();
    expect(authDestination("//evil.example/app")).toBeUndefined();
    expect(authDestination("/events/../../admin")).toBeUndefined();
    expect(authDestination("/post/unknown/123")).toBeUndefined();
  });
});

describe("databaseError timeout handling", () => {
  it("reports pg connectionTimeoutMillis errors as timeouts without leaking URLs", () => {
    const message = databaseError(
      new Error("Connection terminated due to connection timeout"),
    );
    expect(message).toContain("timed out");
    expect(message).not.toContain("postgres://");
  });
});
