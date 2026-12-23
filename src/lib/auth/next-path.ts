import { hasLocale } from "next-intl";
import { routing } from "@/i18n/routing";

const DEFAULT_PATH = "/lobby";

/**
 * Where to go after login, from the untrusted `next` URL parameter. Only paths inside the app are accepted.
 * The locale prefix is removed because the navigation helpers add it themselves.
 */
export function parseNextPath(next: string | null): string {
  const [, firstSegment, ...rest] = (next ?? "").split("/");
  const path = hasLocale(routing.locales, firstSegment) ? `/${rest.join("/")}` : next;

  // Browsers read both "//host" and "/\host" as another site.
  return path && /^\/(?![/\\])/.test(path) ? path : DEFAULT_PATH;
}
