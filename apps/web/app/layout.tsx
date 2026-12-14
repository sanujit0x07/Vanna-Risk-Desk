import type { Metadata, Viewport } from "next";
import "./globals.css";
import { Nav } from "@/components/Nav";
import { ThemeToggle, themeScript } from "@/components/ThemeToggle";
import { Logo } from "@/components/ui";

const SITE_URL = process.env.SITE_URL ?? "http://localhost:3001";
const DESCRIPTION =
  "Lending parameters for Solana tokens: max LTV, liquidation threshold, bonus and supply cap, proven with a year-long bad-debt replay and published onchain for Vanna.";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: "Risk Desk by Vanna", template: "%s · Risk Desk" },
  description: DESCRIPTION,
  applicationName: "Risk Desk",
  authors: [{ name: "Vanna Finance", url: "https://vanna.finance" }],
  creator: "Vanna Finance",
  publisher: "Vanna Finance",
  keywords: ["Vanna", "Solana", "lending", "risk parameters", "LTV", "liquidation", "DeFi", "collateral", "bad debt"],
  category: "finance",
  alternates: { canonical: "/" },
  openGraph: {
    type: "website",
    siteName: "Risk Desk",
    title: "Risk Desk by Vanna",
    description: DESCRIPTION,
    url: "/",
    locale: "en_US",
  },
  twitter: {
    card: "summary_large_image",
    title: "Risk Desk by Vanna",
    description: DESCRIPTION,
    site: "@vannafinance",
  },
  formatDetection: { telephone: false, address: false, email: false },
  manifest: "/manifest.webmanifest",
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#111111" },
  ],
  colorScheme: "light dark",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="min-h-screen antialiased">
        <header className="sticky top-0 z-20 border-b border-line bg-surface/90 backdrop-blur">
          <div className="mx-auto flex h-16 max-w-6xl items-center gap-8 px-4 sm:px-6">
            <a href="/" aria-label="Risk Desk home">
              <Logo />
            </a>
            <Nav />
            <div className="ml-auto">
              <ThemeToggle />
            </div>
          </div>
        </header>
        <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-10">{children}</main>
      </body>
    </html>
  );
}
