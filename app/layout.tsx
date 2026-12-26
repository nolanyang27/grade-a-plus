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
  title: { default: "Bellcurve", template: "%s · Bellcurve" },
  metadataBase: new URL(process.env.SITE_URL ?? "https://bellcurve-bcp.vercel.app"),
  description: DESCRIPTION,
  // What a link looks like in Messages. The picture is app/opengraph-image.png.
  openGraph: { type: "website", siteName: "Bellcurve", title: "Bellcurve", description: DESCRIPTION },
  twitter: { card: "summary_large_image", title: "Bellcurve", description: DESCRIPTION },
  // Search engines may list only the pages anyone can open: landing, about, and the policies.
  robots: { index: false, follow: false },
};

/** Light, unless the student picked Dark or System in Settings. */
const chosenTheme = async () => {
  const theme = (await cookies()).get("theme")?.value;
  return theme === "dark" || theme === "system" ? theme : "light";
};
const [WHITE, BLACK] = ["#ffffff", "#0a0a0a"];
export async function generateViewport(): Promise<Viewport> {
  const theme = await chosenTheme();
  if (theme !== "system") return { themeColor: theme === "dark" ? BLACK : WHITE };
  return {
    themeColor: [
      { media: "(prefers-color-scheme: light)", color: WHITE },
      { media: "(prefers-color-scheme: dark)", color: BLACK },
    ],
  };
}

export default async function RootLayout({ children }: LayoutProps<"/">) {
  // Reading headers keeps every page per-request, which the CSP nonce needs.
  await headers();
  const theme = await chosenTheme();
  const motion = (await cookies()).get("motion")?.value;
  return (
    <html
      lang="en"
      data-theme={theme === "system" ? undefined : theme}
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
