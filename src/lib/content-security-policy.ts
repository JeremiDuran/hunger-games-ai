const IS_DEVELOPMENT = process.env.NODE_ENV === "development";

/**
 * Which code, styles and connections a page may use. Scripts need the nonce of this one response, so injected ones do
 * not run. Next.js reads the nonce from the request header and adds it to its own scripts.
 */
export function createContentSecurityPolicy(): string {
  const nonce = Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString("base64");

  return [
    "default-src 'self'",
    // React uses eval in development only, for its error messages.
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${IS_DEVELOPMENT ? " 'unsafe-eval'" : ""}`,
    // The development overlay adds its own style tags.
    `style-src 'self' ${IS_DEVELOPMENT ? "'unsafe-inline'" : `'nonce-${nonce}'`}`,
    // React and GSAP write style attributes, which cannot carry a nonce. They cannot run code.
    "style-src-attr 'unsafe-inline'",
    // Players can use a portrait from any site.
    "img-src 'self' data: blob: https:",
    "font-src 'self'",
    // The browser talks only to this app. Development also needs its hot reload socket.
    `connect-src 'self'${IS_DEVELOPMENT ? " ws:" : ""}`,
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");
}
