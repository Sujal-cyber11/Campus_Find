import type { Metadata, Viewport } from "next";
import { Plus_Jakarta_Sans } from "next/font/google";
import type { ReactNode } from "react";
import { SiteFooter } from "@/components/layout/site-footer";
import { SiteHeader } from "@/components/layout/site-header";
import "./globals.css";

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  variable: "--font-plus-jakarta",
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "CampusFind — ADGIPS Lost & Found",
    template: "%s | CampusFind",
  },
  description:
    "Report lost or found items across the ADGIPS campus, review smart matches, and verify ownership safely without sharing personal contact details.",
  openGraph: {
    title: "CampusFind — ADGIPS Lost & Found",
    description:
      "Built for ADGIPS students to report lost and found items and reunite them safely with their owners.",
    type: "website",
    locale: "en_IN",
    siteName: "CampusFind",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#0f294a",
};

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="en" className={`${plusJakarta.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col bg-page text-ink">
        <a href="#main-content" className="skip-link">
          Skip to main content
        </a>
        <SiteHeader />
        <main id="main-content" className="flex-1">
          {children}
        </main>
        <SiteFooter />
      </body>
    </html>
  );
}
