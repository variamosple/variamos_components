/// <reference types="vitest/config" />
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import dts from "vite-plugin-dts";

const fromRoot = (path: string) =>
  fileURLToPath(new URL(path, import.meta.url));

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    dts({
      tsconfigPath: fromRoot("tsconfig.lib.json"),
      entryRoot: fromRoot("lib"),
      include: ["lib"],
      // Tests are not part of the published package
      exclude: ["lib/**/*.test.ts", "lib/**/*.test.tsx"],
    }),
  ],
  build: {
    copyPublicDir: false,
    // Consolidate component styles into dist/styles.css (imported explicitly via
    // "@variamosple/variamos-components/styles.css") so JS entry points stay
    // importable in Node ESM without a CSS loader.
    cssCodeSplit: false,
    lib: {
      entry: {
        index: fromRoot("lib/index.ts"),
        session: fromRoot("lib/session.ts"),
        notifications: fromRoot("lib/notifications.ts"),
        layout: fromRoot("lib/layout.ts"),
        ui: fromRoot("lib/ui.ts"),
      },
      formats: ["es"],
      cssFileName: "styles",
    },
    rollupOptions: {
      external: (id) => {
        // Every peer dependency (including optional socket.io-client) stays
        // external so applications control versions and avoid duplicate copies.
        const isPackage =
          /^(react|react-dom|react-bootstrap|react-bootstrap-icons|socket\.io-client)(\/.*)?$/.test(
            id,
          );
        const isNodeModule =
          /\/node_modules\/(react|react-dom|react-bootstrap|react-bootstrap-icons|socket\.io-client)\//.test(
            id,
          );
        return isPackage || isNodeModule;
      },
      output: {
        entryFileNames: "[name].js",
        chunkFileNames: "chunks/[name]-[hash].js",
        assetFileNames: (assetInfo) =>
          assetInfo.names?.some((name) => name.endsWith(".css"))
            ? "styles.css"
            : "assets/[name][extname]",
        globals: {
          react: "React",
          "react-dom": "ReactDOM",
        },
      },
    },
  },
  test: {
    // The components run in a browser, so tests render them in jsdom
    environment: "jsdom",
    setupFiles: ["./vitest.setup.ts"],
    // Since Node 25, Node has its own localStorage, undefined without a
    // storage file, and Vitest keeps it instead of the one of jsdom
    execArgv: ["--no-experimental-webstorage"],
    unstubGlobals: true,
    unstubEnvs: true,
    coverage: {
      provider: "v8",
      // Every file of the library, tested or not
      include: ["lib/**/*.{ts,tsx}"],
      exclude: [
        "lib/**/*.d.ts",
        "lib/**/*.test.{ts,tsx}",
        "lib/**/index.ts",
        "lib/session.ts",
        "lib/layout.ts",
        "lib/ui.ts",
        "lib/notifications.ts",
      ],
      // A summary in the terminal: no report file to keep out of git
      reporter: ["text-summary"],
      // Just under the measure of 2026-11-23 (94.02 / 85.64 / 94.29 / 95.02).
      // Raise them, never lower them.
      thresholds: {
        statements: 93,
        branches: 84,
        functions: 93,
        lines: 94,
      },
    },
  },
});
