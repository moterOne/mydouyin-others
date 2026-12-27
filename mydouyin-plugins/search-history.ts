const SEARCH_HISTORY_KEY = "myvideo:search-history";
const MAX_SEARCH_HISTORY = 20;

function readHistory(): string[] {
  try {
    const value = JSON.parse(host.kvGet(SEARCH_HISTORY_KEY) || "[]");
    if (!Array.isArray(value)) return [];
    return value.filter((item): item is string => typeof item === "string");
  } catch {
    return [];
  }
}

function normalizedHistory(history: string[]): string[] {
  const result: string[] = [];
  const seen = new Set<string>();
  for (const item of history) {
    const query = item.trim().replace(/\s+/g, " ");
    const key = query.toLocaleLowerCase();
    if (!query || seen.has(key)) continue;
    seen.add(key);
    result.push(query);
    if (result.length === MAX_SEARCH_HISTORY) break;
  }
  return result;
}

export function recordSearch(query: string): string[] {
  const normalized = query.trim().replace(/\s+/g, " ");
  const history = readHistory();
  if (normalized) {
    const key = normalized.toLocaleLowerCase();
    const updated = [normalized, ...history.filter((item) => item.trim().replace(/\s+/g, " ").toLocaleLowerCase() !== key)];
    const result = normalizedHistory(updated);
    host.kvSet(SEARCH_HISTORY_KEY, JSON.stringify(result));
    return [...result];
  }
  const result = normalizedHistory(history);
  host.kvSet(SEARCH_HISTORY_KEY, JSON.stringify(result));
  return [...result];
}

export function getSearchHistory(limit?: number): string[] {
  const history = normalizedHistory(readHistory());
  const count = limit === undefined ? history.length : Math.max(0, Math.trunc(limit));
  return history.slice(0, count);
}

export function clearSearchHistory(): void {
  host.kvSet(SEARCH_HISTORY_KEY, "[]");
}
