import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";

/* Search results and list filters are disallowed because each is a live
   query, unbounded in number. The frame path stays allowed: preview bots that
   honour robots.txt drop an image they may not fetch. */
const SEO_CRAWLERS = ["MJ12bot", "AhrefsBot", "SemrushBot", "serpstatbot", "DotBot", "BLEXBot",
                      "SERankingBacklinksBot", "DataForSeoBot", "Barkrowler"];
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      { userAgent: "*", allow: ["/", "/api/proxy/*/frame/"],
        disallow: ["/api/", "/?q=", "/*?q=", "/browse?", "/*/browse?", "/recap?", "/*/recap?"] },
      { userAgent: SEO_CRAWLERS, disallow: ["/"] },
    ],
    sitemap: `${SITE_URL}/sitemap.xml`,
    host: SITE_URL,
  };
}
