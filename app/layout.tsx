import type { Metadata, Viewport } from "next";
import { Atkinson_Hyperlegible_Next, Martian_Mono, Special_Gothic } from "next/font/google";
import { Header } from "@/components/header";
import { Mark } from "@/components/server-iris";
import { SITE_URL } from "@/lib/site";
import "@/styles/tokens.css";
import "@/styles/base.css";
import "@/styles/components.css";
import "@/styles/pages.css";

const display = Special_Gothic({ subsets: ["latin"], variable: "--font-special-gothic", adjustFontFallback: false });
const text = Atkinson_Hyperlegible_Next({ subsets: ["latin"], variable: "--font-atkinson", adjustFontFallback: false });
const data = Martian_Mono({ subsets: ["latin"], variable: "--font-martian", axes: ["wdth"] });

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: "Sentinel: security scores for MCP servers", template: "%s | Sentinel" },
  description: "Paste a GitHub repository and see what an MCP server can access, which secrets it leaks and which dependencies are vulnerable.",
  twitter: { card: "summary_large_image" },
};

export const viewport: Viewport = { themeColor: "#dee2d9" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${display.variable} ${text.variable} ${data.variable}`}>
      <body>
        <a className="skip" href="#main">Skip to content</a>
        <Header />
        <main id="main">{children}</main>
        <footer className="foot">
          <div>
            <p className="brand"><Mark /><span>Sentinel</span></p>
            <p className="data soft">$SNTL</p>
          </div>
          <p>No token contract has been published on this site. Treat any address you see elsewhere as unverified.</p>
        </footer>
      </body>
    </html>
  );
}
