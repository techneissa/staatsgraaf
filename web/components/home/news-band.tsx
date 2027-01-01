import { LiveNewsBand } from "./live-news-band";
import { toNewsItemView } from "@/components/news/news-view";
import { getHomeNewsRelevant } from "@/lib/news";
import type { NewsItem } from "@/lib/types";

/**
 * The home news band. It renders the static build-time items immediately and
 * refreshes from `/api/news/home` (Cloudflare Workers KV) on the client so
 * breaking headlines update without rebuilding the static site.
 */
export function NewsBand({ items }: { items: NewsItem[] }) {
  const shown =
    items.length === 0 ? [] : getHomeNewsRelevant().map((item) => toNewsItemView(item, "nl"));
  return <LiveNewsBand initialItems={shown} />;
}
