export interface FilterableVideo {
  sourceID: string;
  id: string;
  title: string;
  tags?: string[];
  publishedAt?: string;
  durationSec?: number;
  watched?: boolean;
}

export interface VideoFilters {
  sourceID?: string;
  source?: string;
  tag?: string;
  category?: string;
  timeWindow?: "day" | "week" | "month";
  durationBand?: "short" | "medium" | "long";
  hide_watched?: boolean;
}

const DAY_MS = 24 * 60 * 60 * 1000;

function selectedValue(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const normalized = value.trim().toLocaleLowerCase();
  return normalized || undefined;
}

function publishedTime(value: string | undefined): number | undefined {
  if (!value) return undefined;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function matchesDuration(duration: number | undefined, band: "short" | "medium" | "long"): boolean {
  if (typeof duration !== "number" || !Number.isFinite(duration)) return false;
  if (band === "short") return duration < 5 * 60;
  if (band === "medium") return duration >= 5 * 60 && duration < 20 * 60;
  return duration >= 20 * 60;
}

export function filterVideos<T extends FilterableVideo>(
  items: readonly T[],
  filters: VideoFilters,
  hiddenIDs: ReadonlySet<string>,
  nowMs: number,
): T[] {
  const sourceID = selectedValue(filters.sourceID ?? filters.source);
  const category = selectedValue(filters.category);
  const tag = selectedValue(filters.tag);
  const window = filters.timeWindow;
  const durationBand = filters.durationBand;
  const cutoff = window === "day" ? nowMs - DAY_MS
    : window === "week" ? nowMs - 7 * DAY_MS
      : window === "month" ? nowMs - 30 * DAY_MS
        : undefined;

  return items.filter((item) => {
    if (hiddenIDs.has(item.id)) return false;
    if (sourceID && item.sourceID.toLocaleLowerCase() !== sourceID) return false;
    if (filters.hide_watched && item.watched !== false) return false;

    if (category) {
      const title = selectedValue(item.title);
      const tags = item.tags?.map(selectedValue).filter((value): value is string => value !== undefined) ?? [];
      if (!tags.includes(category) && title !== category) return false;
    }
    if (tag) {
      const title = selectedValue(item.title);
      const tags = item.tags?.map(selectedValue).filter((value): value is string => value !== undefined) ?? [];
      if (!tags.includes(tag) && !title?.includes(tag)) return false;
    }
    if (cutoff !== undefined) {
      const publishedAt = publishedTime(item.publishedAt);
      if (publishedAt === undefined || publishedAt < cutoff || publishedAt > nowMs) return false;
    }
    if (durationBand && !matchesDuration(item.durationSec, durationBand)) return false;
    return true;
  });
}
