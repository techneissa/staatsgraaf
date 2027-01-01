#!/usr/bin/env bun
/**
 * Syncs live news payloads and rolling news state with Cloudflare Workers KV.
 *
 * Subcommands:
 *   bun scripts/news-kv.mjs ensure              Find or create the KV namespace and print its ID.
 *   bun scripts/news-kv.mjs pull                Seed data/news*.json and src:news-* sources from KV.
 *   bun scripts/news-kv.mjs build --out <dir>   Build KV payload files locally (no network).
 *   bun scripts/news-kv.mjs push [--force]      Build payloads and upload only changed keys to KV.
 *
 * Environment variables (for ensure / pull / push):
 *   CLOUDFLARE_API_TOKEN      Cloudflare API token (needs Workers KV Storage: Edit)
 *   CLOUDFLARE_ACCOUNT_ID     Cloudflare account ID
 *   CLOUDFLARE_NEWS_KV_ID     Optional explicit KV namespace ID (skips list/create)
 *   CLOUDFLARE_NEWS_KV_TITLE  Optional KV namespace title (default: "staatsgraaf-news")
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { NEWS_ENTITY_SHARDS, newsEntityShard } from "../shared/news-shard.mjs";

const REPO_ROOT = fileURLToPath(new URL("../", import.meta.url));
const DEFAULT_DATA_DIR = join(REPO_ROOT, "data");
const DEFAULT_WEB_DIR = join(REPO_ROOT, "web");
const DEFAULT_KV_TITLE = "staatsgraaf-news";
const DEFAULT_API_BASE = "https://api.cloudflare.com/client/v4";
const BULK_BATCH_MAX_BYTES = 10 * 1024 * 1024; // 10 MiB per bulk request (limit is 100 MiB)
const KV_MAX_VALUE_BYTES = 24 * 1024 * 1024; // 24 MiB safety margin under Cloudflare's 25 MiB cap

export class KvPermissionError extends Error {
  constructor(message) {
    super(message);
    this.name = "KvPermissionError";
  }
}

export function sha256(text) {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

function readJsonSafe(path, fallback) {
  if (!existsSync(path)) return fallback;
  return JSON.parse(readFileSync(path, "utf8"));
}

function latestPublishedOf(items) {
  if (!Array.isArray(items) || items.length === 0) return "";
  let latest = "";
  for (const item of items) {
    if (typeof item?.published === "string" && item.published > latest) {
      latest = item.published;
    }
  }
  return latest;
}

/**
 * Merge KV-stored `src:news-*` source records into an existing `sources.json` array
 * while leaving all non-news official sources untouched.
 */
export function mergeNewsSources(existingSources, kvNewsSources) {
  const nonNews = (Array.isArray(existingSources) ? existingSources : []).filter(
    (record) => !(typeof record?.id === "string" && record.id.startsWith("src:news-")),
  );
  const incoming = (Array.isArray(kvNewsSources) ? kvNewsSources : []).filter(
    (record) => typeof record?.id === "string" && record.id.startsWith("src:news-"),
  );
  return [...nonNews, ...incoming].sort((a, b) => String(a.id).localeCompare(String(b.id)));
}

/**
 * Decide whether KV rolling news state should replace local data/news.json.
 * Returns true when KV has valid items and is at least as recent as the local copy
 * (or when local is empty).
 */
export function shouldAdoptKvNews(localItems, kvItems) {
  if (!Array.isArray(kvItems) || kvItems.length === 0) return false;
  if (!Array.isArray(localItems) || localItems.length === 0) return true;
  const localLatest = latestPublishedOf(localItems);
  const kvLatest = latestPublishedOf(kvItems);
  if (kvLatest > localLatest) return true;
  if (kvLatest === localLatest && kvItems.length >= localItems.length) return true;
  return false;
}

/**
 * Build all KV records from the current `data/` directory using the web app's own
 * projection modules so live KV responses match build-time HTML identically.
 *
 * Returns `{ entries, contentHashes, stats }` where:
 * - `entries`: Map<key, string> of serialized JSON payloads ready for KV
 * - `contentHashes`: Record<key, sha256> of content-only hashes (without volatile generatedAt)
 * - `stats`: summary of item counts and payload byte sizes
 */
export async function buildNewsKvRecords({
  dataDir = DEFAULT_DATA_DIR,
  webDir = DEFAULT_WEB_DIR,
  now = new Date(),
} = {}) {
  const prevCwd = process.cwd();
  process.chdir(webDir);
  let dataMod;
  let newsMod;
  let newsPageMod;
  let newsViewMod;
  let topicsMod;
  try {
    dataMod = await import(pathToFileURL(join(webDir, "lib/data.ts")).href);
    newsMod = await import(pathToFileURL(join(webDir, "lib/news.ts")).href);
    newsPageMod = await import(pathToFileURL(join(webDir, "lib/news-explorer-data.ts")).href);
    newsViewMod = await import(pathToFileURL(join(webDir, "components/news/news-view.ts")).href);
    topicsMod = await import(pathToFileURL(join(webDir, "lib/topics.ts")).href);
  } finally {
    process.chdir(prevCwd);
  }

  const generatedAt = now.toISOString();
  const allNews = newsMod.getAllNews();
  const homeItems = newsMod.getHomeNewsRelevant().map((item) => newsViewMod.toNewsItemView(item, "nl"));
  const explorerNl = newsPageMod.buildNewsExplorerGroups("nl", "/nieuws");
  const explorerEn = newsPageMod.buildNewsExplorerGroups("en", "/news");

  // Pre-project every relevant/entity-linked item once, then bucket by entity id into 16 shards.
  const entityBuckets = Array.from({ length: NEWS_ENTITY_SHARDS }, () => new Map());
  const sortedNews = newsMod.sortNews(allNews);
  const viewCache = new Map();
  const viewFor = (item) => {
    let view = viewCache.get(item.id);
    if (!view) {
      view = newsViewMod.toNewsItemView(item, "nl");
      viewCache.set(item.id, view);
    }
    return view;
  };

  for (const item of sortedNews) {
    if (!Array.isArray(item.entities) || item.entities.length === 0) continue;
    const view = viewFor(item);
    for (const entityId of item.entities) {
      const shardIndex = Number.parseInt(newsEntityShard(entityId), 16);
      const bucket = entityBuckets[shardIndex];
      let list = bucket.get(entityId);
      if (!list) {
        list = [];
        bucket.set(entityId, list);
      }
      list.push(view);
    }
  }

  const topicMap = {};
  for (const topic of topicsMod.getTopics()) {
    const items = topicsMod.getTopicNews(topic).map(viewFor);
    const total = topicsMod.countTopicNews(topic);
    topicMap[topic.id] = { total, items };
  }

  const rawNews = readJsonSafe(join(dataDir, "news.json"), []);
  const rawTranslations = readJsonSafe(join(dataDir, "news-translations.json"), []);
  const rawAllSources = readJsonSafe(join(dataDir, "sources.json"), []);
  const rawNewsSources = (Array.isArray(rawAllSources) ? rawAllSources : []).filter(
    (record) => typeof record?.id === "string" && record.id.startsWith("src:news-"),
  );

  const entries = new Map();
  const contentHashes = {};

  function addEntry(key, contentObj, { withGeneratedAt = true } = {}) {
    const contentJson = JSON.stringify(contentObj);
    contentHashes[key] = sha256(contentJson);
    const finalJson = withGeneratedAt ? JSON.stringify({ generatedAt, ...contentObj }) : contentJson;
    const bytes = Buffer.byteLength(finalJson, "utf8");
    if (bytes > KV_MAX_VALUE_BYTES) {
      throw new Error(`KV value for "${key}" is ${bytes} bytes, exceeding safety cap ${KV_MAX_VALUE_BYTES}`);
    }
    entries.set(key, finalJson);
  }

  addEntry("v1:home", { items: homeItems });
  addEntry("v1:explorer:nl", {
    initialVisible: explorerNl.initialVisible,
    groups: explorerNl.groups,
  });
  addEntry("v1:explorer:en", {
    initialVisible: explorerEn.initialVisible,
    groups: explorerEn.groups,
  });

  for (let i = 0; i < NEWS_ENTITY_SHARDS; i += 1) {
    const shard = i.toString(16);
    const entities = {};
    for (const [id, list] of [...entityBuckets[i].entries()].sort(([a], [b]) => a.localeCompare(b))) {
      entities[id] = list;
    }
    addEntry(`v1:entities:${shard}`, { entities });
  }

  addEntry("v1:topics", { topics: topicMap });
  addEntry("raw:news", rawNews, { withGeneratedAt: false });
  addEntry("raw:news-translations", rawTranslations, { withGeneratedAt: false });
  addEntry("raw:news-sources", rawNewsSources, { withGeneratedAt: false });

  const latestPublished = latestPublishedOf(allNews);
  const metaContent = {
    count: allNews.length,
    latestPublished,
    datasetDate: dataMod.getDatasetDate(),
  };
  addEntry("v1:meta", metaContent);
  entries.set("v1:hashes", JSON.stringify(contentHashes));

  let totalBytes = 0;
  let maxKey = "";
  let maxBytes = 0;
  for (const [key, value] of entries) {
    const bytes = Buffer.byteLength(value, "utf8");
    totalBytes += bytes;
    if (bytes > maxBytes) {
      maxBytes = bytes;
      maxKey = key;
    }
  }

  return {
    entries,
    contentHashes,
    stats: {
      keys: entries.size,
      newsCount: allNews.length,
      latestPublished,
      totalBytes,
      maxKey,
      maxBytes,
    },
  };
}

async function cfFetch(url, { token, method = "GET", body, expectJson = true, allowNotFound = false } = {}) {
  const headers = { Authorization: `Bearer ${token}` };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const res = await fetch(url, { method, headers, body });
  if (allowNotFound && res.status === 404) return null;
  if (res.status === 401 || res.status === 403) {
    const text = await res.text().catch(() => "");
    throw new KvPermissionError(
      `Cloudflare API returned ${res.status} for ${method} ${url}. ` +
        `Ensure CLOUDFLARE_API_TOKEN has "Account -> Workers KV Storage -> Edit" permission ` +
        `(or set CLOUDFLARE_NEWS_KV_ID). Details: ${text.slice(0, 300)}`,
    );
  }
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`Cloudflare API ${method} ${url} failed (${res.status}): ${text.slice(0, 400)}`);
  }
  if (!expectJson) return res.text();
  const payload = await res.json();
  if (payload && payload.success === false) {
    throw new Error(`Cloudflare API error: ${JSON.stringify(payload.errors ?? payload)}`);
  }
  return payload;
}

export async function ensureNewsKvNamespace({
  accountId,
  token,
  title = DEFAULT_KV_TITLE,
  explicitId = "",
  apiBase = DEFAULT_API_BASE,
}) {
  if (explicitId && explicitId.trim().length > 0) {
    return { id: explicitId.trim(), created: false, title };
  }
  if (!accountId || !token) {
    throw new Error("CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN are required");
  }
  const listUrl = `${apiBase}/accounts/${encodeURIComponent(accountId)}/storage/kv/namespaces?per_page=100`;
  const listed = await cfFetch(listUrl, { token });
  const existing = (listed?.result ?? []).find((ns) => ns.title === title);
  if (existing?.id) {
    return { id: existing.id, created: false, title: existing.title };
  }
  const createUrl = `${apiBase}/accounts/${encodeURIComponent(accountId)}/storage/kv/namespaces`;
  const created = await cfFetch(createUrl, {
    token,
    method: "POST",
    body: JSON.stringify({ title }),
  });
  if (!created?.result?.id) {
    throw new Error(`Failed to create KV namespace "${title}": ${JSON.stringify(created)}`);
  }
  return { id: created.result.id, created: true, title };
}

async function kvGetText({ accountId, token, namespaceId, key, apiBase = DEFAULT_API_BASE }) {
  const url = `${apiBase}/accounts/${encodeURIComponent(accountId)}/storage/kv/namespaces/${encodeURIComponent(namespaceId)}/values/${encodeURIComponent(key)}`;
  return cfFetch(url, { token, expectJson: false, allowNotFound: true });
}

async function kvBulkPut({ accountId, token, namespaceId, items, apiBase = DEFAULT_API_BASE }) {
  if (items.length === 0) return { uploaded: 0, batches: 0 };
  const url = `${apiBase}/accounts/${encodeURIComponent(accountId)}/storage/kv/namespaces/${encodeURIComponent(namespaceId)}/bulk`;
  let batches = 0;
  let batch = [];
  let batchBytes = 0;

  const flush = async () => {
    if (batch.length === 0) return;
    await cfFetch(url, { token, method: "PUT", body: JSON.stringify(batch) });
    batches += 1;
    batch = [];
    batchBytes = 0;
  };

  for (const item of items) {
    const size = Buffer.byteLength(item.value, "utf8") + Buffer.byteLength(item.key, "utf8") + 64;
    if (batch.length > 0 && batchBytes + size > BULK_BATCH_MAX_BYTES) {
      await flush();
    }
    batch.push({ key: item.key, value: item.value });
    batchBytes += size;
  }
  await flush();
  return { uploaded: items.length, batches };
}

export async function pullNewsState({
  accountId,
  token,
  namespaceId,
  dataDir = DEFAULT_DATA_DIR,
  apiBase = DEFAULT_API_BASE,
}) {
  const [rawNewsText, rawTranslationsText, rawSourcesText] = await Promise.all([
    kvGetText({ accountId, token, namespaceId, key: "raw:news", apiBase }),
    kvGetText({ accountId, token, namespaceId, key: "raw:news-translations", apiBase }),
    kvGetText({ accountId, token, namespaceId, key: "raw:news-sources", apiBase }),
  ]);

  if (!rawNewsText) {
    return { adopted: false, reason: "kv-empty" };
  }

  let kvNews;
  try {
    kvNews = JSON.parse(rawNewsText);
  } catch {
    return { adopted: false, reason: "kv-invalid-json" };
  }

  const newsFile = join(dataDir, "news.json");
  const localNews = readJsonSafe(newsFile, []);
  if (!shouldAdoptKvNews(localNews, kvNews)) {
    return { adopted: false, reason: "local-is-newer" };
  }

  writeFileSync(newsFile, `${JSON.stringify(kvNews, null, 2)}\n`, "utf8");

  if (rawTranslationsText) {
    try {
      const kvTranslations = JSON.parse(rawTranslationsText);
      if (Array.isArray(kvTranslations)) {
        writeFileSync(
          join(dataDir, "news-translations.json"),
          `${JSON.stringify(kvTranslations, null, 2)}\n`,
          "utf8",
        );
      }
    } catch {
      // Keep local translations if KV value is malformed.
    }
  }

  if (rawSourcesText) {
    try {
      const kvSources = JSON.parse(rawSourcesText);
      if (Array.isArray(kvSources)) {
        const sourcesFile = join(dataDir, "sources.json");
        const merged = mergeNewsSources(readJsonSafe(sourcesFile, []), kvSources);
        writeFileSync(sourcesFile, `${JSON.stringify(merged, null, 2)}\n`, "utf8");
      }
    } catch {
      // Keep local sources if KV value is malformed.
    }
  }

  return { adopted: true, count: kvNews.length, latestPublished: latestPublishedOf(kvNews) };
}

export async function pushNewsState({
  accountId,
  token,
  namespaceId,
  dataDir = DEFAULT_DATA_DIR,
  webDir = DEFAULT_WEB_DIR,
  apiBase = DEFAULT_API_BASE,
  force = false,
  now = new Date(),
}) {
  const { entries, contentHashes, stats } = await buildNewsKvRecords({ dataDir, webDir, now });

  let prevHashes = {};
  if (!force) {
    const prevText = await kvGetText({ accountId, token, namespaceId, key: "v1:hashes", apiBase });
    if (prevText) {
      try {
        prevHashes = JSON.parse(prevText);
      } catch {
        prevHashes = {};
      }
    }
  }

  const changedItems = [];
  for (const [key, value] of entries) {
    if (key === "v1:hashes") continue;
    if (force || prevHashes[key] !== contentHashes[key]) {
      changedItems.push({ key, value });
    }
  }

  if (changedItems.length === 0) {
    return { uploaded: 0, skipped: true, stats };
  }

  changedItems.push({ key: "v1:hashes", value: entries.get("v1:hashes") });
  const { uploaded, batches } = await kvBulkPut({
    accountId,
    token,
    namespaceId,
    items: changedItems,
    apiBase,
  });
  return { uploaded, batches, skipped: false, stats };
}

function resolveEnvConfig() {
  return {
    accountId: process.env.CLOUDFLARE_ACCOUNT_ID ?? "",
    token: process.env.CLOUDFLARE_API_TOKEN ?? "",
    explicitId: process.env.CLOUDFLARE_NEWS_KV_ID ?? "",
    title: process.env.CLOUDFLARE_NEWS_KV_TITLE || DEFAULT_KV_TITLE,
  };
}

async function main() {
  const [cmd, ...rest] = process.argv.slice(2);
  if (!cmd || cmd === "--help" || cmd === "-h") {
    console.log("usage: bun scripts/news-kv.mjs <ensure|pull|build|push> [--out <dir>] [--force]");
    process.exit(cmd ? 0 : 2);
  }

  if (cmd === "build") {
    let outDir = "";
    for (let i = 0; i < rest.length; i += 1) {
      if (rest[i] === "--out") outDir = rest[(i += 1)] ?? "";
    }
    const { entries, stats } = await buildNewsKvRecords();
    if (outDir) {
      mkdirSync(outDir, { recursive: true });
      for (const [key, value] of entries) {
        const safeName = `${key.replaceAll(":", "__")}.json`;
        writeFileSync(join(outDir, safeName), value, "utf8");
      }
    }
    console.log(
      `news-kv build: ${stats.keys} keys, ${stats.newsCount} items, ` +
        `${(stats.totalBytes / 1024 / 1024).toFixed(2)} MiB total ` +
        `(largest: ${stats.maxKey} = ${(stats.maxBytes / 1024).toFixed(1)} KiB)`,
    );
    return;
  }

  const cfg = resolveEnvConfig();
  if (cmd === "ensure") {
    const ns = await ensureNewsKvNamespace(cfg);
    console.log(ns.id);
    if (ns.created) console.error(`news-kv: created namespace "${ns.title}" (${ns.id})`);
    return;
  }

  if (cmd === "pull") {
    const ns = await ensureNewsKvNamespace(cfg);
    const result = await pullNewsState({ ...cfg, namespaceId: ns.id });
    if (result.adopted) {
      console.log(`news-kv pull: adopted ${result.count} items (latest ${result.latestPublished})`);
    } else {
      console.log(`news-kv pull: kept local data (${result.reason})`);
    }
    return;
  }

  if (cmd === "push") {
    const force = rest.includes("--force");
    const ns = await ensureNewsKvNamespace(cfg);
    const result = await pushNewsState({ ...cfg, namespaceId: ns.id, force });
    if (result.skipped) {
      console.log(`news-kv push: unchanged (${result.stats.newsCount} items, 0 keys uploaded)`);
    } else {
      console.log(
        `news-kv push: uploaded ${result.uploaded}/${result.stats.keys} keys in ${result.batches} batch(es) ` +
          `(${result.stats.newsCount} items, ${(result.stats.totalBytes / 1024 / 1024).toFixed(2)} MiB total)`,
      );
    }
    return;
  }

  console.error(`unknown subcommand: ${cmd}`);
  process.exit(2);
}

if (import.meta.main) {
  main().catch((error) => {
    console.error(`news-kv failed: ${error.message}`);
    process.exitCode = 1;
  });
}
