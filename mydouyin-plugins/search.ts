import type { SourceCard, VideoSourceRule } from "./sources/types";

export interface CrossSourceSearchCard extends SourceCard {
  sourceID: string;
}

export interface SourceSearchState {
  nextCursor: string;
  hasMore: boolean;
}

export interface CrossSourceSearchResult {
  items: CrossSourceSearchCard[];
  sources: Record<string, SourceSearchState>;
}

function matchesQuery(item: SourceCard, needle: string): boolean {
  return [item.title, item.category ?? "", item.author ?? "", ...(item.tags ?? [])]
    .some((value) => value.toLowerCase().includes(needle));
}

export async function searchSources(
  sources: readonly VideoSourceRule[],
  query: string,
  cursors: Readonly<Record<string, SourceSearchState>> = {},
  limit = 20,
): Promise<CrossSourceSearchResult> {
  const needle = query.trim().toLowerCase();
  if (!needle) return { items: [], sources: {} };

  const totalLimit = Math.max(1, Math.min(48, Math.trunc(limit) || 20));
  const perSourceLimit = Math.max(1, Math.ceil(totalLimit / Math.max(1, sources.length)));
  const results = await Promise.all(sources.map(async (source) => {
    const previous = cursors[source.id];
    if (previous && !previous.hasMore) {
      return { sourceID: source.id, items: [], state: previous };
    }

    try {
      // shortcut: sources without native search scan the latest feed page; add a search hook for full-site coverage.
      const feed = source.search
        ? await source.search(query, previous?.nextCursor ?? "", perSourceLimit)
        : await source.feed("latest", previous?.nextCursor ?? "", perSourceLimit);
      const matches = source.search ? feed.items : feed.items.filter((item) => matchesQuery(item, needle));
      return {
        sourceID: source.id,
        items: matches.slice(0, perSourceLimit).map((item) => ({ ...item, sourceID: source.id })),
        state: { nextCursor: feed.nextCursor, hasMore: Boolean(feed.hasMore && feed.nextCursor) },
      };
    } catch {
      return {
        sourceID: source.id,
        items: [],
        state: { nextCursor: previous?.nextCursor ?? "", hasMore: false },
      };
    }
  }));

  return {
    items: results.flatMap((result) => result.items),
    sources: Object.fromEntries(results.map(({ sourceID, state }) => [sourceID, state])),
  };
}
