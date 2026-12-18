import { resolve } from "node:path";
import { defineConfig, loadEnv } from "vite";
import { cloudflare } from "@cloudflare/vite-plugin";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import { nitro } from "nitro/vite";
import viteReact from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

// Both apps share the repository root's .env.local / .env.
const envDir = resolve(import.meta.dirname, "../..");

export default defineConfig(({ command, mode }) => {
  // Server modules read process.env. In development Vite only exposes VITE_*
  // to the browser, so loading the whole file here never leaks a secret.
  if (command === "serve") {
    for (const [key, value] of Object.entries(loadEnv(mode, envDir, "")))
      if (process.env[key] === undefined) process.env[key] = value;
  }
  const isCloudflareTarget =
    process.env.BUILD_TARGET === "cloudflare" ||
    Boolean(process.env.CLOUDFLARE_ENV);

  // The dev server listens on WEB_URL's port, so the origin the API trusts
  // and the address you open always match.
  const port =
    Number(new URL(process.env.WEB_URL || "http://localhost:3000").port) ||
    3000;
  return {
    envDir,
    resolve: { tsconfigPaths: true },
    server: { port, strictPort: true, host: true },
    // Keep node-server Nitro preset for local Docker / Playwright E2E builds.
    // Pass BUILD_TARGET=cloudflare (pnpm build:cf) to emit a Cloudflare Workers bundle.
    ...(isCloudflareTarget
      ? {}
      : {
          nitro: {
            preset: process.env.NITRO_PRESET || "node-server",
            rolldownConfig: {
              // Libraries ship RSC "use client" directives; this app has no server
              // components, so the bundler's notice about dropping them is noise.
              onwarn(
                warning: { code?: string },
                warn: (warning: never) => void,
              ) {
                if (warning.code === "MODULE_LEVEL_DIRECTIVE") return;
                warn(warning as never);
              },
            },
          },
        }),
    plugins: [
      ...(isCloudflareTarget
        ? [cloudflare({ viteEnvironment: { name: "ssr" } })]
        : []),
      tailwindcss(),
      tanstackStart(),
      ...(!isCloudflareTarget && command === "build" ? [nitro()] : []),
      // React's plugin must come after Start's.
      viteReact(),
    ],
  };
});
