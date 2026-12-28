import type { Metadata } from "next";
import { Libre_Franklin } from "next/font/google";
import "./globals.css";

const libreFranklin = Libre_Franklin({ variable: "--font-libre-franklin", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "SignalOS GEO Audit: check a site's AI search readiness",
  description: "Free, open-source check of what AI search engines can reach and read on a public web page. No account needed.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${libreFranklin.variable} antialiased`}>
      <body>{children}</body>
    </html>
  );
}
