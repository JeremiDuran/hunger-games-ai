import Form from "next/form";
import { Search, X } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getPathname, Link } from "@/i18n/navigation";
import {
  ARCHIVE_SORTS,
  ARCHIVE_VIEWS,
  archiveHref,
  MAX_SEARCH_LENGTH,
  type ArchiveFilters,
} from "@/lib/schemas/archives";
import { cn } from "@/lib/utils";

/** Filters are links and a GET form, so they live in the URL. Changing one starts again at the first page. */
export async function ArchiveFilterBar({ view, q, sort }: ArchiveFilters) {
  const t = await getTranslations("archives");
  const locale = await getLocale();

  return (
    <div className="flex flex-col gap-4">
      <nav aria-label={t("views.label")}>
        <ul className="flex flex-wrap gap-2">
          {ARCHIVE_VIEWS.map((option) => (
            <li key={option}>
              <Link
                href={archiveHref({ view: option, q, sort })}
                aria-current={option === view ? "page" : undefined}
                className={cn(
                  buttonVariants({ variant: option === view ? "default" : "outline" }),
                  "min-h-11 px-3 font-mono"
                )}
              >
                {t(`views.${option}`)}
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <Form action={getPathname({ href: "/archives", locale })} role="search" className="flex flex-1 gap-2 md:max-w-lg">
          {view !== "all" && <input type="hidden" name="view" value={view} />}
          {sort !== "newest" && <input type="hidden" name="sort" value={sort} />}
          <Input
            // The field keeps its own value, so reset it when the URL changes.
            key={q}
            type="search"
            name="q"
            defaultValue={q}
            maxLength={MAX_SEARCH_LENGTH}
            aria-label={t("search.label")}
            placeholder={t("search.label")}
            className="h-11 border-muted-foreground bg-card [&::-webkit-search-cancel-button]:hidden"
          />
          {q && (
            <Link
              href={archiveHref({ view, q: "", sort })}
              aria-label={t("search.clear")}
              className={cn(buttonVariants({ variant: "outline" }), "size-11")}
            >
              <X aria-hidden="true" />
            </Link>
          )}
          <Button type="submit" variant="secondary" className="h-11 px-4">
            <Search data-icon="inline-start" aria-hidden="true" />
            {t("search.submit")}
          </Button>
        </Form>

        <nav aria-label={t("sort.label")} className="flex gap-2">
          {ARCHIVE_SORTS.map((option) => (
            <Link
              key={option}
              href={archiveHref({ view, q, sort: option })}
              aria-current={option === sort ? "true" : undefined}
              className={cn(buttonVariants({ variant: option === sort ? "secondary" : "ghost" }), "min-h-11 px-3")}
            >
              {t(`sort.${option}`)}
            </Link>
          ))}
        </nav>
      </div>
    </div>
  );
}
