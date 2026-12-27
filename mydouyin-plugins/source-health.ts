export type SourceHealth = {
  status: "unknown" | "ok" | "error";
  checkedAt: number | null;
};

const STORAGE_KEY_PREFIX = "myvideo.source.health.";

function storageKey(sourceID: string): string {
  return `${STORAGE_KEY_PREFIX}${encodeURIComponent(sourceID)}`;
}

export function recordSourceHealth(sourceID: string, success: boolean): void {
  const health: SourceHealth = {
    status: success ? "ok" : "error",
    checkedAt: Date.now(),
  };
  host.kvSet(storageKey(sourceID), JSON.stringify(health));
}

export function getSourceHealth(sourceID: string): SourceHealth {
  const raw = host.kvGet(storageKey(sourceID));
  if (typeof raw !== "string") return { status: "unknown", checkedAt: null };

  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) {
      return { status: "unknown", checkedAt: null };
    }

    const value = parsed as { status?: unknown; checkedAt?: unknown };
    if (
      (value.status !== "ok" && value.status !== "error") ||
      typeof value.checkedAt !== "number" ||
      !Number.isFinite(value.checkedAt)
    ) {
      return { status: "unknown", checkedAt: null };
    }

    return { status: value.status, checkedAt: value.checkedAt };
  } catch {
    return { status: "unknown", checkedAt: null };
  }
}
