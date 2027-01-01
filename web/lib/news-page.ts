import type { Metadata } from "next";
import type { NewsItemView } from "@/components/news/news-view";
import {
  byHour,
  getNewsDays,
  getNewsForDay,
  relevanceCounts,
} from "@/lib/news";
import { getDatasetDate } from "@/lib/data";
import { languageTwin } from "@/lib/language-routes";
import { NEWS_MESSAGES } from "@/lib/news-i18n";
import { pageMetadata } from "@/lib/site";
import {
  buildNewsExplorerGroups,
  formatNewsDayLabel,
  getNewsItemViews,
} from "@/lib/news-explorer-data";
import type { NewsLanguage } from "@/lib/types";

export { buildNewsExplorerGroups, formatNewsDayLabel, getNewsItemViews };

export type NewsDayArchiveHour = {
  hour: string;
  label: string;
  items: NewsItemView[];
};

export type NewsDayLink = { date: string; label: string };

export type NewsDayArchive = {
  date: string;
  /** The adjacent days that have items: `previous` is the older one, `next` the newer. */
  previous: NewsDayLink | null;
  next: NewsDayLink | null;
  set: NewsItemView[];
  /** How many items of the day name the state; the rest sit behind the toggle. */
  relevantTotal: number;
  hours: NewsDayArchiveHour[];
};

/** One day archive: every item of the day plus the same items grouped by hour. */
export function buildNewsDayArchive(date: string, locale: NewsLanguage): NewsDayArchive {
  const items = getNewsForDay(date);
  const messages = NEWS_MESSAGES[locale];
  const days = getNewsDays().map((day) => day.date);
  const at = days.indexOf(date);
  const link = (target: string | undefined): NewsDayLink | null =>
    target === undefined ? null : { date: target, label: formatNewsDayLabel(target, locale) };
  return {
    date,
    previous: link(at >= 0 ? days[at + 1] : undefined),
    next: link(at > 0 ? days[at - 1] : undefined),
    set: getNewsItemViews(items, locale),
    relevantTotal: relevanceCounts(items).relevant,
    hours: byHour(items).map((bucket) => ({
      hour: bucket.hour,
      label: `${bucket.hour}:00 ${messages.hourConnector} ${bucket.hour}:59`,
      items: getNewsItemViews(bucket.items, locale),
    })),
  };
}

const ROUTE_BASE: Record<NewsLanguage, string> = { nl: "/nieuws", en: "/news" };

/** The path prefix of a news route: "/nieuws" for Dutch, "/news" for English. */
export function newsRouteBase(route: NewsLanguage): string {
  return ROUTE_BASE[route];
}

/** The inLanguage value of a news route's JSON-LD and the hreflang of its page. */
export const NEWS_IN_LANGUAGE: Record<NewsLanguage, string> = { nl: "nl-NL", en: "en-GB" };

/**
 * Metadata of a news page in either language: title, description, canonical and the
 * hreflang pair of the two routes (NW-10). The English route says so in `og:locale`
 * and names the Dutch one as the alternate, and the other way round.
 */
export function newsPageMetadata({
  route,
  title,
  description,
  path,
}: {
  route: NewsLanguage;
  title: string;
  description: string;
  path: string;
}): Metadata {
  const twin = languageTwin(path);
  const base = pageMetadata({
    title,
    description,
    path,
    snapshotDate: getDatasetDate(),
    alternateLanguages: twin ?? undefined,
  });
  return {
    ...base,
    openGraph: {
      ...(base.openGraph ?? {}),
      locale: route === "en" ? "en_GB" : "nl_NL",
      alternateLocale: route === "en" ? ["nl_NL"] : ["en_GB"],
    },
  };
}
