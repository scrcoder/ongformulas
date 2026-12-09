import type { Metadata } from "next";
import Script from "next/script";
import "./globals.css";

const canonicalUrl = process.env.NEXT_PUBLIC_SITE_URL || "https://ongformulas.com";

export const metadata: Metadata = {
  metadataBase: new URL(canonicalUrl),
  title: "ONG Formulas — Pipeline calculators",
  description:
    "Field-ready pipeline volume, pressure, gas flow, and pigging calculators with transparent formulas.",
  applicationName: "ONG Formulas",
  openGraph: {
    title: "ONG Formulas — Pipeline calculators",
    description: "Practical pipeline calculations, built for the field.",
    url: canonicalUrl,
    siteName: "ONG Formulas",
    type: "website",
  },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" data-theme="light" suppressHydrationWarning>
      <Script id="theme-preference" strategy="beforeInteractive">
        {`try {
          const saved = localStorage.getItem("ongformulas-theme");
          const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
          document.documentElement.dataset.theme =
            saved === "dark" || saved === "light" ? saved : prefersDark ? "dark" : "light";
        } catch {
          document.documentElement.dataset.theme = "light";
        }`}
      </Script>
      <body>{children}</body>
    </html>
  );
}
