import type { SourceCard, SourceFeed, VideoSourceRule } from "./types";

const PUBLISHER = "https://51blk20.com/";
const LINE_NAMES = ["线路一", "线路二", "线路三", "线路四"];
const ALLOWED_HOSTS = new Set([
  "www.mmivdkrjt.cc",
  "mmivdkrjt.cc",
  "allow.tehrfquvm.cc",
  "billion.tehrfquvm.cc",
  "blue.tehrfquvm.cc",
  "d36tmvlqa1tkhg.cloudfront.net",
]);
const USER_AGENT = "Mozilla/5.0 (Linux; Android 10) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";

function decodeEntities(value: string): string {
  return value.replace(/&amp;|&#0*38;|&quot;|&#0*34;|&#39;|&apos;|&lt;|&gt;/gi, (entity) => {
    switch (entity.toLowerCase()) {
      case "&amp;": case "&#38;": return "&";
      case "&quot;": case "&#34;": return '"';
      case "&#39;": case "&apos;": return "'";
      case "&lt;": return "<";
      case "&gt;": return ">";
      default: return entity;
    }
  });
}

function attr(tag: string, name: string): string {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = tag.match(new RegExp("\\b" + escaped + "\\s*=\\s*(?:\"([^\"]*)\"|'([^']*)')", "i"));
  return decodeEntities(match?.[1] ?? match?.[2] ?? "").trim();
}

function text(value: string): string {
  return decodeEntities(value.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ")).trim();
}

function safeURL(value: string, base: string): string {
  try {
    const url = new URL(decodeEntities(value), base);
    const hostAllowed = ALLOWED_HOSTS.has(url.hostname) || url.hostname.endsWith(".tehrfquvm.cc");
    return url.protocol === "https:" && hostAllowed ? url.toString() : "";
  } catch {
    return "";
  }
}

function decodeBase64UTF8(encoded: string): string {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  const bytes: number[] = [];
  let buffer = 0;
  let bits = 0;
  for (const char of encoded) {
    if (char === "=") break;
    const value = alphabet.indexOf(char);
    if (value < 0) continue;
    buffer = (buffer << 6) | value;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      bytes.push((buffer >> bits) & 255);
      buffer &= (1 << bits) - 1;
    }
  }
  return decodeURIComponent(bytes.map((byte) => `%${byte.toString(16).padStart(2, "0")}`).join(""));
}

async function requestHTML(url: string, referer: string): Promise<string> {
  const response = await fetch(url, {
    headers: { Accept: "text/html,application/xhtml+xml", Referer: referer, "User-Agent": USER_AGENT },
  });
  if (!response.ok) throw new Error(`51blk: HTTP ${response.status}`);
  const html = await response.text();
  const encoded = html.match(/document\.write\s*\(\s*Base64\.decode\(['\"]([A-Za-z0-9+/=]+)['\"]\)\s*\)/)?.[1];
  return encoded ? decodeBase64UTF8(encoded) : html;
}

async function discoverLines(): Promise<string[]> {
  let html = await requestHTML(PUBLISHER, PUBLISHER);
  if (!/\bwords\s*=\s*['"]/i.test(html)) {
    const loadingLink = html.match(/<a\b([^>]*href=['"][^'"]*mmivdkrjt\.cc[^'"]*['"][^>]*)>/i)?.[1] ?? "";
    const target = safeURL(attr(loadingLink, "href"), PUBLISHER);
    if (target) html = await requestHTML(target, PUBLISHER);
  }
  const wordList = html.match(/\bwords\s*=\s*['"]([^'"]+)['"]/i)?.[1]
    ?.split(",").map((word) => word.trim()).filter((word) => /^[a-z]+$/.test(word)) ?? [];
  if (wordList.length === 0) throw new Error("51blk: 发布页线路列表不可用");
  const used = new Set<string>();
  const lines = LINE_NAMES.slice(0, 3).map(() => {
    let word = "";
    while (!word || used.has(word)) word = wordList[Math.floor(Math.random() * wordList.length)];
    used.add(word);
    return `https://${word}.tehrfquvm.cc/`;
  });
  const lineFourHost = html.match(/id=['"]line4-btn['"][\s\S]*?<div class=['"]btnLink['"]>([^<]+)</i)?.[1]?.trim() ?? "";
  const lineFour = safeURL(`https://${lineFourHost}/`, PUBLISHER);
  if (!lineFour) throw new Error("51blk: 线路四不可用");
  lines.push(lineFour);
  return lines;
}

function parseCursor(cursor: string): { page: number; offset: number } {
  const match = cursor.trim().match(/^(\d+):(\d+)$/);
  if (!match) return { page: 1, offset: 0 };
  const page = Number(match[1]);
  const offset = Number(match[2]);
  return Number.isSafeInteger(page) && page > 0 && Number.isSafeInteger(offset) && offset >= 0
    ? { page, offset }
    : { page: 1, offset: 0 };
}

function parseCards(html: string, origin: string): SourceCard[] {
  const cards: SourceCard[] = [];
  const seen = new Set<string>();
  const articles = html.match(/<article\b[\s\S]*?<\/article>/gi) ?? [];
  for (const article of articles) {
    const link = article.match(/<a\b([^>]*?)>/i)?.[1] ?? "";
    const href = attr(link, "href");
    const idMatch = href.match(/\/archives\/(\d+)\/?(?:[?#]|$)/);
    if (!idMatch || seen.has(idMatch[1])) continue;
    const title = text(article.match(/<h2\b[^>]*>([\s\S]*?)<\/h2>/i)?.[1] ?? "");
    if (!title) continue;
    const bannerURL = article.match(/loadBannerDirect\(\s*['\"]([^'\"]+)['\"]/i)?.[1] ?? "";
    const imageTag = article.match(/<img\b[^>]*>/i)?.[0] ?? "";
    const posterURL = bannerURL || attr(imageTag, "src") || attr(imageTag, "data-src");
    seen.add(idMatch[1]);
    cards.push({
      id: idMatch[1],
      title,
      posterURL: posterURL ? new URL(decodeEntities(posterURL), origin).toString() : "",
    });
  }
  return cards;
}

function meta(html: string, key: string): string {
  for (const tag of html.match(/<meta\b[^>]*>/gi) ?? []) {
    if ((attr(tag, "property") || attr(tag, "name")).toLowerCase() === key.toLowerCase()) return attr(tag, "content");
  }
  return "";
}

function nextPage(html: string, current: number, base: string): string {
  const nextHref = html.match(/<link\b(?=[^>]*\brel=['\"]next['\"])[^>]*>/i)?.[0] ?? "";
  const href = attr(nextHref, "href");
  if (href) {
    const url = new URL(href, base);
    const page = url.pathname.match(/\/page\/(\d+)/);
    if (page) return page[1];
  }
  const pageLink = new RegExp("href=['\"]([^'\"]*/page/" + (current + 1) + "/[^'\"]*)['\"]", "i").exec(html);
  return pageLink ? String(current + 1) : "";
}

function ruleFor(lineIndex: number): VideoSourceRule {
  const lineName = LINE_NAMES[lineIndex];
  const id = `51blk-line-${lineIndex + 1}`;

  async function site(): Promise<string> {
    const lines = await discoverLines();
    const url = lines[lineIndex];
    if (!url) throw new Error(`51blk: ${lineName} 当前不可用`);
    return url;
  }

  return {
    id,
    label: `51爆料 · ${lineName}`,
    group: { id: "51blk", label: "51爆料" },
    siteURL: PUBLISHER,
    description: `从 51blk20 发布页发现并选择${lineName}`,
    async feed(_sort: string, cursor: string, limit: number): Promise<SourceFeed> {
      const origin = await site();
      const { page, offset } = parseCursor(cursor);
      const url = new URL(page === 1 ? "/" : `/page/${page}/`, origin);
      const html = await requestHTML(url.toString(), origin);
      const all = parseCards(html, origin);
      const count = Math.max(1, Math.trunc(limit) || 12);
      const items = all.slice(offset, offset + count);
      const end = offset + items.length;
      const next = nextPage(html, page, url.toString());
      const nextCursor = end < all.length ? `${page}:${end}` : next ? `${next}:0` : "";
      return { items, nextCursor, hasMore: Boolean(nextCursor) };
    },
    async search(query: string, cursor: string, limit: number): Promise<SourceFeed> {
      const origin = await site();
      const { page, offset } = parseCursor(cursor);
      const path = page === 1
        ? `/search/${encodeURIComponent(query.trim())}/`
        : `/search/${encodeURIComponent(query.trim())}/page/${page}/`;
      const url = new URL(path, origin);
      const html = await requestHTML(url.toString(), origin);
      const all = parseCards(html, origin);
      const count = Math.max(1, Math.trunc(limit) || 12);
      const items = all.slice(offset, offset + count);
      const end = offset + items.length;
      const next = nextPage(html, page, url.toString());
      const nextCursor = end < all.length ? `${page}:${end}` : next ? `${next}:0` : "";
      return { items, nextCursor, hasMore: Boolean(nextCursor) };
    },
    async detail(token: string) {
      const id = token.trim();
      if (!/^\d+$/.test(id)) throw new Error("51blk: 文章 ID 无效");
      const origin = await site();
      const html = await requestHTML(new URL(`/archives/${id}/`, origin).toString(), origin);
      const title = meta(html, "og:title") || text(html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i)?.[1] ?? "");
      if (!title) throw new Error(`51blk: 文章 ${id} 标题不可用`);
      const posterURL = meta(html, "og:image");
      const description = meta(html, "og:description") || meta(html, "description");
      return { title, posterURL: posterURL || undefined, description: description || undefined };
    },
  };
}

export const fiftyOneRules: VideoSourceRule[] = LINE_NAMES.map((_, index) => ruleFor(index));
