import assert from "node:assert/strict";
import test from "node:test";
import { parseTestArgs } from "../scripts/test-args.mjs";

test("e2e mode defaults to full build and empty playwright args", () => {
  assert.deepEqual(parseTestArgs("e2e", []), {
    skipBuild: false,
    forwardedArgs: [],
  });
});

test("e2e mode strips leading pnpm -- separator and forwards playwright args", () => {
  assert.deepEqual(
    parseTestArgs("e2e", [
      "--",
      "e2e/reader-slide.spec.ts",
      "--last-failed",
      "--shard=1/2",
    ]),
    {
      skipBuild: false,
      forwardedArgs: [
        "e2e/reader-slide.spec.ts",
        "--last-failed",
        "--shard=1/2",
      ],
    },
  );
});

test("e2e mode extracts --skip-build without forwarding it to playwright", () => {
  assert.deepEqual(
    parseTestArgs("e2e", ["--skip-build", "--grep", "DRM", "--last-failed"]),
    {
      skipBuild: true,
      forwardedArgs: ["--grep", "DRM", "--last-failed"],
    },
  );
});

test("unit mode forwards vitest filter args and strips leading --", () => {
  assert.deepEqual(parseTestArgs("unit", ["--", "src/test/drm.test.ts"]), {
    skipBuild: false,
    forwardedArgs: ["src/test/drm.test.ts"],
  });
});
