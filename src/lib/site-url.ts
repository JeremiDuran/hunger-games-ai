import "server-only";

/**
 * The app's own address, for links in emails and for absolute redirects. It comes from the configuration and never from
 * the request: the `Host` and `X-Forwarded-Host` headers are chosen by whoever sends it.
 */
export function getSiteUrl(path = "/"): URL {
  const siteUrl = process.env.SITE_URL;
  if (siteUrl) return new URL(path, siteUrl);

  if (process.env.NODE_ENV === "production") {
    throw new Error("Missing SITE_URL environment variable");
  }
  return new URL(path, "http://localhost:3000");
}
