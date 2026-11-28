import type { Metadata, Viewport } from "next";
import { didot, gotham } from "./fonts";
import "./globals.css";
import { PostHogProvider } from "./providers/posthog-provider";

const SITE_URL = "https://rain-or-rainier.netlify.app";
const SITE_DESCRIPTION =
  "Is it raining, or is Rainier out? Real-time Seattle weather and Mount Rainier visibility, scored from NWS and METAR.";
const OG_IMAGE_ALT =
  "Seattle skyline and Mount Rainier in golden-hour light with the headline: Seattle, Rainier is Out.";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: "Rain or Rainier | Seattle Weather",
  description: SITE_DESCRIPTION,
  alternates: {
    canonical: "/",
  },
  keywords: ["Seattle weather", "Mount Rainier", "rain", "Pacific Northwest", "Seattle", "weather"],
  authors: [{ name: "Ryan", url: "https://x.com/rywigs" }],
  openGraph: {
    title: "Rain or Rainier",
    description: SITE_DESCRIPTION,
    url: SITE_URL,
    siteName: "Rain or Rainier",
    locale: "en_US",
    type: "website",
    images: [
      {
        url: "/og-image.png",
        width: 1200,
        height: 630,
        alt: OG_IMAGE_ALT,
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "Rain or Rainier",
    description: SITE_DESCRIPTION,
    creator: "@rywigs",
    images: [
      {
        url: "/og-image.png",
        alt: OG_IMAGE_ALT,
      },
    ],
  },
  icons: {
    icon: "/favicon.ico",
    apple: "/images/apple-touch-icon.png",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#1c222b",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${didot.variable} ${gotham.variable}`}>
      <body className="antialiased">
        <PostHogProvider>{children}</PostHogProvider>
      </body>
    </html>
  );
}
