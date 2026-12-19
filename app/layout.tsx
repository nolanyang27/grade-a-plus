import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono, Source_Serif_4 } from "next/font/google";
import { cookies, headers } from "next/headers";
import { Analytics } from "@vercel/analytics/next";
import { Offline } from "@/components/shell/offline";
import { ToastProvider } from "@/components/ui/toast";
import "./globals.css";

const geist = Geist({ variable: "--font-geist", subsets: ["latin"], display: "swap" });
const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
  display: "swap",
  preload: false,
});
const sourceSerif = Source_Serif_4({
  variable: "--font-source-serif",
  subsets: ["latin"],
  display: "swap",
  preload: false,
});

const DESCRIPTION = "A comprehensive study tool built for Bellarmine students";
export const metadata: Metadata = {
  title: { default: "Grade A+", template: "%s · Grade A+" },
  metadataBase: new URL(process.env.SITE_URL ?? "https://grade-aplus.vercel.app"),
  description: DESCRIPTION,
  // What a link looks like in Messages. The picture is app/opengraph-image.png.
  openGraph: { type: "website", siteName: "Grade A+", title: "Grade A+", description: DESCRIPTION },
  twitter: { card: "summary_large_image", title: "Grade A+", description: DESCRIPTION },
  // Search engines may list only the pages anyone can open: landing, about, and the policies.
  robots: { index: false, follow: false },
};
export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#0a0a0a" },
  ],
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  // Reading headers keeps every page per-request, which the CSP nonce needs.
  await headers();
  const jar = await cookies();
  const theme = jar.get("theme")?.value;
  const motion = jar.get("motion")?.value;
  return (
    <html
      lang="en"
      data-theme={theme === "light" || theme === "dark" ? theme : undefined}
      data-motion={motion === "reduce" || motion === "full" ? motion : undefined}
      className={`${geist.variable} ${geistMono.variable} ${sourceSerif.variable}`}
    >
      <body className="flex min-h-dvh flex-col">
        <ToastProvider>
          <Offline />
          {children}
        </ToastProvider>
        {process.env.VERCEL && <Analytics />}
      </body>
    </html>
  );
}
