import { readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
    plugins: [react()],
    resolve: {
        alias: {
            "@": fileURLToPath(new URL("./src", import.meta.url)),
        },
    },
    test: {
        environment: "jsdom",
        // as next.config.ts does when the site is built
        env: { PREVIEW_FILES: readdirSync("public/previews").join("/") },
        setupFiles: ["./vitest.setup.tsx"],
        include: ["src/**/*.test.{ts,tsx}"],
        css: false,
        clearMocks: true,
        restoreMocks: true,
    },
});
