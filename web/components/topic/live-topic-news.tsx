"use client";

import { useEffect, useState } from "react";
import { T } from "@/components/i18n/t";
import { DictEmptyState } from "@/components/budget/dict-empty-state";
import { NewsItemCard } from "@/components/news/news-item-card";
import type { NewsItemView } from "@/components/news/news-view";
import { fetchLiveNews } from "@/lib/live-news-client";

type LiveTopicNewsResponse = {
  generatedAt?: string;
  total?: number;
  items?: NewsItemView[];
};

export function LiveTopicNews({
  topicId,
  initialItems,
  initialTotal,
}: {
  topicId?: string;
  initialItems: NewsItemView[];
  initialTotal?: number;
}) {
  const [items, setItems] = useState<NewsItemView[]>(initialItems);
  const [total, setTotal] = useState<number>(initialTotal ?? initialItems.length);

  useEffect(() => {
    if (!topicId) return;
    const controller = new AbortController();
    fetchLiveNews<LiveTopicNewsResponse>(
      `topic?id=${encodeURIComponent(topicId)}`,
      controller.signal,
    ).then((payload) => {
      if (!controller.signal.aborted && Array.isArray(payload?.items) && payload.items.length > 0) {
        setItems(payload.items);
        setTotal(typeof payload.total === "number" ? payload.total : payload.items.length);
      }
    });
    return () => controller.abort();
  }, [topicId]);

  if (items.length === 0) {
    return (
      <DictEmptyState
        titleKey="topicNewsEmptyTitle"
        descriptionKey="topicNewsEmptyDescription"
      />
    );
  }

  return (
    <>
      {total > items.length ? (
        <p className="mt-3 text-xs tabular-nums text-ink-faint">
          <T area="news" k="topicNewsCount" vars={{ shown: items.length, total }} />
        </p>
      ) : null}
      <ol className="mt-3 space-y-3">
        {items.map((item) => (
          <li key={item.id}>
            <NewsItemCard item={item} as="article" headingLevel={3} />
          </li>
        ))}
      </ol>
    </>
  );
}
