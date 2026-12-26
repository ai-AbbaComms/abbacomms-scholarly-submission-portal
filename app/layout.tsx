import type { Metadata } from "next";
import "./globals.css";
import { SkipLink } from "./components/SkipLink";
import { SupportWidget } from "./components/SupportWidget";

export const metadata: Metadata = {
  metadataBase: new URL("https://scholarly.abbacomms.com"),
  title: {
    default: "AbbaComms Scholarly Portal (ASP)",
    template: "%s | AbbaComms Scholarly Portal (ASP)",
  },
  description:
    "AbbaComms Scholarly Portal (ASP) — Connecting Research. Advancing Knowledge. Born in Africa. Built for the World. Official submission and peer-review portal for AICIC 2027 and AJIC.",
  openGraph: {
    type: "website",
    locale: "en_GB",
    siteName: "AbbaComms Scholarly Portal (ASP)",
    url: "https://scholarly.abbacomms.com",
    title: "AbbaComms Scholarly Portal (ASP)",
    description:
      "Official scholarly submission and double-anonymous peer-review portal for the AICIC 2027 Conference and the AbbaComms Journal of Innovation & Communication (AJIC).",
  },
  twitter: {
    card: "summary_large_image",
    title: "AbbaComms Scholarly Portal (ASP)",
    description:
      "Official submission and double-anonymous peer-review portal for AICIC 2027 and AJIC.",
  },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en-GB">
      <body>
        <SkipLink />
        {children}
        <SupportWidget />
      </body>
    </html>
  );
}
