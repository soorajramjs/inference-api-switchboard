import type { Metadata } from "next";
import { IBM_Plex_Mono, IBM_Plex_Sans_Condensed } from "next/font/google";
import "./globals.css";

const mono = IBM_Plex_Mono({ subsets: ["latin"], weight: ["400", "600"], variable: "--mono" });
const sans = IBM_Plex_Sans_Condensed({ subsets: ["latin"], weight: ["400", "600", "700"], variable: "--sans" });

export const metadata: Metadata = {
  title: "Inference Switchboard · by Sooraj Ram",
  description: "One endpoint for every app: routes AI calls across free providers with fallback, quotas and alerts. By Sooraj Ram.",
  authors: [{ name: "Sooraj Ram", url: "https://github.com/soorajramjs" }],
};

// Tells search engines who made this and which profiles are the same person.
const MADE_BY = {"@context": "https://schema.org", "@type": "WebApplication", "name": "Inference Switchboard", "author": {"@type": "Person", "name": "Sooraj Ram", "url": "https://github.com/soorajramjs", "sameAs": ["https://github.com/soorajramjs", "https://www.linkedin.com/in/sooraj-ram-4a206a162", "https://medium.com/@nytt_liv"]}};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${mono.variable} ${sans.variable}`}>
      <body><script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(MADE_BY) }} />
        {children}
        <footer className="byline">By <a href="https://github.com/soorajramjs" target="_blank" rel="me noopener" style={{ textDecoration: "underline", color: "inherit" }}>Sooraj Ram</a> · <a href="https://www.linkedin.com/in/sooraj-ram-4a206a162" target="_blank" rel="me noopener" style={{ textDecoration: "underline", color: "inherit" }}>LinkedIn</a> · <a href="https://medium.com/@nytt_liv" target="_blank" rel="me noopener" style={{ textDecoration: "underline", color: "inherit" }}>Medium</a></footer>
      </body>
    </html>
  );
}
