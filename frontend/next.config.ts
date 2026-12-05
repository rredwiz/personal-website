import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import type { NextConfig } from "next";

// the pictures for the cards over links (src/lib/peek.ts): whatever is in public/previews
const PREVIEWS = join(process.cwd(), "public", "previews");

/** Sent with every response. Vercel already adds Strict-Transport-Security. */
const SECURITY_HEADERS = [
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    // Nobody should be able to frame the site (clickjacking).
    { key: "X-Frame-Options", value: "DENY" },
    { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
    {
        key: "Permissions-Policy",
        value: "camera=(), microphone=(), geolocation=()",
    },
];

const nextConfig: NextConfig = {
    poweredByHeader: false,
    env: {
        PREVIEW_FILES: existsSync(PREVIEWS)
            ? readdirSync(PREVIEWS).join("/")
            : "",
    },
    async headers() {
        return [{ source: "/:path*", headers: SECURITY_HEADERS }];
    },
    async redirects() {
        return [
            // projects were a page of their own; now they are a section
            {
                source: "/projects",
                destination: "/?open=projects",
                permanent: false,
            },
        ];
    },
};

export default nextConfig;
