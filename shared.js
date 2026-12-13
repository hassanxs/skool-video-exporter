(() => {
  function route(value, base) {
    if (!value) return null;
    try {
      const url = new URL(value, base);
      if (url.protocol !== "https:" || !/(^|\.)skool\.com$/i.test(url.hostname)) return null;
      const path = url.pathname.replace(/\/+$/, "");
      const match = /^(\/[^/]+\/classroom)(?:\/([^/]+)(?:\/([^/]+))?)?$/.exec(path);
      if (!match) return null;
      const [, classroom, course = "", lessonPath = ""] = match;
      const moduleId = url.searchParams.get("md") || "";
      const lesson = moduleId || lessonPath;
      const canonical = new URL(path, url.origin);
      if (moduleId) canonical.searchParams.set("md", moduleId);
      return { classroom: url.origin + classroom, course, lesson, url: canonical.href };
    } catch {
      return null;
    }
  }

  function matchesTask(value, task) {
    const actual = route(value);
    const target = route(task.url);
    if (!actual || !target || actual.classroom !== target.classroom) return false;
    if (task.card) return true;
    if (actual.course !== target.course) return false;
    return task.kind !== "lesson" || task.click || actual.lesson === target.lesson;
  }

  function ezyRoute(value) {
    if (!value) return null;
    try {
      const url = new URL(value);
      if (url.protocol !== "https:" || url.username || url.password) return null;
      const path = url.pathname.replace(/\/+$/, "");
      const match = /^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?student\/courses\/(\d+)\/watch$/i.exec(path);
      if (!match) return null;
      url.hash = "";
      return { platform: "ezycourse", classroom: url.origin + path, course: match[1], url: url.href };
    } catch {
      return null;
    }
  }

  function classroomRoute(value) {
    const skool = route(value);
    return skool ? { ...skool, platform: "skool" } : ezyRoute(value);
  }

  function matchesScanTask(value, task) {
    if (task.platform !== "ezycourse") return matchesTask(value, task);
    const target = ezyRoute(task.url);
    return Boolean(target && ezyRoute(value)?.classroom === target.classroom);
  }

  function playlist(value) {
    if (!value) return null;
    try {
      const url = new URL(value);
      if (url.protocol !== "https:" || url.username || url.password ||
          !["stream.video.skool.com", "stream.mux.com"].includes(url.hostname) ||
          !url.pathname.toLowerCase().endsWith(".m3u8")) return null;
      return { url: url.href, key: url.origin + url.pathname };
    } catch {
      return null;
    }
  }

  function loomVideo(value) {
    if (!value) return null;
    try {
      const url = new URL(value);
      const match = /^\/(?:embed|share)\/([a-f\d]{32})\/?$/i.exec(url.pathname);
      if (url.protocol !== "https:" || url.username || url.password ||
          !["loom.com", "www.loom.com"].includes(url.hostname) || !match) return null;
      return { url: url.href, key: `loom:${match[1].toLowerCase()}` };
    } catch {
      return null;
    }
  }

  const bunnyHost = "vz-[a-z0-9-]+\\.b-cdn\\.net";
  const bunnyVideoId = "[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}";
  const bunnyMp4Pattern = new RegExp(`^https://${bunnyHost}/${bunnyVideoId}/play_720p\\.mp4$`, "i");
  const bunnyEmbedPattern = new RegExp(`https://(?:iframe|player)\\.mediadelivery\\.net/embed/(\\d+)/(${bunnyVideoId})`, "gi");

  function ezyMp4(value) {
    return bunnyMp4Pattern.test(value) ? { url: value, key: value } : null;
  }

  function decodeVideoUrls(html) {
    return html.replace(/\\u(002f|003a)|\\\//gi, (match, code) =>
      code?.toLowerCase() === "003a" ? ":" : "/");
  }

  function ezyBunnyPlayers(html) {
    const players = new Map();
    for (const [, library, id] of decodeVideoUrls(html).matchAll(bunnyEmbedPattern)) {
      players.set(`${library}/${id.toLowerCase()}`, { library, id: id.toLowerCase() });
    }
    return [...players.values()];
  }

  function ezyMp4Candidates(html) {
    const captions = new RegExp(`(https://${bunnyHost}/(${bunnyVideoId}))/captions/[a-z0-9_-]+\\.vtt\\b`, "gi");
    const candidates = new Map();
    for (const [, base, id] of decodeVideoUrls(html).matchAll(captions)) {
      const url = `${base}/play_720p.mp4`;
      candidates.set(url, { id: id.toLowerCase(), url });
    }
    return [...candidates.values()];
  }

  const line = (value) => String(value || "").replace(/\s+/g, " ").trim();

  globalThis.skoolExport = {
    route, classroomRoute, matchesTask, matchesScanTask, playlist, loomVideo, ezyBunnyPlayers, ezyMp4, ezyMp4Candidates, line
  };
})();
