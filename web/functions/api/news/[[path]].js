import { newsEntityShard } from "../../../../shared/news-shard.mjs";

const JSON_HEADERS = {
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "public, max-age=300, stale-while-revalidate=3600",
  "X-Content-Type-Options": "nosniff",
};

const EMPTY_HEADERS = {
  "Cache-Control": "public, max-age=60",
  "X-Content-Type-Options": "nosniff",
};

function rawJsonResponse(text) {
  if (typeof text !== "string" || text.length === 0) {
    return new Response(null, { status: 204, headers: EMPTY_HEADERS });
  }
  return new Response(text, { status: 200, headers: JSON_HEADERS });
}

function jsonResponse(data, status = 200, headers = JSON_HEADERS) {
  return new Response(JSON.stringify(data), { status, headers });
}

/**
 * Pure request handler for `/api/news/*` backed by Cloudflare Workers KV (`env.NEWS_KV`).
 * Exported separately from `onRequest` so unit tests can exercise every route directly.
 */
export async function handleNewsApiRequest(request, env) {
  if (request.method !== "GET" && request.method !== "HEAD") {
    return new Response("Method Not Allowed", {
      status: 405,
      headers: { Allow: "GET, HEAD" },
    });
  }

  const kv = env?.NEWS_KV;
  if (!kv || typeof kv.get !== "function") {
    return new Response(null, {
      status: 204,
      headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" },
    });
  }

  const url = new URL(request.url);
  const sub = url.pathname.replace(/^\/api\/news\/?/, "").replace(/\/+$/, "");

  if (sub === "home") {
    return rawJsonResponse(await kv.get("v1:home", "text"));
  }

  if (sub === "meta") {
    return rawJsonResponse(await kv.get("v1:meta", "text"));
  }

  if (sub === "explorer") {
    const lang = url.searchParams.get("lang") === "en" ? "en" : "nl";
    return rawJsonResponse(await kv.get(`v1:explorer:${lang}`, "text"));
  }

  if (sub === "entity") {
    const id = url.searchParams.get("id")?.trim() ?? "";
    if (id.length === 0 || id.length > 200) {
      return jsonResponse({ error: "missing id" }, 400, {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store",
      });
    }
    const shard = newsEntityShard(id);
    const payload = await kv.get(`v1:entities:${shard}`, "json");
    if (!payload || typeof payload !== "object") {
      return new Response(null, { status: 204, headers: EMPTY_HEADERS });
    }
    const items = Array.isArray(payload.entities?.[id]) ? payload.entities[id] : [];
    return jsonResponse({
      generatedAt: payload.generatedAt ?? null,
      items,
    });
  }

  if (sub === "topic") {
    const id = url.searchParams.get("id")?.trim() ?? "";
    if (id.length === 0 || id.length > 200) {
      return jsonResponse({ error: "missing id" }, 400, {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store",
      });
    }
    const payload = await kv.get("v1:topics", "json");
    if (!payload || typeof payload !== "object") {
      return new Response(null, { status: 204, headers: EMPTY_HEADERS });
    }
    const entry = payload.topics?.[id];
    return jsonResponse({
      generatedAt: payload.generatedAt ?? null,
      total: typeof entry?.total === "number" ? entry.total : 0,
      items: Array.isArray(entry?.items) ? entry.items : [],
    });
  }

  return jsonResponse({ error: "not found" }, 404, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
}

export function onRequest(context) {
  return handleNewsApiRequest(context.request, context.env);
}
