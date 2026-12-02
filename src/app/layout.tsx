import type { Metadata, Viewport } from "next";
import { homeDescription, homeTitle, ogImages, siteName, siteUrl } from "@/lib/site";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: siteUrl,
  title: { default: homeTitle, template: `%s | ${siteName}` },
  description: homeDescription,
  applicationName: siteName,
  openGraph: { type: "website", siteName, locale: "en_GB", title: homeTitle, description: homeDescription, images: [ogImages.home] },
  twitter: { card: "summary_large_image", title: homeTitle, description: homeDescription, images: [ogImages.home.url] },
};
export const viewport: Viewport = { themeColor: "#050505", colorScheme: "dark" };
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="en-GB" className="dark"><body>{children}</body></html>;
}
