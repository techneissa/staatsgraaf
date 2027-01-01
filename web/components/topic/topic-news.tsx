import { LiveTopicNews } from "./live-topic-news";
import { toNewsItemView } from "@/components/news/news-view";
import type { NewsItem } from "@/lib/types";

export function TopicNews({
  topicId,
  items,
  total,
}: {
  topicId?: string;
  items: NewsItem[];
  total?: number;
}) {
  return (
    <LiveTopicNews
      topicId={topicId}
      initialItems={items.map((item) => toNewsItemView(item, "nl"))}
      initialTotal={total}
    />
  );
}
