import type { Metadata } from "next";
import { IBM_Plex_Mono, IBM_Plex_Sans_Condensed } from "next/font/google";
import "./globals.css";

const mono = IBM_Plex_Mono({ subsets: ["latin"], weight: ["400", "600"], variable: "--mono" });
const sans = IBM_Plex_Sans_Condensed({ subsets: ["latin"], weight: ["400", "600", "700"], variable: "--sans" });

export const metadata: Metadata = {
  title: "Inference Switchboard",
  description: "One endpoint for every app: routes AI calls across free providers with fallback, quotas and alerts. By Sooraj Ram.",
  authors: [{ name: "Sooraj Ram" }],
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${mono.variable} ${sans.variable}`}>
      <body>
        {children}
        <footer className="byline">By Sooraj Ram</footer>
      </body>
    </html>
  );
}
