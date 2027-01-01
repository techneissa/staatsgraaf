"use client";

import { useEffect, useState } from "react";
import { NewsEntityLink } from "./news-entity-link";
import { NewsItemCard } from "./news-item-card";
import type { NewsItemView } from "./news-view";
import { T } from "@/components/i18n/t";
import { DateT } from "@/components/content/local-date";
import { fetchLiveNews } from "@/lib/live-news-client";

type LiveEntityNewsResponse = {
  generatedAt?: string;
  items?: NewsItemView[];
};

export function LiveNewsList({
  initialItems,
  liveEntityId,
  initialLimit = 6,
  emptyTitle,
  emptyDescription,
  entity,
}: {
  initialItems: NewsItemView[];
  liveEntityId?: string;
  initialLimit?: number;
  emptyTitle?: string;
  emptyDescription?: string;
  entity?: { id: string; name: string };
}) {
  const [items, setItems] = useState<NewsItemView[]>(initialItems);

  useEffect(() => {
    if (!liveEntityId) return;
    const controller = new AbortController();
    fetchLiveNews<LiveEntityNewsResponse>(
      `entity?id=${encodeURIComponent(liveEntityId)}`,
      controller.signal,
    ).then((payload) => {
      if (!controller.signal.aborted && Array.isArray(payload?.items) && payload.items.length > 0) {
        setItems(payload.items);
      }
    });
    return () => controller.abort();
  }, [liveEntityId]);

  if (items.length === 0) {
    return (
      <div className="mt-3 rounded-md border border-line bg-surface-raised p-4">
        <p className="text-sm font-semibold text-ink">
          {emptyTitle ?? <T area="news" k="newsListEmptyTitle" />}
        </p>
        {emptyDescription !== undefined ? (
          <p className="mt-1 text-sm text-ink-muted">{emptyDescription}</p>
        ) : null}
      </div>
    );
  }

  const visible = items.slice(0, initialLimit);
  const hidden = items.slice(initialLimit);

  return (
    <div>
      <ol className="mt-3 list-none space-y-2 p-0">
        {visible.map((item) => (
          <li key={item.id}>
            <NewsItemCard item={item} as="div" headingLevel={3} />
          </li>
        ))}
      </ol>
      {hidden.length > 0 ? (
        <details className="motion-disclosure group mt-3">
          <summary className="inline-flex min-h-11 cursor-pointer list-none items-center gap-1.5 rounded-sm border border-line bg-surface-raised px-3 text-sm font-medium text-ink transition-fast hover:border-line-strong sm:min-h-9 pointer-coarse:min-h-11 [&::-webkit-details-marker]:hidden">
            <span className="group-open:hidden">
              <DateT area="news" k="newsListShowMore" counts={{ count: hidden.length }} />
            </span>
            <span className="hidden group-open:inline">
              <T area="news" k="newsListShowLess" />
            </span>
          </summary>
          <ol className="mt-3 list-none space-y-2 p-0">
            {hidden.map((item) => (
              <li key={item.id}>
                <NewsItemCard item={item} as="div" headingLevel={3} />
              </li>
            ))}
          </ol>
        </details>
      ) : null}
      {entity !== undefined ? (
        <p className="mt-3">
          <NewsEntityLink id={entity.id} name={entity.name} />
        </p>
      ) : null}
    </div>
  );
}
