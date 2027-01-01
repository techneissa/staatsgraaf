"use client";

/**
 * Fetch a live news payload from the same-origin Cloudflare Pages Function
 * (`/api/news/*`, backed by Workers KV). Returns null whenever the live layer
 * is unavailable (local dev without Pages Functions, 204 before KV is seeded,
 * or offline), so callers seamlessly keep their static build-time data.
 */
export async function fetchLiveNews<T>(path: string, signal: AbortSignal): Promise<T | null> {
  try {
    const res = await fetch(`/api/news/${path}`, {
      headers: { Accept: "application/json" },
      signal,
    });
    if (res.status !== 200) return null;
    const data: unknown = await res.json();
    if (!data || typeof data !== "object") return null;
    return data as T;
  } catch {
    return null;
  }
}
