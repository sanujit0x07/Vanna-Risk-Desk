import type { Metadata } from "next";
import "./globals.css";
import { Nav } from "@/components/Nav";
import { ThemeToggle, themeScript } from "@/components/ThemeToggle";

export const metadata: Metadata = {
  title: "Risk Desk",
  description: "Lending parameters for Solana tokens, backed by a bad-debt replay and published onchain for Vanna.",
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
            <a href="/" className="flex items-center gap-2.5">
              <span aria-hidden className="inline-flex size-8 items-center justify-center rounded-lg bg-violet-500 text-[13px] font-bold text-white">
                RD
              </span>
              <span className="flex flex-col leading-tight">
                <span className="text-[16px] font-semibold tracking-tight">Risk Desk</span>
                <span className="text-[11px] text-paragraph">by Vanna</span>
              </span>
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
