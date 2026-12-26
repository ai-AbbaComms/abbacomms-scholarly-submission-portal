import type { MetadataRoute } from "next";

const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || "https://scholarly.abbacomms.com").replace(/\/$/, "");

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: ["/", "/aicic", "/ajic", "/catalogue", "/policies", "/privacy", "/auth/sign-in", "/auth/sign-up"],
        disallow: ["/workspace/", "/account", "/api/", "/auth/callback", "/auth/reset-password"],
      },
    ],
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
