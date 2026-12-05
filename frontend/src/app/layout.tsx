import type { Metadata, Viewport } from "next";
import { Geist } from "next/font/google";
import { Analytics } from "@vercel/analytics/next";
import { BEFORE_PAINT } from "@/lib/theme";
import "./globals.css";

const SITE_URL = "https://andster.dev";
const TITLE = "andrew's site";
const DESCRIPTION = "my personal portfolio and website.";

// downloaded when the site is built and served from it, so visitors ask nobody else
const geist = Geist({
    subsets: ["latin"],
    weight: ["400", "500"],
    variable: "--font-geist",
});

export const metadata: Metadata = {
    metadataBase: new URL(SITE_URL),
    title: TITLE,
    description: DESCRIPTION,
    openGraph: {
        title: TITLE,
        description: DESCRIPTION,
        url: SITE_URL,
        siteName: TITLE,
        type: "website",
    },
};

export const viewport: Viewport = {
    themeColor: "#ffffff",
};

export default function RootLayout({
    children,
}: Readonly<{
    children: React.ReactNode;
}>) {
    return (
        // the script below sets the theme before React arrives, hence the suppression
        <html lang="en" className={geist.variable} suppressHydrationWarning>
            <head>
                <script dangerouslySetInnerHTML={{ __html: BEFORE_PAINT }} />
            </head>
            <body>
                {children}
                <Analytics />
            </body>
        </html>
    );
}
