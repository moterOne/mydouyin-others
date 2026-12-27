import type { SourceCard, VideoSourceRule } from "./sources/types";
import { normalizeTitle } from "./dedupe";

export interface HomeSourceItem extends SourceCard {
  sourceID: string;
}

export type HomeSort = "latest" | "popular";

export interface HomeSection {
  id: HomeSort;
  title: string;
  subtitle: string;
  sort: HomeSort;
  items: HomeSourceItem[];
}

const MAX_SECTION_ITEMS = 50;

function mergeRoundRobin(itemsBySource: readonly HomeSourceItem[][]): HomeSourceItem[] {
  const merged: HomeSourceItem[] = [];
  const longest = Math.max(0, ...itemsBySource.map((items) => items.length));
  for (let index = 0; index < longest; index += 1) {
    for (const items of itemsBySource) {
      const item = items[index];
      if (item) merged.push(item);
    }
  }
  return merged;
}

function uniqueByTitle(items: readonly HomeSourceItem[]): HomeSourceItem[] {
  const seen = new Set<string>();
  const unique: HomeSourceItem[] = [];
  for (const item of items) {
    const title = normalizeTitle(item.title);
    if (title && seen.has(title)) continue;
    if (title) seen.add(title);
    unique.push(item);
  }
  return unique;
}

function sectionSubtitle(sourceLabels: readonly string[], failed: number): string {
  const available = sourceLabels.length === 0
    ? "暂无可用站点"
    : sourceLabels.length <= 3
      ? sourceLabels.join(" · ")
      : `${sourceLabels.slice(0, 2).join(" · ")} 等 ${sourceLabels.length} 个站点`;
  return failed > 0 ? `${available} · ${failed} 个暂不可用` : available;
}

export async function loadHomeSections(
  sources: readonly VideoSourceRule[],
  itemLimit: number,
): Promise<HomeSection[]> {
  const limit = Number.isFinite(itemLimit)
    ? Math.min(MAX_SECTION_ITEMS, Math.max(1, Math.floor(itemLimit)))
    : 1;
  const definitions: readonly { id: HomeSort; title: string }[] = [
    { id: "popular", title: "热门推荐" },
    { id: "latest", title: "最新发布" },
  ];
  const loaded = await Promise.all(sources.flatMap((source) =>
    (["popular", "latest"] as const).map(async (sort) => {
      try {
        const feed = await source.feed(sort, "", limit);
        return {
          source,
          sort,
          items: feed.items.map((item) => ({ ...item, sourceID: source.id })) as HomeSourceItem[],
          ok: true,
        };
      } catch {
        return { source, sort, items: [] as HomeSourceItem[], ok: false };
      }
    }),
  ));

  return definitions.map(({ id, title }) => {
    const results = loaded.filter((result) => result.sort === id);
    const labels = results.filter((result) => result.ok).map((result) => result.source.label);
    const failed = results.filter((result) => !result.ok).length;
    const merged = uniqueByTitle(mergeRoundRobin(results.map((result) => result.items)));
    return {
      id,
      title,
      subtitle: sectionSubtitle(labels, failed),
      sort: id,
      items: merged.slice(0, limit),
    };
  });
}
