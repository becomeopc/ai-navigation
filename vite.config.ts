import { fileURLToPath, URL } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const isCloudflareTarget =
  process.env.CF_TARGET === "1" || process.env.CLOUDFLARE_BUILD === "1";

export default defineConfig(async () => {
  const cfPlugins = isCloudflareTarget
    ? [(await import("@cloudflare/vite-plugin")).cloudflare({ viteEnvironment: { name: "ssr" } })]
    : [];

  return {
    base: "/",
    resolve: {
      alias: {
        "~": fileURLToPath(new URL("./src", import.meta.url)),
        ...(isCloudflareTarget
          ? {
              "@libsql/client": "@libsql/client/web",
            }
          : {}),
      },
    },
    server: {
      port: Number(process.env.PORT ?? 3000),
      strictPort: false,
      watch: {
        ignored: ["**/data/**", "**/.cloudflare/**"],
      },
    },
    environments: {
      ssr: {
        build: {
          minify: true,
          ...(isCloudflareTarget
            ? {}
            : {
                rollupOptions: {
                  external: [/^bun:/, "@libsql/client", "@libsql/hrana-client", "libsql"],
                },
              }),
        },
      },
    },
    plugins: [...cfPlugins, tailwindcss(), tanstackStart(), react()],
  };
});
