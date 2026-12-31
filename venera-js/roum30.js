











function roumToSimplified(text) { if (typeof text !== "string" || !text) return text || ""; return typeof host !== "undefined" && typeof host.toSimplifiedChinese === "function" ? host.toSimplifiedChinese(text) : text; }

class Roum30 extends ComicSource {
  name = "肉漫屋";
  key = "roum30";
  version = "1.0.7";
  minAppVersion = "1.0.0";
  url = "https://github.com/moterOne/mydouyin-others/blob/main/venera-js/roum30.js";
  acceleratedUrl = "https://gh.koful.cyou/https://github.com/moterOne/mydouyin-others/blob/main/venera-js/roum30.js";
  settings = {
    site_url: {
      title: "自定义网站根地址",
      type: "input",
      default: "https://roum30.xyz",
    },
    chapter_order: {
      title: "章节顺序",
      type: "select",
      options: [
        { value: "newest", text: "最新章节在前" },
        { value: "oldest", text: "最早章节在前" },
      ],
      default: "newest",
    },
    downloadThreads: {
      title: "离线下载并发数",
      type: "select",
      options: [
        { value: "global", text: "跟随全局设置" },
        ...Array.from({ length: 16 }, (_, index) => ({ value: index + 1, text: String(index + 1) })),
      ],
      default: "global",
    },
    preloadImageCount: {
      title: "阅读预加载图片数",
      type: "select",
      options: [
        { value: "global", text: "跟随全局设置" },
        ...Array.from({ length: 16 }, (_, index) => ({ value: index + 1, text: String(index + 1) })),
      ],
      default: "global",
    },
  };

  get baseUrl() {
    const configured = this.loadSetting("site_url");
    const raw = typeof configured === "string" && configured.trim() ? configured.trim() : this.settings.site_url.default;
    if (/^[a-z][a-z0-9+.-]*:\/\//i.test(raw) && !/^https?:\/\//i.test(raw)) return this.settings.site_url.default;
    const protocol = /^http:\/\//i.test(raw) ? "http://" : "https://";
    const host = raw.replace(/^https?:\/\//i, "").replace(/^\/\//, "").split(/[/?#]/, 1)[0];
    return host ? `${protocol}${host}` : this.settings.site_url.default;
  }

  userAgent = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

  get requestHeaders() {
    return {
      "User-Agent": this.userAgent,
      Referer: this.baseUrl + "/",
    };
  }

  resolveUrl(value) {
    const path = typeof value === "string" ? value.trim() : "";
    if (!path) return "";
    const colon = path.indexOf(":");
    const firstSlash = path.indexOf("/");
    if (colon > 0 && (firstSlash < 0 || colon < firstSlash)) return path;
    const scheme = this.baseUrl.slice(0, this.baseUrl.indexOf(":") + 1);
    if (path.startsWith("//")) return scheme + path;
    const authorityEnd = this.baseUrl.indexOf("/", this.baseUrl.indexOf("://") + 3);
    const origin = authorityEnd < 0 ? this.baseUrl : this.baseUrl.slice(0, authorityEnd);
    const base = this.baseUrl.endsWith("/") ? this.baseUrl.slice(0, -1) : this.baseUrl;
    return path.startsWith("/") ? origin + path : base + "/" + path;
  }

  parseComic(element) {
    const href = element.attributes.href || element.querySelector('a[href^="/books/"]')?.attributes.href || "";
    const id = href.match(/\/books\/([^/?#]+)/)?.[1];
    if (!id) throw new Error("肉漫屋：漫画卡片缺少详情链接。");
    const image = element.querySelector("img");
    const title = roumToSimplified(element.querySelector("h3")?.text.trim() || image?.attributes.alt?.trim() || "");
    if (!title) throw new Error("肉漫屋：漫画卡片缺少标题。");
    const cover = image?.attributes["data-src"] || image?.attributes.src || "";
    const description = element.querySelectorAll(".site-comic-meta").map((node) => node.text.trim()).filter(Boolean).join(" · ");
    return {
      id,
      title,
      cover: this.resolveUrl(cover),
      description: roumToSimplified(description),
    };
  }

  parseComicElements(elements) {
    const seen = new Set();
    const comics = [];
    for (const element of elements) {
      try {
        const comic = this.parseComic(element);
        if (!seen.has(comic.id)) {
          seen.add(comic.id);
          comics.push(comic);
        }
      } catch (_) {}
    }
    return comics;
  }

  parseComicList(document) {
    return this.parseComicElements(document.querySelectorAll("a.site-comic"));
  }

  getMaxPage(document, page) {
    const pages = document.querySelectorAll('a[href*="page="]')
      .map((link) => Number(link.attributes.href.match(/[?&]page=(\d+)/)?.[1] || 0))
      .filter((value) => value > 0);
    return pages.length ? Math.max(...pages) : page;
  }

  extractImagePaths(document) {
    for (const script of document.querySelectorAll("script")) {
      const text = script.text || "";
      const marker = text.indexOf("imagePaths:");
      if (marker < 0) continue;
      const start = text.indexOf("[", text.indexOf("=", marker));
      if (start < 0) continue;
      let depth = 0;
      let inString = false;
      let escaped = false;
      for (let i = start; i < text.length; i++) {
        const character = text[i];
        if (inString) {
          if (escaped) escaped = false;
          else if (character === "\\") escaped = true;
          else if (character === '"') inString = false;
          continue;
        }
        if (character === '"') inString = true;
        else if (character === "[") depth++;
        else if (character === "]" && --depth === 0) {
          try {
            const paths = JSON.parse(text.slice(start, i + 1));
            if (Array.isArray(paths)) return paths.filter((path) => typeof path === "string" && path.length > 0);
          } catch (_) {}
          break;
        }
      }
    }
    return [];
  }

  explore = [
    {
      title: "肉漫屋",
      type: "singlePageWithMultiPart",
      load: async () => {
        const response = await Network.get(this.baseUrl + "/home", this.requestHeaders);
        if (response.status !== 200) throw new Error("肉漫屋：首页请求失败（HTTP " + response.status + "）。");
        const document = new HtmlDocument(response.body);
        try {
          const sections = {};
          for (const section of document.querySelectorAll(".site-home-section")) {
            const heading = section.querySelector("h2")?.text.trim() || section.querySelector("h3")?.text.trim() || "";
            const comics = this.parseComicElements(section.querySelectorAll("a.site-comic"));
            if (heading && comics.length) sections[roumToSimplified(heading)] = comics;
          }
          if (!Object.keys(sections).length) {
            const comics = this.parseComicList(document);
            if (!comics.length) throw new Error("肉漫屋：首页没有可识别的漫画列表。");
            sections["最近更新"] = comics;
          }
          return sections;
        } finally {
          document.dispose();
        }
      },
    },
    {
      title: "新作人气排行",
      type: "multiPageComicList",
      load: async (page) => {
        const response = await Network.get(this.baseUrl + "/books/new?sort=popular&page=" + (page || 1), this.requestHeaders);
        if (response.status !== 200) throw new Error("肉漫屋：人气榜请求失败（HTTP " + response.status + "）。");
        const document = new HtmlDocument(response.body);
        try {
          return { comics: this.parseComicList(document), maxPage: this.getMaxPage(document, page || 1) };
        } finally {
          document.dispose();
        }
      },
    },
  ];

  category = {
    title: "肉漫屋",
    parts: [
      {
        name: "分类",
        type: "fixed",
        categories: ["全部漫画", "连载中", "已完结", "新上架"],
        itemType: "category",
        categoryParams: ["all", "ongoing", "completed", "new"],
      },
    ],
  };

  categoryComics = {
    load: async (category, param, options, page) => {
      const sort = options?.[0]?.split("-")[0];
      const path = param === "new"
        ? "/books/new" + (sort === "popular" ? "?sort=popular&page=" : "?page=") + page
        : param === "ongoing"
          ? "/books?continued=true&page=" + page
          : param === "completed"
            ? "/books?continued=false&page=" + page
            : "/books?page=" + page;
      const response = await Network.get(this.baseUrl + path, this.requestHeaders);
      if (response.status !== 200) throw new Error("肉漫屋：分类列表请求失败（HTTP " + response.status + "）。");
      const document = new HtmlDocument(response.body);
      try {
        return { comics: this.parseComicList(document), maxPage: this.getMaxPage(document, page) };
      } finally {
        document.dispose();
      }
    },
    optionLoader: async (category, param) => param === "new"
      ? [{ label: "排序", options: ["latest-最新上架", "popular-新作人气"] }]
      : [],
  };

  search = {
    load: async (keyword, options, page) => {
      const sort = options?.[0]?.split("-")[0] || "views";
      const url = this.baseUrl + "/search?term=" + encodeURIComponent(keyword) + "&sort=" + encodeURIComponent(sort) + "&page=" + page;
      const response = await Network.get(url, this.requestHeaders);
      if (response.status !== 200) throw new Error("肉漫屋：搜索失败（HTTP " + response.status + "）。");
      const document = new HtmlDocument(response.body);
      try {
        return { comics: this.parseComicList(document), maxPage: this.getMaxPage(document, page) };
      } finally {
        document.dispose();
      }
    },
    optionList: [],
  };

  comic = {
    loadInfo: async (id) => {
      const url = this.baseUrl + "/books/" + encodeURIComponent(id);
      const response = await Network.get(url, this.requestHeaders);
      if (response.status !== 200) throw new Error("肉漫屋：详情页请求失败（HTTP " + response.status + "）。");
      const document = new HtmlDocument(response.body);
      try {
        const title = roumToSimplified(document.querySelector(".site-book-info h1")?.text.trim() || "");
        if (!title) throw new Error("肉漫屋：详情页未找到漫画标题。");
        const cover = document.querySelector(".site-detail-cover img")?.attributes.src || "";
        const description = roumToSimplified((document.querySelector(".site-book-synopsis")?.text.trim() || "").replace(/^叙述[：:]?\s*/, ""));
        const fields = {};
        const labels = document.querySelectorAll(".site-book-data dt").map((node) => roumToSimplified(node.text.trim()));
        const values = document.querySelectorAll(".site-book-data dd").map((node) => roumToSimplified(node.text.trim()));
        for (let i = 0; i < Math.min(labels.length, values.length); i++) fields[labels[i]] = values[i];
        const chapters = new Map();
        document.querySelectorAll(".site-chapter-link").forEach((node) => {
          const index = node.attributes.href.match(/\/books\/[^/?#]+\/(\d+)(?:[?#].*)?$/)?.[1];
          if (index) chapters.set(index, roumToSimplified(node.text.trim()));
        });
        if (!chapters.size) throw new Error("肉漫屋：详情页未找到章节目录。");
        if (this.loadSetting("chapter_order") === "oldest") {
          const ordered = Array.from(chapters.entries()).reverse();
          chapters.clear();
          for (const [chapterId, chapterTitle] of ordered) chapters.set(chapterId, chapterTitle);
        }
        return new ComicDetails({
          title,
          cover: this.resolveUrl(cover),
          description,
          tags: {
            作者: fields["作者"] ? [fields["作者"]] : [],
            状态: fields["状态"] ? [fields["状态"]] : [],
            地区: fields["地区"] ? [fields["地区"]] : [],
          },
          chapters,
          updateTime: fields["更新"] || "",
          url,
        });
      } finally {
        document.dispose();
      }
    },

    loadEp: async (comicId, epId) => {
      const url = this.baseUrl + "/books/" + encodeURIComponent(comicId) + "/" + encodeURIComponent(epId);
      const response = await Network.get(url, this.requestHeaders);
      if (response.status !== 200) throw new Error("肉漫屋：章节请求失败（HTTP " + response.status + "）。");
      const document = new HtmlDocument(response.body);
      try {
        // Reader HTML carries short-lived signed /m/ image URLs in imagePaths; keep them opaque.
        const images = this.extractImagePaths(document).map((image) => this.resolveUrl(image)).filter(Boolean);
        if (!images.length) throw new Error("肉漫屋：章节没有找到加密图片地址。");
        return { images };
      } finally {
        document.dispose();
      }
    },

    onImageLoad: (url) => {
      const headers = {
        "User-Agent": this.userAgent,
        Referer: this.baseUrl + "/",
        Accept: "image/avif,image/webp,image/*,*/*;q=0.8",
      };
      if (!url.includes("/sr:1/")) return { url, headers };
      const encodedPath = url.split("/").pop()?.split(".").slice(0, -1).join(".") || "";
      const imagePath = Convert.decodeUtf8(Convert.decodeBase64(encodedPath));
      const hash = Convert.hexEncode(Convert.md5(Convert.encodeUtf8(imagePath)));
      const sliceCount = parseInt(hash.slice(-2), 16) % 10 + 5;
      const modifyImage = `function modifyImage(image) {
  const count = ${sliceCount};
  const stripHeight = Math.floor(image.height / count);
  const remainder = image.height % count;
  const output = Image.empty(image.width, image.height);
  for (let index = 0; index < count; index++) {
    let sourceHeight = stripHeight;
    let destinationY = stripHeight * index;
    const sourceY = image.height - stripHeight * (index + 1) - remainder;
    if (index === 0) sourceHeight += remainder;
    else destinationY += remainder;
    output.fillImageRangeAt(0, destinationY, image, 0, sourceY, image.width, sourceHeight);
  }
  return output;
};`;
      return { url, headers, modifyImage };
    },

    link: {
      domains: ["roum30.xyz"],
      linkToId: (value) => value.match(/\/books\/([^/?#]+)/)?.[1] || null,
    },
  };
}
