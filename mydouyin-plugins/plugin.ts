import type { SourceCard, VideoSourceRule } from "./sources/types";
import { SOURCE_RULES } from "./sources";
import { dedupeSearchItems, normalizeTitle } from "./dedupe";
import { filterVideos } from "./filters";
import { loadHomeSections } from "./home";
import { clearSearchHistory, getSearchHistory, recordSearch } from "./search-history";
import { getSourceHealth, recordSourceHealth } from "./source-health";
import { getHiddenIDs, getRecentVideos, isHidden, isWatched, rememberVideos, setHidden, setWatched } from "./video-state";
import { searchSources, type SourceSearchState } from "./search";

interface CatalogCard {
  id: string;
  work_id: string;
  title: string;
  content_kind: string;
  kind_label: string;
  poster_url: string;
  backdrop_url?: string;
  poster_aspect: number;
  remarks: string;
  actors?: string[];
  heat_value?: number;
  genres?: string[];
  duration_sec?: number;
  watched?: boolean;
  playable: boolean;
}

interface BrowseQuery {
  query?: string;
  kind?: string;
  sort?: string;
  page?: number;
  limit?: number;
  filters?: Record<string, string>;
}

const ENABLED_KEY_PREFIX = "myvideo.source.enabled.";

type FilterOption = { value: string; label: string };
type FilterGroup = { key: string; label: string; options: FilterOption[] };

type SortValue = "latest" | "views" | "likes";

const SORT_OPTIONS: Record<SortValue, FilterOption> = {
  latest: { value: "latest", label: "最新发布" },
  views: { value: "views", label: "最多播放" },
  likes: { value: "likes", label: "最多点赞" },
};
const ALL_OPTION: FilterOption = { value: "all", label: "全部" };
const ALL_SOURCE_OPTION: FilterOption = { value: "all", label: "全部站点" };
const GLOBAL_CHANNELS: Record<string, true> = { home: true, hot: true, all: true };
const GROUP_CHANNEL_PREFIX = "group.";

function uniqueOptions(values: readonly string[]): FilterOption[] {
  return [...new Set(values.map((value) => value.trim()).filter(Boolean))].map((value) => ({ value, label: value }));
}

function sortOptions(defaultSort: SortValue): FilterOption[] {
  const order: SortValue[] = defaultSort === "views"
    ? ["views", "latest", "likes"]
    : ["latest", "views", "likes"];
  return order.map((value) => SORT_OPTIONS[value]);
}

function channelFilters(
  sources: readonly VideoSourceRule[],
  includeSource: boolean,
  defaultSort: SortValue = "latest",
): FilterGroup[] {
  const filters: FilterGroup[] = [];
  if (includeSource) {
    filters.push({
      key: "source",
      label: "站点",
      options: [ALL_SOURCE_OPTION, ...sources.map((source) => ({ value: source.id, label: source.label }))],
    });
  }
  filters.push({ key: "sort", label: "排序", options: sortOptions(defaultSort) });

  const categories = uniqueOptions(sources.flatMap((source) => source.filterOptions?.categories ?? []));
  const tags = uniqueOptions(sources.flatMap((source) => source.filterOptions?.tags ?? []));
  if (categories.length > 0) filters.push({ key: "category", label: "分区", options: [ALL_OPTION, ...categories] });
  if (tags.length > 0) filters.push({ key: "tag", label: "标签", options: [ALL_OPTION, ...tags] });
  if (sources.some((source) => source.filterCapabilities?.publishedAt)) {
    filters.push({
      key: "time",
      label: "发布时间",
      options: [ALL_OPTION, { value: "day", label: "一天内" }, { value: "week", label: "一周内" }, { value: "month", label: "一个月内" }],
    });
  }
  if (sources.some((source) => source.filterCapabilities?.durationSec)) {
    filters.push({
      key: "duration",
      label: "时长",
      options: [ALL_OPTION, { value: "short", label: "短于 5 分钟" }, { value: "medium", label: "5–20 分钟" }, { value: "long", label: "20 分钟以上" }],
    });
  }
  filters.push({ key: "hide_watched", label: "观看记录", options: [ALL_OPTION, { value: "hide", label: "隐藏已看" }] });
  return filters;
}

export function channels() {
  const sources = SOURCE_RULES.filter((source) => isSourceEnabled(source.id));
  const groups = new Map<string, { id: string; label: string; sources: VideoSourceRule[] }>();
  for (const source of sources) {
    const group = source.group;
    if (!group?.id || !group.label) continue;
    const current = groups.get(group.id);
    if (current) current.sources.push(source);
    else groups.set(group.id, { ...group, sources: [source] });
  }
  const groupedSources = new Set([...groups.values()].flatMap((group) => group.sources));
  return [
    { id: "home", title: "推荐", kind: "shelves" },
    { id: "hot", title: "热门", kind: "grid", cardAspect: "16:9", filters: channelFilters(sources, true, "views") },
    { id: "all", title: "全部视频", kind: "grid", cardAspect: "16:9", filters: channelFilters(sources, true, "latest") },
    ...[...groups.values()].map((group) => ({
      id: `${GROUP_CHANNEL_PREFIX}${group.id}`,
      title: group.label,
      kind: "grid",
      cardAspect: "16:9",
      filters: channelFilters(group.sources, true, "latest"),
    })),
    ...sources.filter((source) => !groupedSources.has(source)).map((source) => ({
      id: source.id,
      title: source.label,
      kind: "grid",
      cardAspect: "16:9",
      filters: channelFilters([source], false, "latest"),
    })),
  ];
}

function isSourceEnabled(sourceID: string): boolean {
  const value = host.kvGet(`${ENABLED_KEY_PREFIX}${sourceID}`);
  return value == null || String(value).toLowerCase() !== "false";
}

async function trackSource<T>(sourceID: string, run: () => Promise<T>): Promise<T> {
  try {
    const value = await run();
    recordSourceHealth(sourceID, true);
    return value;
  } catch (error) {
    recordSourceHealth(sourceID, false);
    throw error;
  }
}

function monitoredSource(source: VideoSourceRule): VideoSourceRule {
  const result: VideoSourceRule = {
    ...source,
    feed: (sort, cursor, limit) => trackSource(source.id, () => source.feed(sort, cursor, limit)),
    detail: (token) => trackSource(source.id, () => source.detail(token)),
  };
  if (source.search) result.search = (query, cursor, limit) => trackSource(source.id, () => source.search!(query, cursor, limit));
  return result;
}

function enabledSources(): VideoSourceRule[] {
  return SOURCE_RULES.filter((source) => isSourceEnabled(source.id)).map(monitoredSource);
}

function sourceFor(id: string): VideoSourceRule {
  const source = SOURCE_RULES.find((rule) => rule.id === id);
  if (!source) throw new Error(`MyVideo: 未知站点规则 ${id || "(empty)"}`);
  if (!isSourceEnabled(source.id)) throw new Error(`MyVideo: 站点规则 ${source.label} 已停用`);
  return monitoredSource(source);
}

function parseVariantID(raw: string): { source: VideoSourceRule; token: string } {
  const value = String(raw || "").trim();
  const separator = value.indexOf(":");
  if (separator <= 0 || separator === value.length - 1) {
    throw new Error("MyVideo: 视频标识无效");
  }
  const source = sourceFor(value.slice(0, separator));
  return { source, token: value.slice(separator + 1) };
}

function catalogCard(sourceID: string, item: SourceCard): CatalogCard {
  const id = `${sourceID}:${item.id}`;
  const sourceLabel = SOURCE_RULES.find((source) => source.id === sourceID)?.label ?? sourceID;
  return {
    id,
    work_id: id,
    title: item.title,
    content_kind: "video",
    kind_label: "视频",
    poster_url: item.posterURL,
    poster_aspect: 16 / 9,
    remarks: sourceLabel,
    actors: item.author ? [item.author] : undefined,
    heat_value: item.viewCount,
    genres: [item.category, ...(item.tags ?? [])].filter((value): value is string => Boolean(value)),
    duration_sec: item.durationSec,
    watched: isWatched(id),
    playable: false,
  };
}

function rememberSourceItems(items: readonly (SourceCard & { sourceID: string })[]): void {
  rememberVideos(items.map((item) => ({
    sourceID: item.sourceID,
    id: item.id,
    title: item.title,
    posterURL: item.posterURL,
  })));
}

function applyFilters<T extends SourceCard & { sourceID: string }>(
  items: readonly T[],
  filters: Record<string, string> = {},
): T[] {
  const time = filters.time === "day" || filters.time === "week" || filters.time === "month" ? filters.time : undefined;
  const duration = filters.duration === "short" || filters.duration === "medium" || filters.duration === "long" ? filters.duration : undefined;
  const wrapped = items.map((item) => {
    const id = `${item.sourceID}:${item.id}`;
    return {
      ...item,
      id,
      tags: [item.category, ...(item.tags ?? [])].filter((value): value is string => Boolean(value)),
      watched: isWatched(id),
      original: item,
    };
  });
  return filterVideos(wrapped, {
    source: filters.source === "all" ? undefined : filters.source,
    category: filters.category === "all" ? undefined : filters.category,
    tag: filters.tag === "all" ? undefined : filters.tag,
    timeWindow: time,
    durationBand: duration,
    hide_watched: filters.hide_watched === "hide",
  }, new Set(getHiddenIDs()), Date.now()).map((item) => item.original);
}

function sourceScope(query: BrowseQuery): string {
  const channelID = String(query.kind || "").trim();
  const selected = String(query.filters?.source || "").trim();
  if (selected && selected !== "all") return selected;
  if (channelID === "51blk") return "51blk";
  return channelID && GLOBAL_CHANNELS[channelID] !== true ? channelID : "";
}

function selectedSources(query: BrowseQuery): VideoSourceRule[] {
  const available = enabledSources();
  const selected = sourceScope(query);
  if (selected.startsWith(GROUP_CHANNEL_PREFIX)) {
    const groupID = selected.slice(GROUP_CHANNEL_PREFIX.length);
    return available.filter((source) => source.group?.id === groupID);
  }
  return selected ? available.filter((source) => source.id === selected) : available;
}

function normalizeSort(value: unknown): SortValue | null {
  const sort = String(value || "").trim().toLowerCase();
  return sort === "latest" || sort === "views" || sort === "likes" ? sort : null;
}

function browseSort(query: BrowseQuery): SortValue {
  const requested = normalizeSort(query.sort) ?? normalizeSort(query.filters?.sort);
  if (requested) return requested;
  return String(query.kind || "").trim() === "hot" ? "views" : "latest";
}

export async function homeFeed(_cursor: string) {
  const sections = await loadHomeSections(enabledSources(), 8);
  return {
    sections: sections.map((section) => {
      rememberSourceItems(section.items);
      const items = applyFilters(section.items);
      return {
        id: section.id,
        title: section.title,
        subtitle: section.subtitle,
        type: "grid",
        card_aspect: "16:9",
        cards: items.map((item) => catalogCard(item.sourceID, item)),
      };
    }),
    has_more: false,
  };
}

function searchCursorKey(query: string, sourceID: string, page: number): string {
  return `myvideo.search.cursor.${encodeURIComponent(query.toLowerCase())}.${encodeURIComponent(sourceID || "all")}.${page}`;
}

function searchCursors(query: string, sourceID: string, page: number): Record<string, SourceSearchState> | null {
  if (page <= 1) return {};
  const raw = host.kvGet(searchCursorKey(query, sourceID, page));
  if (raw == null) return null;
  try {
    const value = JSON.parse(String(raw)) as Record<string, SourceSearchState>;
    if (!value || typeof value !== "object" || Array.isArray(value)) return null;
    return Object.fromEntries(Object.entries(value).filter((entry): entry is [string, SourceSearchState] => {
      const state = entry[1];
      return Boolean(state && typeof state.nextCursor === "string" && typeof state.hasMore === "boolean");
    }));
  } catch {
    return null;
  }
}

function readCursorStates(key: string): Record<string, SourceSearchState> {
  const raw = host.kvGet(key);
  if (raw == null) return {};
  try {
    const value = JSON.parse(String(raw)) as Record<string, SourceSearchState>;
    if (!value || typeof value !== "object" || Array.isArray(value)) return {};
    return Object.fromEntries(Object.entries(value).filter((entry): entry is [string, SourceSearchState] => {
      const state = entry[1];
      return Boolean(state && typeof state.nextCursor === "string" && typeof state.hasMore === "boolean");
    }));
  } catch {
    return {};
  }
}

function catalogCursorKey(scope: string, sort: string, page: number): string {
  return `myvideo.catalog.cursor.${encodeURIComponent(scope || "all")}.${encodeURIComponent(sort)}.${page}`;
}

function mergeRoundRobin<T>(groups: readonly (readonly T[])[]): T[] {
  const merged: T[] = [];
  const longest = Math.max(0, ...groups.map((items) => items.length));
  for (let index = 0; index < longest; index += 1) {
    for (const items of groups) if (items[index] !== undefined) merged.push(items[index]);
  }
  return merged;
}

export async function browseCatalog(query: BrowseQuery) {
  const searchQuery = String(query.query || "").trim();
  const page = Math.max(1, Math.trunc(query.page || 1));
  const limit = Math.max(1, Math.min(48, Math.trunc(query.limit || 24)));
  const filters = query.filters ?? {};
  const scope = sourceScope(query);
  const sources = selectedSources(query);
  if (sources.length === 0) return { cards: [], page, has_more: false };

  if (searchQuery) {
    if (page === 1) recordSearch(searchQuery);
    const cursors = searchCursors(searchQuery, scope, page);
    if (!cursors) return { cards: [], page, has_more: false };
    const result = await searchSources(sources, searchQuery, cursors, limit);
    rememberSourceItems(result.items);
    const filtered = applyFilters(result.items, filters);
    const groups = dedupeSearchItems(filtered);
    const hasMore = Object.values(result.sources).some((state) => state.hasMore);
    const nextPageKey = searchCursorKey(searchQuery, scope, page + 1);
    host.kvSet(nextPageKey, hasMore ? JSON.stringify(result.sources) : null);
    return {
      cards: groups.map((group) => catalogCard(group.primary.sourceID, group.primary)),
      page,
      has_more: hasMore,
    };
  }

  const sort = browseSort(query);
  const cursorStates = page > 1 ? readCursorStates(catalogCursorKey(scope, sort, page)) : {};
  const perSourceLimit = Math.max(1, Math.ceil(limit / sources.length));
  const results = await Promise.all(sources.map(async (source) => {
    const previous = cursorStates[source.id];
    if (previous && !previous.hasMore) return { sourceID: source.id, items: [] as SourceCard[], state: previous };
    const cursor = previous?.nextCursor || (page > 1 ? `${page}:0` : "");
    try {
      const feed = await source.feed(sort, cursor, perSourceLimit);
      return {
        sourceID: source.id,
        items: feed.items,
        state: { nextCursor: feed.nextCursor, hasMore: Boolean(feed.hasMore && feed.nextCursor) },
      };
    } catch {
      return { sourceID: source.id, items: [] as SourceCard[], state: { nextCursor: previous?.nextCursor ?? "", hasMore: false } };
    }
  }));
  const nextStates = Object.fromEntries(results.map(({ sourceID, state }) => [sourceID, state]));
  const hasMore = Object.values(nextStates).some((state) => state.hasMore);
  host.kvSet(catalogCursorKey(scope, sort, page + 1), hasMore ? JSON.stringify(nextStates) : null);
  const sourceItems = mergeRoundRobin(results.map((result) => result.items.map((item) => ({ ...item, sourceID: result.sourceID }))));
  rememberSourceItems(sourceItems);
  const filtered = applyFilters(sourceItems, filters);
  const groups = dedupeSearchItems(filtered);
  return {
    cards: groups.map((group) => catalogCard(group.primary.sourceID, group.primary)),
    page,
    has_more: hasMore,
  };
}

export async function suggest(prefix: string) {
  const query = String(prefix || "").trim();
  const needle = query.toLocaleLowerCase();
  const history = getSearchHistory(20)
    .filter((item) => !needle || item.toLocaleLowerCase().includes(needle))
    .map((item) => ({ label: item, subtitle: "最近搜索" }));
  if (!query) return history;

  const result = await searchSources(enabledSources(), query, {}, 8);
  const videoSuggestions = result.items.map((item) => {
    const sourceLabel = SOURCE_RULES.find((source) => source.id === item.sourceID)?.label ?? item.sourceID;
    return {
      label: item.title,
      subtitle: [sourceLabel, item.author].filter(Boolean).join(" · "),
      variant_id: `${item.sourceID}:${item.id}`,
      playable: false,
    };
  });
  return [...history, ...videoSuggestions].slice(0, 8);
}

export async function detail(variantIDValue: string) {
  const { source, token } = parseVariantID(variantIDValue);
  const info = await source.detail(token);
  const detailItem: SourceCard & { sourceID: string } = {
    id: token,
    sourceID: source.id,
    title: info.title,
    posterURL: info.posterURL || "",
    category: info.category,
    author: info.author,
    publishedAt: info.publishedAt,
    viewCount: info.viewCount,
    tags: info.tags,
    durationSec: info.durationSec,
  };
  rememberSourceItems([detailItem]);
  const card = catalogCard(source.id, detailItem);
  card.backdrop_url = info.posterURL;
  const otherSources = enabledSources().filter((candidate) => candidate.id !== source.id);
  let related: CatalogCard[] = [];
  if (otherSources.length > 0) {
    const matches = await searchSources(otherSources, info.title, {}, Math.min(24, otherSources.length * 8));
    const exactMatches = matches.items.filter((item) => normalizeTitle(item.title) === normalizeTitle(info.title));
    rememberSourceItems(exactMatches);
    related = applyFilters(exactMatches).slice(0, 12).map((item) => catalogCard(item.sourceID, item));
  }
  return {
    card,
    tags: info.tags?.map((label) => ({ label, action: "search", query: label })),
    related,
    description: [
      info.description,
      "当前站点的媒体响应格式不受 MyDouyin 原生播放器支持。",
    ].filter(Boolean).join("\n\n"),
    current_episode_count: 0,
    total_episode_count: 0,
    episode_progress_text: "仅目录与详情可用",
  };
}

export async function episodes(_variantIDValue: string, offset: number, limit: number) {
  return { episodes: [], offset: Math.max(0, offset), limit: Math.max(1, limit), total_count: 0, has_more: false };
}

export async function allEpisodes(_variantIDValue: string) {
  return [];
}

function sourceHealthLabel(sourceID: string): string {
  const status = getSourceHealth(sourceID).status;
  return status === "ok" ? "连接正常" : status === "error" ? "请求失败" : "未检测";
}

function sourceHealthTime(sourceID: string): string {
  const checkedAt = getSourceHealth(sourceID).checkedAt;
  return checkedAt == null ? "尚未检查" : `最近检查 ${new Date(checkedAt).toISOString().slice(0, 16).replace("T", " ")}`;
}

export function settingsSchema() {
  const recentVideos = getRecentVideos(50);
  const recentSearches = getSearchHistory(20);
  const sourceItems = SOURCE_RULES.map((source) => ({
    id: source.id,
    title: source.label,
    subtitle: [source.description || "内置视频规则", isSourceEnabled(source.id) ? "已启用" : "已停用", sourceHealthTime(source.id)].join(" · "),
    badge: sourceHealthLabel(source.id),
    enabled: isSourceEnabled(source.id),
    has_toggle: true,
    removable: false,
  }));
  const videoItems = recentVideos.map((video) => {
    const id = `${video.sourceID}:${video.id}`;
    const sourceLabel = SOURCE_RULES.find((source) => source.id === video.sourceID)?.label ?? video.sourceID;
    return { id, title: video.title, subtitle: sourceLabel, removable: false };
  });
  return {
    title: "MyVideo 设置",
    status: "目录与详情可用 · 原生播放暂不支持",
    status_tone: "warning",
    sections: [
      {
        id: "sources",
        title: "站点规则",
        description: "启用或停用随插件打包的站点规则；健康状态在请求或手动检查后更新。",
        fields: [
          { key: "sources", kind: "list", label: "已内置规则", action_id: "manage_sources", items: sourceItems },
          { key: "check_sources", kind: "button", label: "规则健康状态", description: "请求每个已启用规则的最新目录。", action_id: "check_sources", button_label: "立即检查" },
        ],
      },
      {
        id: "search_history",
        title: "搜索历史",
        description: "最近的搜索词也会在输入相同前缀时作为建议显示。",
        fields: [
          { key: "recent_searches", kind: "list", label: "最近搜索", items: recentSearches.map((query, index) => ({ id: `search:${index}`, title: query, subtitle: "最近搜索" })) },
          { key: "clear_search_history", kind: "button", label: "搜索历史", action_id: "clear_search_history", button_label: "清空历史" },
        ],
      },
      {
        id: "video_state",
        title: "内容状态",
        description: "管理最近出现在首页、目录、搜索或详情中的视频；屏蔽项目会从列表中隐藏，已看项目可用频道筛选过滤。",
        fields: [
          { key: "hidden_videos", kind: "list", label: "屏蔽视频", action_id: "toggle_hidden", items: videoItems.map((item) => ({ ...item, enabled: isHidden(item.id), has_toggle: true })) },
          { key: "watched_videos", kind: "list", label: "已看视频", action_id: "toggle_watched", items: videoItems.map((item) => ({ ...item, enabled: isWatched(item.id), has_toggle: true })) },
        ],
      },
    ],
  };
}

export async function callAction(actionID: string, payload: Record<string, string>) {
  if (actionID === "check_sources") {
    const sources = enabledSources();
    const results = await Promise.all(sources.map(async (source) => {
      try {
        await source.feed("latest", "", 1);
        return true;
      } catch {
        return false;
      }
    }));
    const available = results.filter(Boolean).length;
    return {
      message: `检查完成：${available} 个规则可用，${results.length - available} 个规则失败。`,
      reload: false,
      schema: settingsSchema(),
    };
  }
  if (actionID === "clear_search_history") {
    clearSearchHistory();
    return { message: "已清空搜索历史", reload: false, schema: settingsSchema() };
  }
  if (actionID === "toggle_hidden" || actionID === "toggle_watched") {
    const id = String(payload.item_id || "").trim();
    if (!id) throw new Error("MyVideo: 视频标识无效");
    const enabled = payload.enabled === "true";
    if (actionID === "toggle_hidden") setHidden(id, enabled);
    else setWatched(id, enabled);
    return { message: enabled ? "已更新视频状态" : "已取消视频状态", reload: true, schema: settingsSchema() };
  }
  if (actionID !== "manage_sources" || payload.op !== "toggle") {
    throw new Error("MyVideo: 不支持的设置操作");
  }
  const source = SOURCE_RULES.find((rule) => rule.id === payload.item_id);
  if (!source) throw new Error(`MyVideo: 未知站点规则 ${payload.item_id || "(empty)"}`);
  const enabled = payload.enabled === "true";
  host.kvSet(`${ENABLED_KEY_PREFIX}${source.id}`, enabled ? "true" : "false");
  return {
    message: enabled ? `已启用 ${source.label} 目录` : `已停用 ${source.label} 目录`,
    reload: true,
    schema: settingsSchema(),
  };
}
