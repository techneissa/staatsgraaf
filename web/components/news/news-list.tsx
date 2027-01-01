import { LiveNewsList } from "./live-news-list";
import { toNewsItemView } from "./news-view";
import type { NewsItem } from "@/lib/types";

export function NewsList({
  items,
  liveEntityId,
  initialLimit = 6,
  emptyTitle,
  emptyDescription,
  entity,
}: {
  items: NewsItem[];
  liveEntityId?: string;
  initialLimit?: number;
  emptyTitle?: string;
  emptyDescription?: string;
  /** The person, organisation or position the list is about: adds a link to the complete news list on it (NW-9). */
  entity?: { id: string; name: string };
}) {
  return (
    <LiveNewsList
      initialItems={items.map((item) => toNewsItemView(item, "nl"))}
      liveEntityId={liveEntityId}
      initialLimit={initialLimit}
      emptyTitle={emptyTitle}
      emptyDescription={emptyDescription}
      entity={entity}
    />
  );
}
