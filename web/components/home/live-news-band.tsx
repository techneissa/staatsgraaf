"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { EmptyStateT } from "@/components/change/empty-state-t";
import { T } from "@/components/i18n/t";
import { NewsItemCard } from "@/components/news/news-item-card";
import type { NewsItemView } from "@/components/news/news-view";
import { fetchLiveNews } from "@/lib/live-news-client";

type LiveHomeResponse = {
  generatedAt?: string;
  items?: NewsItemView[];
};

export function LiveNewsBand({ initialItems }: { initialItems: NewsItemView[] }) {
  const [items, setItems] = useState<NewsItemView[]>(initialItems);

  useEffect(() => {
    const controller = new AbortController();
    fetchLiveNews<LiveHomeResponse>("home", controller.signal).then((payload) => {
      if (!controller.signal.aborted && Array.isArray(payload?.items) && payload.items.length > 0) {
        setItems(payload.items);
      }
    });
    return () => controller.abort();
  }, []);

  if (items.length === 0) {
    return <EmptyStateT title="newsEmptyTitle" />;
  }

  return (
    <div>
      <ol className="space-y-2.5">
        {items.map((item) => (
          <li key={item.id}>
            <NewsItemCard item={item} as="article" headingLevel={3} />
          </li>
        ))}
      </ol>
      <p className="mt-4 text-sm">
        <Link
          href="/nieuws/"
          className="inline-flex items-center gap-1 text-sm font-medium text-accent-text underline-offset-2 hover:underline pointer-coarse:min-h-11"
        >
          <T area="home" k="newsAll" />
          <span aria-hidden="true">&rsaquo;</span>
        </Link>
      </p>
    </div>
  );
}
