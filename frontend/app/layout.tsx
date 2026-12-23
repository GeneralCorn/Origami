import type { Metadata } from "next";
import { Bricolage_Grotesque, Instrument_Sans } from "next/font/google";
import { SiteHeader } from "@/components/site/site-header";
import { SiteFooter } from "@/components/site/site-footer";
import "./globals.css";

const bricolage = Bricolage_Grotesque({
  variable: "--font-bricolage",
  subsets: ["latin"],
  axes: ["opsz", "wdth"],
  display: "swap",
});

const instrumentSans = Instrument_Sans({
  variable: "--font-instrument-sans",
  subsets: ["latin"],
  display: "swap",
});

// Runs before first paint so the stored or system theme is on <html> before
// any pixel is drawn. The crane re-reads its colours when data-theme changes.
const THEME_SCRIPT = `(function(){var t="light";try{var s=localStorage.getItem("origami-theme");t=s==="light"||s==="dark"?s:matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light"}catch(e){}document.documentElement.setAttribute("data-theme",t)})()`;

export const metadata: Metadata = {
  metadataBase: new URL("https://generalcorn.github.io"),
  title: {
    default: "Origami, a local-first research workspace for macOS",
    template: "%s | Origami",
  },
  description:
    "Papers, screenshots and notes go into one library on your Mac, and a research agent answers from it. Storage and search are local. Open source under the MIT license.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      data-scroll-behavior="smooth"
      suppressHydrationWarning
      className={`${bricolage.variable} ${instrumentSans.variable}`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body>
        <SiteHeader />
        {children}
        <SiteFooter />
      </body>
    </html>
  );
}
