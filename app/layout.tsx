import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "AbbaComms Scholarly Portal",
  description: "Conference and journal submission pathways for the AbbaComms scholarly community.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
