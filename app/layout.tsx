import type { Metadata } from "next";
import "./globals.css";
import { SupportWidget } from "./components/SupportWidget";

export const metadata: Metadata = {
  title: "AbbaComms Scholarly Portal",
  description: "AICIC 2027 Conference and AJIC Journal scholarly submission, independent peer review, and publication portal.",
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
