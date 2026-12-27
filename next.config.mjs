/* Where promythium serves pictures from when it keeps them in object storage. Read at build time. */
const images = (process.env.IMAGE_ORIGIN ?? "").trim();

/** @type {import('next').NextConfig} */
export default {
  output: "standalone",
  poweredByHeader: false,
  reactStrictMode: true,
  /* Skew protection: with a deployment id, a tab holding the previous build's JavaScript does a full page load instead of a navigation that never resolves. */
  deploymentId: process.env.NEXT_DEPLOYMENT_ID || undefined,

  async redirects() {
    return [
      { source: "/brain", destination: "/lore", permanent: true },
      { source: "/brain/:slug", destination: "/lore/:slug", permanent: true },
      { source: "/:ws/brain", destination: "/:ws/lore", permanent: true },
      { source: "/:ws/brain/:slug", destination: "/:ws/lore/:slug", permanent: true },
    ];
  },
  /* iOS asks for sized names (`apple-touch-icon-152x152-precomposed.png` and so on) before the plain one; one 180px icon answers all of them. */
  async rewrites() {
    return [
      { source: "/:name(apple-touch-icon-[a-z0-9-]+\\.png)", destination: "/apple-touch-icon.png" },
      /* Without object storage, promythium names a face picture by its own path. */
      { source: "/api/:ws/crop/:id/:track", destination: "/api/proxy/:ws/crop/:id/:track" },
    ];
  },
  async headers() {
    const csp = [
      "default-src 'self'",
      /* Next inlines the React payload as `<script>` on every page, which cannot be hashed, and a hash or nonce policy makes the browser ignore `'unsafe-inline'` and blocks hydration. */
      "script-src 'self' 'unsafe-inline'",
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: https://i.ytimg.com" + (images ? ` ${images}` : ""),
      "font-src 'self'",
      "connect-src 'self'",
      // every frame the CODE embeds, not the ones a few pages happened to show: Player.tsx and Drawer.tsx (YouTube)
      "frame-src https://www.youtube-nocookie.com",
      "frame-ancestors 'none'",
      "base-uri 'none'",
      "form-action 'self'",
      "object-src 'none'",
    ].join("; ");
    const hardening = [
      { key: "content-security-policy", value: csp },
      { key: "x-content-type-options", value: "nosniff" },
      { key: "referrer-policy", value: "strict-origin-when-cross-origin" },
      { key: "permissions-policy", value: "camera=(), microphone=(), geolocation=(), interest-cohort=()" },
      { key: "strict-transport-security", value: "max-age=31536000; includeSubDomains" },
    ];

    /* `max-age=0` so a reader always revalidates; `s-maxage=60` so the edge answers for a minute. */
    const CACHEABLE = "public, max-age=0, s-maxage=60, stale-while-revalidate=300";
    /* An allow-list: Next applies every matching rule and the later wins for a repeated key, and a
       negative-lookahead source is rejected by Next's parser. */
    const READER_PAGES = [
      "/", "/browse", "/people", "/stats", "/scenes", "/thread",
      "/about", "/happened", "/onscreen",
      "/p/:name", "/w/:id", "/m/:ref",
    ];
    return [
      { source: "/:path*", headers: hardening },
      ...READER_PAGES.map((source) => ({
        source,
        headers: [{ key: "cache-control", value: CACHEABLE }],
      })),
    ];
  },
};
