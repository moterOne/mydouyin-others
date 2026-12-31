









function jjmToSimplified(text) { if (typeof text !== "string" || !text) return text || ""; return typeof host !== "undefined" && typeof host.toSimplifiedChinese === "function" ? host.toSimplifiedChinese(text) : text; }

class Jjmhw extends ComicSource {
  name = "漫小肆韩漫";
  key = "jjmhw";
  version = "1.0.15";
  minAppVersion = "1.0.0";
  url = "https://github.com/moterOne/mydouyin-others/blob/main/venera-js/jjmhw.js";
  acceleratedUrl = "https://gh.koful.cyou/https://github.com/moterOne/mydouyin-others/blob/main/venera-js/jjmhw.js";
  settings = {
    site_url: {
      title: "自定义网站根地址",
      type: "input",
      default: "https://www.jjmhw9.top",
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

  get account() {
    return {
      loginWithWebview: {
        url: this.baseUrl + "/login",
        checkStatus: (url, title) => url.includes("/ucenter") && !/登录|login/i.test(title),
      },
    };
  }

  get baseUrl() {
    const configured = this.loadSetting("site_url");
    const raw = typeof configured === "string" && configured.trim() ? configured.trim() : this.settings.site_url.default;
    if (/^[a-z][a-z0-9+.-]*:\/\//i.test(raw) && !/^https?:\/\//i.test(raw)) return this.settings.site_url.default;
    const protocol = /^http:\/\//i.test(raw) ? "http://" : "https://";
    const host = raw.replace(/^https?:\/\//i, "").replace(/^\/\//, "").split(/[/?#]/, 1)[0];
    return host ? `${protocol}${host}` : this.settings.site_url.default;
  }

  userAgent = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

  resolveUrl(value) {
    const path = value?.trim();
    if (!path) return "";
    const colon = path.indexOf(":");
    const firstSlash = path.indexOf("/");
    if (colon > 0 && (firstSlash < 0 || colon < firstSlash)) return path;
    const scheme = this.baseUrl.slice(0, this.baseUrl.indexOf(":") + 1);
    if (path.startsWith("//")) return `${scheme}${path}`;
    const authorityEnd = this.baseUrl.indexOf("/", this.baseUrl.indexOf("://") + 3);
    const origin = authorityEnd < 0 ? this.baseUrl : this.baseUrl.slice(0, authorityEnd);
    const base = this.baseUrl.endsWith("/") ? this.baseUrl.slice(0, -1) : this.baseUrl;
    return path.startsWith("/") ? `${origin}${path}` : `${base}/${path}`;
  }

  parseComic(element) {
    const link = element.querySelector(".mh-item-detali .title a")
      || (element.attributes.href?.includes("/book/") ? element : null)
      || element.querySelector('a[href*="/book/"]');
    if (!link) throw new Error("漫画卡片缺少详情链接。");
    const id = link.attributes.href.trim().match(/\/book\/([^/?#]+)/)?.[1];
    if (!id) throw new Error("漫画卡片的详情链接无效。");
    const image = element.querySelector(".mh-cover img") || element.querySelector("img[data-original]") || element.querySelector("img[src]");
    const title = jjmToSimplified(link.attributes.title?.trim() || link.text.trim() || element.querySelector(".manga-list-2-title")?.text.trim() || image?.attributes.alt?.trim() || "");
    if (!title) throw new Error("漫画卡片缺少标题。");
    const coverNode = element.querySelector(".mh-cover");
    const cover = coverNode?.attributes.style?.match(/url\(["']?(.*?)["']?\)/)?.[1] || image?.attributes["data-original"] || image?.attributes.src || "";
    const score = element.querySelector(".mh-star")?.attributes.class?.match(/star-([0-9]+)/)?.[1];
    return {
      id,
      title,
      cover: this.resolveUrl(cover),
      description: jjmToSimplified(element.querySelector(".chapter")?.text.trim() || ""),
      stars: score ? Number(score) : undefined,
    };
  }

  parseComicList(elements) {
    const comics = [];
    for (const element of elements) {
      try {
        const comic = this.parseComic(element);
        if (comic) comics.push(comic);
      } catch (_) {}
    }
    return comics;
  }

  explore = [
    {
      title: "漫小肆韩漫",
      type: "singlePageWithMultiPart",
      load: async () => {
        const response = await Network.get(this.baseUrl + "/", {
          "User-Agent": this.userAgent,
          Referer: this.baseUrl + "/",
        });
        if (response.status !== 200) throw new Error(`漫小肆韩漫：首页请求失败（HTTP ${response.status}）。`);
        const document = new HtmlDocument(response.body);
        try {
          const desktopItems = document.querySelectorAll(".mh-item");

          const sections = {};
          const addSection = (title, items) => {
            const seen = new Set();
            const parsed = [];
            items.forEach((item) => {
              try {
                const comic = this.parseComic(item);
                if (!seen.has(comic.id)) { seen.add(comic.id); parsed.push(comic); }
              } catch (_) {}
            });
            if (parsed.length) sections[jjmToSimplified(title.replace(/\s*更多\s*$/, "").trim())] = parsed;
          };
          const desktopHeadings = document.querySelectorAll(".index-title");
          const desktopLists = document.querySelectorAll(".mh-list");
          for (let i = 0; i < Math.min(desktopHeadings.length, desktopLists.length); i++) {
            addSection(desktopHeadings[i].text.trim(), desktopLists[i].querySelectorAll(".mh-item"));
          }
          for (const heading of document.querySelectorAll(".box-header")) {
            addSection(heading.text.trim(), heading.parent.querySelectorAll(".mh-item"));
          }
          if (!Object.keys(sections).length) {
            const mobileHeadings = document.querySelectorAll(".manga-list-title.index");
            const mobileLists = document.querySelectorAll(".manga-list-2");
            for (let i = 0; i < Math.min(mobileHeadings.length, mobileLists.length); i++) {
              addSection(mobileHeadings[i].text.trim(), mobileLists[i].querySelectorAll("li"));
            }
            const rankingHeading = document.querySelectorAll(".manga-list-title").find((node) => node.text.includes("排行榜"));
            if (rankingHeading) {
              let ranking = rankingHeading.parent;
              while (ranking && !ranking.querySelectorAll('a[href*="/book/"]').length) ranking = ranking.parent;
              if (ranking) addSection("排行榜", ranking.querySelectorAll('a[href*="/book/"]'));
            }
          }
          if (Object.keys(sections).length) return sections;
          const mobileItems = document.querySelectorAll(".manga-list li").filter((item) => item.querySelector('a[href*="/book/"]'));
          const bookLinks = document.querySelectorAll('a[href*="/book/"]');
          const groups = [
            [".mh-item", desktopItems],
            [".manga-list li", mobileItems],
            ["/book/链接", bookLinks],
          ];
          const parseErrors = [];
          let comics = [];
          for (const [label, items] of groups) {
            const seen = new Set();
            const parsed = [];
            items.forEach((item, index) => {
              try {
                const comic = this.parseComic(item);
                if (!seen.has(comic.id)) {
                  seen.add(comic.id);
                  parsed.push(comic);
                }
              } catch (error) {
                if (parseErrors.length < 5) parseErrors.push(`${label} #${index + 1}: ${error?.message || String(error)}`);
              }
            });
            if (parsed.length) {
              comics = parsed;
              break;
            }
          }
          if (!comics.length) {
            const title = document.querySelector("title")?.text.trim() || "(无标题)";
            const preview = document.querySelector("body")?.text.trim().slice(0, 100) || "(空页面)";
            throw new Error(`漫小肆韩漫：首页没有可识别的漫画列表（HTTP ${response.status}，标题：${title}，卡片数：.mh-item=${desktopItems.length}、.manga-list li=${mobileItems.length}、/book/链接=${bookLinks.length}，响应字符数：${response.body.length}，解析错误：${parseErrors.join("；") || "无"}，页面内容：${preview}）。`);
          }
          return { 最近更新: comics };
        } finally {
          document.dispose();
        }
      },
    },
    {
      title: "排行榜",
      type: "singlePageWithMultiPart",
      load: async () => {
        const response = await Network.get(this.baseUrl + "/rank", {
          "User-Agent": this.userAgent,
          Referer: this.baseUrl + "/",
        });
        if (response.status !== 200) throw new Error(`漫小肆韩漫：排行榜请求失败（HTTP ${response.status}）。`);
        const document = new HtmlDocument(response.body);
        try {
          const sections = {};
          for (const section of document.querySelectorAll("ul.top-cat > li")) {
            const title = jjmToSimplified(section.querySelector(".title")?.text.trim() || "");
            const seen = new Set();
            const comics = [];
            const items = [...section.querySelectorAll(".mh-item"), ...section.querySelectorAll(".mh-itme-top")];
            for (const item of items) {
              try {
                const comic = this.parseComic(item);
                if (!seen.has(comic.id)) { seen.add(comic.id); comics.push(comic); }
              } catch (_) {}
            }
            if (title && comics.length) sections[title] = comics;
          }
          if (!Object.keys(sections).length) throw new Error("漫小肆韩漫：排行榜没有可识别的漫画列表。");
          return sections;
        } finally {
          document.dispose();
        }
      },
    },
  ];

  category = {
    title: "漫小肆韩漫",
    parts: [
      {
        name: "题材",
        type: "fixed",
        categories: ["全部", "青春", "性感", "长腿", "多人", "御姐", "巨乳", "新婚", "媳妇", "暧昧", "清纯", "调教", "少妇", "风骚", "同居", "淫乱", "好友", "女神", "诱惑", "偷情", "出轨", "正妹", "家教"],
        itemType: "category",
        categoryParams: ["全部", "青春", "性感", "长腿", "多人", "御姐", "巨乳", "新婚", "媳妇", "暧昧", "清纯", "调教", "少妇", "风骚", "同居", "淫乱", "好友", "女神", "诱惑", "偷情", "出轨", "正妹", "家教"],
      },
    ],
  };

  categoryComics = {
    load: async (category, param, options, page) => {
      const regions = { all: "-1", korea: "1", japan: "2", taiwan: "3" };
      const progress = { all: "-1", ongoing: "0", completed: "1" };
      const area = regions[options[0]] || "-1";
      const end = progress[options[1]] || "-1";
      const url = `${this.baseUrl}/booklist?tag=${encodeURIComponent(param)}&area=${area}&end=${end}&page=${page}`;
      const response = await Network.get(url, {
        "User-Agent": this.userAgent,
        Referer: this.baseUrl + "/",
      });
      if (response.status !== 200) throw new Error(`漫小肆韩漫：分类列表请求失败（HTTP ${response.status}）。`);
      const document = new HtmlDocument(response.body);
      try {
        const comics = this.parseComicList(document.querySelectorAll(".mh-item"));
        const pages = document.querySelectorAll('a[href*="page="]')
          .map((link) => Number(link.attributes.href.match(/[?&]page=(\d+)/)?.[1] || 0))
          .filter((value) => value > 0);
        return { comics, maxPage: pages.length ? Math.max(...pages) : page };
      } finally {
        document.dispose();
      }
    },
    optionList: [
      { options: ["all-全部", "korea-韩国", "japan-日本", "taiwan-台湾"] },
      { options: ["all-全部", "ongoing-连载", "completed-完结"] },
    ],
  };

  search = {
    load: async (keyword, options, page) => {
      const url = `${this.baseUrl}/search?keyword=${encodeURIComponent(keyword)}&page=${page}`;
      const response = await Network.get(url, {
        "User-Agent": this.userAgent,
        Referer: this.baseUrl + "/",
      });
      if (response.status !== 200) throw new Error(`漫小肆韩漫：搜索失败（HTTP ${response.status}）。`);
      const document = new HtmlDocument(response.body);
      try {
        const comics = this.parseComicList(document.querySelectorAll(".mh-item"));
        const pageLinks = document.querySelectorAll('a[href*="page="]');
        const pages = pageLinks.map((link) => Number(link.attributes.href.match(/[?&]page=(\d+)/)?.[1] || 0)).filter(Number.isFinite);
        return { comics, maxPage: pages.length ? Math.max(...pages) : page };
      } finally {
        document.dispose();
      }
    },
    optionList: [],
  };

  favorites = {
    multiFolder: false,
    singleFolderForSingleComic: true,
    allFavoritesId: "default",
    loadComics: async (page) => {
      if (!this.isLogged) throw new Error("请先登录漫小肆韩漫账号，再查看站内收藏。");
      const response = await Network.get(`${this.baseUrl}/bookshelf?page=${page}`, {
        "User-Agent": this.userAgent,
        Referer: this.baseUrl + "/",
      });
      if (response.status !== 200) throw new Error(`漫小肆韩漫：收藏列表请求失败（HTTP ${response.status}）。`);
      const document = new HtmlDocument(response.body);
      try {
        const comics = this.parseComicList(document.querySelectorAll(".mh-item"));
        if (!comics.length && /用户登录|登录表单/.test(response.body)) throw new Error("漫小肆韩漫：登录状态已失效，请重新登录。");
        const pages = document.querySelectorAll('a[href*="page="]')
          .map((link) => Number(link.attributes.href.match(/[?&]page=([0-9]+)/)?.[1] || 0))
          .filter((value) => value > 0);
        return { comics, maxPage: pages.length ? Math.max(...pages) : page };
      } finally {
        document.dispose();
      }
    },
    loadFolders: async (comicId) => {
      const favorited = [];
      if (comicId) {
        const response = await Network.get(`${this.baseUrl}/book/${encodeURIComponent(comicId)}`, {
          "User-Agent": this.userAgent,
          Referer: this.baseUrl + "/",
        });
        if (response.status === 200) {
          const document = new HtmlDocument(response.body);
          try {
            if (document.querySelector("#addfavor")?.attributes["data-val"] === "1") favorited.push("default");
          } finally {
            document.dispose();
          }
        }
      }
      return { folders: { default: "站内收藏" }, favorited };
    },
    addOrDelFavorite: async (comicId, folderId, isAdding) => {
      if (!this.isLogged) throw new Error("请先登录漫小肆韩漫账号，再修改站内收藏。");
      const body = `book_id=${encodeURIComponent(comicId)}&val=${isAdding ? "0" : "1"}`;
      const response = await Network.post(this.baseUrl + "/addfavor", {
        "User-Agent": this.userAgent,
        Referer: this.baseUrl + "/book/" + encodeURIComponent(comicId),
        Origin: this.baseUrl,
        "X-Requested-With": "XMLHttpRequest",
        "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
      }, body);
      if (response.status !== 200) throw new Error(`漫小肆韩漫：收藏操作失败（HTTP ${response.status}）。`);
      let result;
      try { result = JSON.parse(response.body); } catch (_) { throw new Error("漫小肆韩漫：收藏接口返回了无法识别的数据。"); }
      if (Number(result.err) !== 0) throw new Error(result.msg || "漫小肆韩漫：收藏操作失败。");
    },
  };

  comic = {
    loadComments: async (comicId) => {
      const response = await Network.get(`${this.baseUrl}/book/${encodeURIComponent(comicId)}`, {
        "User-Agent": this.userAgent,
        Referer: this.baseUrl + "/",
      });
      if (response.status !== 200) throw new Error(`漫小肆韩漫：评论请求失败（HTTP ${response.status}）。`);
      const document = new HtmlDocument(response.body);
      try {
        const comments = document.querySelectorAll(".view-comment-main .postlist > li").map((item) => {
          const info = item.querySelector(".info");
          const content = info?.querySelector(".content")?.text.trim() || "";
          if (!content) return null;
          const vote = info.querySelector(".zanbtn");
          const timeText = info.querySelector(".bottom")?.text.trim() || "";
          const avatar = item.querySelector(".cover img")?.attributes.src || "";
          return {
            userName: info.querySelector(".title")?.text.trim() || "匿名",
            avatar: avatar ? this.resolveUrl(avatar) : undefined,
            content: jjmToSimplified(content),
            time: timeText.match(/[0-9]{4}-[0-9]{2}-[0-9]{2}(?:[ T][0-9]{2}:[0-9]{2})?/)?.[0] || timeText,
            id: vote?.attributes["data-id"] || undefined,
            score: Number(vote?.querySelector("span")?.text.trim() || 0),
          };
        }).filter(Boolean);
        return { comments, maxPage: 1 };
      } finally {
        document.dispose();
      }
    },
    sendComment: async (comicId, subId, content) => {
      if (!this.isLogged) throw new Error("请先登录漫小肆韩漫账号，再发表评论。");
      if (!content.trim()) throw new Error("评论内容不能为空。");
      const body = `book_id=${encodeURIComponent(comicId)}&comment=${encodeURIComponent(content)}`;
      const response = await Network.post(this.baseUrl + "/commentadd", {
        "User-Agent": this.userAgent,
        Referer: this.baseUrl + "/book/" + encodeURIComponent(comicId),
        Origin: this.baseUrl,
        "X-Requested-With": "XMLHttpRequest",
        "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
      }, body);
      if (response.status !== 200) throw new Error(`漫小肆韩漫：发表评论失败（HTTP ${response.status}）。`);
      let result;
      try { result = JSON.parse(response.body); } catch (_) { throw new Error("漫小肆韩漫：评论接口返回了无法识别的数据。"); }
      if (Number(result.err) !== 0) throw new Error(result.msg || "漫小肆韩漫：发表评论失败。");
    },

    loadInfo: async (id) => {
      const response = await Network.get(`${this.baseUrl}/book/${encodeURIComponent(id)}`, {
        "User-Agent": this.userAgent,
        Referer: this.baseUrl + "/",
      });
      if (response.status !== 200) throw new Error(`漫小肆韩漫：详情页请求失败（HTTP ${response.status}）。`);
      const document = new HtmlDocument(response.body);
      try {
        const info = document.querySelector(".banner_detail_form .info");
        const title = info?.querySelector("h1")?.text.trim();
        if (!title) throw new Error("漫小肆韩漫：详情页未找到漫画标题。");
        const cover = document.querySelector(".banner_detail_form .cover img")?.attributes.src || "";
        const subtitles = info.querySelectorAll(".subtitle").map((node) => node.text.trim());
        const author = subtitles.find((text) => text.startsWith("作者："))?.replace(/^作者：/, "") || "";
        const description = info.querySelector(".content")?.text.trim() || "";
        const tags = info.querySelectorAll('p.tip a[href*="tag="]').map((node) => node.text.trim()).filter(Boolean);
        const chapters = new Map();
        document.querySelectorAll("#detail-list-select a[href^='/chapter/']").forEach((node) => {
          const chapterId = node.attributes.href.match(/\/chapter\/([^/?#]+)/)?.[1];
          if (chapterId) chapters.set(chapterId, jjmToSimplified(node.text.trim()));
        });
        if (!chapters.size) throw new Error("漫小肆韩漫：详情页未找到章节目录。");
        if (this.loadSetting("chapter_order") === "oldest") {
          const ordered = Array.from(chapters.entries()).reverse();
          chapters.clear();
          for (const [chapterId, chapterTitle] of ordered) chapters.set(chapterId, chapterTitle);
        }
        const updateTime = info.querySelectorAll(".tip .block").map((node) => node.text.trim()).find((text) => /\d{4}-\d{2}-\d{2}/.test(text))?.match(/\d{4}-\d{2}-\d{2}/)?.[0] || "";
        return new ComicDetails({
          title: jjmToSimplified(title),
          cover: this.resolveUrl(cover),
          description: jjmToSimplified(description),
          tags: { 作者: author ? [jjmToSimplified(author)] : [], 标签: tags.map(jjmToSimplified) },
          chapters,
          isFavorite: document.querySelector("#addfavor")?.attributes["data-val"] === "1",
          updateTime,
          url: `${this.baseUrl}/book/${encodeURIComponent(id)}`,
        });
      } finally {
        document.dispose();
      }
    },

    loadEp: async (comicId, epId) => {
      const response = await Network.get(`${this.baseUrl}/chapter/${encodeURIComponent(epId)}`, {
        "User-Agent": this.userAgent,
        Referer: this.baseUrl + "/",
      });
      if (response.status !== 200) throw new Error(`漫小肆韩漫：章节请求失败（HTTP ${response.status}）。`);
      const document = new HtmlDocument(response.body);
      try {
        const images = document.querySelectorAll(".comicpage img").map((image) => {
          const url = image.attributes["data-original"] || image.attributes.src;
          return this.resolveUrl(url);
        }).filter(Boolean);
        if (!images.length) throw new Error("漫小肆韩漫：章节没有找到正文图片。");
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
      domains: ["jjmhw9.top"],
      linkToId: (url) => url.match(/\/book\/([^/?#]+)/)?.[1] || null,
    },
  };
}
