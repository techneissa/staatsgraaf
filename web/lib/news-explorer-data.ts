import { toNewsItemView, type NewsItemView } from "@/components/news/news-view";
import type { NewsExplorerGroup, NewsExplorerRow } from "@/components/news/news-explorer";
import {
  byDayGroups,
  byLanguage,
  getAllNews,
  getNewsReference,
  isRelevantNews,
  NEWS_GROUP_INITIAL,
  NEWS_OTHER_CARD_LIMIT,
  newsDayKey,
  newsDays,
  newsKind,
  recencyGroupDetail,
  relevanceCounts,
} from "@/lib/news";
import { NEWS_MESSAGES } from "@/lib/news-i18n";
import { newsTranslationFor } from "@/lib/news-translations";
import type { NewsItem, NewsLanguage } from "@/lib/types";

const dayLabelFormats: Record<NewsLanguage, Intl.DateTimeFormat> = {
  nl: new Intl.DateTimeFormat("nl-NL", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    timeZone: "Europe/Amsterdam",
  }),
  en: new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    timeZone: "Europe/Amsterdam",
  }),
};

/** A calendar day (yyyy-mm-dd, Nederland) as dd-mm-yyyy in Dutch or dd/mm/yyyy in English. */
export function formatNewsDayLabel(date: string, locale: NewsLanguage): string {
  return dayLabelFormats[locale].format(new Date(`${date}T12:00:00Z`));
}

export function getNewsItemViews(items: NewsItem[], locale: NewsLanguage): NewsItemView[] {
  return items.map((item) => toNewsItemView(item, locale));
}

function languageBucket(items: NewsItem[], lang: NewsLanguage, locale: NewsLanguage) {
  const forLang = byLanguage(items, lang);
  const { total, relevant } = relevanceCounts(forLang);
  const others = forLang.filter((item) => !isRelevantNews(item));
  const translatedItems = forLang.filter((item) => newsTranslationFor(item, locale) !== null);
  const carried = [...forLang.filter(isRelevantNews), ...others.slice(0, NEWS_OTHER_CARD_LIMIT)].sort(
    (a, b) => b.published.localeCompare(a.published) || a.id.localeCompare(b.id),
  );
  return {
    total,
    relevantTotal: relevant,
    translated: translatedItems.length,
    relevantTranslated: translatedItems.filter(isRelevantNews).length,
    items: getNewsItemViews(carried, locale),
    unloaded: others.slice(NEWS_OTHER_CARD_LIMIT).map((item): NewsExplorerRow => [newsKind(item), item.publisher]),
  };
}

/**
 * The recency groups for the explorer, with per-language totals and card lists.
 * Shared by the static build (`web/lib/news-page.ts`) and the live KV publisher
 * (`scripts/news-kv.mjs`) without importing Next/site metadata modules.
 */
export function buildNewsExplorerGroups(
  locale: NewsLanguage,
  _archiveBase: string,
): { groups: NewsExplorerGroup[]; initialVisible: number } {
  const items = getAllNews();
  const reference = getNewsReference();
  const messages = NEWS_MESSAGES[locale];

  const groups: NewsExplorerGroup[] = byDayGroups(items, reference).map((group) => ({
    key: group.key,
    label: messages.groupLabels[group.key],
    detail: recencyGroupDetail(
      group.key,
      reference,
      group.items.map((item) => item.published),
      locale,
    ),
    languages: {
      nl: languageBucket(group.items, "nl", locale),
      en: languageBucket(group.items, "en", locale),
    },
    days: newsDays(group.items).map((day) => ({
      date: day.date,
      label: formatNewsDayLabel(day.date, locale),
      count: day.count,
      relevantCount: relevanceCounts(group.items.filter((item) => newsDayKey(item.published) === day.date)).relevant,
    })),
  }));

  return { groups, initialVisible: NEWS_GROUP_INITIAL };
}
