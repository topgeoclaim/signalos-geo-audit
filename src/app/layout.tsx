import type { Metadata } from "next";
import { Libre_Franklin } from "next/font/google";
import { FAQ } from "@/lib/faq";
import { siteUrl } from "@/lib/site";
import "./globals.css";

const libreFranklin = Libre_Franklin({ variable: "--font-libre-franklin", subsets: ["latin"] });

const description = "Free, open-source check of what AI search engines can reach and read on a public web page. No account needed.";

export const metadata: Metadata = {
  title: "SignalOS GEO Audit: check a site's AI search readiness",
  description,
  metadataBase: siteUrl ? new URL(siteUrl) : null,
  alternates: { canonical: siteUrl },
};

const author = "https://topgeoclaim.com/#organization";
const jsonLd = JSON.stringify({
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "WebApplication",
      name: "SignalOS GEO Audit",
      url: siteUrl,
      description,
      applicationCategory: "BusinessApplication",
      operatingSystem: "Any",
      isAccessibleForFree: true,
      license: "https://github.com/topgeoclaim/signalos-geo-audit/blob/main/LICENSE",
      author: { "@id": author },
    },
    {
      "@type": "Organization",
      "@id": author,
      name: "TopGEOClaim",
      url: "https://topgeoclaim.com/",
      sameAs: ["https://www.linkedin.com/company/topgeoclaim/", "https://github.com/topgeoclaim"],
    },
    {
      "@type": "FAQPage",
      mainEntity: FAQ.map(({ question, answer }) => ({
        "@type": "Question",
        name: question,
        acceptedAnswer: { "@type": "Answer", text: answer },
      })),
    },
  ],
});

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${libreFranklin.variable} antialiased`}>
      <body>
        {children}
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd }} />
      </body>
    </html>
  );
}
