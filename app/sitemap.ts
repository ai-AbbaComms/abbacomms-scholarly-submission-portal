import type { MetadataRoute } from "next";

const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || "https://scholarly.abbacomms.com").replace(/\/$/, "");

export default function sitemap(): MetadataRoute.Sitemap {
  const lastModified = new Date("2026-12-26T00:00:00Z");
  return [
    { url: `${SITE_URL}/`, lastModified, changeFrequency: "weekly", priority: 1.0 },
    { url: `${SITE_URL}/aicic`, lastModified, changeFrequency: "weekly", priority: 0.9 },
    { url: `${SITE_URL}/ajic`, lastModified, changeFrequency: "weekly", priority: 0.9 },
    { url: `${SITE_URL}/catalogue`, lastModified, changeFrequency: "weekly", priority: 0.8 },
    { url: `${SITE_URL}/policies`, lastModified, changeFrequency: "monthly", priority: 0.7 },
    { url: `${SITE_URL}/privacy`, lastModified, changeFrequency: "monthly", priority: 0.7 },
    { url: `${SITE_URL}/auth/sign-in`, lastModified, changeFrequency: "monthly", priority: 0.4 },
    { url: `${SITE_URL}/auth/sign-up`, lastModified, changeFrequency: "monthly", priority: 0.4 },
  ];
}
