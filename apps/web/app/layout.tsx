import type { Metadata } from "next";
import "./globals.css";
import { Nav } from "@/components/Nav";

export const metadata: Metadata = {
  title: "Risk Desk",
  description: "Lending parameters for Solana tokens, backed by a bad-debt replay and published onchain for Vanna.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased">
        <header className="border-b border-line bg-white">
          <div className="mx-auto flex h-16 max-w-6xl items-center gap-8 px-6">
            <a href="/" className="flex items-baseline gap-2">
              <span className="text-[20px] font-semibold tracking-tight">Risk Desk</span>
              <span className="text-[12px] text-paragraph">by Vanna</span>
            </a>
            <Nav />
          </div>
        </header>
        <main className="mx-auto max-w-6xl px-6 py-10">{children}</main>
      </body>
    </html>
  );
}
