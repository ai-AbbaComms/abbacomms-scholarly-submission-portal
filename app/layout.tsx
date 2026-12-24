import type { Metadata } from "next";
import "./globals.css";
import { SupportWidget } from "./components/SupportWidget";

export const metadata: Metadata = {
  title: "AbbaComms Scholarly Portal (ASP)",
  description: "AbbaComms Scholarly Portal (ASP) — Connecting Research. Advancing Knowledge. Born in Africa. Built for the World. Official submission and peer-review portal for AICIC 2027 and AJIC.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>
        <a href="#main-content" className="skip-link">
          Skip to main content
        </a>
        <div id="main-content">{children}</div>
        <SupportWidget />
      </body>
    </html>
  );
}
