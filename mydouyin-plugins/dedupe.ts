import type { CrossSourceSearchCard } from "./search";

export interface DedupeSearchGroup {
  primary: CrossSourceSearchCard;
  alternates: CrossSourceSearchCard[];
}

export function normalizeTitle(title: string): string {
  return title
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\p{P}\p{S}]/gu, "")
    .replace(/\s+/gu, " ")
    .trim();
}

export function dedupeSearchItems(
  items: CrossSourceSearchCard[],
): DedupeSearchGroup[] {
  const groups: DedupeSearchGroup[] = [];
  const groupByTitle = new Map<
    string,
    { group: DedupeSearchGroup; sourceIDs: Set<string> }
  >();

  for (const item of items) {
    const title = normalizeTitle(item.title);
    const existing = title ? groupByTitle.get(title) : undefined;

    if (!existing || existing.sourceIDs.has(item.sourceID)) {
      const group = { primary: item, alternates: [] };
      groups.push(group);
      if (title) groupByTitle.set(title, { group, sourceIDs: new Set([item.sourceID]) });
      continue;
    }

    existing.group.alternates.push(item);
    existing.sourceIDs.add(item.sourceID);
  }

  return groups;
}
