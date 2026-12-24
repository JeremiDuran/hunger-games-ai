import { hasLocale } from "next-intl";
import { routing } from "@/i18n/routing";

const DEFAULT_PATH = "/lobby";
const ANY_ORIGIN = "https://app.invalid";

/** One leading slash, no backslashes, no control characters: browsers drop tabs and line breaks, which can turn a path into "//host". */
const APP_PATH = /^\/(?!\/)[^\\\u0000-\u001f\u007f]*$/;

function staysInsideApp(path: string): boolean {
  if (!APP_PATH.test(path) || !URL.canParse(path, ANY_ORIGIN)) return false;
  const url = new URL(path, ANY_ORIGIN);
  // "/.//host" is a valid path that becomes "//host" once it is normalised.
  return url.origin === ANY_ORIGIN && !url.pathname.startsWith("//");
}

/**
 * Where to go after login, from the untrusted `next` URL parameter. Only paths inside the app are accepted.
 * The locale prefix is removed because the navigation helpers add it themselves.
 */
export function parseNextPath(next: string | null): string {
  const [, firstSegment, ...rest] = (next ?? "").split("/");
  const path = hasLocale(routing.locales, firstSegment) ? `/${rest.join("/")}` : next;

  return path && staysInsideApp(path) ? path : DEFAULT_PATH;
}
