const API_BASE = (import.meta.env.VITE_API_BASE_URL || "/api").replace(/\/$/, "");
const GET_CACHE_TTL_MS = 45_000;
const MAX_CACHE_ENTRIES = 200;
type CacheEntry = { value: unknown; expiresAt: number };
const responseCache = new Map<string, CacheEntry>();
const inFlightGets = new Map<string, Promise<unknown>>();
let cacheVersion = 0;

export function clearApiCache(prefix?: string) {
  cacheVersion += 1;
  inFlightGets.clear();
  if (!prefix) { responseCache.clear(); return; }
  for (const key of responseCache.keys()) if (key.startsWith(prefix)) responseCache.delete(key);
}

interface ApiResponse<T> { success: boolean; message?: string; data: T; }
export async function apiRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  const method = (options.method || "GET").toUpperCase();
  const isGet = method === "GET";
  const useCache = isGet && options.cache !== "reload" && options.cache !== "no-store";
  if (useCache) {
    const cached = responseCache.get(path);
    if (cached && cached.expiresAt > Date.now()) return cached.value as T;
    if (cached) responseCache.delete(path);
    const pending = inFlightGets.get(path);
    if (pending) return pending as Promise<T>;
  }
  const requestVersion = cacheVersion;
  const request = (async () => {
    const response = await fetch(API_BASE + path, {
      ...options, cache: options.cache === "reload" ? "reload" : "no-store", credentials: "include",
      headers: { Accept: "application/json", ...(options.body ? { "Content-Type": "application/json" } : {}), ...options.headers },
    });
    const result = (await response.json().catch(() => null)) as ApiResponse<T> | null;
    if (!response.ok || !result?.success) throw new Error(result?.message || "Request failed (" + response.status + ")");
    if (isGet && useCache && requestVersion === cacheVersion) {
      responseCache.set(path, { value: result.data, expiresAt: Date.now() + GET_CACHE_TTL_MS });
      if (responseCache.size > MAX_CACHE_ENTRIES) { const oldest = responseCache.keys().next().value; if (oldest) responseCache.delete(oldest); }
    } else if (!isGet) clearApiCache();
    return result.data;
  })();
  if (!useCache) return request;
  inFlightGets.set(path, request);
  try { return await request; } finally {
    if (inFlightGets.get(path) === request) inFlightGets.delete(path);
  }
}
