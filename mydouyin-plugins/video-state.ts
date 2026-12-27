export type VideoRef = {
  id: string;
  sourceID: string;
  title: string;
  posterURL?: string;
};

const RECENT_VIDEOS_KEY = "myvideo:recent-videos";
const HIDDEN_IDS_KEY = "myvideo:hidden-video-ids";
const WATCHED_IDS_KEY = "myvideo:watched-video-ids";
const MAX_RECENT_VIDEOS = 100;

function isVideoRef(value: unknown): value is VideoRef {
  if (typeof value !== "object" || value === null) return false;
  const item = value as Record<string, unknown>;
  return (
    typeof item.id === "string" &&
    typeof item.sourceID === "string" &&
    typeof item.title === "string" &&
    (item.posterURL === undefined || typeof item.posterURL === "string")
  );
}

function readRecentVideos(): VideoRef[] {
  try {
    const parsed: unknown = JSON.parse(host.kvGet(RECENT_VIDEOS_KEY) || "[]");
    if (!Array.isArray(parsed)) return [];

    const result: VideoRef[] = [];
    const seen = new Set<string>();
    for (const value of parsed) {
      if (!isVideoRef(value)) continue;
      const key = `${value.sourceID}:${value.id}`;
      if (seen.has(key)) continue;
      seen.add(key);
      result.push(value);
      if (result.length === MAX_RECENT_VIDEOS) break;
    }
    return result;
  } catch {
    return [];
  }
}

function readIDs(key: string): string[] {
  try {
    const parsed: unknown = JSON.parse(host.kvGet(key) || "[]");
    if (!Array.isArray(parsed)) return [];
    return [...new Set(parsed.filter((id): id is string => typeof id === "string"))];
  } catch {
    return [];
  }
}

export function rememberVideos(items: VideoRef[]): void {
  const combined = [...items.filter(isVideoRef), ...readRecentVideos()];
  const result: VideoRef[] = [];
  const seen = new Set<string>();
  for (const item of combined) {
    const key = `${item.sourceID}:${item.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(item);
    if (result.length === MAX_RECENT_VIDEOS) break;
  }
  host.kvSet(RECENT_VIDEOS_KEY, JSON.stringify(result));
}

export function getRecentVideos(limit?: number): VideoRef[] {
  const videos = readRecentVideos();
  const count = limit === undefined ? videos.length : Math.max(0, Math.trunc(limit));
  return videos.slice(0, count);
}

function setID(key: string, id: string, enabled: boolean): void {
  const ids = readIDs(key);
  const updated = enabled ? [...ids.filter((value) => value !== id), id] : ids.filter((value) => value !== id);
  host.kvSet(key, JSON.stringify(updated));
}

export function setHidden(id: string, hidden: boolean): void {
  setID(HIDDEN_IDS_KEY, id, hidden);
}

export function isHidden(id: string): boolean {
  return readIDs(HIDDEN_IDS_KEY).includes(id);
}

export function getHiddenIDs(): string[] {
  return readIDs(HIDDEN_IDS_KEY);
}

export function setWatched(id: string, watched: boolean): void {
  setID(WATCHED_IDS_KEY, id, watched);
}

export function isWatched(id: string): boolean {
  return readIDs(WATCHED_IDS_KEY).includes(id);
}

export function getWatchedIDs(): string[] {
  return readIDs(WATCHED_IDS_KEY);
}
