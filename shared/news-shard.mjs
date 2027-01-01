/**
 * Shared deterministic shard function for live news entity lookups.
 * Used by both scripts/news-kv.mjs (writer) and web/functions/api/news/[[path]].js (reader)
 * so both sides agree on the exact KV key for any entity id.
 */

export const NEWS_ENTITY_SHARDS = 16;

/** Map an entity id to one hex shard ("0".."f") using 32-bit FNV-1a. */
export function newsEntityShard(id) {
  const input = String(id ?? "");
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return (hash & 0x0f).toString(16);
}
