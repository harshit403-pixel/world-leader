/** Apply to every personal/admin response, including validation and server errors. */
export const PRIVATE_HEADERS = {
  "Cache-Control": "private, no-store",
  "CDN-Cache-Control": "no-store",
  "Vercel-CDN-Cache-Control": "no-store",
};

/** The targeted header overrides Next.js's dynamic-route browser cache policy. */
export const PUBLIC_STATE_HEADERS = {
  "Cache-Control": "public, max-age=0, must-revalidate",
  "CDN-Cache-Control": "public, s-maxage=5, stale-while-revalidate=5",
  "Vercel-CDN-Cache-Control": "public, s-maxage=5, stale-while-revalidate=5",
};
