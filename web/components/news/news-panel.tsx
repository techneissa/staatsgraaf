import { NewsList } from "./news-list";
import { getHomeNews, getNewsForEntity, getNewsForTopic } from "@/lib/news";
import type { NewsItem } from "@/lib/types";

type NewsPanelProps = {
  initialLimit?: number;
  emptyTitle?: string;
  emptyDescription?: string;
  /** Optional entity ID used to refresh the panel from `/api/news/entity`. */
  liveEntityId?: string;
  /** Adds "all items about X" under the list, linking to /nieuws/?entity=<id> (NW-9). */
  entity?: { id: string; name: string };
} & (
  | { scope: "home"; items?: never }
  | { scope: "entity"; id: string; items?: never }
  | { scope: "topic"; id: string; organizationIds?: string[]; items?: never }
  | { scope: "custom"; items: NewsItem[] }
);

export function NewsPanel(props: NewsPanelProps) {
  const { initialLimit = 6, emptyTitle, emptyDescription, entity, liveEntityId } = props;
  let list: NewsItem[];
  let resolvedEntityId = liveEntityId;
  switch (props.scope) {
    case "home":
      list = getHomeNews(50);
      break;
    case "entity":
      list = getNewsForEntity(props.id);
      resolvedEntityId ??= props.id;
      break;
    case "topic":
      list = getNewsForTopic(props.id, props.organizationIds ?? []);
      break;
    case "custom":
      list = props.items;
      break;
  }

  return (
    <NewsList
      items={list}
      liveEntityId={resolvedEntityId}
      initialLimit={initialLimit}
      emptyTitle={emptyTitle}
      emptyDescription={emptyDescription}
      entity={entity}
    />
  );
}
