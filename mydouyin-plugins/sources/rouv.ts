import type { VideoSourceRule, SourceCard, SourceFeed } from "./types";

const SITE = "https://rouvb2.xyz";
const USER_AGENT = "Mozilla/5.0 (Linux; Android 10) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";

function decodeEntities(value: string): string {
  return value.replace(/&(#x[0-9a-f]+|#\d+|amp|quot|apos|#39|lt|gt);/gi, (entity, body: string) => {
    const key = body.toLowerCase();
    if (key === "amp") return "&";
    if (key === "quot") return '"';
    if (key === "apos" || key === "#39") return "'";
    if (key === "lt") return "<";
    if (key === "gt") return ">";
    const code = key.startsWith("#x") ? parseInt(key.slice(2), 16) : parseInt(key.slice(1), 10);
    return Number.isFinite(code) && code >= 0 && code <= 0x10ffff ? String.fromCodePoint(code) : entity;
  });
}

function attribute(tag: string, name: string): string {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = tag.match(new RegExp("(?:^|\\s)" + escaped + "\\s*=\\s*(?:\"([^\"]*)\"|'([^']*)')", "i"));
  return decodeEntities(match?.[1] ?? match?.[2] ?? "").trim();
}

function absoluteURL(value: string): string {
  const clean = decodeEntities(value).trim();
  if (!clean) return "";
  if (clean.startsWith("//")) return "https:" + clean;
  try {
    return new URL(clean, SITE + "/").toString();
  } catch {
    return "";
  }
}

async function requestHTML(url: string, referer: string): Promise<string> {
  const response = await fetch(url, {
    headers: {
      Accept: "text/html,application/xhtml+xml",
      Referer: referer,
      "User-Agent": USER_AGENT,
    },
  });
  if (!response.ok) throw new Error(`rouv: HTTP ${response.status}`);
  return response.text();
}

function parseCards(html: string): SourceCard[] {
  const cards: SourceCard[] = [];
  const seen = new Set<string>();
  const anchors = /<a\b([^>]*\bhref\s*=\s*["']\/v\/([^"'?#]+)["'][^>]*)>([\s\S]*?)<\/a>/gi;
  let match: RegExpExecArray | null;
  while ((match = anchors.exec(html)) !== null) {
    const id = decodeEntities(match[2]).trim();
    if (!id || seen.has(id)) continue;
    const body = match[3];
    const image = body.match(/<img\b[^>]*>/i)?.[0] ?? "";
    const poster = absoluteURL(attribute(image, "src") || attribute(image, "data-src"));
    const rawTitle = attribute(image, "alt");
    const title = rawTitle || decodeEntities(body.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim());
    if (!title || !poster) continue;
    seen.add(id);
    cards.push({ id, title, posterURL: poster });
  }
  return cards;
}

function metaContent(html: string, key: string): string {
  for (const tag of html.match(/<meta\b[^>]*>/gi) ?? []) {
    const name = attribute(tag, "property") || attribute(tag, "name");
    if (name.toLowerCase() === key.toLowerCase()) return attribute(tag, "content");
  }
  return "";
}

function parseDetail(html: string, id: string): { title: string; posterURL?: string; description?: string } {
  const titleTag = html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? "";
  const headingTag = html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i)?.[1] ?? "";
  const title = metaContent(html, "og:title") || decodeEntities(titleTag.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim()) || decodeEntities(headingTag.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim());
  if (!title) throw new Error(`rouv: 视频 ${id} 标题不可用`);
  const posterURL = absoluteURL(metaContent(html, "og:image"));
  const description = metaContent(html, "description") || metaContent(html, "og:description");
  return { title, posterURL: posterURL || undefined, description: description || undefined };
}

function pageNumber(html: string, key: string, fallback: number): number {
  const match = html.match(new RegExp("\\b" + key + "\\s*:\\s*(\\d+)"));
  const value = match ? Number(match[1]) : fallback;
  return Number.isSafeInteger(value) && value > 0 ? value : fallback;
}

function parseCursor(cursor: string): { page: number; offset: number } {
  const match = cursor.trim().match(/^(\d+):(\d+)$/);
  if (!match) return { page: 1, offset: 0 };
  const page = Number(match[1]);
  const offset = Number(match[2]);
  if (!Number.isSafeInteger(page) || page < 1 || !Number.isSafeInteger(offset) || offset < 0) {
    return { page: 1, offset: 0 };
  }
  return { page, offset };
}

function orderFor(sort: string): string {
  switch (sort.trim().toLowerCase()) {
    case "hot":
    case "popular":
    case "views":
    case "viewcount":
      return "viewCount";
    case "likes":
    case "likecount":
      return "likeCount";
    default:
      return "createdAt";
  }
}

export const rouvRule: VideoSourceRule = {
  id: "rouv",
  label: "Rouv",
  siteURL: SITE,
  description: "Rouv 视频目录规则",
  async feed(sort: string, cursor: string, limit: number): Promise<SourceFeed> {
    const state = parseCursor(cursor);
    const url = new URL("/v", SITE);
    url.searchParams.set("page", String(state.page));
    url.searchParams.set("order", orderFor(sort));
    const html = await requestHTML(url.toString(), `${SITE}/v`);
    const cards = parseCards(html);
    const page = pageNumber(html, "pageNum", state.page);
    const totalPage = pageNumber(html, "totalPage", page);
    const start = Math.min(state.offset, cards.length);
    const count = Math.max(1, Math.trunc(limit) || 12);
    const items = cards.slice(start, start + count);
    const nextOffset = start + items.length;
    let nextCursor = "";
    if (nextOffset < cards.length) {
      nextCursor = `${page}:${nextOffset}`;
    } else if (page < totalPage) {
      nextCursor = `${page + 1}:0`;
    }
    return { items, nextCursor, hasMore: nextCursor !== "" };
  },
  async detail(token: string) {
    const id = token.trim();
    if (!/^[A-Za-z0-9_-]+$/.test(id)) throw new Error("rouv: 视频 ID 无效");
    const html = await requestHTML(`${SITE}/v/${encodeURIComponent(id)}`, `${SITE}/v`);
    return parseDetail(html, id);
  },
};
