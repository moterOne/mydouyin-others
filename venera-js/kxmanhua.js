









function kxToSimplified(text) { if (typeof text !== "string" || !text) return text || ""; return typeof host !== "undefined" && typeof host.toSimplifiedChinese === "function" ? host.toSimplifiedChinese(text) : text; }

class Kxmanhua extends ComicSource {
  name = "开心看漫画";
  key = "kxmanhua";
  version = "1.0.8";
  minAppVersion = "1.0.0";
  url = "https://github.com/moterOne/mydouyin-others/blob/main/venera-js/kxmanhua.js";
  acceleratedUrl = "https://gh.koful.cyou/https://github.com/moterOne/mydouyin-others/blob/main/venera-js/kxmanhua.js";
  settings = {
    site_url: {
      title: "自定义网站根地址",
      type: "input",
      default: "https://kxmanhua.com",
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
    const link = element.attributes.href?.startsWith("/manga/") ? element : element.querySelector(".product__item__text a") || element.querySelector('a[href^="/manga/"]');
    const id = link?.attributes.href.match(/\/manga\/(\d+)/)?.[1];
    if (!id) throw new Error("开心看漫画：漫画卡片缺少详情链接。");
    const image = element.querySelector(".product__item__pic") || element;
    const cover = element.attributes["data-setbg"] || image?.attributes["data-setbg"] || image?.querySelector("img")?.attributes.src || "";
    return {
      id,
      title: kxToSimplified(link.text.trim()),
      cover: this.resolveUrl(cover),
      description: kxToSimplified(element.querySelector(".ep")?.text.trim() || ""),
    };
  }

  parseComicList(document) {
    const comics = [];
    for (const item of document.querySelectorAll(".product__item")) {
      try {
        const comic = this.parseComic(item);
        if (comic) comics.push(comic);
      } catch (_) {}
    }
    return comics;
  }

  getMaxPage(document, page) {
    const pages = document.querySelectorAll(".product__pagination a")
      .map((link) => Number(link.attributes.href.match(/[?&]page=(\d+)/)?.[1] || 0))
      .filter((value) => value > 0);
    return pages.length ? Math.max(...pages) : page;
  }

  explore = [
    {
      title: "开心看漫画",
      type: "singlePageWithMultiPart",
      load: async () => {
        const response = await Network.get(this.baseUrl + "/", this.requestHeaders);
        if (response.status !== 200) throw new Error(`开心看漫画：首页请求失败（HTTP ${response.status}）。`);
        const document = new HtmlDocument(response.body);
        try {
          const sections = {};
          for (const heading of document.querySelectorAll("h4")) {
            const title = kxToSimplified(heading.text.trim());
            const selector = title === "本周热门" ? ".product__sidebar__view__item" : ".product__item";
            let container = heading.parent;
            while (container && !container.querySelectorAll(selector).length) container = container.parent;
            if (!container) continue;
            const seen = new Set();
            const comics = [];
            for (const item of container.querySelectorAll(selector)) {
              try {
                const comic = this.parseComic(item);
                if (!seen.has(comic.id)) { seen.add(comic.id); comics.push(comic); }
              } catch (_) {}
            }
            if (comics.length) sections[title] = comics;
          }
          if (!Object.keys(sections).length) {
            const comics = this.parseComicList(document);
            if (!comics.length) throw new Error("开心看漫画：首页没有可识别的漫画列表。");
            return { 最近更新: comics };
          }
          return sections;
        } finally {
          document.dispose();
        }
      },
    },
    {
      title: "排行榜",
      type: "singlePageWithMultiPart",
      load: async () => {
        const response = await Network.get(this.baseUrl + "/manga/rank", this.requestHeaders);
        if (response.status !== 200) throw new Error(`开心看漫画：排行榜请求失败（HTTP ${response.status}）。`);
        const document = new HtmlDocument(response.body);
        try {
          const sections = {};
          for (const heading of document.querySelectorAll(".trending__product .section-title h4")) {
            const title = kxToSimplified(heading.text.trim());
            let container = heading.parent;
            while (container && !container.querySelectorAll(".product__sidebar__view__item").length) container = container.parent;
            if (!container) continue;
            const comics = container.querySelectorAll(".product__sidebar__view__item").map((item) => {
              try { return this.parseComic(item); } catch (_) { return null; }
            }).filter(Boolean);
            if (title && comics.length) sections[title] = comics;
          }
          if (!Object.keys(sections).length) throw new Error("开心看漫画：排行榜没有可识别的漫画列表。");
          return sections;
        } finally {
          document.dispose();
        }
      },
    },
  ];

  category = {
    title: "开心看漫画",
    parts: [
      {
        name: "漫画类型",
        type: "fixed",
        categories: ["全部漫画", "3D漫画", "韩漫", "日漫", "真人漫画", "耽美BL漫画"],
        itemType: "category",
        categoryParams: ["0", "1", "2", "3", "4", "5"],
      },
    ],
  };

  categoryComics = {
    load: async (category, param, options, page) => {
      const type = ["0", "1", "2", "3", "4", "5"].includes(param) ? param : "0";
      const complete = ["1", "2", "3"].includes(options[0]) ? options[0] : "1";
      const orderby = ["1", "2", "3"].includes(options[1]) ? options[1] : "1";
      const url = `${this.baseUrl}/manga/library?type=${type}&complete=${complete}&page=${page}&orderby=${orderby}`;
      const response = await Network.get(url, this.requestHeaders);
      if (response.status !== 200) throw new Error(`开心看漫画：分类列表请求失败（HTTP ${response.status}）。`);
      const document = new HtmlDocument(response.body);
      try {
        return {
          comics: this.parseComicList(document),
          maxPage: this.getMaxPage(document, page),
        };
      } finally {
        document.dispose();
      }
    },
    optionList: [
      { options: ["1-全部", "2-完结", "3-连载"] },
      { options: ["1-最热门", "2-最近更新", "3-最新上架"] },
    ],
  };

  search = {
    load: async (keyword, options, page) => {
      const url = `${this.baseUrl}/manga/search?keyword=${encodeURIComponent(keyword)}&page=${page}`;
      const response = await Network.get(url, this.requestHeaders);
      if (response.status !== 200) throw new Error(`开心看漫画：搜索失败（HTTP ${response.status}）。`);
      const document = new HtmlDocument(response.body);
      try {
        return {
          comics: this.parseComicList(document),
          maxPage: this.getMaxPage(document, page),
        };
      } finally {
        document.dispose();
      }
    },
    optionList: [],
  };

  comic = {
    loadInfo: async (id) => {
      const response = await Network.get(`${this.baseUrl}/manga/${encodeURIComponent(id)}`, this.requestHeaders);
      if (response.status !== 200) throw new Error(`开心看漫画：详情页请求失败（HTTP ${response.status}）。`);
      const document = new HtmlDocument(response.body);
      try {
        const titleNode = document.querySelector(".anime__details__title");
        const title = titleNode?.querySelector("h3")?.text.trim();
        if (!title) throw new Error("开心看漫画：详情页未找到漫画标题。");
        const cover = document.querySelector(".anime__details__pic")?.attributes["data-setbg"] || "";
        const subtitles = titleNode.querySelectorAll("span").map((node) => node.text.trim());
        const author = subtitles.find((text) => text.startsWith("作者："))?.replace(/^作者：/, "") || "";
        const synopsis = document.querySelectorAll(".anime__details__text p")
          .map((node) => node.text.trim()).find(Boolean) || "";
        const widget = document.querySelector(".anime__details__widget");
        const category = widget?.querySelector("a")?.text.trim() || "";
        const tagLine = widget?.querySelectorAll("li").find((node) => node.text.includes("标签："))?.text || "";
        const tags = tagLine.replace(/^.*?标签：/s, "").trim().split(/\s+/).filter(Boolean);
        const updateText = widget?.text.match(/最近更新：\s*(\d{4}-\d{2}-\d{2})/)?.[1] || "";
        const chapters = new Map();
        document.querySelectorAll(".chapter_list a[href*='/detail/']").forEach((node) => {
          const href = node.attributes.href;
          if (href) chapters.set(this.resolveUrl(href), kxToSimplified(node.text.trim()));
        });
        if (!chapters.size) throw new Error("开心看漫画：详情页未找到章节目录。");
        if (this.loadSetting("chapter_order") === "oldest") {
          const ordered = Array.from(chapters.entries()).reverse();
          chapters.clear();
          for (const [chapterId, chapterTitle] of ordered) chapters.set(chapterId, chapterTitle);
        }
        const score = document.querySelector(".anime__details__rating span")?.text.match(/([0-9]+([.][0-9]+)?)/)?.[1];
        return new ComicDetails({
          title: kxToSimplified(title),
          cover: this.resolveUrl(cover),
          description: kxToSimplified(synopsis),
          tags: { 作者: author ? [kxToSimplified(author)] : [], 分类: category ? [kxToSimplified(category)] : [], 标签: tags.map(kxToSimplified) },
          chapters,
          stars: score === undefined ? undefined : Number(score),
          updateTime: updateText,
          url: `${this.baseUrl}/manga/${encodeURIComponent(id)}`,
        });
      } finally {
        document.dispose();
      }
    },

    loadEp: async (comicId, epId) => {
      const url = this.resolveUrl(epId);
      const response = await Network.get(url, this.requestHeaders);
      if (response.status !== 200) throw new Error(`开心看漫画：章节请求失败（HTTP ${response.status}）。`);
      const document = new HtmlDocument(response.body);
      try {
        const images = document.querySelectorAll('img[src*="/webtoon/content/"]').map((image) => {
          const imageUrl = image.attributes["data-src"] || image.attributes.src;
          return this.resolveUrl(imageUrl);
        }).filter(Boolean);
        if (!images.length) throw new Error("开心看漫画：章节没有找到正文图片。");
        return { images };
      } finally {
        document.dispose();
      }
    },

    onImageLoad: (url) => ({
      url,
      headers: {
        "User-Agent": this.userAgent,
        Referer: this.baseUrl + "/",
        Accept: "image/avif,image/webp,image/*,*/*;q=0.8",
      },
    }),

    link: {
      domains: ["kxmanhua.com", "kxkmh.xyz"],
      linkToId: (url) => url.match(/\/manga\/(\d+)/)?.[1] || null,
    },
  };
}
