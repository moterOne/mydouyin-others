export interface SourceCard {
  id: string;
  title: string;
  posterURL: string;
  category?: string;
  author?: string;
  publishedAt?: string;
  viewCount?: number;
  tags?: string[];
  durationSec?: number;
}

export interface SourceFeed {
  items: SourceCard[];
  nextCursor: string;
  hasMore: boolean;
}

export interface SourceDetail {
  title: string;
  posterURL?: string;
  description?: string;
  category?: string;
  author?: string;
  publishedAt?: string;
  viewCount?: number;
  tags?: string[];
  durationSec?: number;
}

export interface VideoSourceGroup {
  id: string;
  label: string;
}

export interface VideoSourceRule {
  id: string;
  label: string;
  group?: VideoSourceGroup;
  siteURL?: string;
  description?: string;
  /** Categories advertised to the host's 分区 filter. */
  filterOptions?: { categories?: string[]; tags?: string[] };
  /** Capabilities that turn on published-time and duration filters. */
  filterCapabilities?: { publishedAt?: boolean; durationSec?: boolean };
  /** Site feed: sort values are latest, views (hot/popular), or likes. */
  feed(sort: string, cursor: string, limit: number): Promise<SourceFeed>;
  search?(query: string, cursor: string, limit: number): Promise<SourceFeed>;
  detail(token: string): Promise<SourceDetail>;
}
