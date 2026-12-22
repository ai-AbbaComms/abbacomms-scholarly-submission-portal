import type { Metadata } from "next";
import "./globals.css";
import { SupportWidget } from "./components/SupportWidget";

export const metadata: Metadata = {
  title: "AbbaComms Scholarly Portal",
  description: "Conference and journal submission pathways for the AbbaComms scholarly community.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>
        {children}
        <SupportWidget />
      </body>
    </html>
  );
}
