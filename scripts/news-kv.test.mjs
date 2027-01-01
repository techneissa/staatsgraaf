import { describe, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { newsEntityShard, NEWS_ENTITY_SHARDS } from "../shared/news-shard.mjs";
import {
  buildNewsKvRecords,
  mergeNewsSources,
  pullNewsState,
  pushNewsState,
  shouldAdoptKvNews,
} from "./news-kv.mjs";
import { handleNewsApiRequest } from "../web/functions/api/news/[[path]].js";

describe("shared/news-shard", () => {
  test("maps entity ids deterministically to 0..f", () => {
    const ids = [
      "person:rob-jetten",
      "org:ministerie-van-financien",
      "pos:minister-president",
      "org:tweede-kamer-der-staten-generaal",
    ];
    for (const id of ids) {
      const shard = newsEntityShard(id);
      expect(shard).toMatch(/^[0-9a-f]$/);
      expect(newsEntityShard(id)).toBe(shard);
    }
    expect(NEWS_ENTITY_SHARDS).toBe(16);
  });
});

describe("scripts/news-kv helpers", () => {
  test("mergeNewsSources preserves official sources and replaces src:news-*", () => {
    const existing = [
      { id: "src:tk-1", title: "Tweede Kamer" },
      { id: "src:news-old", title: "Old headline" },
    ];
    const incoming = [
      { id: "src:news-new", title: "New headline" },
      { id: "src:not-news", title: "Ignored" },
    ];
    const merged = mergeNewsSources(existing, incoming);
    expect(merged.map((s) => s.id)).toEqual(["src:news-new", "src:tk-1"]);
  });

  test("shouldAdoptKvNews adopts newer or fuller KV state and ignores empty/stale", () => {
    const older = [{ id: "1", published: "2026-12-25T10:00:00Z" }];
    const newer = [{ id: "2", published: "2026-12-26T10:00:00Z" }];
    expect(shouldAdoptKvNews(older, newer)).toBe(true);
    expect(shouldAdoptKvNews(newer, older)).toBe(false);
    expect(shouldAdoptKvNews(older, [])).toBe(false);
    expect(shouldAdoptKvNews([], older)).toBe(true);
  });
});

describe("scripts/news-kv build + Pages Function integration", () => {
  test("builds all KV records and serves every /api/news/* route", async () => {
    const { entries, stats } = await buildNewsKvRecords({
      now: new Date("2027-01-01T12:00:00Z"),
    });

    expect(stats.keys).toBe(25);
    expect(entries.has("v1:home")).toBe(true);
    expect(entries.has("v1:explorer:nl")).toBe(true);
    expect(entries.has("v1:explorer:en")).toBe(true);
    expect(entries.has("v1:topics")).toBe(true);
    expect(entries.has("v1:meta")).toBe(true);
    expect(entries.has("v1:hashes")).toBe(true);
    expect(entries.has("raw:news")).toBe(true);
    expect(entries.has("raw:news-translations")).toBe(true);
    expect(entries.has("raw:news-sources")).toBe(true);

    const mockKv = {
      async get(key, type = "text") {
        const val = entries.get(key);
        if (val === undefined) return null;
        return type === "json" ? JSON.parse(val) : val;
      },
    };
    const env = { NEWS_KV: mockKv };

    // Home
    const homeRes = await handleNewsApiRequest(new Request("https://staatsgraaf.pages.dev/api/news/home"), env);
    expect(homeRes.status).toBe(200);
    expect(homeRes.headers.get("Cache-Control")).toContain("max-age=300");
    const homeData = await homeRes.json();
    expect(homeData.generatedAt).toBe("2027-01-01T12:00:00.000Z");
    expect(Array.isArray(homeData.items)).toBe(true);
    expect(homeData.items.length).toBeGreaterThan(0);

    // Explorer NL & EN
    const nlRes = await handleNewsApiRequest(
      new Request("https://staatsgraaf.pages.dev/api/news/explorer?lang=nl"),
      env,
    );
    expect(nlRes.status).toBe(200);
    const nlData = await nlRes.json();
    expect(Array.isArray(nlData.groups)).toBe(true);
    expect(nlData.groups.length).toBeGreaterThan(0);

    const enRes = await handleNewsApiRequest(
      new Request("https://staatsgraaf.pages.dev/api/news/explorer?lang=en"),
      env,
    );
    expect(enRes.status).toBe(200);
    const enData = await enRes.json();
    expect(enData.groups.length).toBe(nlData.groups.length);

    // Entity lookup (use an entity present on the first home item)
    const sampleEntity = homeData.items.find((item) => item.entities.length > 0)?.entities[0]?.id;
    expect(sampleEntity).toBeDefined();
    const entityRes = await handleNewsApiRequest(
      new Request(`https://staatsgraaf.pages.dev/api/news/entity?id=${encodeURIComponent(sampleEntity)}`),
      env,
    );
    expect(entityRes.status).toBe(200);
    const entityData = await entityRes.json();
    expect(entityData.items.length).toBeGreaterThan(0);

    // Unknown entity returns empty list (200)
    const missingEntityRes = await handleNewsApiRequest(
      new Request("https://staatsgraaf.pages.dev/api/news/entity?id=person:does-not-exist"),
      env,
    );
    expect(missingEntityRes.status).toBe(200);
    expect((await missingEntityRes.json()).items).toEqual([]);

    // Topic lookup
    const topicsPayload = JSON.parse(entries.get("v1:topics"));
    const firstTopicId = Object.keys(topicsPayload.topics)[0];
    const topicRes = await handleNewsApiRequest(
      new Request(`https://staatsgraaf.pages.dev/api/news/topic?id=${encodeURIComponent(firstTopicId)}`),
      env,
    );
    expect(topicRes.status).toBe(200);
    const topicData = await topicRes.json();
    expect(typeof topicData.total).toBe("number");
    expect(Array.isArray(topicData.items)).toBe(true);

    // Meta
    const metaRes = await handleNewsApiRequest(new Request("https://staatsgraaf.pages.dev/api/news/meta"), env);
    expect(metaRes.status).toBe(200);
    expect((await metaRes.json()).count).toBe(stats.newsCount);

    // Graceful fallback when NEWS_KV binding is absent
    const noKvRes = await handleNewsApiRequest(new Request("https://staatsgraaf.pages.dev/api/news/home"), {});
    expect(noKvRes.status).toBe(204);

    // Method & error handling
    const postRes = await handleNewsApiRequest(
      new Request("https://staatsgraaf.pages.dev/api/news/home", { method: "POST" }),
      env,
    );
    expect(postRes.status).toBe(405);

    const badRoute = await handleNewsApiRequest(new Request("https://staatsgraaf.pages.dev/api/news/nope"), env);
    expect(badRoute.status).toBe(404);
  });

  test("pushNewsState uploads only changed keys and pullNewsState adopts newer KV state", async () => {
    const store = new Map();
    const putCalls = [];
    const server = Bun.serve({
      port: 0,
      async fetch(req) {
        const url = new URL(req.url);
        const valueMatch = /\/values\/(.+)$/.exec(url.pathname);
        if (req.method === "GET" && valueMatch) {
          const key = decodeURIComponent(valueMatch[1]);
          if (!store.has(key)) return new Response("not found", { status: 404 });
          return new Response(store.get(key), { status: 200 });
        }
        if (req.method === "PUT" && url.pathname.endsWith("/bulk")) {
          const items = await req.json();
          putCalls.push(items.map((item) => item.key));
          for (const item of items) store.set(item.key, item.value);
          return Response.json({ success: true, result: { successful_key_count: items.length } });
        }
        return new Response("not found", { status: 404 });
      },
    });

    try {
      const apiBase = `http://127.0.0.1:${server.port}`;
      const first = await pushNewsState({
        accountId: "acc",
        token: "tok",
        namespaceId: "ns",
        apiBase,
      });
      expect(first.skipped).toBe(false);
      expect(first.uploaded).toBe(25);

      // Second push with identical data skips upload completely (0 writes).
      const second = await pushNewsState({
        accountId: "acc",
        token: "tok",
        namespaceId: "ns",
        apiBase,
      });
      expect(second.skipped).toBe(true);
      expect(second.uploaded).toBe(0);

      // Pull into a fresh temp directory containing an older news snapshot.
      const tempDir = mkdtempSync(join(tmpdir(), "staatsgraaf-kv-test-"));
      try {
        writeFileSync(join(tempDir, "news.json"), JSON.stringify([{ id: "old", published: "2020-01-01T00:00:00Z" }]));
        writeFileSync(join(tempDir, "news-translations.json"), "[]");
        writeFileSync(
          join(tempDir, "sources.json"),
          JSON.stringify([
            { id: "src:official-keep", title: "Official" },
            { id: "src:news-stale", title: "Stale" },
          ]),
        );

        const pulled = await pullNewsState({
          accountId: "acc",
          token: "tok",
          namespaceId: "ns",
          dataDir: tempDir,
          apiBase,
        });
        expect(pulled.adopted).toBe(true);
        expect(pulled.count).toBe(first.stats.newsCount);

        const mergedSources = JSON.parse(readFileSync(join(tempDir, "sources.json"), "utf8"));
        expect(mergedSources.some((s) => s.id === "src:official-keep")).toBe(true);
        expect(mergedSources.some((s) => s.id === "src:news-stale")).toBe(false);
      } finally {
        rmSync(tempDir, { recursive: true, force: true });
      }
    } finally {
      server.stop(true);
    }
  });
});
