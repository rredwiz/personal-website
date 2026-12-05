import js from "@eslint/js";
import { defineConfig, globalIgnores } from "eslint/config";
import globals from "globals";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

export default defineConfig([
    ...nextVitals,
    ...nextTs,
    globalIgnores([
        ".next/**",
        "out/**",
        "build/**",
        "next-env.d.ts",
        "coverage/**",
    ]),
    // the sea: plain browser scripts, served as they are
    {
        files: ["public/sea/**/*.js"],
        ...js.configs.recommended,
        languageOptions: {
            sourceType: "script",
            globals: globals.browser,
        },
        rules: {
            ...js.configs.recommended.rules,
            // storage can be switched off; there is nothing to do about it
            "no-empty": ["error", { allowEmptyCatch: true }],
        },
    },
]);
